// Kontor – Kalender (Supabase Edge Function «Kalender»). Tillegg som kan fjernes helt, se KALENDER.md.
//
// Henter avtaler fra de Outlook-kalenderne admin har valgt (Microsoft Graph, bare lesing),
// og lagrer dem i cal_events. Samme avtale i flere kalendere har samme iCalUId og blir én rad.
//
// Kalles på to måter:
//   * fra Kontor av admin – body { action: 'sync' | 'test' | 'testwrite', house_id, mailbox? }
//   * fra Kontor av alle i huset – body { action: 'push' | 'unpush', house_id, event_id }
//     (legger en Kontor-avtale inn i / tar den ut av husets faste Outlook-kalender)
//   * fra den faste tidsplanen (pg_cron, hvert 15. minutt) med x-cron-token – body { action: 'sync', auto: true }
//
//   * fra Microsoft (live): POST ?hook=1 når en kalender endres (Graph change notifications)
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
const HOOK = `${SB_URL}/functions/v1/Kalender?hook=1`;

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
  sensitivity?: string; isCancelled?: boolean; showAs?: string; seriesMasterId?: string | null;
};
const SELECT = 'id,iCalUId,subject,bodyPreview,start,end,isAllDay,location,organizer,attendees,isOnlineMeeting,onlineMeeting,onlineMeetingUrl,sensitivity,isCancelled,showAs,seriesMasterId';

// GRUPPEKALENDER: en adresse som ikke er en bruker (f.eks. fhs@, en Microsoft 365-gruppe) slås opp som gruppe.
// Krever at appen har Group.Read.All (for å finne gruppen) i tillegg til Calendars.Read (se KALENDER.md).
const groupIds = new Map<string, string | null>();
async function groupIdOf(mailbox: string): Promise<string | null> {
  if (groupIds.has(mailbox)) return groupIds.get(mailbox)!;
  const f = encodeURIComponent(`mail eq '${mailbox.replace(/'/g, "''")}' or proxyAddresses/any(x:x eq 'smtp:${mailbox.replace(/'/g, "''")}')`);
  const g = await graph('GET', `/groups?$filter=${f}&$select=id,groupTypes&$count=true`, undefined, { ConsistencyLevel: 'eventual' });
  if (!g.ok) {
    if (g.status === 403) throw new Error('Fant ingen bruker med denne adressen. Er det en gruppe, trenger appen tillatelsen Group.Read.All i Microsoft (se KALENDER.md, «Gruppekalender»)');
    throw new Error(`Microsoft svarte ${g.status} da gruppen ble slått opp: ${g.j.error?.message || ''}`.slice(0, 300));
  }
  const grp = (g.j.value || [])[0];
  const id = grp && (grp.groupTypes || []).includes('Unified') ? grp.id : null;
  if (grp && !id) throw new Error('Adressen er en distribusjonsliste uten egen kalender. Avtaler sendt dit havner i kalenderne til medlemmene – legg inn dem i stedet');
  groupIds.set(mailbox, id);
  return id;
}
/** «users/x» for en postkasse, «groups/<id>» for en Microsoft 365-gruppe */
async function resourceOf(mailbox: string): Promise<string> {
  if (groupIds.get(mailbox)) return `groups/${groupIds.get(mailbox)}`;
  return `users/${encodeURIComponent(mailbox)}`;
}

async function fetchCalendar(mailbox: string, from: Date, to: Date, retried = false): Promise<GEvent[]> {
  const t = await msToken();
  let url = `https://graph.microsoft.com/v1.0/${await resourceOf(mailbox)}/calendarView?startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}&$select=${SELECT}&$top=200`;
  const out: GEvent[] = [];
  for (let i = 0; url && i < 30; i++) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${t}`, Prefer: 'outlook.timezone="UTC", outlook.body-content-type="text"' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const code = j.error && j.error.code;
      if (r.status === 404 || code === 'ErrorItemNotFound' || code === 'ResourceNotFound') {
        if (!retried && !groupIds.get(mailbox) && await groupIdOf(mailbox)) return fetchCalendar(mailbox, from, to, true);   // GRUPPEKALENDER
        throw new Error('Fant ikke postkassen');
      }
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
  // «Besøksdag» er det nye navnet, men «prøvedag» brukes fortsatt – begge kjennes igjen
  if (/(^|\s)(2\.?|andre)\s*(prøve|besøks)-?dag/.test(t)) return 'provedag2';
  if (/(^|\s)(1\.?|første)\s*(prøve|besøks)-?dag/.test(t)) return 'provedag1';
  if (/prøvedag|prøve-dag|prøvetime|besøksdag|hospiter/.test(t)) return 'provedag';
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
  // Avtaler som er lagt inn fra Kontor finnes allerede som Kontor-rader: hopp over dem så de ikke blir kopier
  const mine = await admin.from('cal_events').select('outlook_id, outlook_uid').eq('house_id', houseId).eq('origin', 'kontor');
  const myUids = new Set((mine.data || []).map((r: { outlook_uid: string | null }) => r.outlook_uid).filter(Boolean));
  const myIds = new Set((mine.data || []).map((r: { outlook_id: string | null }) => r.outlook_id).filter(Boolean));
  const got = new Map<string, Row>();
  const ok: string[] = [], failed: Record<string, string> = {};
  for (const s of sources) {
    try {
      const evs = await fetchCalendar(s.mailbox, from, to);
      for (const e of evs) {
        if (!e.start?.dateTime) continue;
        if (myUids.has(e.iCalUId) || (e.seriesMasterId && myIds.has(e.seriesMasterId)) || myIds.has(e.id)) continue;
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

// ---------- skrive til den faste kalenderen ----------
async function graph(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
  const t = await msToken();
  const r = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', ...extra }, body: body ? JSON.stringify(body) : undefined,
  });
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}
const writeErr = (g: { status: number; j: { error?: { code?: string; message?: string } } }) =>
  g.status === 403 || g.j.error?.code === 'ErrorAccessDenied'
    ? 'Kontor har ikke lov til å skrive i denne kalenderen ennå (se KALENDER.md, «Legge inn fra Kontor»)'
    : `Microsoft svarte ${g.status}: ${g.j.error?.message || ''}`.slice(0, 300);

const OSLO = 'Europe/Oslo';
const osloDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: OSLO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const osloWeekday = (d: Date) => new Intl.DateTimeFormat('en-US', { timeZone: OSLO, weekday: 'long' }).format(d).toLowerCase();

type KRow = { id: string; house_id: string; origin: string; title: string; body: string; location: string; starts_at: string; ends_at: string | null;
  all_day: boolean; repeat: string; kind: string | null; auto_kind: string; created_by: string; invite: { name?: string; email: string }[];
  outlook_mailbox: string | null; outlook_id: string | null };

function toGraph(r: KRow) {
  const s = new Date(r.starts_at), e = r.ends_at ? new Date(r.ends_at) : new Date(s.getTime() + (r.all_day ? 864e5 : 3600e3));
  const when = r.all_day
    ? { start: { dateTime: `${r.starts_at.slice(0, 10)}T00:00:00`, timeZone: 'W. Europe Standard Time' }, end: { dateTime: `${(r.ends_at || new Date(s.getTime() + 864e5).toISOString()).slice(0, 10)}T00:00:00`, timeZone: 'W. Europe Standard Time' } }
    : { start: { dateTime: s.toISOString().slice(0, 19), timeZone: 'UTC' }, end: { dateTime: e.toISOString().slice(0, 19), timeZone: 'UTC' } };
  const day0 = r.all_day ? r.starts_at.slice(0, 10) : osloDate(s);
  const recurrence = r.repeat === 'yearly'
    ? { pattern: { type: 'absoluteYearly', interval: 1, month: +day0.slice(5, 7), dayOfMonth: +day0.slice(8, 10) }, range: { type: 'noEnd', startDate: day0 } }
    : r.repeat === 'weekly'
      ? { pattern: { type: 'weekly', interval: 1, daysOfWeek: [r.all_day ? new Date(day0 + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase() : osloWeekday(s)] }, range: { type: 'noEnd', startDate: day0 } }
      : null;
  const foot = `\n\n– Lagt inn fra Kontor${r.created_by ? ' av ' + r.created_by : ''}`;
  return {
    subject: r.title, body: { contentType: 'text', content: (r.body || '') + foot },
    ...when, isAllDay: r.all_day, showAs: r.all_day ? 'free' : 'busy', isReminderOn: !r.all_day,
    location: { displayName: r.location || '' }, recurrence,
    attendees: (r.invite || []).filter((a) => a.email).map((a) => ({ emailAddress: { address: a.email, name: a.name || a.email }, type: 'required' })),
  };
}

async function targetOf(houseId: string) {
  const t = await admin.from('cal_sources').select('mailbox').eq('house_id', houseId).eq('is_target', true).eq('active', true).maybeSingle();
  return (t.data && t.data.mailbox) || '';
}

async function push(houseId: string, eventId: string) {
  const q = await admin.from('cal_events').select('*').eq('id', eventId).eq('house_id', houseId).maybeSingle();
  const r = q.data as KRow | null;
  if (!r || r.origin !== 'kontor') throw new Error('Fant ikke avtalen');
  const mb = r.outlook_mailbox || await targetOf(houseId);
  if (!mb) throw new Error('Ingen fast Outlook-kalender er valgt under Kalender › Oppsett');
  const body = toGraph(r);
  let g = r.outlook_id ? await graph('PATCH', `/users/${encodeURIComponent(mb)}/events/${encodeURIComponent(r.outlook_id)}`, body) : null;
  if (!g || g.status === 404) g = await graph('POST', `/users/${encodeURIComponent(mb)}/events`, body);   // ny, eller slettet i Outlook
  if (!g.ok) {
    const msg = writeErr(g);
    await admin.from('cal_events').update({ outlook_state: 'error', outlook_error: msg }).eq('id', r.id);
    throw new Error(msg);
  }
  await admin.from('cal_events').update({ outlook_mailbox: mb, outlook_id: g.j.id, outlook_uid: g.j.iCalUId, outlook_state: 'ok', outlook_error: null }).eq('id', r.id);
  return { ok: true, mailbox: mb };
}

async function unpush(houseId: string, eventId: string) {
  const q = await admin.from('cal_events').select('*').eq('id', eventId).eq('house_id', houseId).maybeSingle();
  const r = q.data as KRow | null;
  if (!r || !r.outlook_id || !r.outlook_mailbox) return { ok: true, note: 'Lå ikke i Outlook' };
  const base = `/users/${encodeURIComponent(r.outlook_mailbox)}/events/${encodeURIComponent(r.outlook_id)}`;
  // Med inviterte: avlys (de får beskjed). Uten: bare slett.
  let g = (r.invite || []).length ? await graph('POST', `${base}/cancel`, { comment: 'Avlyst i Kontor' }) : await graph('DELETE', base);
  if (!g.ok && g.status !== 404 && (r.invite || []).length) g = await graph('DELETE', base);
  if (!g.ok && g.status !== 404) throw new Error(writeErr(g));
  await admin.from('cal_events').update({ outlook_mailbox: null, outlook_id: null, outlook_uid: null, outlook_state: '', outlook_error: null }).eq('id', r.id);
  return { ok: true };
}

async function testWrite(houseId: string) {
  const mb = await targetOf(houseId);
  if (!mb) throw new Error('Velg først hvilken kalender som er den faste');
  const now = new Date(Date.now() + 365 * 864e5);
  const g = await graph('POST', `/users/${encodeURIComponent(mb)}/events`, {
    subject: 'Kontor tester tilgang (slettes straks)', start: { dateTime: now.toISOString().slice(0, 19), timeZone: 'UTC' },
    end: { dateTime: new Date(now.getTime() + 15 * 60e3).toISOString().slice(0, 19), timeZone: 'UTC' }, isReminderOn: false, showAs: 'free',
  });
  if (!g.ok) throw new Error(writeErr(g));
  await graph('DELETE', `/users/${encodeURIComponent(mb)}/events/${encodeURIComponent(g.j.id)}`);
  return { ok: true, note: `Kontor kan skrive i ${mb}` };
}

// ---------- live: abonnement på endringer i kalenderne ----------
/** Sørger for at hver aktiv kalender har et gyldig abonnement hos Microsoft (fornyes når det er under 1 døgn igjen) */
async function ensureSubs(houseId?: string) {
  let q = admin.from('cal_sources').select('*').eq('active', true);
  if (houseId) q = q.eq('house_id', houseId);
  const { data, error } = await q;
  if (error) return; // 015 er ikke kjørt ennå
  for (const s of data || []) {
    if (s.sub_id && s.sub_expires && Date.parse(s.sub_expires) - Date.now() > 24 * 3600e3) continue;
    const exp = new Date(Date.now() + 4 * 864e5).toISOString();
    let g = s.sub_id ? await graph('PATCH', `/subscriptions/${encodeURIComponent(s.sub_id)}`, { expirationDateTime: exp }) : null;
    let patch: Record<string, unknown> = {};
    if (!g || !g.ok) {
      const state = crypto.randomUUID();
      g = await graph('POST', '/subscriptions', { changeType: 'created,updated,deleted', notificationUrl: HOOK, resource: `${(await resourceOf(s.mailbox)).replace(/%40/g, '@')}/events`, expirationDateTime: exp, clientState: state });
      if (g.ok) patch = { sub_id: g.j.id, sub_state: state };
    }
    patch = g.ok ? { ...patch, sub_expires: g.j.expirationDateTime, sub_error: null } : { sub_error: `Live virker ikke: ${(g.j.error && g.j.error.message) || g.status}`.slice(0, 300) };
    await admin.from('cal_sources').update(patch).eq('id', s.id);
  }
}
type Note = { subscriptionId?: string; clientState?: string };
/** Microsoft sier fra om endringer: hent bare de kalenderne det gjelder */
async function onNotify(list: Note[]) {
  const ids = [...new Set(list.map((n) => n.subscriptionId).filter(Boolean))] as string[];
  for (const id of ids) {
    const { data: s } = await admin.from('cal_sources').select('*').eq('sub_id', id).eq('active', true).maybeSingle();
    if (!s || !list.some((n) => n.subscriptionId === id && n.clientState === s.sub_state)) continue; // ukjent eller falsk
    try { await syncHouse(s.house_id, s.mailbox); } catch (e) { console.error('live', e); }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  // Microsoft sjekker adressen når et abonnement lages: svar med samme kode
  const url = new URL(req.url);
  const vt = url.searchParams.get('validationToken');
  if (vt) return new Response(vt, { status: 200, headers: { 'Content-Type': 'text/plain' } });
  if (url.searchParams.get('hook') === '1') {
    const b = await req.json().catch(() => ({}));
    const work = onNotify(Array.isArray(b.value) ? b.value : []);
    // Microsoft vil ha svar innen 3 sekunder: svar først, jobb etterpå
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime;
    if (rt && rt.waitUntil) { rt.waitUntil(work); return new Response(null, { status: 202 }); }
    await work; return new Response(null, { status: 202 });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const action = ['test', 'testwrite', 'push', 'unpush'].includes(body.action) ? body.action : 'sync';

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
      await ensureSubs().catch((e) => console.error('abonnement', e));
      return json({ ok: true, results });
    }

    // Fra Kontor: må være admin i huset
    const auth = req.headers.get('Authorization') || '';
    const houseId = String(body.house_id || '');
    if (!auth || !houseId) return json({ error: 'Ikke logget inn' }, 401);
    const user = createClient(SB_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    if (action === 'push' || action === 'unpush') {
      const isMem = await user.rpc('is_member', { h: houseId });
      if (isMem.error || isMem.data !== true) return json({ error: 'Ingen tilgang' }, 403);
      const id = String(body.event_id || '');
      return json(action === 'push' ? await push(houseId, id) : await unpush(houseId, id));
    }
    const isAdm = await user.rpc('is_house_admin', { h: houseId });
    if (isAdm.error || isAdm.data !== true) {
      // Alle i huset kan be om en henting når de åpner kalenderen, men høyst hvert 3. minutt
      if (action !== 'sync' || body.mailbox) return json({ error: 'Bare admin kan gjøre dette' }, 403);
      const isMem = await user.rpc('is_member', { h: houseId });
      if (isMem.error || isMem.data !== true) return json({ error: 'Ingen tilgang' }, 403);
      const last = await admin.from('cal_sources').select('last_sync').eq('house_id', houseId).eq('active', true);
      const newest = Math.max(0, ...(last.data || []).map((x: { last_sync: string | null }) => (x.last_sync ? Date.parse(x.last_sync) : 0)));
      if (Date.now() - newest < 3 * 60e3) return json({ skipped: true, events: 0 });
      return json(await syncHouse(houseId));
    }

    if (action === 'testwrite') return json(await testWrite(houseId));
    if (action === 'test') {
      const mb = String(body.mailbox || '').toLowerCase();
      if (!mb) { await msToken(); return json({ ok: true, note: 'Koblingen til Microsoft virker' }); }
      const evs = await fetchCalendar(mb, new Date(), new Date(Date.now() + 14 * 864e5));
      return json({ ok: true, note: `Fant ${evs.length} avtaler de neste 14 dagene` });
    }
    const res = await syncHouse(houseId, body.mailbox ? String(body.mailbox).toLowerCase() : undefined);
    await ensureSubs(houseId).catch((e) => console.error('abonnement', e));
    return json(res);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message || 'Noe gikk galt' }, 500);
  }
});
