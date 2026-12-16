// Kontor – E-post (Supabase Edge Function «Epost»). Tillegg som kan fjernes helt, se EPOST.md.
//
// Leser og svarer på husets fellespostkasse (post@) gjennom Microsoft Graph, på vegne av de ansatte.
// Ingenting fra e-postene lagres i databasen eller i loggene: alt går rett fra Microsoft til nettleseren.
// Bare ansatte (is_staff) kan bruke funksjonen, og den kan bare nå én postkasse (EPOST_POSTKASSE).
//
// body { action, house_id, ... }
//   folders                                  → mappene i postkassen
//   list   { folder, q?, skip? }             → e-poster i en mappe (nyeste først), eller søk
//   get    { id }                            → én e-post med innhold og vedlegg (merkes som lest)
//   att    { id, aid }                       → ett vedlegg (base64)
//   reply  { id, mode, html, to?, cc? }      → svar / svar alle / videresend (med sitat av den gamle)
//   send   { to, cc?, subject, html }        → ny e-post
//   move   { id, dest }                      → flytt (arkiv, papirkurv eller en mappe)
//   read   { id, read }                      → lest / ulest
//   test                                     → sjekker tilgangen
//
// Hemmeligheter (samme som Kalender): MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET.
// Valgfritt: EPOST_POSTKASSE (standard post@fontenehusetsarpsborg.no).
// Microsoft-appen trenger Mail.ReadWrite og Mail.Send (Application), låst til denne postkassen med RBAC i Exchange.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const TENANT = Deno.env.get('MS_TENANT_ID') || '';
const CLIENT = Deno.env.get('MS_CLIENT_ID') || '';
const SECRET = Deno.env.get('MS_CLIENT_SECRET') || '';
const BOX = (Deno.env.get('EPOST_POSTKASSE') || 'post@fontenehusetsarpsborg.no').toLowerCase();
const MB = `/users/${encodeURIComponent(BOX)}`;
const WELL = ['inbox', 'sentitems', 'archive', 'deleteditems', 'drafts', 'junkemail'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
class Feil extends Error { constructor(msg: string, public status = 400) { super(msg); } }

// ---------- Microsoft ----------
let token: { v: string; exp: number } | null = null;
async function msToken() {
  if (!TENANT || !CLIENT || !SECRET) throw new Feil('Microsoft er ikke koblet til ennå (MS_TENANT_ID, MS_CLIENT_ID og MS_CLIENT_SECRET mangler under Secrets).', 500);
  if (token && token.exp > Date.now() + 60e3) return token.v;
  const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(TENANT)}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT, client_secret: SECRET, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Feil(`Innlogging mot Microsoft feilet: ${j.error_description || j.error || r.status}`.slice(0, 300), 500);
  token = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return token.v;
}
// deno-lint-ignore no-explicit-any
async function graph(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<any> {
  const t = await msToken();
  const r = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', Prefer: 'outlook.body-content-type="html"', ...extra },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = r.status === 202 || r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) {
    const code = j.error && j.error.code;
    if (r.status === 403 || code === 'ErrorAccessDenied') throw new Feil(`Kontor har ikke tilgang til ${BOX} ennå (se EPOST.md: Mail.ReadWrite og Mail.Send, låst med RBAC)`, 403);
    if (r.status === 404) throw new Feil('Fant ikke e-posten eller mappen (kanskje flyttet eller slettet i Outlook)', 404);
    throw new Feil(`Microsoft svarte ${r.status}: ${(j.error && j.error.message) || ''}`.slice(0, 300), 502);
  }
  return j;
}

// ---------- hjelpere ----------
// Microsoft-id-er er URL-sikker base64: alt annet avvises (ingen «..» eller skråstreker inn i adressen)
const okId = (s: unknown) => { const v = String(s || ''); if (!/^[A-Za-z0-9=_+\-]{8,512}$/.test(v)) throw new Feil('Ugyldig id'); return encodeURIComponent(v); };
const folderPath = (f: unknown) => { const v = String(f || 'inbox'); return WELL.includes(v) ? v : okId(v); };
const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;
function recips(list: unknown): { emailAddress: { address: string; name?: string } }[] {
  const arr = Array.isArray(list) ? list : String(list || '').split(/[,;\n]/);
  return arr.map((x) => (typeof x === 'object' && x ? x as { email?: string; name?: string } : { email: String(x) }))
    .map((x) => ({ address: String(x.email || '').trim().toLowerCase(), name: x.name ? String(x.name).slice(0, 120) : undefined }))
    .filter((x) => { if (!x.address) return false; if (!EMAIL.test(x.address)) throw new Feil(`Ugyldig e-postadresse: ${x.address}`); return true; })
    .slice(0, 50).map((x) => ({ emailAddress: x.name ? x : { address: x.address } }));
}
const who = (r?: { emailAddress?: { name?: string; address?: string } }) => ({ name: r?.emailAddress?.name || '', email: (r?.emailAddress?.address || '').toLowerCase() });
const html = (s: unknown) => { const v = String(s || ''); if (v.length > 500_000) throw new Feil('Svaret er for langt'); return v; };
const LIST_SEL = 'id,subject,from,receivedDateTime,sentDateTime,bodyPreview,isRead,hasAttachments,conversationId,toRecipients,flag';

async function folders() {
  const top = await graph('GET', `${MB}/mailFolders?$top=100&$select=id,displayName,unreadItemCount,totalItemCount,childFolderCount`);
  const out: { id: string; name: string; unread: number; total: number; parent: string; wk: string }[] = [];
  const wk: Record<string, string> = {};
  await Promise.all(WELL.map(async (w) => { try { const f = await graph('GET', `${MB}/mailFolders/${w}?$select=id`); wk[f.id] = w; } catch { /* finnes ikke (f.eks. arkiv) */ } }));
  for (const f of top.value || []) {
    out.push({ id: f.id, name: f.displayName, unread: f.unreadItemCount || 0, total: f.totalItemCount || 0, parent: '', wk: wk[f.id] || '' });
    if (f.childFolderCount) {
      const ch = await graph('GET', `${MB}/mailFolders/${encodeURIComponent(f.id)}/childFolders?$top=100&$select=id,displayName,unreadItemCount,totalItemCount`);
      for (const c of ch.value || []) out.push({ id: c.id, name: c.displayName, unread: c.unreadItemCount || 0, total: c.totalItemCount || 0, parent: f.id, wk: '' });
    }
  }
  return { box: BOX, folders: out };
}

// deno-lint-ignore no-explicit-any
const slim = (m: any) => ({
  id: m.id, subject: m.subject || '(uten emne)', from: who(m.from), at: m.receivedDateTime || m.sentDateTime, preview: (m.bodyPreview || '').slice(0, 200),
  read: !!m.isRead, att: !!m.hasAttachments, conv: m.conversationId, to: (m.toRecipients || []).map(who), flag: m.flag && m.flag.flagStatus === 'flagged',
});

async function list(b: Record<string, unknown>) {
  const skip = Math.max(0, Math.min(5000, Number(b.skip) || 0));
  const q = String(b.q || '').replace(/["\\]/g, ' ').trim().slice(0, 120);
  const base = `${MB}/mailFolders/${folderPath(b.folder)}/messages?$top=40&$select=${LIST_SEL}`;
  // søk: Microsoft sorterer selv og har ikke «hopp over» – de 40 beste treffene
  const j = q ? await graph('GET', `${base}&$search="${encodeURIComponent(q)}"`)
    : await graph('GET', `${base}&$orderby=receivedDateTime desc&$skip=${skip}`);
  return { items: (j.value || []).map(slim), more: !q && !!j['@odata.nextLink'], skip };
}

async function get(b: Record<string, unknown>) {
  const id = okId(b.id);
  const m = await graph('GET', `${MB}/messages/${id}?$select=${LIST_SEL},ccRecipients,replyTo,body,internetMessageId,parentFolderId`);
  let atts: { id: string; name: string; type: string; size: number; inline: boolean }[] = [];
  const inline: Record<string, string> = {};
  if (m.hasAttachments || /cid:/i.test(m.body?.content || '')) {
    const a = await graph('GET', `${MB}/messages/${id}/attachments?$select=id,name,contentType,size,isInline`);
    atts = (a.value || []).map((x: { id: string; name: string; contentType: string; size: number; isInline: boolean }) => ({ id: x.id, name: x.name, type: x.contentType, size: x.size, inline: !!x.isInline }));
    // innebygde bilder (cid:) sendes med som data-URL, så e-posten ser ut som i Outlook
    for (const x of atts.filter((x) => x.inline && x.size < 1_500_000 && /^image\//.test(x.type)).slice(0, 12)) {
      try { const f = await graph('GET', `${MB}/messages/${id}/attachments/${encodeURIComponent(x.id)}`); if (f.contentId && f.contentBytes) inline[String(f.contentId).replace(/[<>]/g, '')] = `data:${x.type};base64,${f.contentBytes}`; } catch { /* hopp over */ }
    }
  }
  if (!m.isRead && b.markRead !== false) { try { await graph('PATCH', `${MB}/messages/${id}`, { isRead: true }); m.isRead = true; } catch { /* ikke kritisk */ } }
  return { ...slim(m), cc: (m.ccRecipients || []).map(who), replyTo: (m.replyTo || []).map(who), html: m.body?.contentType === 'html' ? m.body.content : '', text: m.body?.contentType === 'text' ? m.body.content : '', atts: atts.filter((x) => !x.inline), inline, folder: m.parentFolderId };
}

async function att(b: Record<string, unknown>) {
  const f = await graph('GET', `${MB}/messages/${okId(b.id)}/attachments/${okId(b.aid)}`);
  if (!f.contentBytes) throw new Feil('Dette vedlegget kan bare åpnes i Outlook (f.eks. en lenke eller en annen e-post)');
  if ((f.size || 0) > 12_000_000) throw new Feil('Vedlegget er for stort til å åpnes her – åpne det i Outlook');
  return { name: f.name, type: f.contentType, data: f.contentBytes };
}

async function reply(b: Record<string, unknown>) {
  const id = okId(b.id);
  const mode = ({ reply: 'createReply', replyAll: 'createReplyAll', forward: 'createForward' } as Record<string, string>)[String(b.mode)] || 'createReply';
  // sjekk mottakerne før utkastet lages, så det ikke blir liggende igjen
  const to = mode === 'createForward' || b.to ? recips(b.to) : null;
  if (to && !to.length) throw new Feil('Skriv hvem e-posten skal til');
  const cc = b.cc !== undefined ? recips(b.cc) : null;
  const text = html(b.html);
  const draft = await graph('POST', `${MB}/messages/${id}/${mode}`, {});
  const patch: Record<string, unknown> = { body: { contentType: 'HTML', content: text + (draft.body?.content || '') } };
  if (to) patch.toRecipients = to;
  if (cc) patch.ccRecipients = cc;
  try {
    await graph('PATCH', `${MB}/messages/${encodeURIComponent(draft.id)}`, patch);
    await graph('POST', `${MB}/messages/${encodeURIComponent(draft.id)}/send`);
  } catch (e) {
    try { await graph('DELETE', `${MB}/messages/${encodeURIComponent(draft.id)}`); } catch { /* utkastet blir liggende */ }
    throw e;
  }
  return { ok: true };
}

async function send(b: Record<string, unknown>) {
  const to = recips(b.to); if (!to.length) throw new Feil('Skriv hvem e-posten skal til');
  const subject = String(b.subject || '').slice(0, 300); if (!subject.trim()) throw new Feil('Skriv et emne');
  await graph('POST', `${MB}/sendMail`, { message: { subject, body: { contentType: 'HTML', content: html(b.html) }, toRecipients: to, ccRecipients: recips(b.cc || []) }, saveToSentItems: true });
  return { ok: true };
}

async function move(b: Record<string, unknown>) {
  const dest = String(b.dest || ''); if (!dest) throw new Feil('Velg en mappe');
  const m = await graph('POST', `${MB}/messages/${okId(b.id)}/move`, { destinationId: WELL.includes(dest) ? dest : decodeURIComponent(okId(dest)) });
  return { ok: true, id: m.id };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    const auth = req.headers.get('Authorization') || '';
    const houseId = String(b.house_id || '');
    if (!auth || !houseId) return json({ error: 'Ikke logget inn' }, 401);
    const user = createClient(SB_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const st = await user.rpc('is_staff', { h: houseId });
    if (st.error || st.data !== true) return json({ error: 'Bare ansatte kan bruke e-posten' }, 403);
    switch (String(b.action || '')) {
      case 'folders': return json(await folders());
      case 'list': return json(await list(b));
      case 'get': return json(await get(b));
      case 'att': return json(await att(b));
      case 'reply': return json(await reply(b));
      case 'send': return json(await send(b));
      case 'move': return json(await move(b));
      case 'read': await graph('PATCH', `${MB}/messages/${okId(b.id)}`, { isRead: !!b.read }); return json({ ok: true });
      case 'test': { const f = await graph('GET', `${MB}/mailFolders/inbox?$select=totalItemCount,unreadItemCount`); return json({ ok: true, note: `Kontor når ${BOX}: ${f.totalItemCount} e-poster i innboksen, ${f.unreadItemCount} uleste` }); }
      default: return json({ error: 'Ukjent handling' }, 400);
    }
  } catch (e) {
    // aldri innholdet i e-poster i loggen: bare feil fra Microsoft/oppsett (brukerfeil som «ugyldig adresse» logges ikke)
    const f = e as Feil;
    if (!f.status || f.status >= 500) console.error('epost:', f.message);
    return json({ error: f.message || 'Noe gikk galt' }, f.status && f.status >= 400 ? f.status : 500);
  }
});
