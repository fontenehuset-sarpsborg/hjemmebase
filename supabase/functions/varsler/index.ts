// Kontor – varsler på e-post (Supabase Edge Function «varsler»).
//
// kind: 'report' – påminnelse om månedsrapporten til dem som hører til avdelinger som ikke er ferdige
// kind: 'tasks'  – «Husk disse oppgavene du står på»: frist gått ut eller innen 14 dager
//
// Kalles på to måter:
//   * fra Kontor (knappen «Send varsel»), med innlogget admin – body { kind, house_id, ym?, dryRun? }
//   * fra den faste tidsplanen (pg_cron) med x-cron-token – body { kind, auto: true }
//
// Hemmeligheter (Edge Functions › Secrets): RESEND_API_KEY, MAIL_FROM, valgfritt APP_URL.
// SUPABASE_URL, SUPABASE_ANON_KEY og SUPABASE_SERVICE_ROLE_KEY legges inn av Supabase selv.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const RESEND = Deno.env.get('RESEND_API_KEY') || '';
const FROM = Deno.env.get('MAIL_FROM') || '';
const APP = (Deno.env.get('APP_URL') || 'https://kontor.fontenehusetsarpsborg.no').replace(/\/$/, '');
const admin = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Dato i norsk tid (YYYY-MM-DD) */
function osloDate(d = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
const addDays = (ymd: string, n: number) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ymLabel = (ym: string) => `${MND[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
const fmtDue = (d: string) => `${+d.slice(8)}. ${MND[+d.slice(5, 7) - 1].slice(0, 3)}`;
const firstName = (m: Member) => (m.display_name || '').trim().split(/\s+/)[0] || '';

type Member = { user_id: string; email: string; display_name: string | null; role: string; department_ids: string[] };

// ---------- e-post ----------
function layout(houseName: string, title: string, body: string, btn: { url: string; label: string }) {
  return `<!doctype html><html><body style="margin:0;background:#f6f3ef;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1d1d1b">
  <div style="max-width:560px;margin:0 auto;padding:28px 16px">
    <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#e8702a;font-weight:700;margin-bottom:8px">${esc(houseName)} · Kontor</div>
    <div style="background:#fff;border-radius:16px;padding:24px 22px">
      <h1 style="font-size:21px;margin:0 0 12px">${esc(title)}</h1>
      ${body}
      <p style="margin:22px 0 4px"><a href="${btn.url}" style="background:#e8702a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;display:inline-block">${esc(btn.label)}</a></p>
    </div>
    <p style="font-size:12px;color:#8b857d;margin:14px 4px">Du får denne e-posten fordi du er koblet til Kontor for ${esc(houseName)}.</p>
  </div></body></html>`;
}
async function send(to: string, subject: string, html: string) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], subject, html }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

// ---------- data ----------
async function houseData(houseId: string) {
  const [h, deps, mem] = await Promise.all([
    admin.from('houses').select('id, name').eq('id', houseId).single(),
    admin.from('departments').select('id, name').eq('house_id', houseId).eq('archived', false).order('sort'),
    admin.from('memberships').select('user_id, email, display_name, role, department_ids').eq('house_id', houseId),
  ]);
  if (h.error) throw h.error;
  return { house: h.data, deps: deps.data || [], members: (mem.data || []) as Member[] };
}
async function noticeSettings(houseId: string) {
  const r = await admin.from('meet_settings').select('data').eq('house_id', houseId).maybeSingle();
  return (r.data && r.data.data && r.data.data.notices) || {};
}

// ---------- månedsrapport ----------
async function reportNotice(houseId: string, ym: string) {
  const { house, deps, members } = await houseData(houseId);
  const [secs, nums] = await Promise.all([
    admin.from('report_sections').select('department_id, done').eq('house_id', houseId).eq('month', ym),
    admin.from('report_numbers').select('data').eq('house_id', houseId).eq('month', ym).maybeSingle(),
  ]);
  const done = new Set((secs.data || []).filter((s) => s.done).map((s) => s.department_id));
  const statDone = !!(nums.data && nums.data.data && nums.data.data.done);
  const open = deps.filter((d) => !done.has(d.id));
  const out: { to: string; name: string; items: string[]; html: string; subject: string }[] = [];
  for (const m of members) {
    const mine = open.filter((d) => (m.department_ids || []).includes(d.id));
    const items = mine.map((d) => d.name);
    if (!statDone && m.role === 'admin') items.push('Statistikk');
    if (!items.length) continue;
    const links = mine.map((d) => `<li style="margin:4px 0"><a href="${APP}/#/rapport/avd/${d.id}" style="color:#b4531a;font-weight:600">${esc(d.name)}</a></li>`).join('')
      + (!statDone && m.role === 'admin' ? `<li style="margin:4px 0"><a href="${APP}/#/rapport/statistikk" style="color:#b4531a;font-weight:600">Statistikk</a></li>` : '');
    const body = `<p style="margin:0 0 10px">Hei${firstName(m) ? ' ' + esc(firstName(m)) : ''}!</p>
      <p style="margin:0 0 10px">Det er tid for å skrive månedsrapporten for <b>${esc(ymLabel(ym))}</b>. Dette er ikke merket ferdig ennå:</p>
      <ul style="padding-left:20px;margin:0">${links}</ul>`;
    out.push({ to: m.email, name: m.display_name || m.email, items, subject: `Påminnelse: månedsrapporten for ${ymLabel(ym)}`,
      html: layout(house.name, `Månedsrapporten for ${ymLabel(ym)}`, body, { url: `${APP}/#/rapport`, label: 'Åpne månedsrapporten' }) });
  }
  const noOne = open.filter((d) => !members.some((m) => (m.department_ids || []).includes(d.id))).map((d) => d.name);
  return { house, list: out, note: noOne.length ? `Ingen er koblet til: ${noOne.join(', ')}` : '', open: open.map((d) => d.name), statDone };
}

// ---------- oppgaver ----------
async function tasksNotice(houseId: string) {
  const { house, deps, members } = await houseData(houseId);
  const today = osloDate(), limit = addDays(today, 14);
  const r = await admin.from('meet_items').select('data').eq('house_id', houseId).eq('kind', 'task');
  const tasks = (r.data || []).map((x) => x.data).filter((t) => t && !t.done && t.due && t.due <= limit);
  const norm = (s: string) => s.trim().toLowerCase();
  // navn på oppgaven -> brukere (fullt navn, eller fornavn hvis det bare finnes én med det fornavnet), eller avdeling -> alle i avdelingen
  const byFull = new Map<string, Member[]>(), byFirst = new Map<string, Member[]>();
  for (const m of members) {
    if (!m.display_name) continue;
    const f = norm(m.display_name); byFull.set(f, [...(byFull.get(f) || []), m]);
    const fn = norm(firstName(m)); byFirst.set(fn, [...(byFirst.get(fn) || []), m]);
  }
  const who = (name: string): Member[] => {
    const n = norm(name);
    const dep = deps.find((d) => norm(d.name) === n);
    if (dep) return members.filter((m) => (m.department_ids || []).includes(dep.id));
    if (byFull.has(n)) return byFull.get(n)!;
    const f = byFirst.get(n); return f && f.length === 1 ? f : [];
  };
  const per = new Map<string, { m: Member; tasks: any[] }>();
  const unmatched = new Set<string>();
  for (const t of tasks) {
    for (const name of t.who || []) {
      const ms = who(name);
      if (!ms.length) unmatched.add(name);
      for (const m of ms) { const e = per.get(m.user_id) || { m, tasks: [] }; if (!e.tasks.includes(t)) e.tasks.push(t); per.set(m.user_id, e); }
    }
  }
  const out = [...per.values()].map(({ m, tasks: ts }) => {
    ts.sort((a, b) => a.due.localeCompare(b.due));
    const rows = ts.map((t) => { const late = t.due < today; return `<tr><td style="padding:7px 0;border-bottom:1px solid #eee"><b>${esc(t.title || 'Oppgave')}</b></td>
      <td style="padding:7px 0 7px 10px;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;color:${late ? '#c62828' : '#555'};font-weight:${late ? 700 : 400}">${late ? 'Frist gått ut ' : 'Frist '}${fmtDue(t.due)}</td></tr>`; }).join('');
    const body = `<p style="margin:0 0 10px">Hei${firstName(m) ? ' ' + esc(firstName(m)) : ''}!</p>
      <p style="margin:0 0 12px">Her er oppgavene du står på som har gått over fristen, eller har frist de neste 14 dagene:</p>
      <table style="width:100%;border-collapse:collapse;font-size:15px">${rows}</table>`;
    return { to: m.email, name: m.display_name || m.email, items: ts.map((t) => t.title), subject: 'Husk disse oppgavene du står på',
      html: layout(house.name, 'Husk disse oppgavene du står på', body, { url: `${APP}/#/oppgaver`, label: 'Gå til oppgavene' }) };
  });
  return { house, list: out, note: unmatched.size ? `Fant ingen bruker for: ${[...unmatched].join(', ')}` : '', count: tasks.length };
}

// ---------- utsending ----------
async function run(houseId: string, kind: string, opts: { ym?: string; dryRun?: boolean; auto?: boolean; by?: string }) {
  const res = kind === 'report' ? await reportNotice(houseId, opts.ym!) : await tasksNotice(houseId);
  const preview = res.list.map((x) => ({ name: x.name, email: x.to, items: x.items }));
  if (opts.dryRun) return { preview, note: res.note };
  if (!RESEND || !FROM) throw new Error('RESEND_API_KEY eller MAIL_FROM mangler under Edge Functions › Secrets');
  const failed: string[] = [];
  for (const x of res.list) {
    try { await send(x.to, x.subject, x.html); } catch (e) { console.error('varsel feilet:', String((e as Error).message || '').replace(/[^\s@]+@[^\s@]+/g, '<adresse>').slice(0, 120)); failed.push(x.to); }
    await new Promise((r) => setTimeout(r, 600)); // Resend tillater et par e-poster i sekundet
  }
  await admin.from('notice_log').insert({ house_id: houseId, kind, auto: !!opts.auto, sent_by: opts.by || (opts.auto ? 'Automatisk' : ''),
    recipients: res.list.length - failed.length, detail: { ym: opts.ym || null, failed: failed.length, unmatched: res.note ? true : false } });  // bare tall i loggen, aldri navn eller adresser (personverntesten L6)
  return { sent: res.list.length - failed.length, failed, preview, note: res.note };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const kind = body.kind === 'tasks' ? 'tasks' : body.kind === 'report' ? 'report' : '';
    if (!kind) return json({ error: 'Ukjent varsel' }, 400);

    // Fast tidsplan
    const token = req.headers.get('x-cron-token');
    if (token) {
      const ok = await admin.rpc('varsler_cron_ok', { t: token });
      if (ok.error || ok.data !== true) return json({ error: 'Ugyldig nøkkel' }, 401);
      const today = osloDate();
      if (kind === 'report' && addDays(today, 7).slice(0, 7) === today.slice(0, 7)) return json({ skipped: 'Ikke siste torsdag i måneden' });
      const houses = await admin.from('houses').select('id');
      const results: Record<string, unknown> = {};
      for (const h of houses.data || []) {
        const st = await noticeSettings(h.id);
        if ((kind === 'report' ? st.reportAuto : st.tasksAuto) !== true) continue;
        const recent = await admin.from('notice_log').select('id').eq('house_id', h.id).eq('kind', kind).eq('auto', true).gte('sent_at', new Date(Date.now() - 20 * 3600e3).toISOString());
        if ((recent.data || []).length) continue;
        results[h.id] = await run(h.id, kind, { ym: today.slice(0, 7), auto: true });
      }
      return json({ ok: true, results });
    }

    // Fra Kontor: må være admin i huset
    const auth = req.headers.get('Authorization') || '';
    const houseId = String(body.house_id || '');
    if (!auth || !houseId) return json({ error: 'Ikke logget inn' }, 401);
    const user = createClient(SB_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const isAdm = await user.rpc('is_house_admin', { h: houseId });
    if (isAdm.error || isAdm.data !== true) return json({ error: 'Bare admin kan sende varsler' }, 403);
    const me = await user.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    const by = me.data.user ? (await admin.from('memberships').select('display_name, email').eq('user_id', me.data.user.id).maybeSingle()).data : null;
    if (!body.dryRun) {
      const recent = await admin.from('notice_log').select('id').eq('house_id', houseId).eq('kind', kind).gte('sent_at', new Date(Date.now() - 5 * 60e3).toISOString());
      if ((recent.data || []).length) return json({ error: 'Et varsel ble nettopp sendt. Vent noen minutter før du sender igjen.' }, 429);
    }
    const ym = /^\d{4}-\d{2}$/.test(body.ym || '') ? body.ym : osloDate().slice(0, 7);
    return json(await run(houseId, kind, { ym, dryRun: !!body.dryRun, by: by ? (by.display_name || by.email) : '' }));
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message || 'Noe gikk galt' }, 500);
  }
});
