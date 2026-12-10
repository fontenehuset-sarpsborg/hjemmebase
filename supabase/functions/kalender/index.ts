// Kontor – Kalender (Supabase Edge Function «Kalender»). Tillegg som kan fjernes helt, se KALENDER.md.
//
// Henter avtaler fra de Outlook-kalenderne admin har valgt (Microsoft Graph, bare lesing),
// og lagrer dem i cal_events. Samme avtale i flere kalendere har samme iCalUId og blir én rad.
//
// Kalles på to måter:
//   * fra Kontor av admin – body { action: 'sync' | 'test', house_id, mailbox? }
//   * fra den faste tidsplanen (pg_cron, hvert 15. minutt) med x-cron-token – body { action: 'sync', auto: true }
//
// Hemmeligheter (Edge Functions › Secrets): MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET.
// SUPABASE_URL, SUPABASE_ANON_KEY og SUPABASE_SERVICE_ROLE_KEY legges inn av Supabase selv.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const TENANT = Deno.env.get('MS_TENANT_ID') || '';
const CLIENT = Deno.env.get('MS_CLIENT_ID') || '';
const SECRET = Deno.env.get('MS_CLIENT_SECRET') || '';
const admin = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });

const PAST_DAYS = 30, FUTURE_DAYS = 180;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// ---------- Microsoft ----------
let token: { v: string; exp: number } | null = null;
async function msToken() {
  if (!TENANT || !CLIENT || !SECRET) throw new Error('Microsoft er ikke koblet til ennå (MS_TENANT_ID, MS_CLIENT_ID og MS_CLIENT_SECRET mangler under Secrets).');
  if (token && token.exp > Date.now() + 60e3) return token.v;
  const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(TENANT)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT, client_secret: SECRET, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Innlogging mot Microsoft feilet: ${j.error_description || j.error || r.status}`.slice(0, 300));
  token = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return token.v;
}

type GEvent = {
  id: string; iCalUId: string; subject?: string; bodyPreview?: string;
  start: { dateTime: string }; end: { dateTime: string }; isAllDay?: boolean;
  location?: { displayName?: string }; organizer?: { emailAddress?: { name?: string; address?: string } };
  attendees?: { emailAddress?: { name?: string; address?: string }; type?: string }[];
  isOnlineMeeting?: boolean; onlineMeeting?: { joinUrl?: string } | null; onlineMeetingUrl?: string | null;
  sensitivity?: string; isCancelled?: boolean; showAs?: string;
};
const SELECT = 'id,iCalUId,subject,bodyPreview,start,end,isAllDay,location,organizer,attendees,isOnlineMeeting,onlineMeeting,onlineMeetingUrl,sensitivity,isCancelled,showAs';

async function fetchCalendar(mailbox: string, from: Date, to: Date): Promise<GEvent[]> {
  const t = await msToken();
  let url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailbox)}/calendarView?startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}&$select=${SELECT}&$top=200`;
  const out: GEvent[] = [];
  for (let i = 0; url && i < 30; i++) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${t}`, Prefer: 'outlook.timezone="UTC", outlook.body-content-type="text"' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const code = j.error && j.error.code;
      if (r.status === 404 || code === 'ErrorItemNotFound' || code === 'ResourceNotFound') throw new Error('Fant ikke postkassen');
      if (r.status === 403 || code === 'ErrorAccessDenied') throw new Error('Ingen tilgang til denne kalenderen (sjekk tilgangen i Microsoft)');
      throw new Error(`Microsoft svarte ${r.status}: ${(j.error && j.error.message) || ''}`.slice(0, 300));
    }
    out.push(...(j.value || []));
    url = j['@odata.nextLink'] || '';
  }
  return out;
}

// ---------- tolking ----------
const utc = (s: string) => (s ? (/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : s.replace(/\.\d+$/, '') + 'Z') : null);
const norm = (s: string) => (s || '').toLowerCase();

/** Kontors gjetning på hva avtalen er. Kan overstyres i Kontor. */
function guessKind(e: GEvent, others: number) {
  const t = norm(e.subject || '') + ' ' + norm(e.bodyPreview || '').slice(0, 120);
  if (e.sensitivity === 'private' || e.sensitivity === 'confidential') return 'privat';
  if (/bursdag|fødselsdag|birthday|\bjubilant/.test(t)) return 'bursdag';
  if (/omvisning|omvising/.test(t)) return 'omvisning';
  if (/prøvedag|prøve-dag|prøvetime|hospiter/.test(t)) return 'provedag';
  if (others === 0) return 'beskjed';                       // ingen andre invitert: en beskjed, ikke et møte
  if (e.isOnlineMeeting || e.onlineMeeting?.joinUrl) return 'teams';
  return 'mote';
}

type Row = Record<string, unknown> & { uid: string; refs: Record<string, string>; attendees: { name: string; email: string }[] };

function toRow(houseId: string, mailbox: string, e: GEvent): Row {
  const priv = e.sensitivity === 'private' || e.sensitivity === 'confidential';
  const orgEmail = norm(e.organizer?.emailAddress?.address || '');
  const att = (e.attendees || []).filter((a) => a.type !== 'resource')
    .map((a) => ({ name: a.emailAddress?.name || '', email: norm(a.emailAddress?.address || '') }))
    .filter((a) => a.email && a.email !== orgEmail);
  return {
    house_id: houseId, origin: 'outlook', uid: e.iCalUId || `${mailbox}:${e.id}`, refs: { [mailbox]: e.id },
    title: priv ? 'Opptatt' : (e.subject || '(uten tittel)').slice(0, 300),
    body: priv ? '' : (e.bodyPreview || '').slice(0, 1000),
    location: priv ? '' : (e.location?.displayName || '').slice(0, 200),
    starts_at: utc(e.start?.dateTime), ends_at: utc(e.end?.dateTime), all_day: !!e.isAllDay,
    organizer: priv ? '' : (e.organizer?.emailAddress?.name || ''), organizer_email: priv ? '' : orgEmail,
    attendees: priv ? [] : att,
    online_url: priv ? '' : (e.onlineMeeting?.joinUrl || e.onlineMeetingUrl || ''),
    private: priv, cancelled: !!e.isCancelled, removed: false,
    auto_kind: guessKind(e, att.length),
  };
}

// ---------- synk ----------
async function syncHouse(houseId: string, only?: string) {
  const src = await admin.from('cal_sources').select('*').eq('house_id', houseId).eq('active', true);
  if (src.error) throw src.error;
  const allMb = new Set((src.data || []).map((s) => s.mailbox));
  const sources = (src.data || []).filter((s) => !only || s.mailbox === only);
  if (!sources.length) return { sources: 0, events: 0, note: 'Ingen kalendere er valgt ennå' };

  const from = new Date(Date.now() - PAST_DAYS * 864e5), to = new Date(Date.now() + FUTURE_DAYS * 864e5);
  const got = new Map<string, Row>();
  const ok: string[] = [], failed: Record<string, string> = {};
  for (const s of sources) {
    try {
      const evs = await fetchCalendar(s.mailbox, from, to);
      for (const e of evs) {
        if (!e.start?.dateTime) continue;
        const r = toRow(houseId, s.mailbox, e);
        const have = got.get(r.uid);
        if (!have) { got.set(r.uid, r); continue; }
        // samme avtale i flere kalendere: slå sammen
        have.refs = { ...have.refs, ...r.refs };
        const seen = new Set(have.attendees.map((a) => a.email));
        for (const a of r.attendees) if (!seen.has(a.email)) have.attendees.push(a);
        if (have.private && !r.private) Object.assign(have, { ...r, refs: have.refs, attendees: have.attendees });
      }
      ok.push(s.mailbox);
      await admin.from('cal_sources').update({ last_sync: new Date().toISOString(), last_count: evs.length, last_error: null }).eq('id', s.id);
    } catch (e) {
      failed[s.mailbox] = (e as Error).message;
      await admin.from('cal_sources').update({ last_sync: new Date().toISOString(), last_error: (e as Error).message }).eq('id', s.id);
    }
  }

  // Det som lå i kalenderne før: behold koblinger til kalendere som feilet nå, fjern resten som ikke finnes lenger
  const old = await admin.from('cal_events').select('id, uid, refs, removed').eq('house_id', houseId).eq('origin', 'outlook')
    .gte('starts_at', from.toISOString()).lte('starts_at', to.toISOString());
  if (old.error) throw old.error;
  const okSet = new Set(ok);
  const gone: { id: string; refs: Record<string, string> }[] = [];
  for (const o of old.data || []) {
    const keep = Object.fromEntries(Object.entries((o.refs || {}) as Record<string, string>).filter(([mb]) => !okSet.has(mb) && allMb.has(mb))) as Record<string, string>;
    const g = got.get(o.uid);
    if (g) g.refs = { ...keep, ...g.refs };
    else if (!o.removed) {
      // ikke funnet i noen av kalenderne som ble hentet nå
      const stillOther = keep;
      gone.push({ id: o.id, refs: stillOther });
    }
  }
  const rows = [...got.values()];
  for (let i = 0; i < rows.length; i += 200) {
    const up = await admin.from('cal_events').upsert(rows.slice(i, i + 200), { onConflict: 'house_id,uid' });
    if (up.error) throw up.error;
  }
  for (const g of gone) {
    await admin.from('cal_events').update(Object.keys(g.refs).length ? { refs: g.refs } : { refs: {}, removed: true }).eq('id', g.id);
  }
  return { sources: sources.length, ok: ok.length, failed, events: rows.length, removed: gone.filter((g) => !Object.keys(g.refs).length).length };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action === 'test' ? 'test' : 'sync';

    // Fast tidsplan
    const cron = req.headers.get('x-cron-token');
    if (cron) {
      const ok = await admin.rpc('kalender_cron_ok', { t: cron });
      if (ok.error || ok.data !== true) return json({ error: 'Ugyldig nøkkel' }, 401);
      if (!TENANT || !CLIENT || !SECRET) return json({ skipped: 'Microsoft er ikke koblet til' });
      const hs = await admin.from('cal_sources').select('house_id').eq('active', true);
      const results: Record<string, unknown> = {};
      for (const h of [...new Set((hs.data || []).map((x: { house_id: string }) => x.house_id))] as string[]) {
        try { results[h] = await syncHouse(h); } catch (e) { results[h] = { error: (e as Error).message }; }
      }
      return json({ ok: true, results });
    }

    // Fra Kontor: må være admin i huset
    const auth = req.headers.get('Authorization') || '';
    const houseId = String(body.house_id || '');
    if (!auth || !houseId) return json({ error: 'Ikke logget inn' }, 401);
    const user = createClient(SB_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const isAdm = await user.rpc('is_house_admin', { h: houseId });
    if (isAdm.error || isAdm.data !== true) return json({ error: 'Bare admin kan hente kalendere' }, 403);

    if (action === 'test') {
      const mb = String(body.mailbox || '').toLowerCase();
      if (!mb) { await msToken(); return json({ ok: true, note: 'Koblingen til Microsoft virker' }); }
      const evs = await fetchCalendar(mb, new Date(), new Date(Date.now() + 14 * 864e5));
      return json({ ok: true, note: `Fant ${evs.length} avtaler de neste 14 dagene` });
    }
    return json(await syncHouse(houseId, body.mailbox ? String(body.mailbox).toLowerCase() : undefined));
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message || 'Noe gikk galt' }, 500);
  }
});
