// Kontor – Canva (Supabase Edge Function «Canva»). Tillegg som kan fjernes helt, se CANVA.md.
//
// Sender påmeldingslista fra Arrangementer til Canva som et redigerbart design (Canva Connect, design import).
// Hver person kobler sin egen Canva-konto én gang («Koble til Canva»); designet havner i den personens Canva.
//
//   POST { action: 'status', house_id }               → { configured, connected }
//   POST { action: 'start', house_id, return_to }     → { url } (innlogging hos Canva, PKCE)
//   GET  …/Canva/cb?code=…&state=…                    → tilbake fra Canva, lagrer nøklene, sender brukeren tilbake til Kontor
//   POST { action: 'import', house_id, title, mime, data (base64) } → { edit_url } eller { job } (hvis Canva bruker tid)
//   POST { action: 'job', house_id, id }              → { edit_url } / { status }
//   POST { action: 'disconnect', house_id }
//
// Hemmeligheter: CANVA_CLIENT_ID, CANVA_CLIENT_SECRET (Canva Developer Portal › Your integrations).
// Tabell: canva_tokens (028), bare service_role. Ingen persondata sendes: bare arket for arrangementet.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const CID = Deno.env.get('CANVA_CLIENT_ID') || '';
const CSECRET = Deno.env.get('CANVA_CLIENT_SECRET') || '';
const APP_URL = 'https://kontor.fontenehusetsarpsborg.no/';
const REDIRECT = `${SB_URL}/functions/v1/Canva/cb`;
const API = 'https://api.canva.com/rest/v1';
const SCOPE = 'design:content:write';
const admin = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
class Feil extends Error { constructor(msg: string, public status = 400) { super(msg); } }

// ---------- PKCE ----------
const b64url = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomStr = (n = 48) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const challenge = async (v: string) => b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));

// ---------- nøkler ----------
async function tokenCall(form: Record<string, string>) {
  const r = await fetch(`${API}/oauth/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${CID}:${CSECRET}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Feil(`Canva svarte ${r.status}: ${j.error_description || j.error || j.message || ''}`.slice(0, 300), 502);
  return j as { access_token: string; refresh_token: string; expires_in: number };
}
async function saveTokens(userId: string, t: { access_token: string; refresh_token: string; expires_in: number }) {
  await admin.from('canva_tokens').update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: new Date(Date.now() + (t.expires_in || 3600) * 1000).toISOString(),
    pending_state: null, pending_verifier: null, pending_at: null, updated_at: new Date().toISOString() }).eq('user_id', userId);
}
async function accessToken(userId: string) {
  const { data: row } = await admin.from('canva_tokens').select('*').eq('user_id', userId).maybeSingle();
  if (!row || !row.refresh_token) throw new Feil('Ikke koblet til Canva', 409);
  if (row.access_token && row.expires_at && Date.parse(row.expires_at) - Date.now() > 60e3) return row.access_token as string;
  // nøkkelen fornyes; Canva gir en ny refresh-nøkkel hver gang (den gamle kan bare brukes én gang)
  try {
    const t = await tokenCall({ grant_type: 'refresh_token', refresh_token: row.refresh_token });
    await saveTokens(userId, t);
    return t.access_token;
  } catch {
    await admin.from('canva_tokens').update({ access_token: null, refresh_token: null }).eq('user_id', userId);
    throw new Feil('Tilkoblingen til Canva har gått ut. Trykk «Koble til Canva» igjen.', 409);
  }
}
// deno-lint-ignore no-explicit-any
async function canva(method: string, path: string, token: string, body?: BodyInit, headers: Record<string, string> = {}): Promise<any> {
  const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...headers }, body });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Feil('Tilkoblingen til Canva har gått ut. Trykk «Koble til Canva» igjen.', 409);
  if (r.status === 403) throw new Feil('Canva-integrasjonen mangler tillatelsen design:content:write (se CANVA.md)', 403);
  if (!r.ok) throw new Feil(`Canva svarte ${r.status}: ${j.message || j.code || ''}`.slice(0, 300), 502);
  return j;
}
const editUrl = (job: { result?: { designs?: { urls?: { edit_url?: string } }[] } }) => (((job.result || {}).designs || [])[0] || {}).urls?.edit_url || '';
async function waitJob(token: string, id: string, ms: number) {
  const until = Date.now() + ms;
  for (;;) {
    const j = await canva('GET', `/imports/${encodeURIComponent(id)}`, token);
    const job = j.job || {};
    if (job.status === 'success') return { edit_url: editUrl(job) };
    if (job.status === 'failed') throw new Feil(`Canva klarte ikke å lese fila: ${(job.error && (job.error.message || job.error.code)) || 'ukjent feil'}`, 502);
    if (Date.now() > until) return { job: id };
    await new Promise((r) => setTimeout(r, 1500));
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const u = new URL(req.url);

  // Tilbake fra Canva: GET …/Canva/cb?code=…&state=…
  if (req.method === 'GET' && /\/cb\/?$/.test(u.pathname)) {
    const state = u.searchParams.get('state') || '', code = u.searchParams.get('code') || '';
    let back = `${APP_URL}#/arrangementer`;
    // tilbake til samme side i Kontor; beskjeden legges før #, så hash-rutene ikke forstyrres
    const go = (msg: string) => { const h = back.includes('#') ? back.slice(back.indexOf('#')) : '#/arrangementer'; return new Response(null, { status: 302, headers: { Location: `${APP_URL}?canva=${msg}${h}` } }); };
    try {
      if (!state || !code) return go('avbrutt');
      const { data: row } = await admin.from('canva_tokens').select('*').eq('pending_state', state).maybeSingle();
      if (!row || !row.pending_at || Date.now() - Date.parse(row.pending_at) > 15 * 60e3) return go('utlopt');
      if (row.return_to) back = row.return_to;
      const t = await tokenCall({ grant_type: 'authorization_code', code, code_verifier: row.pending_verifier, redirect_uri: REDIRECT });
      await saveTokens(row.user_id, t);
      return go('ok');
    } catch (e) { console.error('canva cb:', (e as Error).message); return go('feil'); }
  }

  try {
    const b = await req.json().catch(() => ({}));
    const auth = req.headers.get('Authorization') || '';
    const houseId = String(b.house_id || '');
    if (!auth || !houseId) return json({ error: 'Ikke logget inn' }, 401);
    const user = createClient(SB_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: ud } = await user.auth.getUser();
    const uid = ud && ud.user && ud.user.id;
    if (!uid) return json({ error: 'Ikke logget inn' }, 401);
    const mem = await user.rpc('is_member', { h: houseId });
    if (mem.error || mem.data !== true) return json({ error: 'Ingen tilgang' }, 403);
    const configured = !!(CID && CSECRET);

    switch (String(b.action || '')) {
      case 'status': {
        if (!configured) return json({ configured, connected: false });
        const { data: row } = await admin.from('canva_tokens').select('refresh_token').eq('user_id', uid).maybeSingle();
        return json({ configured, connected: !!(row && row.refresh_token) });
      }
      case 'start': {
        if (!configured) throw new Feil('Canva er ikke satt opp ennå (CANVA_CLIENT_ID og CANVA_CLIENT_SECRET mangler, se CANVA.md)', 500);
        const ret = String(b.return_to || '');
        const verifier = randomStr(48), state = randomStr(24);
        await admin.from('canva_tokens').upsert({ user_id: uid, house_id: houseId, pending_state: state, pending_verifier: verifier, pending_at: new Date().toISOString(),
          return_to: ret.startsWith(APP_URL) ? ret.slice(0, 500) : null, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
        const q = new URLSearchParams({ client_id: CID, response_type: 'code', scope: SCOPE, redirect_uri: REDIRECT, state, code_challenge: await challenge(verifier), code_challenge_method: 'S256' });
        return json({ url: `https://www.canva.com/api/oauth/authorize?${q}` });
      }
      case 'import': {
        const token = await accessToken(uid);
        const data = String(b.data || ''); if (!data || data.length > 20_000_000) throw new Feil('Fila mangler eller er for stor');
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        const mime = ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/pdf'].includes(b.mime) ? b.mime : 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
        const title = String(b.title || 'Påmeldingsliste').slice(0, 50);
        const tb = btoa(String.fromCharCode(...new TextEncoder().encode(title)));
        const j = await canva('POST', '/imports', token, bytes, { 'Content-Type': 'application/octet-stream', 'Import-Metadata': JSON.stringify({ title_base64: tb, mime_type: mime }) });
        return json(await waitJob(token, j.job.id, 20_000));
      }
      case 'job': {
        const token = await accessToken(uid);
        const id = String(b.id || ''); if (!/^[\w-]{4,128}$/.test(id)) throw new Feil('Ugyldig id');
        return json(await waitJob(token, id, 8_000));
      }
      case 'disconnect':
        await admin.from('canva_tokens').delete().eq('user_id', uid);
        return json({ ok: true });
      default: return json({ error: 'Ukjent handling' }, 400);
    }
  } catch (e) {
    const f = e as Feil;
    if (!f.status || f.status >= 500) console.error('canva:', f.message);
    return json({ error: f.message || 'Noe gikk galt' }, f.status && f.status >= 400 ? f.status : 500);
  }
});
