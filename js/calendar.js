// Kalender – tillegg som kan fjernes helt uten å røre resten av Kontor (se KALENDER.md).
//
// Viser avtaler fra Outlook (hentet av funksjonen «Kalender»), Kontors egne møter og oppgavefrister,
// og det dere legger inn her: beskjeder, omvisninger, prøvedager og bursdager.
// Kopier av samme avtale slås sammen. Dagsplanen kan vises på en skjerm (tavlevisning) eller skrives ut.
//
// Ruter: #/kalender (uke) · #/kalender/uke/ÅÅÅÅ-MM-DD · #/kalender/dag/ÅÅÅÅ-MM-DD · #/kalender/tavle · #/kalender/oppsett
import * as api from './api.js';
import * as S from './meetstore.js';
import * as people from './people.js';
import { MEETING_TYPES } from './meetconfig.js';
import { $, $$, esc, toast } from './ui.js';
import { mountInvite, ensureInviteCss, meetingsToOutlook, DEFAULT_PLACE } from './invite.js';

const sb = () => api.client();
let ctx = null;
/** Midlertidige medlemmer leser kalenderen gjennom et utdrag uten tekst, deltakere og e-post fra de ansattes Outlook (migrasjon 032) */
export const evTable = (me) => (me && me.role === 'medlem' && !me.superadmin ? 'cal_events_pub' : 'cal_events');
let boardTimer = null;

// ---------- typer (innstillinger) ----------
// Standardtypene. Admin kan endre navn, farge, standardtider og maks per dag, skjule typer og lage nye (Kalender › Oppsett).
// Skjult = tilbys ikke for nye hendelser, men gamle hendelser vises fortsatt med sin farge. Ingenting slettes.
const DEFAULT_TYPES = [
  { key: 'beskjed', name: 'Påminnelse', c: '#9a6a0b', allDay: true, ph: 'F.eks. Kjøkkenet stengt etter lunsj' },
  { key: 'omvisning', name: 'Omvisning', c: '#2f7d4f', times: ['09:30', '13:30'], max: 2, dur: 30, visitor: true, simple: true, ph: 'F.eks. Omvisning – Kari N.' },
  { key: 'provedag1', name: '1. besøksdag', c: '#00796b', times: ['09:00'], max: 2, dur: 360, visitor: true, simple: true, ph: 'F.eks. 1. besøksdag – Kari N.' },
  { key: 'provedag2', name: '2. besøksdag', c: '#00695c', times: ['09:00'], max: 2, dur: 360, visitor: true, simple: true, ph: 'F.eks. 2. besøksdag – Kari N.' },
  { key: 'mote', name: 'Møte', c: '#2c4f9e', dur: 60, ph: 'F.eks. Møte med kommunen' },
  { key: 'bursdag', name: 'Bursdag', c: '#c2185b', allDay: true, repeat: 'yearly', noOutlook: true, ph: 'F.eks. Kari fyller 40', note: 'Bare for ansatte, eller medlemmer som selv har sagt ja til at bursdagen står her.' },
  { key: 'annet', name: 'Annet', c: '#6b655d', dur: 60, ph: 'Tittel' },
  // systemtyper: kommer fra Outlook eller andre deler av Kontor, tilbys ikke for nye
  { key: 'teams', name: 'Teams-møte', c: '#5b5fc7', system: true },
  { key: 'provedag', name: 'Besøksdag', c: '#00796b', system: true, visitor: true },
  { key: 'privat', name: 'Opptatt', c: '#6f6a63', system: true },
  { key: 'kontormote', name: 'Møte i Kontor', c: '#EE7134', system: true },
  { key: 'frist', name: 'Oppgavefrist', c: '#b3261e', system: true },
  { key: 'tavle', name: 'Satt på tavla', c: '#b45309', system: true },  // TAVLE
  { key: 'arrangement', name: 'Arrangement', c: '#7b3fa0', system: true },  // ARRANGEMENTER (tillegg)
];
/** Alle typer: standard + admins endringer + egne typer */
export function types() {
  let ov = {};
  try { ov = (S.settings().calendar && S.settings().calendar.types) || {}; } catch { /* ikke lastet */ }
  const out = DEFAULT_TYPES.map((t) => ({ ...t, ...(ov[t.key] || {}) }));
  for (const [key, v] of Object.entries(ov)) if (v && v.custom && !out.some((t) => t.key === key)) out.push({ key, dur: 60, ph: 'Tittel', ...v });
  return out;
}
const T = (k) => types().find((t) => t.key === k) || { key: k, name: k, c: '#6b655d', dur: 60, ph: 'Tittel' };
const newTypes = () => types().filter((t) => !t.system && !t.hidden);
export const KINDS = new Proxy({}, { get: (_, k) => { const t = T(String(k)); return { name: t.name, c: t.c }; } });

const UKEDAG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];

// ---------- små hjelpere ----------
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = (d) => addDays(d, -((d.getDay() + 6) % 7));
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** første hverdag fra og med i dag (eller i morgen etter kl. 15) */
const nextWorkday = () => { const d = new Date(); if (d.getHours() >= 15) d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0); return d; };
const touch = () => matchMedia('(hover: none)').matches;
const dayLabel = (d) => `${UKEDAG[d.getDay()]} ${d.getDate()}. ${MND[d.getMonth()]}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 864e5 + 1) / 7);
}
const isAdmin = () => ctx && (ctx.me.superadmin || (ctx.me.role === 'admin' && ctx.me.house_id === ctx.house.id));
/** Vises Kalender i menyen? Admin ser den alltid; andre når admin har slått den på. */
export function menuOn(me, house) {
  const adm = me && (me.superadmin || (me.role === 'admin' && house && me.house_id === house.id));
  try { return !!(adm || (S.settings() && S.settings().calendar && S.settings().calendar.on)); } catch { return !!adm; }
}
function ensureCss() {
  if (document.getElementById('cal-css')) return;
  const v = new URL(import.meta.url).searchParams.get('v');
  const l = document.createElement('link'); l.id = 'cal-css'; l.rel = 'stylesheet'; l.href = `css/calendar.css${v ? '?v=' + v : ''}`;
  document.head.appendChild(l);
}
/** Husets faste Outlook-kalender for avtaler lagt inn i Kontor (speilet fra cal_sources.is_target) */
const target = () => { try { return (S.settings().calendar && S.settings().calendar.target) || ''; } catch { return ''; } };
const addMin = (t, n) => { const [h, m] = (t || '10:00').split(':').map(Number); const x = Math.min(h * 60 + m + n, 23 * 60 + 59); return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`; };
/** Liten spørsmålsdialog. Svarer med verdien til knappen, eller '' ved lukking. */
function ask(text, buttons) {
  return new Promise((res) => {
    const m = modal(`<p class="cal-ask">${esc(text)}</p><div class="cal-acts"><span class="spacer"></span>${buttons.map(([l, v], i) => `<button class="btn${i === buttons.length - 1 ? ' primary or' : ''}" data-v="${v}">${esc(l)}</button>`).join('')}</div>`, 'cal-askm');
    let done = false;
    $$('[data-v]', m.el).forEach((b) => b.onclick = () => { done = true; m.close(); res(b.dataset.v); });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) res(''); } });
    obs.observe(document.body, { childList: true });
  });
}
// Visningsvalg per person (lagres i nettleseren). Mobil og PC husker hver sin visning; mobil starter på 3 dager.
const prefKey = () => 'hb_cal_pref_' + ((ctx && ctx.me && (ctx.me.email || ctx.me.id)) || 'x');
const isNarrow = () => window.matchMedia('(max-width: 700px)').matches;
function rawPref() { try { return JSON.parse(localStorage.getItem(prefKey()) || '{}') || {}; } catch { return {}; } }
function pref() {
  const p = rawPref();
  // Oppgavefrister er av som standard (kan slås på under «Vis»). Gjelder også dem som har lagret valg fra før, én gang.
  if (!p.fristV) { p.hide = [...new Set([...(p.hide || []), 'frist'])]; p.fristV = 1; try { localStorage.setItem(prefKey(), JSON.stringify(p)); } catch { /* */ } }
  return { style: 'grid', hide: [], ...p, mode: isNarrow() ? (p.modeMobile || '3') : (p.mode || '5') };
}
function setPref(patch) {
  const p = { ...rawPref(), ...patch };
  if (patch.mode && isNarrow()) { p.modeMobile = patch.mode; p.mode = rawPref().mode; }
  try { localStorage.setItem(prefKey(), JSON.stringify(p)); } catch { /* ingen lagring */ }
}
/** «kari nordmann» → «Kari N.», «per olav hansen-berg» → «Per O. H.-B.» (aldri fullt etternavn) */
export function fmtName(s) {
  const w = (s || '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (!w.length) return '';
  const up = (x) => x.charAt(0).toLocaleUpperCase('nb') + x.slice(1);
  const first = w[0].split('-').map(up).join('-');
  const rest = w.slice(1).map((x) => x.replace(/\./g, '').split('-').filter(Boolean).map((p) => p.charAt(0).toLocaleUpperCase('nb') + '.').join('-'));
  return [first, ...rest].join(' ').slice(0, 40);
}
const normPhone = (s) => { let d = (s || '').replace(/[^\d+]/g, ''); if (d.startsWith('0047')) d = d.slice(4); if (d.startsWith('+47')) d = d.slice(3); return d.slice(0, 15); };
const normTitle = (s) => (s || '').toLowerCase().replace(/^((re|sv|fw|vs|fwd|videresend|teams(-møte)?)\s*:\s*)+/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// ---------- data ----------
async function fetchEvents(from, to) {
  if (!sb()) return { rows: [], missing: true };
  const fromIso = new Date(from.getTime() - 864e5).toISOString(), toIso = to.toISOString();
  const q2 = (t) => Promise.all([
    sb().from(t).select('*').eq('house_id', ctx.house.id).eq('removed', false).gte('starts_at', fromIso).lt('starts_at', toIso).order('starts_at'),
    sb().from(t).select('*').eq('house_id', ctx.house.id).eq('removed', false).neq('repeat', ''),
  ]);
  let [a, b] = await q2(evTable(ctx.me));
  // før migrasjon 032 er kjørt finnes ikke utdraget: les tabellen som før
  if (evTable(ctx.me) === 'cal_events_pub' && /cal_events_pub|does not exist|schema cache/i.test(((a.error || b.error) || {}).message || '')) [a, b] = await q2('cal_events');
  const err = a.error || b.error;
  if (err) { if (/cal_events|does not exist|schema cache/i.test(err.message || '')) return { rows: [], missing: true }; throw err; }
  const seen = new Set(); const rows = [];
  for (const r of [...(a.data || []), ...(b.data || [])]) if (!seen.has(r.id)) { seen.add(r.id); rows.push(r); }
  // besøkskort (navn og telefon) hentes for seg, så telefonnummer bare finnes i Kontor
  const vids = [...new Set(rows.map((r) => r.visitor_id).filter(Boolean))];
  if (vids.length) {
    const v = await sb().from('cal_visitors').select('*').in('id', vids);
    const byId = new Map((v.data || []).map((x) => [x.id, x]));
    rows.forEach((r) => { if (r.visitor_id) r.visitor = byId.get(r.visitor_id) || null; });
  }
  return { rows };
}

/** Én rad fra databasen -> én eller flere forekomster i perioden */
function expand(r, from, to) {
  const allDay = r.all_day;
  // heldagsavtaler lagres som midnatt UTC; vi bruker bare datoen
  const s0 = allDay ? parseDay(r.starts_at.slice(0, 10)) : new Date(r.starts_at);
  let e0 = r.ends_at ? (allDay ? parseDay(r.ends_at.slice(0, 10)) : new Date(r.ends_at)) : (allDay ? addDays(s0, 1) : new Date(s0.getTime() + 3600e3));
  if (allDay && e0 <= s0) e0 = addDays(s0, 1);
  const len = e0 - s0;
  const occ = [];
  if (!r.repeat) occ.push(s0);
  else if (r.repeat === 'yearly') {
    for (let y = from.getFullYear(); y <= to.getFullYear(); y++) {
      if (y >= s0.getFullYear()) occ.push(new Date(y, s0.getMonth(), s0.getDate(), s0.getHours(), s0.getMinutes()));
    }
  } else if (r.repeat === 'weekly') {
    let d = new Date(s0);
    if (d < from) { const w = Math.floor((from - d) / (7 * 864e5)); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + w * 7, d.getHours(), d.getMinutes()); }
    for (; d < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7, d.getHours(), d.getMinutes())) occ.push(d);
  }
  return occ.filter((d) => d < to && new Date(d.getTime() + len) > from).map((d) => ({
    key: r.id + '@' + d.getTime(), src: r.origin, id: r.id, row: r,
    kind: r.kind || r.auto_kind || 'annet', title: r.title, start: d, end: new Date(d.getTime() + len), allDay,
    body: r.body, location: r.location, url: r.online_url, hidden: r.hidden, cancelled: r.cancelled, copies: [],
    ...(r.meeting_id ? { link: `#/moter/m/${r.meeting_id}/plan`, meetingLinked: true } : {}),
  }));
}

function kontorItems(from, to, linked = new Set()) {
  const out = [];
  const f = ymd(from), t = ymd(to);
  for (const m of S.listMeetings()) {
    if (!m.date || m.date < f || m.date >= t || linked.has(m.id)) continue;
    const ty = MEETING_TYPES[m.type] || {};
    const [h, mi] = (m.time || ty.time || '10:00').split(':').map(Number);
    const st = parseDay(m.date); st.setHours(h || 0, mi || 0);
    const dur = +(m.duration || ty.duration || 60);
    const dep = m.deptId && ctx.deps ? ctx.deps.find((d) => d.id === m.deptId) : null;
    out.push({ key: 'm' + m.id, src: 'mote', id: m.id, kind: 'kontormote', title: m.title || (dep ? `${ty.name || 'Møte'} – ${dep.name}` : ty.name || 'Møte'),
      start: st, end: new Date(st.getTime() + dur * 60e3), allDay: false, link: `#/moter/m/${m.id}${m.status === 'done' ? '' : '/plan'}`, url: m.teamsUrl || '', copies: [], meeting: m });
  }
  // ARRANGEMENTER (tillegg, js/events.js)
  for (const ev of S.listItems('arr')) {
    if (!ev.date || ev.date < f || ev.date >= t) continue;
    const [h, mi] = (ev.time || '').split(':').map(Number), allDay = !ev.time;
    const st = parseDay(ev.date); if (!allDay) st.setHours(h || 0, mi || 0);
    let en = allDay ? addDays(st, 1) : new Date(st.getTime() + 2 * 3600e3);
    if (!allDay && ev.end) { const [eh, em] = ev.end.split(':').map(Number); const e2 = parseDay(ev.date); e2.setHours(eh || 0, em || 0); if (e2 > st) en = e2; }
    out.push({ key: 'a' + ev.id, src: 'arr', id: ev.id, kind: 'arrangement', title: ev.title || 'Arrangement', start: st, end: en, allDay, location: ev.location, body: ev.info, link: `#/arrangementer/a/${ev.id}`, url: ev.link || '', copies: [] });
  }
  for (const tk of S.listTasks()) {
    if (tk.done || !tk.due || tk.due < f || tk.due >= t) continue;
    if (S.inTaskList && !S.inTaskList(tk)) continue;
    const title = (tk.title || '').trim() || (tk.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || '(uten tittel)';
    out.push({ key: 't' + tk.id, src: 'oppgave', id: tk.id, kind: 'frist', title, start: parseDay(tk.due), end: addDays(parseDay(tk.due), 1), allDay: true, link: '#/oppgaver', who: (tk.who || []).join(', '), copies: [] });
  }
  return out;
}

/** Slå sammen kopier: samme tittel og samme tidspunkt (eller samme dag for heldagsting) */
function dedupe(items) {
  const rank = (x) => (x.src === 'mote' || x.src === 'arr' ? 0 : x.src === 'kontor' ? 1 : x.src === 'outlook' ? 2 : 3);
  const groups = new Map();
  for (const it of [...items].sort((a, b) => rank(a) - rank(b))) {
    if (it.src === 'oppgave') { groups.set(it.key, it); continue; }
    const k = normTitle(it.title) + '|' + (it.allDay ? ymd(it.start) : it.start.getTime());
    const g = groups.get(k);
    if (!g || it.kind === 'privat') { groups.set(g ? it.key : k, it); continue; }
    g.copies.push(it);
    if (!g.url && it.url) g.url = it.url;
  }
  return [...groups.values()];
}

/** For dashbordets kalender-widget: avtalene mellom to datoer (uten å åpne kalendersiden) */
export async function itemsBetween(c, from, to) {
  if (!ctx || !ctx.house || ctx.house.id !== c.house.id) ctx = { ...c };
  if (!ctx.deps) ctx.deps = await api.listDepartments(c.house.id).catch(() => []);
  const { items } = await itemsFor(from, to);
  return items;
}
async function itemsFor(from, to, { hidden = false } = {}) {
  const { rows, missing } = await fetchEvents(from, to);
  const linked = new Set(rows.map((r) => r.meeting_id).filter(Boolean));
  let items = [...rows.flatMap((r) => expand(r, from, to)), ...kontorItems(from, to, linked)];
  if (!hidden) items = items.filter((x) => !x.hidden);
  items = dedupe(items).sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start) || a.title.localeCompare(b.title));
  return { items, missing };
}

// ---------- visning ----------
export async function show(c) {
  ctx = c; ensureCss();
  if (boardTimer) { clearInterval(boardTimer); boardTimer = null; }
  document.body.classList.remove('cal-board-on');
  await S.load(ctx.house.id);
  ctx.deps = await api.listDepartments(ctx.house.id).catch(() => []);
  const [, , sub, param] = (location.hash || '').split('/');
  if (sub === 'oppsett') return isAdmin() ? renderSetup() : ctx.go('#/kalender');
  if (sub === 'tavla') return isAdmin() ? renderBoardSetup() : ctx.go('#/kalender');
  if (sub === 'ikke-mott') return renderNoShow();
  if (sub === 'besokende') return renderVisitors();
  if (sub === 'telefonbok') return renderPhonebook();
  linkMeetings(ctx);
  const hash = location.hash;
  const redraw = sub === 'tavle' ? null : sub === 'dag' ? () => renderDay(param ? parseDay(param) : new Date()) : () => renderWeek(param ? parseDay(param) : new Date());
  bgSync(() => { if (location.hash === hash && redraw && !document.querySelector('.cal-modal-bg')) redraw(); });
  if (sub === 'tavle') return renderBoard();
  return redraw();
}

// ---------- live: åpne sider oppdateres når cal_events endres (Supabase Realtime) ----------
let liveRedraw = null, channel = null, liveT = null;
function startLive() {
  if (channel || !sb() || typeof sb().channel !== 'function') return;
  const hid = ctx.house.id;
  channel = sb().channel('kalender-' + hid)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cal_events', filter: `house_id=eq.${hid}` }, () => {
      clearTimeout(liveT);
      liveT = setTimeout(() => {
        const busy = document.querySelector('.cal-modal-bg, .cal-ctx, .cal-filter[open], .cal-more[open]') || (document.activeElement && document.activeElement.id === 'ho-t');
        if (location.hash.startsWith('#/kalender') && liveRedraw && !busy) liveRedraw();
      }, 1200);
    })
    // TAVLE: tavla oppdateres når noe settes på eller tas av
    .on('postgres_changes', { event: '*', schema: 'public', table: 'board_pins', filter: `house_id=eq.${hid}` }, () => {
      clearTimeout(liveT);
      liveT = setTimeout(() => { if (location.hash.startsWith('#/kalender') && liveRedraw && !document.querySelector('.cal-modal-bg, .cal-ctx, .bp-bg')) liveRedraw(); }, 800);
    })
    .subscribe();
}
window.addEventListener('hashchange', () => {
  if (!location.hash.startsWith('#/kalender') && channel && sb()) { try { sb().removeChannel(channel); } catch { /* */ } channel = null; liveRedraw = null; }
});

/** Henter fra Outlook i bakgrunnen når kalenderen åpnes (høyst hvert 3. minutt), og tegner på nytt hvis noe kom inn */
let bgBusy = false;
async function bgSync(after) {
  const key = 'hb_cal_bg_' + ctx.house.id;
  let last = 0; try { last = +localStorage.getItem(key) || 0; } catch { /* ingen lagring */ }
  if (bgBusy || Date.now() - last < 3 * 60e3 || !sb()) return;
  bgBusy = true;
  try { localStorage.setItem(key, String(Date.now())); } catch { /* ingen lagring */ }
  try {
    const { data } = await sb().functions.invoke('Kalender', { body: { house_id: ctx.house.id, action: 'sync' } });
    if (data && !data.skipped && !data.error && after) after();
  } catch { /* stille: den faste hentingen tar det */ } finally { bgBusy = false; }
}

function topbar(active, date) {
  const d = ymd(date);
  return `<div class="cal-top">
    <div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Kalender</h1></div>
    <div class="cal-tabs seg"><a href="#/kalender/dag/${d}" class="${active === 'dag' ? 'on' : ''}">Dagsplan</a><a href="#/kalender/uke/${d}" class="${active === 'uke' ? 'on' : ''}">Kalender</a></div>
    <span class="spacer"></span>
    <button class="btn primary or" id="cal-new" aria-label="Ny avtale">+<span class="cal-newtxt"> Ny avtale</span></button>
    <details class="cal-more"><summary class="btn" title="Flere valg" aria-label="Flere valg"><span class="mob-hide">Mer ▾</span><span class="mob-only cal-dots" aria-hidden="true">⋯</span></summary><div class="cal-mpop">
      <a href="#/kalender/tavle">Tavlevisning</a>
      <a href="#/kalender/ikke-mott">Ikke møtt</a>
      <a href="#/kalender/besokende">Besøkende og statistikk</a>
      <a href="#/kalender/telefonbok">Telefonbok</a>
      <a href="#" data-checkin>Skriv ut innsjekkliste</a>
      ${isAdmin() ? '<a href="#/kalender/tavla">Endre tavla</a><a href="#/kalender/oppsett">Oppsett</a>' : ''}
    </div></details>
  </div>`;
}
const missingNote = (missing) => (missing ? `<p class="warn-local">Kalenderen er ikke satt opp i databasen ennå. ${isAdmin() ? 'Følg stegene i <code>KALENDER.md</code> (kjør <code>011_kalender.sql</code>).' : 'Be admin om å sette den opp.'}</p>` : '');

function chip(it, opts = {}) {
  const k = KINDS[it.kind] || KINDS.annet;
  const time = it.allDay ? '' : `<span class="cal-t">${hm(it.start)}${opts.end ? '–' + hm(it.end) : ''}</span>`;
  const n = it.copies.length ? `<span class="cal-dup" title="${it.copies.length + 1} like avtaler er slått sammen">×${it.copies.length + 1}</span>` : '';
  const pk = it.src === 'oppgave' ? 'task' : it.src === 'mote' ? 'meeting' : 'event';
  // TAVLE: høyreklikk gir «Sett på tavla» (besøk har egen meny med samme valg)
  const pinA = T(it.kind).visitor && it.row ? '' : `data-pin-kind="${pk}" data-pin-id="${esc(String(it.id || (it.row && it.row.id) || it.key))}" data-pin-title="${esc(it.title)}"`;
  return `<button type="button" ${pinA} class="cal-ev k-${it.kind}${it.allDay ? ' allday' : ''}${it.hidden ? ' is-hidden' : ''}${it.cancelled ? ' is-cancel' : ''}" data-ev="${esc(it.key)}" style="--kc:${k.c}">
    ${time}<span class="cal-ti">${esc(it.title)}</span>${n}${it.url ? '<span class="cal-tm" title="Har Teams-lenke">▶</span>' : ''}</button>`;
}

// Uke og dag tegnes på nytt hvert 5. minutt mens de står åpne
let viewTimer = null;
function autoRefresh(fn) {
  if (viewTimer) clearInterval(viewTimer);
  const hash = location.hash;
  viewTimer = setInterval(() => {
    if (location.hash !== hash) { clearInterval(viewTimer); viewTimer = null; return; }
    if (document.hidden || document.querySelector('.cal-modal-bg')) return;
    bgSync(null); fn();
  }, 5 * 60e3);
}

// ---------- kalendervisning: 3 dager / 5 dager / uke / måned, som rutenett eller bokser ----------
let toolsOpen = false;
const filterIc = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 8v5l-4 2v-7z"/></svg>';
const MODES = [['3', '3 dager'], ['5', 'Man–fre'], ['7', 'Uke'], ['month', 'Måned']];
const DAY_START = 8 * 60, DAY_END = 18 * 60, GRID_H = 600;

function rangeFor(mode, date) {
  if (mode === 'month') {
    const first = new Date(date.getFullYear(), date.getMonth(), 1);
    const from = monday(first), last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    const to = addDays(monday(last), 7);
    return { from, to, days: [], step: (n) => new Date(date.getFullYear(), date.getMonth() + n, 1) };
  }
  // Man–fre i helgen: vis uka som kommer (UX 19.12), ikke den som har vært
  const from = mode === '3' ? new Date(date.getFullYear(), date.getMonth(), date.getDate()) : mode === '5' && date.getDay() % 6 === 0 ? addDays(monday(date), 7) : monday(date);
  const n = mode === '3' ? 3 : mode === '5' ? 5 : 7;
  const days = [...Array(n)].map((_, i) => addDays(from, i));
  return { from, to: addDays(from, n), days, step: (k) => addDays(from, k * (mode === '3' ? 3 : 7)) };
}
function rangeTitle(mode, r, date) {
  if (mode === 'month') return `${cap(MND[date.getMonth()])} ${date.getFullYear()}`;
  const a = r.days[0], z = r.days[r.days.length - 1];
  return `${mode === '3' ? '' : `Uke ${isoWeek(a)} · `}${a.getDate()}.${a.getMonth() !== z.getMonth() ? ' ' + MND[a.getMonth()].slice(0, 3) : ''} – ${z.getDate()}. ${MND[z.getMonth()].slice(0, 3)} ${z.getFullYear()}`;
}
const onDay = (it, d) => it.start < addDays(d, 1) && it.end > d;

/** Legg overlappende avtaler side om side */
function lanes(list) {
  const sorted = [...list].sort((a, b) => a.s - b.s || b.e - a.e);
  let cluster = [], end = -1; const out = [];
  const flush = () => { const n = Math.max(...cluster.map((x) => x.lane)) + 1; cluster.forEach((x) => { x.n = n; out.push(x); }); cluster = []; };
  for (const x of sorted) {
    if (cluster.length && x.s >= end) { flush(); end = -1; }
    const used = new Set(cluster.filter((c) => c.e > x.s).map((c) => c.lane));
    let l = 0; while (used.has(l)) l++;
    x.lane = l; cluster.push(x); end = Math.max(end, x.e);
  }
  if (cluster.length) flush();
  return out;
}

function gridHtml(items, days) {
  // Rutenettet er alltid 08–18. Det som begynner før 08 legges øverst (på 08), det som begynner etter 18 i en rad under.
  const mins = (it, d) => (it.start - d) / 60e3;
  const late = (it, d) => mins(it, d) >= DAY_END;
  const timed = items.filter((it) => !it.allDay);
  const s0 = DAY_START, e0 = DAY_END;
  const slots = (e0 - s0) / 30, slotH = GRID_H / slots, px = (min) => ((min - s0) / 30) * slotH;
  const today = ymd(new Date()), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const allDay = items.filter((it) => it.allDay);
  const head = days.map((d) => `<a class="cg-dh${ymd(d) === today ? ' today' : ''}" href="#/kalender/dag/${ymd(d)}"><span>${cap(UKEDAG[d.getDay()]).slice(0, 3)}</span><b>${d.getDate()}</b></a>`).join('');
  const adRow = allDay.length ? `<div class="cg-ad"><div class="cg-lab">Hele dagen</div>${days.map((d) => `<div class="cg-adc">${allDay.filter((it) => ymd(it.start) <= ymd(d) && onDay(it, d)).map((it) => chip(it)).join('')}</div>`).join('')}</div>` : '';
  const hours = []; for (let m = Math.ceil(s0 / 60) * 60; m < e0; m += 60) hours.push(`<span style="top:${px(m)}px">${pad(m / 60)}:00</span>`);
  const cols = days.map((d) => {
    const evs = lanes(timed.filter((x) => onDay(x, d) && !late(x, d)).map((it) => { const s = Math.max(s0, mins(it, d)); return { it, s, e: Math.max(s + 30, Math.min(e0, (it.end - d) / 60e3)) }; }));
    const isToday = ymd(d) === today;
    return `<div class="cg-col${isToday ? ' today' : ''}${d.getDay() % 6 === 0 ? ' weekend' : ''}" data-day="${ymd(d)}" style="--slot:${slotH}px">
      ${evs.map(({ it, s, e, lane, n }) => {
        const k = T(it.kind), h = Math.max(px(e) - px(s), 16);
        const early = mins(it, d) < s0;
        return `<button type="button" class="cg-ev${early ? ' early' : ''}${it.hidden ? ' is-hidden' : ''}${it.cancelled ? ' is-cancel' : ''}${h < 30 ? ' tiny' : ''}" data-ev="${esc(it.key)}" style="--kc:${k.c};top:${px(s)}px;height:${h}px;--l:${(lane / n) * 100}%;--w:${100 / n}%" title="${esc(hm(it.start) + '–' + hm(it.end) + ' ' + it.title)}">
          <span class="cg-t">${hm(it.start)}</span><span class="cg-ti">${esc(it.title)}</span>${it.copies.length ? `<span class="cal-dup">×${it.copies.length + 1}</span>` : ''}</button>`;
      }).join('')}
      ${isToday && nowMin > s0 && nowMin < e0 ? `<i class="cg-now" style="top:${px(nowMin)}px"></i>` : ''}
      <i class="cg-ghost" hidden></i>
    </div>`;
  }).join('');
  const lateAll = days.map((d) => timed.filter((x) => onDay(x, d) && late(x, d)));
  const lateRow = lateAll.some((l) => l.length) ? `<div class="cg-ad cg-late"><div class="cg-lab">Etter 18</div>${lateAll.map((l) => `<div class="cg-adc">${l.map((it) => chip(it)).join('')}</div>`).join('')}</div>` : '';
  return { html: `<div class="cg" style="--cols:${days.length}">
    <div class="cg-head"><div class="cg-lab"></div>${head}</div>${adRow}
    <div class="cg-body" style="height:${GRID_H}px"><div class="cg-hours">${hours.join('')}</div>${cols}</div>${lateRow}</div>`, s0, slotH };
}

function listHtml(items, days) {
  const today = ymd(new Date());
  return `<div class="cal-week" style="--cols:${days.length}">${days.map((d) => {
    const di = items.filter((it) => onDay(it, d) && (!it.allDay || ymd(it.start) <= ymd(d)));
    return `<div class="cal-day${ymd(d) === today ? ' today' : ''}${d.getDay() % 6 === 0 ? ' weekend' : ''}" data-day="${ymd(d)}">
      <a class="cal-dh" href="#/kalender/dag/${ymd(d)}"><span>${cap(UKEDAG[d.getDay()]).slice(0, 3)}</span><b>${d.getDate()}</b></a>
      <div class="cal-dl">${di.map((it) => chip(it, { end: true })).join('') || '<span class="cal-empty">Ingenting</span>'}</div></div>`;
  }).join('')}</div>`;
}

function monthHtml(items, r, date) {
  const today = ymd(new Date()), cells = [];
  for (let d = r.from; d < r.to; d = addDays(d, 1)) {
    const di = items.filter((it) => onDay(it, d) && (!it.allDay || ymd(it.start) <= ymd(d)));
    const out = d.getMonth() !== date.getMonth();
    cells.push(`<div class="cm-cell${out ? ' out' : ''}${ymd(d) === today ? ' today' : ''}" data-day="${ymd(d)}">
      <a class="cm-d" href="#/kalender/dag/${ymd(d)}">${d.getDate()}</a>
      ${di.slice(0, 3).map((it) => chip(it)).join('')}${di.length > 3 ? `<a class="cm-more" href="#/kalender/dag/${ymd(d)}">+${di.length - 3} til</a>` : ''}</div>`);
  }
  return `<div class="cm"><div class="cm-wd">${['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn'].map((x) => `<span>${x}</span>`).join('')}</div><div class="cm-grid">${cells.join('')}</div></div>`;
}

function filterHtml(p) {
  const all = types().filter((t) => !t.hidden || t.system);
  const hidden = new Set(p.hide || []);
  return `<details class="cal-filter"><summary class="btn">Vis${hidden.size ? `: <b>${all.length - all.filter((t) => hidden.has(t.key)).length} av ${all.length}</b>` : ''} ▾</summary>
    <div class="cal-fpop">${all.map((t) => `<label class="check" style="--kc:${t.c}"><input type="checkbox" data-show="${esc(t.key)}" ${hidden.has(t.key) ? '' : 'checked'}><i></i>${esc(t.name)}</label>`).join('')}
    <div class="cal-fbtn"><button type="button" class="link-btn" data-showall>Vis alle</button><button type="button" class="link-btn" data-shownone>Skjul alle</button></div>
    <label class="check cal-hid"><input type="checkbox" id="cal-showhid" ${ctx.showHidden ? 'checked' : ''}> Vis også det som er skjult i Kontor</label></div></details>`;
}

async function renderWeek(date) {
  const p = pref();
  const r = rangeFor(p.mode, date);
  const { items: all0, missing } = await itemsFor(r.from, r.to, { hidden: ctx.showHidden || false });
  const all = [...all0, ...(await pinItems(r.from, r.to))].sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start));
  const hide = new Set(p.hide || []);
  const items = all.filter((it) => !hide.has(it.kind));
  const style = p.mode === 'month' ? 'month' : p.style;
  const body = style === 'month' ? { html: monthHtml(items, r, date) } : style === 'list' ? { html: listHtml(items, r.days) } : gridHtml(items, r.days);
  const today = ymd(new Date());
  ctx.root.innerHTML = `<div class="mt cal">
    ${topbar('uke', date)}
    ${missingNote(missing)}
    <div class="cal-nav">
      <a class="btn" href="#/kalender/uke/${ymd(r.step(-1))}" aria-label="Forrige">‹</a>
      <a class="btn" href="#/kalender/uke/${today}">I dag</a>
      <a class="btn" href="#/kalender/uke/${ymd(r.step(1))}" aria-label="Neste">›</a>
      <b class="cal-wk">${rangeTitle(p.mode, r, date)}</b>
      <span class="spacer"></span>
      <select class="cal-msel mob-only" aria-label="Visning">${MODES.map(([m, l]) => `<option value="${m}" ${p.mode === m ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button type="button" class="btn cal-tbtn mob-only" aria-label="Visning og filter" title="Visning og filter">${filterIc}${[...hide].filter((k) => k !== 'frist').length ? `<em>${[...hide].filter((k) => k !== 'frist').length}</em>` : ''}</button>
      <div class="cal-tools${toolsOpen ? ' open' : ''}">
      <div class="seg cal-modes">${MODES.map(([m, l]) => `<button type="button" data-mode="${m}" class="${p.mode === m ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${p.mode === 'month' ? '' : `<div class="seg cal-styles"><button type="button" data-style="grid" class="${p.style === 'grid' ? 'on' : ''}" title="Tidsrutenett">Rutenett</button><button type="button" data-style="list" class="${p.style === 'list' ? 'on' : ''}" title="Bokser med klokkeslett">Liste</button></div>`}
      ${filterHtml(p)}
      </div>
    </div>
    ${body.html}
    ${style === 'grid' ? '<p class="muted cal-tip">Dobbeltklikk i en ledig rute for å legge inn noe der.</p>' : style === 'month' ? '<p class="muted cal-tip">Dobbeltklikk på en dag for å legge inn noe.</p>' : ''}
  </div>`;
  const redraw = () => renderWeek(date);
  liveRedraw = redraw; startLive();
  bindCommon(items, redraw, date);
  autoRefresh(redraw);
  $$('[data-mode]').forEach((b) => b.onclick = () => { setPref({ mode: b.dataset.mode }); redraw(); });
  // mobil: visning i nedtrekk, resten bak filterknappen
  $('.cal-msel').onchange = (e) => { setPref({ mode: e.target.value }); redraw(); };
  $('.cal-tbtn').onclick = () => { toolsOpen = !toolsOpen; $('.cal-tools').classList.toggle('open', toolsOpen); };
  $$('[data-style]').forEach((b) => b.onclick = () => { setPref({ style: b.dataset.style }); redraw(); });
  const keep = () => { const d = $('.cal-filter'); return d && d.open; };
  const refilter = (hideList) => { setPref({ hide: hideList }); const open = keep(); redraw().then(() => { if (open) $('.cal-filter').open = true; }); };
  $$('[data-show]').forEach((c) => c.onchange = () => refilter($$('[data-show]').filter((x) => !x.checked).map((x) => x.dataset.show)));
  const sa = $('[data-showall]'); if (sa) sa.onclick = () => refilter([]);
  const sn = $('[data-shownone]'); if (sn) sn.onclick = () => refilter($$('[data-show]').map((x) => x.dataset.show));
  $('#cal-showhid').onchange = (e) => { ctx.showHidden = e.target.checked; redraw(); };
  if (style === 'grid') bindGrid(body, redraw);
  else bindDayTaps(redraw);
}

/** Dobbeltklikk / dobbelttrykk i en ledig rute: ny hendelse på det tidspunktet */
function bindGrid(g, redraw) {
  let last = { k: '', t: 0 };
  $$('.cg-col').forEach((col) => {
    const slotAt = (e) => { const y = e.clientY - col.getBoundingClientRect().top; return Math.max(0, Math.floor(y / g.slotH)); };
    const ghost = $('.cg-ghost', col);
    // Lange hendelser dekker rutene: pek i høyre del av dagen, så trekker hendelsene seg inn mot venstre
    // og gir plass til å dobbeltklikke bak dem (teksten kuttes så den holder seg i boksen).
    const hasEv = !!$('.cg-ev', col);
    col.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && hasEv) {
        const r = col.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
        if (fx > 0.7) col.classList.add('squeeze'); else if (fx < 0.56) col.classList.remove('squeeze');
      }
      if (e.pointerType !== 'mouse' || e.target !== col) { ghost.hidden = true; return; }
      const i = slotAt(e); ghost.hidden = false; ghost.style.top = `${i * g.slotH}px`; ghost.style.height = `${g.slotH}px`;
    });
    col.addEventListener('pointerleave', () => { ghost.hidden = true; col.classList.remove('squeeze'); });
    col.addEventListener('pointerup', (e) => {
      if (e.target !== col && e.target !== ghost) return;
      const i = slotAt(e), k = col.dataset.day + '|' + i, now = Date.now();
      if (booking()) { const min = g.s0 + i * 30; return confirmBooking(parseDay(col.dataset.day), `${pad(Math.floor(min / 60))}:${pad(min % 60)}`, redraw); }
      if (last.k === k && now - last.t < 450) {
        last = { k: '', t: 0 };
        const min = g.s0 + i * 30;
        openEditor(null, redraw, parseDay(col.dataset.day), { time: `${pad(Math.floor(min / 60))}:${pad(min % 60)}` });
      } else last = { k, t: now };
    });
  });
}
function bindDayTaps(redraw) {
  let last = { k: '', t: 0 };
  $$('[data-day]').forEach((cell) => cell.addEventListener('pointerup', (e) => {
    if (e.target.closest('[data-ev], a, button')) return;
    if (booking()) return confirmBooking(parseDay(cell.dataset.day), null, redraw);
    const now = Date.now();
    if (last.k === cell.dataset.day && now - last.t < 450) { last = { k: '', t: 0 }; openEditor(null, redraw, parseDay(cell.dataset.day)); }
    else last = { k: cell.dataset.day, t: now };
  }));
}

const VISIT = ['omvisning', 'provedag', 'provedag1', 'provedag2'];
function dayGroups(items, d) {
  const di = items.filter((it) => it.start < addDays(d, 1) && it.end > d);
  return {
    beskjed: di.filter((x) => x.kind === 'beskjed' || (x.allDay && ['annet', 'mote', 'teams'].includes(x.kind))),
    bursdag: di.filter((x) => x.kind === 'bursdag'),
    besok: di.filter((x) => VISIT.includes(x.kind)),
    plan: di.filter((x) => !x.allDay && !['beskjed', 'bursdag', ...VISIT].includes(x.kind)),
    frist: di.filter((x) => x.kind === 'frist'),
  };
}
function dayBody(items, d, board = false) {
  const g = dayGroups(items, d);
  const now = new Date();
  const att = (it) => (!board && T(it.kind).visitor && it.row && it.start <= now ? `<span class="dp-att" role="group" aria-label="Oppmøte">
      <button type="button" class="${it.row.attendance === 'kom' ? 'on ok' : ''}" data-qatt="kom" data-id="${it.row.id}" title="Kom">✓</button>
      <button type="button" class="${it.row.attendance === 'ikke' ? 'on no' : ''}" data-qatt="ikke" data-id="${it.row.id}" title="Møtte ikke">✗</button></span>` : '');
  const line = (it) => `<div class="dp-line"><button type="button" class="dp-row k-${it.kind}" data-ev="${esc(it.key)}" style="--kc:${(KINDS[it.kind] || KINDS.annet).c}">
      <span class="dp-t">${it.allDay ? '' : hm(it.start)}</span><span class="dp-ti">${esc(it.title)}${it.location ? `<small>${esc(it.location)}</small>` : ''}${it.body && board && it.kind === 'beskjed' ? `<small>${esc(it.body.slice(0, 160))}</small>` : ''}</span>
      <span class="dp-k">${esc((KINDS[it.kind] || KINDS.annet).name)}</span></button>${att(it)}</div>`;
  const missing = g.besok.filter((it) => T(it.kind).visitor && it.row && it.start <= now && !it.row.attendance).length;
  const sec = (title, list, empty, cls = '') => `<section class="dp-sec ${cls}"><h3>${title}</h3>${list.length ? list.map(line).join('') : `<p class="muted dp-none">${empty}</p>`}</section>`;
  return `<div class="dp-grid">
    <div>${sec('Påminnelser', g.beskjed, 'Ingen påminnelser i dag', 'dp-msg')}${sec('Tidsplan', g.plan, 'Ingen møter i dag')}</div>
    <div>${!board && missing ? `<p class="dp-check">${missing} ${missing === 1 ? 'besøk mangler' : 'besøk mangler'} oppmøte. Merk ✓ (kom) eller ✗ (møtte ikke).</p>` : ''}${sec('Omvisninger og besøksdager', g.besok, 'Ingen i dag')}${sec('Bursdager', g.bursdag, 'Ingen bursdager i dag', 'dp-bday')}${board ? '' : sec('Frister', g.frist, 'Ingen frister i dag')}</div>
  </div>`;
}

// TAVLE: det som er satt på tavla, som egne lapper i uke- og månedsvisning
async function pinItems(from, to) {
  try {
    const bd = await import('./board.js'); bd.setCtx(ctx);
    const pins = await bd.pinsFor(ctx.house.id, ymd(from), ymd(addDays(to, -1)));
    return pins.map((pn) => {
      const st = parseDay(pn.day); if (pn.at_time) { const [h, mi] = pn.at_time.split(':').map(Number); st.setHours(h, mi); }
      return { key: 'p' + pn.id, src: 'tavle', id: pn.id, kind: 'tavle', title: (pn.prio ? '⚠ ' : '') + pn.title, start: st, end: pn.at_time ? new Date(st.getTime() + 30 * 60e3) : addDays(st, 1), allDay: !pn.at_time, copies: [] };
    });
  } catch { return []; }
}
// TAVLE: det som er satt på tavla en dag
async function pinsBlock(day, board) {
  try {
    const bd = await import('./board.js'); bd.setCtx(ctx);
    const pins = await bd.pinsFor(ctx.house.id, ymd(day));
    if (!pins.length) return { html: '', bind: () => null };
    return { html: `<section class="bp-sec${board ? ' cb-pins' : ''}"><h3>På tavla${board ? ' i dag' : ''}</h3>${bd.pinsHtml(pins, { deps: ctx.deps || [], removable: !board && ctx.me.role !== 'medlem' })}</section>`, bind: (root, after) => bd.bindUnpin(root, after) };
  } catch { return { html: '', bind: () => null }; }
}
async function renderDay(d) {
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate()), to = addDays(from, 1);
  const [{ items, missing }, pb] = await Promise.all([itemsFor(from, to), pinsBlock(from, false)]);
  const today = ymd(new Date());
  ctx.root.innerHTML = `<div class="mt cal">
    ${topbar('dag', d)}
    ${missingNote(missing)}
    <div class="cal-nav">
      <a class="btn" href="#/kalender/dag/${ymd(addDays(from, -1))}" aria-label="Forrige dag">‹</a>
      <a class="btn" href="#/kalender/dag/${today}">I dag</a>
      <a class="btn" href="#/kalender/dag/${ymd(addDays(from, 1))}" aria-label="Neste dag">›</a>
      <b class="cal-wk">${cap(dayLabel(from))}</b>
      <span class="spacer"></span>
      <button class="btn" id="dp-print" data-mob-more="Skriv ut dagsplanen">Skriv ut</button>
    </div>
    ${handoverHtml(from)}
    ${pb.html}
    ${booking() ? '<p class="bk-here-p"><button class="btn primary or" id="bk-here">Book denne dagen</button></p>' : ''}
    <div class="dp" id="dp">${dayBody(items, from)}</div>
  </div>`;
  bindCommon(items, () => renderDay(d), d);
  pb.bind(ctx.root, () => renderDay(d));
  liveRedraw = () => renderDay(d); startLive();
  const byId = new Map(items.filter((x) => x.row).map((x) => [x.row.id, x.row]));
  $$('[data-qatt]').forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    const r = byId.get(b.dataset.id); if (!r) return;
    if (await setAttendance(r, r.attendance === b.dataset.qatt ? '' : b.dataset.qatt)) renderDay(d);
  });
  autoRefresh(() => renderDay(d));
  $('#dp-print').onclick = () => printDay(items, from);
  bindHandover(() => renderDay(d));
  const bd = $('#bk-here'); if (bd) bd.onclick = () => confirmBooking(from, null, () => renderDay(d));
}

function printDay(items, d) {
  const w = window.open('', '_blank');
  if (!w) return toast('Tillat sprettoppvinduer for å skrive ut');
  const v = new URL(import.meta.url).searchParams.get('v');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Dagsplan ${ymd(d)}</title>
    <link rel="stylesheet" href="${location.origin}${location.pathname.replace(/[^/]*$/, '')}css/calendar.css${v ? '?v=' + v : ''}">
    <style>@page{size:A4;margin:14mm}body{font-family:'Jost','Century Gothic',sans-serif;margin:0}</style></head>
    <body class="dp-printpage"><h1>Dagsplan · ${esc(cap(dayLabel(d)))}</h1>${dayBody(items, d, true)}</body></html>`);
  w.document.close();
  setTimeout(() => { w.focus(); w.print(); }, 400);
}

async function renderBoard() {
  document.body.classList.add('cal-board-on');
  const draw = async () => {
    const d = new Date(); const from = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const [{ items }, pb] = await Promise.all([itemsFor(from, addDays(from, 1)), pinsBlock(from, true)]);
    if (!location.hash.startsWith('#/kalender/tavle')) return;
    const lap = !!pref().boardLapper;
    ctx.root.innerHTML = `<div class="cal-board${lap ? ' lapper' : ''}">
      <div class="cb-head"><div><span class="cb-day">${esc(cap(UKEDAG[d.getDay()]))}</span><b>${d.getDate()}. ${MND[d.getMonth()]}</b></div>
        <span class="cb-clock" id="cb-clock">${hm(d)}</span>
        <button type="button" class="cb-tog" id="cb-tog" title="Vis som lapper med de faste punktene">${lap ? 'Liste' : 'Lapper'}</button>
        <a class="cb-exit" href="#/kalender/dag/${ymd(d)}" title="Lukk tavlevisning">×</a></div>
      ${handoverHtml(from, true)}
      ${pb.html}
      ${lap ? lapperHtml(items, from) : dayBody(items, from, true)}
      <p class="cb-foot">${esc(ctx.house.name)} · oppdatert ${hm(d)}</p>
    </div>`;
    bindCommon(items, draw, d);
    $('#cb-tog').onclick = () => { setPref({ boardLapper: !pref().boardLapper }); draw(); };
    liveRedraw = draw; startLive();
  };
  await draw();
  boardTimer = setInterval(() => {
    if (!location.hash.startsWith('#/kalender/tavle')) { clearInterval(boardTimer); boardTimer = null; document.body.classList.remove('cal-board-on'); return; }
    const now = new Date(); const c = $('#cb-clock'); if (c) c.textContent = hm(now);
    if (now.getSeconds() < 30 && now.getMinutes() % 5 === 0) { bgSync(null); draw(); }
  }, 30e3);
}

// ---------- bookingmodus: book neste avtale for en besøkende ----------
const NEXT = { omvisning: 'provedag1', provedag1: 'provedag2', provedag: 'provedag2' };
const nextKind = (k) => NEXT[k] || null;
const booking = () => { try { return JSON.parse(sessionStorage.getItem('hb_cal_booking') || 'null'); } catch { return null; } };
function setBooking(b) { try { if (b) sessionStorage.setItem('hb_cal_booking', JSON.stringify(b)); else sessionStorage.removeItem('hb_cal_booking'); } catch { /* */ } }
/** Book neste besøk i det enkle skjemaet (samme som omvisning): besøkende er fylt inn, første ledige tid er valgt (UX 20.12).
 *  Bookingmodusen i rutenettet (startBooking) finnes fortsatt under høyreklikk/langt trykk. */
function bookNext(visitor, kind, after) {
  if (!T(kind).simple) return startBooking(visitor, kind, after);
  openEditor(null, after || (() => null), nextWorkday(), { kind, visitor });
}
function startBooking(visitor, kind, redraw) {
  setBooking({ visitor: { id: visitor.id, name: visitor.name, consent: visitor.consent, phone: visitor.phone }, kind });
  if (!location.hash.startsWith('#/kalender/uke')) ctx.go(`#/kalender/uke/${ymd(nextWorkday())}`); else redraw();
  setTimeout(() => { const bb = document.querySelector('.bk-bar'); if (bb) bb.focus(); }, 300);
  toast(`Velg tid for ${T(kind).name.toLowerCase()} for ${visitor.name}`);
}
function ctxMenu(x, y, it, redraw) {
  document.querySelectorAll('.cal-ctx').forEach((e) => e.remove());
  const v = it.row.visitor, nk = nextKind(it.kind);
  const el = document.createElement('div'); el.className = 'cal-ctx'; el.setAttribute('role', 'menu');
  const opts = v ? [
    ...(nk ? [[`Book ${T(nk).name.toLowerCase()}`, () => bookNext(v, nk, redraw)]] : []),
    ...['omvisning', 'provedag1', 'provedag2'].filter((k) => k !== nk && T(k).visitor && !T(k).hidden).map((k) => [`Book ${T(k).name.toLowerCase()}`, () => bookNext(v, k, redraw)]),
    ['Sett på tavla …', () => import('./board.js').then((bd) => bd.pinDialog({ kind: 'event', id: it.row.id, title: it.title }, redraw))],
    ['Åpne avtalen', () => openDetail(it, redraw)],
  ] : [['Legg til navn og telefon først', () => openVisitorFor(it.row, it, redraw)], ['Åpne avtalen', () => openDetail(it, redraw)]];
  el.innerHTML = `<div class="cal-ctx-h">${esc(v ? v.name : it.title)}</div>${opts.map(([l], i) => `<button type="button" role="menuitem" data-i="${i}">${esc(l)}</button>`).join('')}`;
  document.body.appendChild(el);
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.min(x, innerWidth - w - 8)}px`; el.style.top = `${Math.min(y, innerHeight - h - 8)}px`;
  $$('button', el).forEach((b) => b.onclick = () => { el.remove(); opts[+b.dataset.i][1](); });
  const off = (e) => { if (!el.contains(e.target)) { el.remove(); document.removeEventListener('pointerdown', off, true); } };
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  el.querySelector('button').focus();
}
function drawBookingBar(redraw) {
  document.querySelectorAll('.bk-bar').forEach((e) => e.remove());
  const b = booking(); if (!b || !$('.cal')) return;
  const bar = document.createElement('div'); bar.className = 'bk-bar'; bar.style.setProperty('--kc', T(b.kind).c);
  bar.setAttribute('role', 'status'); bar.tabIndex = -1;
  bar.innerHTML = `<span>Du booker <b>${esc(T(b.kind).name.toLowerCase())}</b> for <b>${esc(b.visitor.name)}</b> – ${touch() ? 'trykk' : 'klikk'} på et tidspunkt${pref().mode === 'month' || pref().style === 'list' ? ' eller en dag' : ''} i kalenderen, eller velg dag og tid.</span><button type="button" class="btn sm primary or" id="bk-pick">Velg dag og tid …</button><button type="button" class="btn sm" id="bk-cancel">Avbryt${touch() ? '' : ' (Esc)'}</button>`;
  $('.cal').prepend(bar);
  $('#bk-pick').onclick = () => confirmBooking(nextWorkday(), null, redraw);
  $('#bk-cancel').onclick = () => { setBooking(null); redraw(); };
}
// Esc avbryter, og den som prøver å gå ut av kalenderen får et spørsmål
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !booking() || document.querySelector('.cal-modal-bg') || !location.hash.startsWith('#/kalender')) return;
  setBooking(null); document.querySelectorAll('.bk-bar').forEach((x) => x.remove()); document.querySelector('#bk-here')?.closest('p')?.remove(); toast('Booking avbrutt');
});
document.addEventListener('click', async (e) => {
  const a = e.target.closest && e.target.closest('a[href^="#/"]'); const b = booking();
  if (!a || !b || a.getAttribute('href').startsWith('#/kalender')) return;
  e.preventDefault(); e.stopPropagation();
  const go = await ask(`Du holder på å booke ${T(b.kind).name.toLowerCase()} for ${b.visitor.name}${/\.$/.test(b.visitor.name) ? '' : '.'} Vil du avbryte bookingen?`, [['Tilbake til booking', ''], ['Gå ut likevel', 'out']]);
  if (go === 'out') { setBooking(null); location.hash = a.getAttribute('href'); }
}, true);
window.addEventListener('beforeunload', (e) => { if (booking() && location.hash.startsWith('#/kalender')) { e.preventDefault(); e.returnValue = ''; } });

async function confirmBooking(day, time, redraw) {
  const b = booking(); if (!b) return;
  const ty = T(b.kind), times = (ty.times || []).filter(Boolean);
  const t0 = time || times[0] || '09:00';
  const m = modal(`<div class="cal-dhead" style="--kc:${ty.c}"><span class="cal-badge">${esc(ty.name)}</span><button class="icon cal-x" data-close aria-label="Lukk">×</button></div>
    <p class="cal-ask" id="bk-q"></p>
    <label class="cal-f">Dag<input type="date" id="bk-d" value="${ymd(day)}"></label>
    ${times.length ? `<div class="seg ce-stdb" id="bk-std">${times.map((x) => `<button type="button" data-t="${x}">${x}</button>`).join('')}<button type="button" data-t="annet">Annet tidspunkt</button></div>` : ''}
    <label class="cal-f" id="bk-tl" ${times.length && times.includes(t0) ? 'hidden' : ''}>Klokkeslett<input type="time" id="bk-t" value="${t0}"></label>
    <div class="cal-frow"><label class="cal-f">Vert<select id="bk-host"><option value="">Ingen valgt</option>${people.members().map((x) => `<option>${esc(x.display_name)}</option>`).join('')}</select></label></div>
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-close>Avbryt</button><button class="btn primary or" id="bk-ok">Book</button></div>`, 'cal-askm');
  $$('[data-close]', m.el).forEach((x) => x.onclick = m.close);
  let pick = times.includes(t0) ? t0 : 'annet';
  const dd = $('#bk-d', m.el);
  dd.onchange = () => { const v = dd.value && new Date(dd.value + 'T00:00'); if (v && !isNaN(v)) { day = v; q(); } };
  const q = () => { const t = pick === 'annet' ? $('#bk-t', m.el).value : pick; $('#bk-q', m.el).textContent = `Vil du booke ${ty.name.toLowerCase()} for ${b.visitor.name} ${dayLabel(day)} kl. ${t}?`; $$('#bk-std [data-t]', m.el).forEach((x) => x.classList.toggle('on', x.dataset.t === pick)); };
  $$('#bk-std [data-t]', m.el).forEach((x) => x.onclick = () => { pick = x.dataset.t; $('#bk-tl', m.el).hidden = pick !== 'annet'; if (pick === 'annet' && time) $('#bk-t', m.el).value = time; q(); });
  $('#bk-t', m.el).oninput = q; q();
  $('#bk-ok', m.el).onclick = async () => {
    if (!(await needName())) return;
    const t = pick === 'annet' ? $('#bk-t', m.el).value : pick; if (!t) return;
    if (ty.max) {
      const { items: di } = await itemsFor(day, addDays(day, 1), { hidden: true });
      const n = di.filter((x) => x.kind === b.kind).length;
      if (n >= ty.max && await ask(`Det er allerede ${n} av typen «${ty.name}» ${dayLabel(day)}. Maks er ${ty.max} per dag.`, [['Avbryt', ''], ['Overbook likevel', 'ok']]) !== 'ok') return;
    }
    const st = new Date(day); st.setHours(...t.split(':').map(Number));
    const en = new Date(st.getTime() + (ty.dur || 60) * 60e3);
    $('#bk-ok', m.el).disabled = true;
    const ins = await sb().from('cal_events').insert({ house_id: ctx.house.id, origin: 'kontor', title: `${ty.name} – ${b.visitor.name}`, starts_at: st.toISOString(), ends_at: en.toISOString(), all_day: false,
      kind: b.kind, auto_kind: b.kind, visitor_id: b.visitor.id, host: $('#bk-host', m.el).value, created_by: await needName() }).select('id').single();
    if (ins.error) { $('#bk-ok', m.el).disabled = false; return toast('Kunne ikke booke: ' + ins.error.message); }
    await sb().from('cal_visitors').update({ updated_at: new Date().toISOString() }).eq('id', b.visitor.id);
    let msg = `${ty.name} er booket for ${b.visitor.name}`;
    if (target() && !ty.noOutlook) { try { await invoke({ action: 'push', event_id: ins.data.id }); msg += ' – også i Outlook'; } catch (e) { msg += `, men ikke i Outlook: ${e.message}`; } }
    setBooking(null); m.close(); toast(msg); redraw();
  };
}

// ---------- overleveringsnotat (resepsjonen) ----------
const handover = () => { try { return (S.settings().calendar && S.settings().calendar.handover) || null; } catch { return null; } };
function handoverHtml(day, board = false) {
  const h = handover(), isToday = ymd(day) === ymd(new Date());
  if (board) return h && h.text && (Date.now() - Date.parse(h.at)) < 36 * 3600e3 ? `<div class="ho-board"><b>Beskjed fra forrige vakt</b>${esc(h.text)}<small>${esc(h.by || '')} · ${esc(new Date(h.at).toLocaleString('nb-NO', { weekday: 'short', hour: '2-digit', minute: '2-digit' }))}</small></div>` : '';
  if (!isToday) return '';
  return `<details class="ho" ${h && h.text ? 'open' : ''}><summary><b>Overlevering</b> <span class="muted">${h && h.text ? `fra ${esc(h.by || '')}, ${esc(new Date(h.at).toLocaleString('nb-NO', { weekday: 'short', hour: '2-digit', minute: '2-digit' }))}` : 'Skriv en kort beskjed til neste vakt i resepsjonen'}</span></summary>
    <textarea id="ho-t" rows="2" maxlength="600" placeholder="F.eks. Pakken til kjøkkenet står bak skranken. Kari ringer tilbake om omvisning.">${esc(h ? h.text : '')}</textarea>
    <div class="cal-acts"><button class="btn sm" id="ho-clear">Tøm</button><span class="spacer"></span><button class="btn sm primary" id="ho-save">Lagre beskjed</button></div></details>`;
}
function bindHandover(redraw) {
  const sv = $('#ho-save'); if (!sv) return;
  const save = (text) => { S.settings().calendar = { ...(S.settings().calendar || {}), handover: { text, by: ctx.me.display_name || ctx.me.email || '', at: new Date().toISOString() } }; S.saveSettings(); toast(text ? 'Beskjeden er lagret' : 'Tømt'); redraw(); };
  sv.onclick = () => save($('#ho-t').value.trim());
  $('#ho-clear').onclick = () => save('');
}

// ---------- innsjekkliste via Chrome-utvidelsen ----------
function printCheckin() {
  const v = document.documentElement.dataset.hbExt;
  if (!v) return toast('Krever Fontenehus-utvidelsen i Chrome. Se Hjelp › Innsjekkliste.');
  window.postMessage({ source: 'hb-page', type: 'CHECKIN' }, location.origin);
  toast(v >= '2.3.0' ? 'Åpner WinOrg – innsjekklista lages på Medlemmer-siden' : 'Oppdater utvidelsen til 2.3.0 for å åpne innsjekklista herfra. Til da: åpne Medlemmer i WinOrg og trykk «Innsjekkliste».');
}

// ---------- besøkende: arkiv etter 2. prøvedag og statistikk ----------
async function renderVisitors() {
  const hid = ctx.house.id;
  const since = new Date(Date.now() - 365 * 864e5).toISOString();
  const [vq, eq, jq] = await Promise.all([
    sb().from('cal_visitors').select('*').eq('house_id', hid).order('updated_at', { ascending: false }),
    sb().from('cal_events').select('id, kind, auto_kind, starts_at, attendance, visitor_id').eq('house_id', hid).gte('starts_at', since),
    sb().from('cal_journeys').select('*').eq('house_id', hid),
  ]);
  const missing = [vq, eq, jq].find((q) => q.error && /cal_visitors|cal_journeys|visitor_id|schema cache|does not exist/.test(q.error.message || ''));
  const visitors = vq.data || [], evs = eq.data || [], journeys = jq.data || [];
  const kindOf = (e) => e.kind || e.auto_kind;
  const evOf = (vid) => evs.filter((e) => e.visitor_id === vid).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const dateOf = (list, k) => { const e = list.filter((x) => (kindOf(x) === k || (k === 'provedag1' && kindOf(x) === 'provedag')) && x.attendance !== 'ikke').pop(); return e ? e.starts_at.slice(0, 10) : null; };
  const now = new Date().toISOString();
  const done2 = visitors.filter((v) => evOf(v.id).some((e) => kindOf(e) === 'provedag2' && e.starts_at < now && e.attendance !== 'ikke'));
  const active = visitors.filter((v) => !done2.includes(v));
  const stage = (v) => { const l = evOf(v.id).pop(); return l ? `${T(kindOf(l)).name} ${new Date(l.starts_at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })}${l.attendance === 'ikke' ? ' (møtte ikke)' : l.attendance === 'kom' ? ' ✓' : ''}` : 'Ingen avtaler'; };
  // statistikk siste 12 måneder
  const cnt = (k) => evs.filter((e) => (kindOf(e) === k || (k === 'provedag1' && kindOf(e) === 'provedag')) && e.starts_at < now && e.attendance !== 'ikke').length;
  const ns = (k) => evs.filter((e) => kindOf(e) === k && e.attendance === 'ikke').length;
  const tours = cnt('omvisning'), t1 = cnt('provedag1'), t2 = cnt('provedag2'), members = journeys.filter((j) => j.outcome === 'medlem' && j.ended_on >= since.slice(0, 10)).length;
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '–');
  const days = (a, b) => { const l = journeys.filter((j) => j[a] && j[b]).map((j) => (Date.parse(j[b]) - Date.parse(j[a])) / 864e5); return l.length ? `${Math.round(l.reduce((x, y) => x + y, 0) / l.length)} dager` : '–'; };
  ctx.root.innerHTML = `<div class="mt cal">
    <a class="back" href="#/kalender/dag/${ymd(new Date())}">‹ Kalender</a>
    <div class="eyebrow">Kalender</div><h1 class="mt-h1">Besøkende og statistikk</h1>
    ${missing ? '<p class="warn-local">Kjør <code>013_kalender_besok.sql</code> og <code>014_kalender_reise.sql</code> først (se KALENDER.md).</p>' : ''}
    <section class="card cal-card">
      <h2>Veien til medlem <span class="muted">siste 12 måneder</span></h2>
      <div class="fun">
        ${[['Omvisninger', tours, ns('omvisning')], ['1. besøksdag', t1, ns('provedag1')], ['2. besøksdag', t2, ns('provedag2')], ['Ble medlem', members, null]].map(([l, n, no], i, arr) => `<div class="fun-s"><b>${n}</b><span>${l}</span>${no ? `<small>${no} møtte ikke</small>` : ''}${i ? `<em>${pct(n, arr[i - 1][1])} av forrige</em>` : ''}</div>`).join('<i class="fun-a">›</i>')}
      </div>
      <p class="muted fun-d">Snitt: omvisning → 1. besøksdag ${days('tour_on', 'trial1_on')} · 1. → 2. besøksdag ${days('trial1_on', 'trial2_on')} · omvisning → medlem ${days('tour_on', 'ended_on')}</p>
      <p class="muted cal-tip">Tallene er anonyme. Når noen er ferdig fulgt opp, slettes kortet, og bare datoene blir igjen.</p>
    </section>
    <section class="card cal-card">
      <h2>Etter 2. besøksdag <span class="muted">${done2.length}</span></h2>
      <p class="muted">Ble de medlem? Begge knappene sletter besøkskortet (navn og telefon). Bare datoene for veien blir igjen, uten navn, til statistikken.</p>
      ${done2.map((v) => `<div class="ns-row" data-v="${v.id}"><div class="ns-main"><b>${esc(v.name || '(uten navn)')}</b><span class="muted">${esc(stage(v))}</span></div><div></div>
        <div class="ns-acts"><button class="btn sm primary" data-end="medlem" data-v="${v.id}">Ble medlem</button><button class="btn sm" data-end="avsluttet" data-v="${v.id}">Slett (ble ikke medlem)</button></div></div>`).join('') || '<p class="muted">Ingen akkurat nå.</p>'}
    </section>
    <section class="card cal-card">
      <h2>Aktive besøkskort <span class="muted">${active.length}</span></h2>
      <p class="muted">Kort slettes automatisk etter 90 dager uten aktivitet. Ber noen om å bli slettet, trykk «Slett».</p>
      ${active.map((v) => `<div class="ns-row"><div class="ns-main"><b>${esc(v.name || '(uten navn)')}</b><span class="muted">${esc(stage(v))}</span></div>
        <div class="ns-ph">${v.consent ? '<span class="muted">Samtykke til kontakt</span>' : '<span class="muted">Ikke samtykke</span>'}</div>
        <div class="ns-acts">${(() => { const l = evOf(v.id).pop(); const nk = l ? nextKind(kindOf(l)) : 'omvisning'; return nk ? `<button class="btn sm primary" data-book="${v.id}" data-k="${nk}">Book ${esc(T(nk).name.toLowerCase())}</button>` : ''; })()}<button class="btn sm" data-end="avsluttet" data-v="${v.id}">Slett</button></div></div>`).join('') || '<p class="muted">Ingen.</p>'}
    </section>
  </div>`;
  $$('[data-end]').forEach((b) => b.onclick = async () => {
    const v = visitors.find((x) => x.id === b.dataset.v); if (!v) return;
    const medlem = b.dataset.end === 'medlem';
    if (!confirm(medlem ? `Registrere at ${v.name} ble medlem? Besøkskortet slettes, og bare datoene blir igjen til statistikken.` : `Slette besøkskortet til ${v.name}? Navn og telefon slettes.`)) return;
    const list = evOf(v.id);
    if (list.length) {
      const j = await sb().from('cal_journeys').insert({ house_id: hid, tour_on: dateOf(list, 'omvisning'), trial1_on: dateOf(list, 'provedag1'), trial2_on: dateOf(list, 'provedag2'), ended_on: ymd(new Date()), outcome: medlem ? 'medlem' : 'avsluttet' });
      if (j.error) return toast(/cal_journeys|schema cache/.test(j.error.message) ? 'Kjør 014_kalender_reise.sql først' : j.error.message);
    }
    const d = await sb().from('cal_visitors').delete().eq('id', v.id);
    if (d.error) return toast(d.error.message);
    toast(medlem ? `Gratulerer! ${v.name} er registrert som nytt medlem, og kortet er slettet.` : 'Kortet er slettet'); renderVisitors();
  });
  $$('[data-book]').forEach((b) => b.onclick = () => { const v = visitors.find((x) => x.id === b.dataset.book); if (v) bookNext(v, b.dataset.k, renderVisitors); });
}

// ---------- telefonbok ----------
const phonebook = () => { try { return (S.settings().calendar && S.settings().calendar.phonebook) || []; } catch { return []; } };
function renderPhonebook(edit = false) {
  const rows = phonebook().map((r) => ({ ...r }));
  const users = people.members().filter((x) => x.email);
  const draw = (filter = '') => {
    const f = filter.toLowerCase();
    const hit = (r) => !f || [r.name, r.role, r.phone, r.email].some((x) => (x || '').toLowerCase().includes(f));
    ctx.root.innerHTML = `<div class="mt cal">
      <a class="back" href="#/kalender/dag/${ymd(new Date())}">‹ Kalender</a>
      <div class="cal-top"><div><div class="eyebrow">Kalender</div><h1 class="mt-h1">Telefonbok</h1></div><span class="spacer"></span>
        ${isAdmin() && !edit ? '<button class="btn" id="pb-edit">Endre</button>' : ''}</div>
      ${edit ? `<section class="card cal-card"><p class="muted">Avdelinger og personer resepsjonen ofte blir spurt om. Bare jobbnumre – ikke private numre uten at personen har sagt ja.</p>
        <table class="bt"><thead><tr><th>Navn</th><th>Avdeling / rolle</th><th>Telefon</th><th>E-post</th><th></th></tr></thead><tbody>
        ${rows.map((r, i) => `<tr data-i="${i}"><td><input class="pb-n" value="${esc(r.name || '')}" maxlength="60"></td><td><input class="pb-r" value="${esc(r.role || '')}" maxlength="60"></td><td><input class="pb-p" type="tel" value="${esc(r.phone || '')}" maxlength="20"></td><td><input class="pb-e" type="email" value="${esc(r.email || '')}" maxlength="120"></td><td><button class="icon bt-del" data-del="${i}" aria-label="Fjern">×</button></td></tr>`).join('')}
        </tbody></table>
        <div class="cty-add"><button class="btn" id="pb-add">+ Ny rad</button><span class="spacer"></span><button class="btn" id="pb-cancel">Avbryt</button><button class="btn primary or" id="pb-save">Lagre</button></div></section>`
      : `<input id="pb-q" class="pb-q" placeholder="Søk etter navn, avdeling eller nummer" value="${esc(filter)}" autocomplete="off">
      <section class="card cal-card pb-list">${rows.filter(hit).map((r) => `<div class="pb-row"><div><b>${esc(r.name)}</b>${r.role ? `<span class="muted">${esc(r.role)}</span>` : ''}</div>
        <div class="pb-c">${r.phone ? `<a class="pb-tel" href="tel:${esc(r.phone.replace(/\s/g, ''))}">${esc(r.phone)}</a>` : ''}${r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : ''}</div></div>`).join('') || `<p class="muted">${rows.length ? 'Ingen treff.' : isAdmin() ? 'Tom ennå. Trykk «Endre» for å legge inn avdelinger og numre.' : 'Tom ennå. Be admin legge inn numre.'}</p>`}</section>
      <section class="card cal-card pb-list"><h2>Brukere i Kontor</h2>${users.filter((u) => !f || (u.display_name + u.email).toLowerCase().includes(f)).map((u) => `<div class="pb-row"><div><b>${esc(u.display_name)}</b></div><div class="pb-c"><a href="mailto:${esc(u.email)}">${esc(u.email)}</a></div></div>`).join('')}</section>`}
    </div>`;
    if (edit) {
      const read = () => $$('.bt tbody tr').forEach((tr) => { const r = rows[+tr.dataset.i]; r.name = $('.pb-n', tr).value.trim(); r.role = $('.pb-r', tr).value.trim(); r.phone = $('.pb-p', tr).value.trim(); r.email = $('.pb-e', tr).value.trim(); });
      $$('[data-del]').forEach((b) => b.onclick = () => { read(); rows.splice(+b.dataset.del, 1); draw(); });
      $('#pb-add').onclick = () => { read(); rows.push({}); draw(); const l = $$('.pb-n'); l[l.length - 1].focus(); };
      $('#pb-cancel').onclick = () => renderPhonebook(false);
      $('#pb-save').onclick = () => { read(); S.settings().calendar = { ...(S.settings().calendar || {}), phonebook: rows.filter((r) => r.name).sort((a, b) => a.name.localeCompare(b.name, 'nb')) }; S.saveSettings(); toast('Telefonboka er lagret'); renderPhonebook(false); };
    } else {
      const q = $('#pb-q'); q.oninput = () => { const pos = q.selectionStart; draw(q.value); const n = $('#pb-q'); n.focus(); n.setSelectionRange(pos, pos); };
      const e = $('#pb-edit'); if (e) e.onclick = () => renderPhonebook(true);
    }
  };
  draw();
}

// ---------- tavla: faste punkter og lapper ----------
const DEFAULT_BOARD = [['08:30', 'Kaffiprek'], ['09:00', 'Arbeidsmøte'], ['09:30', 'Arbeid i grupper'], ['12:00', 'Lunsj'], ['12:30', 'Aktiv lunsj'], ['13:00', 'Arbeid i grupper'], ['15:40', 'Leirbål'], ['15:55', 'Stengerunde']]
  .map(([t, title]) => ({ t, title, days: [1, 2, 3, 4, 5] }));
const boardRows = () => { try { const b = S.settings().calendar && S.settings().calendar.board; return Array.isArray(b) ? b : DEFAULT_BOARD; } catch { return DEFAULT_BOARD; } };
/** Lesbar tekstfarge på en bakgrunnsfarge */
function textOn(hex) {
  const h = (hex || '#888').replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? '#1d1d1b' : '#fff';
}
const lapp = (t, title, cls, color, extra = '') => `<div class="lap ${cls}"${color ? ` style="--kc:${color};--kt:${textOn(color)}"` : ''}><span class="lap-t">${esc(t)}</span><span class="lap-x">${esc(title)}${extra}</span></div>`;
function lapperHtml(items, d) {
  const today = d.getDay();
  const fixed = boardRows().filter((r) => !r.days || r.days.includes(today)).map((r) => ({ t: r.t, html: lapp(r.t, r.title, 'fixed') }));
  const timed = items.filter((it) => !it.allDay && !T(it.kind).visitor && !['beskjed', 'bursdag', 'privat'].includes(it.kind) && it.start >= d && it.start < addDays(d, 1));
  const evs = timed.map((it) => ({ t: hm(it.start), html: `<button type="button" class="lap-btn" data-ev="${esc(it.key)}">${lapp(hm(it.start), it.title, 'ev', T(it.kind).c)}</button>` }));
  const line = [...fixed, ...evs].sort((a, b) => a.t.localeCompare(b.t)).map((x) => x.html).join('');
  const g = dayGroups(items, d);
  const side = (h, list, f) => (list.length ? `<h3>${h}</h3>${list.map(f).join('')}` : '');
  return `<div class="lap-wrap">
    <div class="lap-col">${line || '<p class="muted">Ingen faste punkter er satt opp. Admin kan legge dem inn under «Endre tavla».</p>'}</div>
    <div class="lap-side">
      ${side('Besøk i dag', g.besok, (it) => `<button type="button" class="lap-btn" data-ev="${esc(it.key)}">${lapp(it.allDay ? '' : hm(it.start), it.row && it.row.visitor ? `${T(it.kind).name} – ${it.row.visitor.name}` : it.title, 'ev visit', T(it.kind).c)}</button>`)}
      ${side('Påminnelser', g.beskjed, (it) => `<button type="button" class="lap-btn" data-ev="${esc(it.key)}">${lapp(it.allDay ? '' : hm(it.start), it.title, 'ev note', T(it.kind).c)}</button>`)}
      ${side('Bursdager', g.bursdag, (it) => lapp('', it.title, 'ev', T(it.kind).c))}
    </div>
  </div>`;
}

async function renderBoardSetup() {
  const rows = boardRows().map((r) => ({ ...r, days: r.days || [1, 2, 3, 4, 5] }));
  const WD = [[1, 'Man'], [2, 'Tir'], [3, 'Ons'], [4, 'Tor'], [5, 'Fre'], [6, 'Lør'], [0, 'Søn']];
  const draw = () => {
    ctx.root.innerHTML = `<div class="mt cal">
      <a class="back" href="#/kalender/tavle">‹ Tavlevisning</a>
      <div class="eyebrow">Kalender</div><h1 class="mt-h1">Endre tavla</h1>
      <p class="muted">De faste punktene på dagen. De vises svakt på tavla når «Lapper» er slått på, og dagens hendelser legges inn mellom dem i farge.</p>
      <section class="card cal-card">
        <table class="bt"><thead><tr><th>Tid</th><th>Punkt</th><th>Dager</th><th></th></tr></thead><tbody>
        ${rows.map((r, i) => `<tr data-i="${i}">
          <td><input type="time" class="bt-t" value="${esc(r.t)}"></td>
          <td><input class="bt-x" value="${esc(r.title)}" maxlength="40"></td>
          <td class="bt-d">${WD.map(([n, l]) => `<label title="${l}"><input type="checkbox" data-wd="${n}" ${r.days.includes(n) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</td>
          <td><button type="button" class="icon bt-del" data-del="${i}" aria-label="Fjern">×</button></td></tr>`).join('')}
        </tbody></table>
        <div class="cty-add"><button class="btn" id="bt-add">+ Ny rad</button><button class="btn" id="bt-reset" title="Tilbake til punktene fra Canva-tavla">Tilbakestill</button><span class="spacer"></span><button class="btn primary or" id="bt-save">Lagre tavla</button></div>
      </section>
    </div>`;
    const read = () => $$('.bt tbody tr').forEach((tr) => { const r = rows[+tr.dataset.i]; r.t = $('.bt-t', tr).value; r.title = $('.bt-x', tr).value.trim(); r.days = $$('[data-wd]', tr).filter((c) => c.checked).map((c) => +c.dataset.wd); });
    $$('[data-del]').forEach((b) => b.onclick = () => { read(); rows.splice(+b.dataset.del, 1); draw(); });
    $('#bt-add').onclick = () => { read(); rows.push({ t: '10:00', title: '', days: [1, 2, 3, 4, 5] }); draw(); const ins = $$('.bt-x'); ins[ins.length - 1].focus(); };
    $('#bt-reset').onclick = () => { rows.splice(0, rows.length, ...DEFAULT_BOARD.map((r) => ({ ...r }))); draw(); };
    $('#bt-save').onclick = () => {
      read();
      const clean = rows.filter((r) => r.t && r.title).sort((a, b) => a.t.localeCompare(b.t));
      S.settings().calendar = { ...(S.settings().calendar || {}), board: clean };
      S.saveSettings(); toast('Tavla er lagret'); ctx.go('#/kalender/tavle');
    };
  };
  draw();
}

// ---------- fellesbruker (kontor@): skriver navnet sitt, som i beskjeder og e-post (UX 20.12) ----------
const isSharedMe = () => {
  const e = String((ctx && ctx.me && ctx.me.email) || '').toLowerCase();
  let list = []; try { list = (S.settings().sharedAccounts || []).map((x) => String(x).toLowerCase()); } catch { /* */ }
  return /^kontor@/.test(e) || list.includes(e);
};
const sharedName = () => { try { return sessionStorage.getItem('hb_shared_name') || ''; } catch { return ''; } };
/** Navnet som lagres som «lagt inn av»/«registrert av». Fellesbrukeren blir spurt én gang (huskes til fanen lukkes). */
function needName() {
  if (!isSharedMe()) return Promise.resolve(ctx.me.display_name || ctx.me.email || '');
  if (sharedName()) return Promise.resolve(sharedName());
  return new Promise((res) => {
    const m = modal(`<h3>Hvem registrerer?</h3><p class="muted">Du er logget inn som fellesbruker. Skriv fornavnet ditt, så vet de andre hvem som la det inn.</p>
      <label class="cal-f">Ditt navn<input id="sn-n" autocomplete="off" placeholder="F.eks. Kari"></label>
      <div class="cal-acts"><span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>OK</button></div>`);
    let done = false;
    const ok = () => { const n = $('#sn-n', m.el).value.trim(); if (!n) { $('#sn-n', m.el).focus(); return; } try { sessionStorage.setItem('hb_shared_name', n); } catch { /* */ } done = true; m.close(); res(n); };
    $('[data-ok]', m.el).onclick = ok; $('#sn-n', m.el).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); ok(); } };
    $('[data-x]', m.el).onclick = () => { done = true; m.close(); res(''); };
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) res(''); } });
    obs.observe(document.body, { childList: true });
    setTimeout(() => $('#sn-n', m.el).focus(), 40);
  });
}

// ---------- oppmøte og ikke møtt ----------
async function setAttendance(r, val) {
  const by = val ? await needName() : '';
  if (val && !by) return false;
  const { error } = await sb().from('cal_events').update({ attendance: val, attendance_by: val ? by : '', attendance_at: val ? new Date().toISOString() : null }).eq('id', r.id);
  if (error) { toast(/attendance|schema cache/.test(error.message) ? 'Kjør 013_kalender_besok.sql først (se KALENDER.md)' : 'Kunne ikke lagre: ' + error.message); return false; }
  if (r.visitor_id) await sb().from('cal_visitors').update({ updated_at: new Date().toISOString() }).eq('id', r.visitor_id);
  r.attendance = val; r.attendance_by = val ? by : '';
  return true;
}
function openVisitorFor(r, it, redraw) {
  const m = modal(`<div class="cal-dhead"><b>Navn og telefon – ${esc(it.title)}</b><button class="icon cal-x" data-close aria-label="Lukk">×</button></div>
    <div class="cal-frow"><label class="cal-f">Navn<input id="av-n" maxlength="40" placeholder="Fornavn og initialer"></label><label class="cal-f">Telefon<input id="av-p" type="tel" maxlength="20"></label></div>
    <label class="check cal-vok"><input type="checkbox" id="av-ok"> Kan kontaktes hvis personen ikke kommer <small class="muted">(spurt muntlig)</small></label>
    <small class="muted">Blir bare i Kontor, ikke i Outlook.</small>
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-close>Avbryt</button><button class="btn primary or" id="av-save">Lagre</button></div>`);
  $$('[data-close]', m.el).forEach((b) => b.onclick = m.close);
  $('#av-n', m.el).onblur = (e) => { e.target.value = fmtName(e.target.value); };
  $('#av-save', m.el).onclick = async () => {
    const name = fmtName($('#av-n', m.el).value), phone = normPhone($('#av-p', m.el).value), consent = $('#av-ok', m.el).checked;
    if (!name && !phone) return $('#av-n', m.el).focus();
    const by = await needName();
    const ins = await sb().from('cal_visitors').insert({ house_id: ctx.house.id, name, phone, consent, ...(consent ? { consent_by: by, consent_at: new Date().toISOString() } : {}) }).select('id').single();
    if (ins.error) return toast(/cal_visitors|schema cache/.test(ins.error.message) ? 'Kjør 013_kalender_besok.sql først (se KALENDER.md)' : ins.error.message);
    const u = await sb().from('cal_events').update({ visitor_id: ins.data.id }).eq('id', r.id);
    if (u.error) return toast(u.error.message);
    toast('Lagret'); m.close(); redraw();
  };
}

async function renderNoShow() {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const q = sb() ? await sb().from('cal_events').select('*').eq('house_id', ctx.house.id).eq('attendance', 'ikke').gte('starts_at', since).order('starts_at', { ascending: false }) : { data: [], error: null };
  const missing = q.error && /attendance|schema cache|does not exist/.test(q.error.message || '');
  const rows = q.data || [];
  const vids = [...new Set(rows.map((r) => r.visitor_id).filter(Boolean))];
  const vmap = new Map();
  if (vids.length) { const v = await sb().from('cal_visitors').select('*').in('id', vids); (v.data || []).forEach((x) => vmap.set(x.id, x)); }
  const vt = types().filter((t) => t.visitor);
  const groups = vt.map((t) => ({ t, list: rows.filter((r) => (r.kind || r.auto_kind) === t.key) })).filter((g) => g.list.length || !g.t.system);
  const lastLog = (v) => (v && v.log && v.log.length ? v.log[v.log.length - 1] : null);
  const done = (v) => { const l = lastLog(v); return l && (l.what === 'Ny tid booket' || l.what === 'Ferdig'); };
  const card = (r) => {
    const v = vmap.get(r.visitor_id), l = lastLog(v);
    return `<div class="ns-row${done(v) ? ' done' : ''}" data-id="${r.id}">
      <div class="ns-main"><b>${esc(v ? v.name || '(uten navn)' : r.title)}</b><span class="muted">${esc(cap(dayLabel(new Date(r.starts_at))))}</span></div>
      <div class="ns-ph">${!v ? '<span class="muted">Ingen kontaktinfo registrert</span>' : v.consent ? (v.phone ? `<a href="tel:${esc(v.phone)}">${esc(v.phone)}</a>` : '<span class="muted">Ingen telefon</span>') : '<span class="muted">Ikke samtykke – skal ikke kontaktes</span>'}</div>
      <div class="ns-log">${l ? `<span class="muted">${esc(l.what)} · ${esc(new Date(l.at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }))}${l.by ? ' · ' + esc(l.by) : ''}</span>` : ''}</div>
      ${v && v.consent ? `<div class="ns-acts">${['Ringt', 'Ikke svar', 'Ny tid booket', 'Ferdig'].map((w) => `<button type="button" class="btn sm" data-log="${w}" data-v="${v.id}">${w}</button>`).join('')}<button type="button" class="btn sm primary" data-book="${r.id}">Book ny tid</button></div>` : ''}
    </div>`;
  };
  ctx.root.innerHTML = `<div class="mt cal">
    <a class="back" href="#/kalender/dag/${ymd(new Date())}">‹ Kalender</a>
    <div class="eyebrow">Kalender</div><h1 class="mt-h1">Ikke møtt</h1>
    <p class="muted">De som ikke møtte de siste 30 dagene. Bare de som har sagt ja til å bli kontaktet viser telefonnummer. Loggfør når dere ringer, så ingen ringer samme person to ganger.</p>
    ${missing ? '<p class="warn-local">Kjør <code>013_kalender_besok.sql</code> først (se KALENDER.md).</p>' : ''}
    ${groups.map((g) => `<section class="card cal-card ns-sec" style="--kc:${g.t.c}"><h2><i></i>${esc(g.t.name)} <span class="muted">${g.list.filter((r) => !done(vmap.get(r.visitor_id))).length}</span></h2>
      ${g.list.length ? g.list.map(card).join('') : '<p class="muted">Ingen.</p>'}</section>`).join('')}
    <p class="muted cal-tip">Merk oppmøte i Dagsplan (✓ / ✗) eller ved å åpne avtalen.</p>
  </div>`;
  $$('[data-log]').forEach((b) => b.onclick = async () => {
    const v = vmap.get(b.dataset.v); if (!v) return;
    const log = [...(v.log || []), { at: new Date().toISOString(), by: ctx.me.display_name || ctx.me.email || '', what: b.dataset.log }];
    const { error } = await sb().from('cal_visitors').update({ log, updated_at: new Date().toISOString() }).eq('id', v.id);
    if (error) return toast(error.message);
    toast(`Loggført: ${b.dataset.log}`); renderNoShow();
  });
  $$('[data-book]').forEach((b) => b.onclick = () => {
    const r = rows.find((x) => x.id === b.dataset.book); if (!r) return;
    openEditor(null, renderNoShow, new Date(), { kind: r.kind || r.auto_kind, visitor: vmap.get(r.visitor_id) });
  });
}

// ---------- møter fra Kontor → kalender og Outlook ----------
let mctx = null; const mtTimers = new Map(); let deps0 = null;
/** Kalles fra app.js når kalenderen er i bruk: møter som lagres, legges i kalenderen og i Outlook (kontor@). */
export function linkMeetings(c) {
  if (mctx) return; mctx = c;
  S.onMeetingChange((m, gone) => {
    if (!meetingsToOutlook()) return;
    clearTimeout(mtTimers.get(m.id));
    mtTimers.set(m.id, setTimeout(() => { mtTimers.delete(m.id); syncMeeting(m, gone).catch((e) => console.warn('Kalender: møte', e)); }, gone ? 300 : 4000));
  });
  // én gang i blant: legg kommende møter som ikke ligger i kalenderen ennå
  setTimeout(() => sweepMeetings().catch(() => null), 8000);
}
async function sweepMeetings() {
  if (!meetingsToOutlook() || !sb()) return;
  const key = 'hb_cal_sweep_' + mctx.house.id;
  try { if (Date.now() - (+localStorage.getItem(key) || 0) < 6 * 3600e3) return; localStorage.setItem(key, String(Date.now())); } catch { /* */ }
  const { data, error } = await sb().from('cal_events').select('meeting_id').eq('house_id', mctx.house.id).not('meeting_id', 'is', null);
  if (error) return;
  const have = new Set((data || []).map((r) => r.meeting_id));
  const today = ymd(new Date()), until = ymd(addDays(new Date(), 60));
  for (const m of S.listMeetings().filter((x) => x.date >= today && x.date <= until && !have.has(x.id) && x.status !== 'done')) await syncMeeting(m, false);
}
const meetTitle = (m) => {
  const ty = MEETING_TYPES[m.type] || {};
  const dep = m.deptId && deps0 ? deps0.find((d) => d.id === m.deptId) : null;
  return m.title || (dep ? `${ty.name || 'Møte'} – ${dep.name}` : ty.name || 'Møte');
};
async function syncMeeting(m, gone) {
  const hid = mctx.house.id;
  if (!deps0) deps0 = await api.listDepartments(hid).catch(() => []);
  const { data: row, error } = await sb().from('cal_events').select('*').eq('house_id', hid).eq('meeting_id', m.id).maybeSingle();
  if (error) return;
  if (gone || m.cancelled) {
    if (row) { if (row.outlook_id) await invoke({ action: 'unpush', event_id: row.id }, hid).catch(() => null); await sb().from('cal_events').delete().eq('id', row.id); }
    return;
  }
  if (!m.date || !m.time) return;
  const ty = MEETING_TYPES[m.type] || {};
  const st = parseDay(m.date); const [h, mi] = m.time.split(':').map(Number); st.setHours(h || 0, mi || 0);
  if (!row && st < new Date(Date.now() - 6 * 3600e3)) return; // gamle møter legges ikke inn
  const en = new Date(st.getTime() + (+(m.duration || ty.duration || 60)) * 60e3);
  const fields = {
    title: meetTitle(m), location: m.location || DEFAULT_PLACE, starts_at: st.toISOString(), ends_at: en.toISOString(), all_day: false,
    kind: 'kontormote', auto_kind: 'kontormote', body: [m.description || '', m.teamsUrl ? `Teams: ${m.teamsUrl}` : ''].filter(Boolean).join('\n\n'),
    invite: (m.invite || []).filter((a) => a.email).map(({ name, email }) => ({ name, email })),
  };
  const same = row && ['title', 'location', 'body'].every((k) => (row[k] || '') === fields[k]) && Date.parse(row.starts_at) === st.getTime() && Date.parse(row.ends_at) === en.getTime()
    && JSON.stringify(row.invite || []) === JSON.stringify(fields.invite) && row.outlook_state === 'ok';
  if (same) return;
  let id = row && row.id;
  if (row) { const u = await sb().from('cal_events').update(fields).eq('id', row.id); if (u.error) return; }
  else {
    const ins = await sb().from('cal_events').insert({ ...fields, house_id: hid, origin: 'kontor', meeting_id: m.id, created_by: mctx.me.display_name || mctx.me.email || '' }).select('id').single();
    if (ins.error) return; id = ins.data.id;
  }
  await invoke({ action: 'push', event_id: id }, hid).catch((e) => console.warn('Kalender: Outlook', e.message));
}

// ---------- detaljer og innlegging ----------
function bindCommon(items, redraw, date) {
  const byKey = new Map(items.map((x) => [x.key, x]));
  $$('[data-ev]').forEach((b) => {
    b.onclick = () => { const it = byKey.get(b.dataset.ev); if (it) openDetail(it, redraw); };
    // høyreklikk (PC) eller langt trykk (mobil): book neste avtale
    b.addEventListener('contextmenu', (e) => { const it = byKey.get(b.dataset.ev); if (it && T(it.kind).visitor && it.row) { e.preventDefault(); ctxMenu(e.clientX, e.clientY, it, redraw); } });
    let lt = null;
    b.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; lt = setTimeout(() => { const it = byKey.get(b.dataset.ev); if (it && T(it.kind).visitor && it.row) { b.dataset.lp = '1'; ctxMenu(e.clientX, e.clientY, it, redraw); } }, 550); });
    ['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach((ev) => b.addEventListener(ev, (e) => { if (ev === 'pointermove' && Math.abs(e.movementX) + Math.abs(e.movementY) < 4) return; clearTimeout(lt); }));
    b.addEventListener('click', (e) => { if (b.dataset.lp) { e.stopImmediatePropagation(); delete b.dataset.lp; } }, true);
  });
  // UX 19.12: i helgen vises uka som kommer – da foreslås mandag, ikke en dag som ikke vises
  const nb = $('#cal-new'); if (nb) nb.onclick = () => openEditor(null, redraw, date && date.getDay() % 6 === 0 && /^#\/kalender\/?$/.test(location.hash) ? addDays(monday(date), 7) : date);
  const ci = $('[data-checkin]'); if (ci) ci.onclick = (e) => { e.preventDefault(); printCheckin(); };
  drawBookingBar(redraw);
}

function modal(html, cls = '', dirty = null) {
  const back = document.activeElement;
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg cal-modal-bg';
  bg.innerHTML = `<div class="pu-modal cal-modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(bg);
  const box = bg.firstElementChild, hd = box.querySelector('h2, h3, .cal-badge, .cal-ask');
  if (hd) box.setAttribute('aria-label', hd.textContent.trim().slice(0, 80));
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); setTimeout(() => { if (back && back.isConnected && back.focus) back.focus(); }, 0); };
  // Esc og klikk utenfor spør først hvis noe er fylt ut (UX 20.12)
  const soft = () => { if (dirty && dirty() && !confirm('Lukke uten å lagre? Det du har skrevet forsvinner.')) return; close(); };
  const key = (e) => {
    if (e.key === 'Escape') { if (document.querySelector('.cal-modal-bg:last-of-type') === bg) soft(); return; }
    if (e.key !== 'Tab') return; // fokus blir i vinduet
    const f = [...box.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
    if (!f.length) return; const i = f.indexOf(document.activeElement);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  };
  document.addEventListener('keydown', key);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) soft(); });
  setTimeout(() => { if (!box.contains(document.activeElement)) { const f = box.querySelector('input:not([type=hidden]), button:not(.cal-x)'); if (f) f.focus(); } }, 30);
  return { el: box, close };
}
const whenText = (it) => {
  if (it.allDay) { const last = addDays(it.end, -1); return ymd(last) === ymd(it.start) ? cap(dayLabel(it.start)) : `${cap(dayLabel(it.start))} – ${dayLabel(last)}`; }
  return `${cap(dayLabel(it.start))} kl. ${hm(it.start)}–${hm(it.end)}`;
};
const mailName = (mb) => { const m = people.members().find((x) => (x.email || '').toLowerCase() === mb); return m ? m.display_name : mb; };

function openDetail(it, redraw) {
  if (it.src === 'tavle') { ctx.go(`#/kalender/dag/${ymd(it.start)}`); return; }  // TAVLE
  const r = it.row || {};
  const k = KINDS[it.kind] || KINDS.annet;
  const outlookRefs = [it, ...it.copies].filter((x) => x.src === 'outlook').flatMap((x) => Object.keys((x.row && x.row.refs) || {}));
  const canKind = (it.src === 'outlook' || it.src === 'kontor') && !it.meetingLinked;
  const vis = T(it.kind).visitor && r.id;
  const v = r.visitor;
  const started = it.start <= new Date();
  const m = modal(`
    <div class="cal-dhead" style="--kc:${k.c}"><span class="cal-badge">${esc(k.name)}</span><button class="icon cal-x" data-close aria-label="Lukk">×</button></div>
    <h2>${esc(it.title)}</h2>
    <p class="cal-when">${esc(whenText(it))}${r.repeat ? ` · gjentas ${r.repeat === 'yearly' ? 'hvert år' : 'hver uke'}` : ''}</p>
    ${it.cancelled ? '<p class="warn-local">Avlyst i Outlook</p>' : ''}
    ${it.location ? `<p><b>Sted:</b> ${esc(it.location)}</p>` : ''}
    ${r.host ? `<p><b>Vert:</b> ${esc(r.host)}</p>` : ''}
    ${r.organizer ? `<p><b>Lagt inn av:</b> ${esc(r.organizer)}</p>` : r.created_by ? `<p><b>Lagt inn av:</b> ${esc(r.created_by)}</p>` : ''}
    ${it.who ? `<p><b>Ansvarlig:</b> ${esc(it.who)}</p>` : ''}
    ${(r.attendees || []).length ? `<p><b>Invitert:</b> ${esc(r.attendees.map((a) => a.name || a.email).join(', '))}</p>` : ''}
    ${it.body ? `<div class="cal-body">${esc(it.body).replace(/\n/g, '<br>')}</div>` : ''}
    ${it.url ? `<p><a class="btn" href="${esc(it.url)}" target="_blank" rel="noopener">Åpne i Teams</a></p>` : ''}
    ${it.src === 'kontor' && r.outlook_state === 'ok' ? `<p class="cal-ol ok">I Outlook-kalenderen ${esc(r.outlook_mailbox || '')}${(r.invite || []).length ? ` · invitert: ${esc(r.invite.map((a) => a.name || a.email).join(', '))}` : ''}</p>` : ''}
    ${it.src === 'kontor' && r.outlook_state === 'error' ? `<p class="cal-ol err">Kom ikke inn i Outlook: ${esc(r.outlook_error || '')} <button class="btn sm" id="cd-retry">Prøv igjen</button></p>` : ''}
    ${outlookRefs.length ? `<p class="muted cal-src">Fra Outlook – ligger i ${esc([...new Set(outlookRefs)].map(mailName).join(', '))}</p>` : ''}
    ${it.copies.length ? `<p class="muted cal-src">${it.copies.length + 1} like avtaler er vist som én${it.copies.some((x) => x.src === 'mote' || it.src === 'mote') ? ' (Outlook-avtalen og møtet i Kontor)' : ''}.</p>` : ''}
    ${it.kind === 'beskjed' && it.src === 'outlook' && r.auto_kind === 'beskjed' && !r.kind ? '<p class="muted cal-src">Kontor viser denne som beskjed fordi ingen andre er invitert. Endre typen under hvis det er et møte.</p>' : ''}
    ${vis ? `<div class="cal-visbox">
      ${v ? `<p><b>${esc(v.name || '(uten navn)')}</b>${v.phone ? ` · <a href="tel:${esc(v.phone)}">${esc(v.phone)}</a>` : ''}</p>
        <p class="muted cal-src">${v.consent ? `Kan kontaktes hvis personen ikke kommer (samtykke ${esc(new Date(v.consent_at || v.created_at).toLocaleDateString('nb-NO'))}${v.consent_by ? ', registrert av ' + esc(v.consent_by) : ''})` : 'Har ikke sagt ja til å bli kontaktet ved no-show'}</p>`
        : `<p class="muted">Ingen navn eller telefon registrert.</p>${it.src === 'outlook' ? '<button type="button" class="btn sm" id="cd-addv">Legg til navn og telefon</button>' : ''}`}
      ${started ? `<div class="cal-att"><span>Oppmøte:</span>
        <button type="button" class="btn sm${r.attendance === 'kom' ? ' on ok' : ''}" data-att="kom">Kom</button>
        <button type="button" class="btn sm${r.attendance === 'ikke' ? ' on no' : ''}" data-att="ikke">Møtte ikke</button>
        ${r.attendance ? `<small class="muted">${esc(r.attendance_by || '')}</small>` : ''}</div>` : ''}
    </div>` : ''}
    ${it.meetingLinked ? '<p class="muted cal-src">Møtet styres fra Møter i Kontor. Endrer du tid, sted eller inviterte der, oppdateres Outlook.</p>' : ''}
    ${canKind ? `<div class="cal-row"><label>Type <select id="cd-kind">${[...newTypes().map((t) => t.key), 'teams', ...(newTypes().some((t) => t.key === it.kind) || it.kind === 'teams' ? [] : [it.kind])].map((x) => `<option value="${x}" ${x === it.kind ? 'selected' : ''}>${esc(T(x).name)}</option>`).join('')}</select></label></div>` : ''}
    <div class="cal-acts">
      ${it.link ? `<a class="btn primary" href="${it.link}">${it.src === 'oppgave' ? 'Gå til oppgaver' : it.src === 'arr' ? 'Åpne arrangementet' : 'Åpne møtet'}</a>` : ''}
      ${vis && v && nextKind(it.kind) ? `<button class="btn primary" id="cd-next">Book ${esc(T(nextKind(it.kind)).name.toLowerCase())}</button>` : ''}
      ${vis && v && !nextKind(it.kind) ? '<a class="btn" href="#/kalender/besokende">Til oppfølging</a>' : ''}
      ${it.src === 'kontor' && !it.meetingLinked ? '<button class="btn" id="cd-edit">Rediger</button><button class="btn danger" id="cd-del">Slett</button>' : ''}
      ${canKind ? `<button class="btn" id="cd-hide" title="Avtalen vises ikke i Kontor, men blir liggende i Outlook">${it.hidden ? 'Vis i Kontor igjen' : 'Skjul i Kontor'}</button>` : ''}
      <span class="spacer"></span><button class="btn" data-close>Lukk</button>
    </div>`);
  $$('[data-close]', m.el).forEach((b) => b.onclick = m.close);
  const upd = async (patch, msg) => {
    const { error } = await sb().from('cal_events').update(patch).eq('id', it.id);
    if (error) return toast('Kunne ikke lagre: ' + error.message);
    toast(msg); m.close(); redraw();
  };
  const ks = $('#cd-kind', m.el); if (ks) ks.onchange = () => upd({ kind: ks.value === (r.auto_kind || '') && it.src === 'outlook' ? null : ks.value }, 'Typen er endret');
  const hb = $('#cd-hide', m.el); if (hb) hb.onclick = () => upd({ hidden: !it.hidden }, it.hidden ? 'Vises igjen' : 'Skjult i Kontor – ligger fortsatt i Outlook');
  const eb = $('#cd-edit', m.el); if (eb) eb.onclick = () => { m.close(); openEditor(r, redraw); };
  $$('[data-att]', m.el).forEach((b) => b.onclick = async () => {
    const val = r.attendance === b.dataset.att ? '' : b.dataset.att;
    const ok = await setAttendance(r, val);
    if (ok) {
      const nk = val === 'kom' && v ? nextKind(it.kind) : null;
      const undo = { label: 'Angre', run: async () => { if (await setAttendance(r, '')) { toast('Oppmøte fjernet'); redraw(); } } };
      toast(val === 'ikke' ? (v && v.consent ? 'Merket «Møtte ikke» – ligger nå på lista «Ikke møtt»' : 'Merket «Møtte ikke»') : val ? `Merket «Kom»${nk ? ` – book ${T(nk).name.toLowerCase()}?` : ''}` : 'Oppmøte fjernet',
        nk ? { label: `Book ${T(nk).name.toLowerCase()}`, run: () => bookNext(v, nk, redraw) } : val ? undo : null);
      m.close(); redraw();
    }
  });
  const nx = $('#cd-next', m.el); if (nx) nx.onclick = () => { m.close(); bookNext(v, nextKind(it.kind), redraw); };
  const av = $('#cd-addv', m.el); if (av) av.onclick = () => { m.close(); openVisitorFor(r, it, redraw); };
  const rb = $('#cd-retry', m.el); if (rb) rb.onclick = async () => {
    rb.disabled = true;
    try { await invoke({ action: 'push', event_id: it.id }); toast('Lagt i Outlook'); m.close(); redraw(); } catch (e) { toast(e.message); rb.disabled = false; }
  };
  const db = $('#cd-del', m.el); if (db) db.onclick = async () => {
    const inOl = r.outlook_id;
    if (!confirm(inOl ? `Slette «${it.title}»? Den slettes også fra Outlook-kalenderen${(r.invite || []).length ? ', og de inviterte får beskjed om at den er avlyst' : ''}.` : `Slette «${it.title}»?`)) return;
    if (inOl) { try { await invoke({ action: 'unpush', event_id: it.id }); } catch (e) { if (!confirm(`Fikk ikke slettet den i Outlook (${e.message}). Slette den bare i Kontor?`)) return; } }
    const { error } = await sb().from('cal_events').delete().eq('id', it.id);
    if (error) return toast('Kunne ikke slette: ' + error.message);
    toast('Slettet'); m.close(); redraw();
  };
}


function openEditor(r, redraw, date, opt = {}) {
  const isNew = !r;
  const fromSlot = !!opt.time;
  let kind = (r && (r.kind || r.auto_kind)) || opt.kind || (fromSlot ? (pref().lastKind || 'omvisning') : 'mote');  // UX 19.12: ny avtale starter på Møte, ikke Påminnelse
  if (isNew && !newTypes().some((t) => t.key === kind)) kind = (newTypes()[0] || {}).key || 'annet';
  const st = r ? (r.all_day ? parseDay(r.starts_at.slice(0, 10)) : new Date(r.starts_at)) : (date || new Date());
  const en = r && r.ends_at ? (r.all_day ? addDays(parseDay(r.ends_at.slice(0, 10)), -1) : new Date(r.ends_at)) : null;
  const m = modal(`
    <div class="cal-dhead"><b>${isNew ? 'Ny avtale i kalenderen' : 'Endre avtalen'}</b><button class="icon cal-x" data-close aria-label="Lukk">×</button></div>
    <div class="seg cal-kinds" id="ce-kind">${[...newTypes(), ...(newTypes().some((t) => t.key === kind) ? [] : [T(kind)])].map((t) => `<button type="button" data-k="${esc(t.key)}" style="--kc:${t.c}" class="${t.key === kind ? 'on' : ''}">${esc(t.name)}</button>`).join('')}</div>
    <div class="cal-vis" id="ce-vis" hidden>
      <div class="cal-frow">
        <label class="cal-f">Navn<input id="ce-vname" maxlength="40" placeholder="Fornavn og initialer, f.eks. Kari N." autocomplete="off"></label>
        <label class="cal-f">Telefon<input id="ce-vphone" type="tel" maxlength="20" placeholder="8 siffer" autocomplete="off"></label>
      </div>
      <label class="check cal-vok"><input type="checkbox" id="ce-vok"> Kan kontaktes hvis personen ikke kommer <small class="muted">${isNew && opt.visitor && opt.visitor.consent ? (opt.visitor.id ? '(sa ja tidligere – blir med på lista «Ikke møtt»)' : '(samtykket i skjemaet på nettsiden – blir med på lista «Ikke møtt»)') : '(spurt muntlig – blir med på lista «Ikke møtt»)'}</small></label>
      <p class="cal-vfound" id="ce-vfound" hidden></p>
      <div class="cal-frow ce-x">
        <label class="cal-f">Vert<select id="ce-host"><option value="">Ingen valgt</option>${people.members().map((x) => `<option ${r && r.host === x.display_name ? 'selected' : ''}>${esc(x.display_name)}</option>`).join('')}</select></label>
        <label class="check cal-sms" title="Kommer når SMS-leverandør er på plass"><input type="checkbox" disabled> SMS-påminnelse dagen før <span class="cal-soon">kommer</span></label>
      </div>
      <small class="muted ce-x">Telefonnummeret blir bare i Kontor, aldri i Outlook. Kortet slettes automatisk etter 90 dager uten aktivitet.</small>
    </div>
    <div class="cal-qm" id="ce-qm" hidden>
      <label class="check"><input type="checkbox" id="ce-qmon" checked> Lag et fritt møte i Kontor som kan planlegges</label>
      <label class="cal-f">Sted<input id="ce-place" value="${esc(DEFAULT_PLACE)}" maxlength="120"></label>
      <small class="muted">Møtet legges i kalenderen og i Outlook${target() ? ` (${esc(target())})` : ''}. De inviterte får invitasjon med tid og sted. Planleggingen gjøres under Møter.</small>
    </div>
    <label class="cal-f ce-titlel">Tittel<input id="ce-title" value="${esc(r ? r.title : opt.title || '')}" maxlength="200"></label>
    <div class="cal-frow ce-when">
      <div class="ce-mcal" id="ce-mcal"></div>
      <label class="cal-f ce-datel">Dato<input type="date" id="ce-date" value="${ymd(st)}"></label>
      <label class="check cal-ad"><input type="checkbox" id="ce-allday"> Hele dagen</label>
      <div class="ce-side"><div class="ce-std" id="ce-std"></div><div class="ce-annet" id="ce-annet"></div><div class="ce-day" id="ce-day"></div></div>
      <label class="cal-f ce-tm">Fra<input type="time" id="ce-from" value="${r && !r.all_day ? hm(st) : opt.time || '10:00'}"></label>
      <label class="cal-f ce-tm ce-to">Til<input type="time" id="ce-to" value="${en && !r.all_day ? hm(en) : addMin(opt.time || '10:00', 60)}"></label>
      <label class="cal-f ce-ad">Til og med<input type="date" id="ce-dateto" value="${en && r.all_day ? ymd(en) : ''}"></label>
    </div>
    <label class="cal-f" id="ce-repl">Gjentas<select id="ce-repeat"><option value="">Nei</option><option value="weekly">Hver uke</option><option value="yearly">Hvert år</option></select></label>
    <button type="button" class="link-add ce-morebtn" id="ce-more">Flere valg (vert) ▾</button>
    <label class="cal-f"><span id="ce-bodyl">Notat</span><textarea id="ce-body" rows="${!r && opt.body ? 6 : 3}">${esc(r ? r.body : opt.body || '')}</textarea></label>
    <p class="muted cal-note" id="ce-note"></p>
    ${target() || (r && r.outlook_id) ? `<div class="cal-olbox ce-x">
      <label class="check"><input type="checkbox" id="ce-ol"> Legg også i Outlook-kalenderen <b>${esc((r && r.outlook_mailbox) || target())}</b></label>
      <div class="cal-inv" id="ce-inv"></div>
    </div>` : ''}
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-close>Avbryt</button><button class="btn primary or" id="ce-save">${isNew ? 'Legg inn' : 'Lagre'}</button></div>`, '', () => edSnap !== null && edState() !== edSnap);
  const edState = () => [...m.el.querySelectorAll('input, textarea, select')].map((x) => (x.type === 'checkbox' ? x.checked : x.value)).join('|');
  let edSnap = null; setTimeout(() => { edSnap = edState(); }, 500);
  $$('[data-close]', m.el).forEach((b) => b.onclick = m.close);
  // Standardtider (f.eks. omvisning 09:30 / 13:30): annet tidspunkt krever et bevisst klikk
  let stdPick = null; // '09:30' | 'annet' | null
  const drawStd = () => {
    const h = T(kind), host = $('#ce-std', m.el), ad = $('#ce-allday', m.el).checked;
    const times = (h.times || []).filter(Boolean);
    host.hidden = ad || !times.length;
    if (host.hidden) { stdPick = 'annet'; return; }
    const taken = takenTimes[$('#ce-date', m.el).value] || {};
    host.innerHTML = isSimple()
      ? `<span class="cal-flab">Tid</span><div class="seg ce-stdb">${times.map((t) => `<button type="button" data-std="${t}" class="${stdPick === t ? 'on' : ''}${taken[t] ? ' taken' : ''}" ${taken[t] ? 'title="Det er allerede en omvisning da"' : ''}>${t}</button>`).join('')}</div>
         <button type="button" data-std="annet" class="ce-annetb${stdPick === 'annet' ? ' on' : ''}">Annet tidspunkt</button>`
      : `<span class="cal-flab">Tid</span><div class="seg ce-stdb">${times.map((t) => `<button type="button" data-std="${t}" class="${stdPick === t ? 'on' : ''}">${t}</button>`).join('')}<button type="button" data-std="annet" class="${stdPick === 'annet' ? 'on' : ''}">Annet tidspunkt</button></div>`;
    $$('.ce-tm', m.el).forEach((x) => x.hidden = stdPick !== 'annet');
    $$('[data-std]', host).forEach((b) => b.onclick = () => {
      stdPick = b.dataset.std;
      if (stdPick !== 'annet') { $('#ce-from', m.el).value = stdPick; $('#ce-to', m.el).value = addMin(stdPick, h.dur || 60); }
      drawStd();
    });
  };
  const setKind = (k, init) => {
    kind = k; const h = T(k);
    $$('#ce-kind [data-k]', m.el).forEach((b) => b.classList.toggle('on', b.dataset.k === k));
    $('#ce-title', m.el).placeholder = h.ph || 'Tittel';
    $('#ce-note', m.el).textContent = h.note || '';
    if (isNew) {
      $('#ce-allday', m.el).checked = !!h.allDay;
      $('#ce-repeat', m.el).value = h.repeat || '';
      if (!h.allDay) $('#ce-to', m.el).value = addMin($('#ce-from', m.el).value || '10:00', h.dur || 60);
    }
    const from = $('#ce-from', m.el).value;
    stdPick = (h.times || []).includes(from) && (isNew || !r.all_day) ? from : (r && !r.all_day ? 'annet' : null);
    const ob = $('#ce-ol', m.el); if (ob && isNew && !init) { ob.checked = !h.noOutlook; ob.dispatchEvent(new Event('change')); }
    applySimple();
    sync();
  };
  // FORENKLET (omvisning): navn, telefon, kan kontaktes, minikalender + tid på én linje. Alltid fast varighet, ingen «hele dagen».
  let overrideDay = null, mcalMonth = null, monthItems = [];
  const takenTimes = {};
  const isSimple = () => !!T(kind).simple;
  const drawMcal = async () => {
    const host = $('#ce-mcal', m.el); if (!isSimple()) { host.innerHTML = ''; return; }
    const sel = $('#ce-date', m.el).value || ymd(new Date());
    if (!mcalMonth) { const x = parseDay(sel); mcalMonth = new Date(x.getFullYear(), x.getMonth(), 1); }
    const first = mcalMonth, start = addDays(first, -((first.getDay() + 6) % 7)), end = addDays(start, 42);
    const counts = {};
    try {
      const { items } = await itemsFor(start, end, { hidden: true });
      monthItems = items.filter((x) => x.id !== (r && r.id));
      monthItems.filter((x) => x.kind === kind).forEach((x) => { const k = ymd(x.start); counts[k] = (counts[k] || 0) + 1; if (!x.allDay) { takenTimes[k] = takenTimes[k] || {}; takenTimes[k][hm(x.start)] = true; } });
    } catch { /* uten tall: bare kalenderen */ }
    drawDay(); drawStd();
    const max = T(kind).max || 2, tday = ymd(new Date());
    host.innerHTML = `<div class="mc-h"><button type="button" class="icon" data-mc="-1" aria-label="Forrige måned">‹</button><b>${MND[first.getMonth()][0].toUpperCase() + MND[first.getMonth()].slice(1)} ${first.getFullYear()}</b><button type="button" class="icon" data-mc="1" aria-label="Neste måned">›</button></div>
      <div class="mc-g">${['ma', 'ti', 'on', 'to', 'fr', 'lø', 'sø'].map((x) => `<span class="mc-w">${x}</span>`).join('')}${Array.from({ length: 42 }, (_, i) => {
        const d = addDays(start, i), k = ymd(d), n = counts[k] || 0;
        const cls = [d.getMonth() !== first.getMonth() ? 'out' : '', k < tday ? 'past' : '', k === tday ? 'today' : '', k === sel ? 'sel' : '', d.getDay() % 6 === 0 ? 'we' : ''].join(' ');
        const lab = `${dayLabel(d)}${n ? (n >= max ? ', fullt' : `, ${n} ${n === 1 ? T(kind).name.toLowerCase() : 'stk.'}`) : ''}`;
        return `<button type="button" class="mc-d ${cls}" data-d="${k}" tabindex="${k === sel ? 0 : -1}" aria-pressed="${k === sel}" aria-label="${esc(lab)}" title="${n ? `${n} ${n === 1 ? T(kind).name.toLowerCase() : 'stk.'} denne dagen` : ''}">${d.getDate()}${n ? `<i class="mq ${n >= max ? 'full' : 'half'}"></i>` : ''}</button>`;
      }).join('')}</div>
      <p class="mc-leg"><i class="mq half"></i> ${/^\d/.test(T(kind).name) ? 'noen booket' : '1 ' + esc(T(kind).name.toLowerCase())} <i class="mq full"></i> fullt (${max})</p>`;
    $$('[data-mc]', host).forEach((b) => b.onclick = () => { mcalMonth = new Date(first.getFullYear(), first.getMonth() + +b.dataset.mc, 1); drawMcal(); });
    // UX 20.12: ett tabulatorstopp i minikalenderen, piltastene flytter (Enter/mellomrom velger)
    const g = $('.mc-g', host); if (g) g.onkeydown = (e) => {
      const st = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]; if (!st) return;
      const bs = $$('.mc-d', g), i = bs.indexOf(document.activeElement); if (i < 0) return;
      const nb = bs[Math.max(0, Math.min(bs.length - 1, i + st))]; e.preventDefault();
      bs.forEach((x) => { x.tabIndex = -1; }); nb.tabIndex = 0; nb.focus();
    };
    if (!$('.mc-d[tabindex="0"]', host)) { const f = $('.mc-d:not(.out)', host); if (f) f.tabIndex = 0; }
    $$('[data-d]', host).forEach((b) => b.onclick = async () => {
      const k = b.dataset.d, n = counts[k] || 0;
      if (n >= max && overrideDay !== k) {
        const go = await ask(`Det er allerede ${n} av typen «${T(kind).name}» ${dayLabel(parseDay(k))}. Maks er ${max} per dag. Overstyre?`, [['Avbryt', ''], ['Overstyr', 'ok']]);
        if (go !== 'ok') return;
        overrideDay = k;
      }
      $('#ce-date', m.el).value = k; $('#ce-date', m.el).dispatchEvent(new Event('change'));
      if (parseDay(k).getMonth() !== first.getMonth()) mcalMonth = new Date(parseDay(k).getFullYear(), parseDay(k).getMonth(), 1);
      // valgt tid er tatt den nye dagen: gå til en ledig standardtid
      const tk = takenTimes[k] || {}; if (stdPick && stdPick !== 'annet' && tk[stdPick]) { const free = (T(kind).times || []).find((t) => !tk[t]); if (free) { stdPick = free; $('#ce-from', m.el).value = free; $('#ce-to', m.el).value = addMin(free, T(kind).dur || 30); } }
      drawMcal();
    });
  };
  // Hva som skjer den valgte dagen, så man ser om det passer
  const drawDay = () => {
    const host = $('#ce-day', m.el); if (!host) return;
    if (!isSimple()) { host.innerHTML = ''; return; }
    const d = $('#ce-date', m.el).value, day = d ? parseDay(d) : null;
    const list = day ? monthItems.filter((x) => onDay(x, day)).sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start)) : [];
    host.innerHTML = `<span class="cal-flab">${day ? esc(cap(dayLabel(day))) : 'Dagen'}</span>${list.map((x) => `<div class="ce-dev" style="--kc:${T(x.kind).c}"><b>${x.allDay ? 'Hele dagen' : `${hm(x.start)}–${hm(x.end)}`}</b><span>${esc(x.title)}</span></div>`).join('') || '<p class="muted ce-dnone">Ingenting i kalenderen.</p>'}`;
  };
  // Første ledige omvisning: første dag (fra nå, hverdager) med en standardtid uten omvisning, og under maks per dag
  const firstFree = async () => {
    const h = T(kind), times = (h.times || []).filter(Boolean).sort(); if (!times.length) return;
    const now = new Date(), from = parseDay(ymd(now)), to = addDays(from, 60);
    let items = [];
    try { ({ items } = await itemsFor(from, to, { hidden: true })); } catch { return; }
    const mine = items.filter((x) => x.kind === kind && x.id !== (r && r.id));
    for (let d = from; d < to; d = addDays(d, 1)) {
      if (d.getDay() % 6 === 0) continue;
      const k = ymd(d), dayN = mine.filter((x) => ymd(x.start) === k);
      if (h.max && dayN.length >= h.max) continue;
      const t = times.find((tt) => !dayN.some((x) => hm(x.start) === tt) && (k !== ymd(now) || tt > hm(now)));
      if (!t) continue;
      $('#ce-date', m.el).value = k; $('#ce-date', m.el).dispatchEvent(new Event('change'));
      $('#ce-from', m.el).value = t; $('#ce-to', m.el).value = addMin(t, h.dur || 30); stdPick = t;
      mcalMonth = new Date(d.getFullYear(), d.getMonth(), 1);
      drawMcal();
      return;
    }
  };
  let autoDone = false;
  const applySimple = () => {
    const on = isSimple();
    m.el.classList.toggle('ce-simple', on);
    // «Fra» står under «Annet tidspunkt» i forenklet skjema, ellers i raden som før
    const fromL = $('#ce-from', m.el).closest('label'), slot = $('#ce-annet', m.el);
    if (on && fromL.parentNode !== slot) slot.appendChild(fromL);
    if (!on && fromL.parentNode === slot) $('.ce-to', m.el).before(fromL);
    if (on) {
      $('#ce-allday', m.el).checked = false; if (!m.el.dataset.more) m.el.classList.add('ce-less');
      const ob = $('#ce-ol', m.el); if (ob && !ob.checked && isNew) { ob.checked = true; ob.dispatchEvent(new Event('change')); }   // alltid i Outlook
    } else m.el.classList.remove('ce-less');
    drawMcal();
    if (on && isNew && !fromSlot && !opt.date && !autoDone) { autoDone = true; firstFree(); }
  };
  $('#ce-more', m.el).onclick = () => { m.el.dataset.more = '1'; m.el.classList.remove('ce-less'); };
  const sync = () => { if (isSimple()) $('#ce-allday', m.el).checked = false; const ad = $('#ce-allday', m.el).checked; $$('.ce-tm', m.el).forEach((x) => x.hidden = ad); $('.ce-ad', m.el).hidden = !ad; drawStd(); };
  $$('#ce-kind [data-k]', m.el).forEach((b) => b.onclick = () => setKind(b.dataset.k));
  $('#ce-allday', m.el).onchange = sync;
  if (r) { $('#ce-allday', m.el).checked = r.all_day; $('#ce-repeat', m.el).value = r.repeat || ''; }
  // Outlook: avkrysning og invitasjoner
  let invite = r ? [...(r.invite || [])] : [];
  const olBox = $('#ce-ol', m.el);
  const invState = { invite };
  let invMounted = false;
  const drawInv = () => {
    const host = $('#ce-inv', m.el); if (!host) return;
    host.hidden = !olBox.checked;
    if (!invMounted) { ensureInviteCss(); mountInvite(host, invState, () => { invite = invState.invite; }); invMounted = true; }
  };
  if (olBox) { olBox.checked = r ? !!r.outlook_id : !T(kind).noOutlook; olBox.onchange = drawInv; drawInv(); }
  // Besøkende: navn (fornavn + initialer) og telefon, med oppslag på kort som finnes fra før
  let visitorId = (r && r.visitor_id) || (opt.visitor && opt.visitor.id) || null;
  const v0 = (r && r.visitor) || opt.visitor || null;
  if (v0) { $('#ce-vname', m.el).value = v0.name || ''; $('#ce-vphone', m.el).value = v0.phone || ''; $('#ce-vok', m.el).checked = !!v0.consent; }
  let titleAuto = isNew || (r && v0 && r.title === `${T(kind).name} – ${v0.name}`);
  $('#ce-title', m.el).addEventListener('input', () => { titleAuto = false; });
  const autoTitle = () => { const n = $('#ce-vname', m.el).value.trim(); if (titleAuto && T(kind).visitor && n) $('#ce-title', m.el).value = `${T(kind).name} – ${n}`; };
  $('#ce-vname', m.el).addEventListener('input', autoTitle);
  $('#ce-vname', m.el).addEventListener('blur', () => { $('#ce-vname', m.el).value = fmtName($('#ce-vname', m.el).value); autoTitle(); });
  let lookT = null;
  $('#ce-vphone', m.el).addEventListener('input', () => {
    clearTimeout(lookT);
    const ph = normPhone($('#ce-vphone', m.el).value), box = $('#ce-vfound', m.el);
    if (ph.length < 8) { box.hidden = true; return; }
    lookT = setTimeout(async () => {
      const { data } = await sb().from('cal_visitors').select('*').eq('house_id', ctx.house.id).eq('phone', ph).limit(1);
      const f = data && data[0];
      if (!f || f.id === visitorId) { box.hidden = true; return; }
      box.hidden = false;
      box.innerHTML = `Kjent fra før: <b>${esc(f.name)}</b>${f.consent ? ' · har samtykket' : ''} <button type="button" class="btn sm" id="ce-vuse">Bruk dette kortet</button>`;
      $('#ce-vuse', m.el).onclick = () => { visitorId = f.id; $('#ce-vname', m.el).value = f.name; $('#ce-vok', m.el).checked = f.consent; autoTitle(); box.innerHTML = `Bruker kortet til <b>${esc(f.name)}</b>, så du kan følge personen fra omvisning til medlem.`; };
    }, 350);
  });
  const showVis = () => {
    $('#ce-vis', m.el).hidden = !T(kind).visitor; autoTitle();
    const qm = isNew && kind === 'mote' && meetingsToOutlook(); $('#ce-qm', m.el).hidden = !qm;
    const qmOn = qm && $('#ce-qmon', m.el).checked;
    $('#ce-repl', m.el).hidden = qmOn; $('.cal-ad', m.el).hidden = qmOn; if (qmOn) { $('#ce-allday', m.el).checked = false; sync(); }
    $('#ce-bodyl', m.el).textContent = qmOn ? 'Kort beskrivelse (kommer med i invitasjonen)' : 'Notat';
    if (qm && olBox) { olBox.checked = true; drawInv(); }
  };
  $$('#ce-kind [data-k]', m.el).forEach((b) => b.addEventListener('click', showVis));
  $('#ce-qmon', m.el).addEventListener('change', showVis);
  showVis();
  setKind(kind, true);
  setTimeout(() => (isSimple() ? $('#ce-vname', m.el) : $('#ce-title', m.el)).focus(), 30);
  $('#ce-save', m.el).onclick = async () => {
    if (isSimple() && !$('#ce-title', m.el).value.trim()) { const n = fmtName($('#ce-vname', m.el).value); $('#ce-title', m.el).value = n ? `${T(kind).name} – ${n}` : T(kind).name; }
    const title = $('#ce-title', m.el).value.trim();
    if (!title) { $('#ce-title', m.el).focus(); return toast('Skriv en tittel'); }
    const d = $('#ce-date', m.el).value; if (!d) return toast('Velg dato');
    if (isNew && !(await needName())) return;  // fellesbruker: hvem la det inn
    const ad = $('#ce-allday', m.el).checked;
    const ty = T(kind);
    if (!ad && (ty.times || []).length && !stdPick) return toast(`Velg ${ty.times.join(' eller ')}, eller «Annet tidspunkt»`);
    // Maks per dag (f.eks. 2 omvisninger): advar, og la dem overbooke bevisst
    if (ty.max && (isNew || ymd(st) !== d || kind !== (r.kind || r.auto_kind))) {
      const day0 = parseDay(d); const { items: dayItems } = await itemsFor(day0, addDays(day0, 1), { hidden: true });
      const n = dayItems.filter((x) => x.kind === kind && x.id !== (r && r.id)).length;
      if (n >= ty.max && overrideDay !== d) {
        const go = await ask(`Det er allerede ${n} av typen «${ty.name}» ${dayLabel(day0)}. Maks er ${ty.max} per dag.`, [['Avbryt', ''], ['Overbook likevel', 'ok']]);
        if (go !== 'ok') return;
      }
    }
    setPref({ lastKind: kind });
    if (isNew && kind === 'mote' && meetingsToOutlook() && $('#ce-qmon', m.el).checked && !ad) {
      const from = $('#ce-from', m.el).value || '10:00', to = $('#ce-to', m.el).value || addMin(from, 60);
      const [fh, fm] = from.split(':').map(Number), [th, tm] = to.split(':').map(Number);
      const dur = Math.max(15, (th * 60 + tm) - (fh * 60 + fm)) || 60;
      const desc = $('#ce-body', m.el).value.trim();
      const mm = S.newMeeting('fri', d, { title, time: from, duration: dur, location: $('#ce-place', m.el).value.trim() || DEFAULT_PLACE, invite: invState.invite, description: desc,
        blocks: [{ id: Math.random().toString(36).slice(2, 10), kind: 'notat', title: 'Notat' }], images: [], teamsUrl: '' });
      linkMeetings(ctx);
      S.saveMeeting(mm);
      await S.flushSaves();
      m.close();
      toast('Møtet er lagt inn – det havner i Outlook om et øyeblikk. Planlegg det under Møter.');
      setTimeout(redraw, 300);
      return;
    }
    let starts, ends;
    if (ad) {
      const last = $('#ce-dateto', m.el).value && $('#ce-dateto', m.el).value >= d ? $('#ce-dateto', m.el).value : d;
      starts = `${d}T00:00:00Z`; ends = `${ymd(addDays(parseDay(last), 1))}T00:00:00Z`;
    } else {
      const f = $('#ce-from', m.el).value || '10:00'; let t = ty.simple ? addMin(f, ty.dur || 30) : ($('#ce-to', m.el).value || f);
      const s = parseDay(d); s.setHours(...f.split(':').map(Number));
      const e = parseDay(d); e.setHours(...t.split(':').map(Number));
      if (e <= s) e.setTime(s.getTime() + 3600e3);
      starts = s.toISOString(); ends = e.toISOString();
    }
    // besøkskort
    let visitor_id = (r && r.visitor_id) || null;
    if (ty.visitor) {
      const name = fmtName($('#ce-vname', m.el).value), phone = normPhone($('#ce-vphone', m.el).value), consent = $('#ce-vok', m.el).checked;
      if (!name && !phone) { if (!confirm('Uten navn og telefon kan ikke personen følges opp hvis hen ikke møter. Lagre likevel?')) return; }
      else {
        const by = await needName();
        const vrow = { name, phone, consent, updated_at: new Date().toISOString(), ...(consent ? { consent_by: by, consent_at: new Date().toISOString() } : { consent_by: '', consent_at: null }) };
        if (visitorId) {
          const old = (r && r.visitor && r.visitor.id === visitorId) ? r.visitor : (v0 && v0.id === visitorId ? v0 : null);
          if (old && old.consent && consent) { delete vrow.consent_at; delete vrow.consent_by; }
          const u = await sb().from('cal_visitors').update(vrow).eq('id', visitorId);
          if (u.error) return toast('Kunne ikke lagre besøkskortet: ' + u.error.message);
          visitor_id = visitorId;
        } else {
          const ins = await sb().from('cal_visitors').insert({ ...vrow, house_id: ctx.house.id }).select('id').single();
          if (ins.error) return toast(/cal_visitors|schema cache|does not exist/.test(ins.error.message) ? 'Kjør 013_kalender_besok.sql først (se KALENDER.md)' : 'Kunne ikke lagre besøkskortet: ' + ins.error.message);
          visitor_id = ins.data.id;
        }
      }
    }
    const toOl = !!(olBox && olBox.checked);
    const row = { title, body: $('#ce-body', m.el).value.trim(), starts_at: starts, ends_at: ends, all_day: ad, repeat: $('#ce-repeat', m.el).value, kind, auto_kind: kind, invite: toOl ? invite : [], ...(ty.visitor ? { visitor_id, host: $('#ce-host', m.el).value } : {}) };
    $('#ce-save', m.el).disabled = true;
    const q = isNew
      ? sb().from('cal_events').insert({ ...row, house_id: ctx.house.id, origin: 'kontor', created_by: await needName() }).select('id').single()
      : sb().from('cal_events').update(row).eq('id', r.id).select('id').single();
    const { data, error } = await q;
    if (error) { $('#ce-save', m.el).disabled = false; return toast('Kunne ikke lagre: ' + error.message); }
    const sd = new Date(starts), visitorName = ty.visitor && $('#ce-vname', m.el) ? fmtName($('#ce-vname', m.el).value) : '';
    let msg = isNew ? `${ty.visitor && visitorName ? `${ty.name} for ${visitorName}` : `«${title}»`} er lagt inn ${dayLabel(sd)}${ad ? '' : ' kl. ' + pad(sd.getHours()) + ':' + pad(sd.getMinutes())}` : 'Lagret';
    try {
      if (toOl) { $('#ce-save', m.el).textContent = 'Legger i Outlook …'; await invoke({ action: 'push', event_id: data.id }); msg += ' – også i Outlook'; }
      else if (r && r.outlook_id) { await invoke({ action: 'unpush', event_id: data.id }); msg += ' – tatt ut av Outlook'; }
    } catch (e) { msg += `, men ikke i Outlook: ${e.message}`; }
    toast(msg); m.close(); redraw();
  };
}

// ---------- oppsett (admin) ----------
async function invoke(body, houseId) {
  const { data, error } = await sb().functions.invoke('Kalender', { body: { house_id: houseId || ctx.house.id, ...body } });
  if (error) {
    let msg = error.message || String(error);
    try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch { /* ingen detaljer */ }
    if (/Failed to send a request|not found|404/i.test(msg)) msg = 'Funksjonen «Kalender» finnes ikke i Supabase ennå (se KALENDER.md).';
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}
const ago = (iso) => { if (!iso) return 'aldri'; const m = Math.round((Date.now() - new Date(iso)) / 60e3); return m < 1 ? 'nå nettopp' : m < 60 ? `for ${m} min siden` : m < 1440 ? `for ${Math.round(m / 60)} t siden` : new Date(iso).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }); };

async function renderSetup() {
  const { data, error } = sb() ? await sb().from('cal_sources').select('*').eq('house_id', ctx.house.id).order('created_at') : { data: [], error: null };
  const missing = error && /cal_sources|does not exist|schema cache/i.test(error.message || '');
  const src = data || [];
  const on = !!(S.settings().calendar && S.settings().calendar.on);
  const have = new Set(src.map((s) => s.mailbox));
  const sugg = people.members().filter((x) => x.email && !have.has(x.email.toLowerCase()));
  ctx.root.innerHTML = `<div class="mt cal">
    <a class="back" href="#/kalender">‹ Kalender</a>
    <div class="eyebrow">Kalender</div><h1 class="mt-h1">Oppsett</h1>
    ${missingNote(missing)}
    <section class="card cal-card">
      <h2>Hvem ser Kalender</h2>
      <label class="check"><input type="checkbox" id="cs-on" ${on ? 'checked' : ''}> Vis Kalender i menyen for alle i huset</label>
      <p class="muted">Når den er av, ser bare admin den. Slik kan dere teste først.</p>
    </section>
    <section class="card cal-card">
      <h2>Typer</h2>
      <p class="muted">Navn, farge og regler for det som legges inn i kalenderen. Skjuler du en type, kan den ikke velges for nye hendelser, men det som allerede ligger inne vises som før. Ingenting slettes.</p>
      <div class="cty-list" id="cty-list">${types().map((t) => `<div class="cty-row${t.hidden ? ' off' : ''}" data-key="${esc(t.key)}">
        <input type="color" class="cty-c" value="${esc(t.c)}" aria-label="Farge for ${esc(t.name)}">
        <input class="cty-n" value="${esc(t.name)}" maxlength="40" aria-label="Navn">
        ${t.system ? `<span class="muted cty-sys">${t.key === 'teams' || t.key === 'privat' || t.key === 'provedag' ? 'fra Outlook' : 'fra Kontor'}</span>` : `
        <label class="cty-f" title="Tider som foreslås først. Annet tidspunkt krever et ekstra klikk.">Standardtider<input class="cty-times" value="${esc((t.times || []).join(', '))}" placeholder="f.eks. 09:30, 13:30"></label>
        <label class="cty-f" title="Advarsel når flere enn dette bookes samme dag">Maks per dag<input class="cty-max" type="number" min="0" max="20" value="${t.max || ''}" placeholder="–"></label>
        <label class="cty-f">Varighet (min)<input class="cty-dur" type="number" min="15" max="600" step="15" value="${t.allDay ? '' : t.dur || 60}" ${t.allDay ? 'disabled placeholder="hele dagen"' : ''}></label>
        <label class="check cty-h" title="Navn, telefon og samtykke ved booking, og med på lista «Ikke møtt»"><input type="checkbox" class="cty-vis" ${t.visitor ? 'checked' : ''}> Besøkende</label>
        <label class="check cty-h"><input type="checkbox" class="cty-hid" ${t.hidden ? 'checked' : ''}> Skjult</label>`}
      </div>`).join('')}</div>
      <div class="cty-add"><input id="cty-new" placeholder="Ny type, f.eks. Besøk fra NAV" maxlength="40"><button class="btn" id="cty-addb">+ Legg til type</button>
        <span class="spacer"></span><button class="btn primary or" id="cty-save">Lagre typer</button></div>
    </section>
    <section class="card cal-card">
      <div class="row"><h2 style="margin:0">Kalendere fra Outlook</h2><span class="spacer"></span>
        <button class="btn" id="cs-test">Test koblingen</button><button class="btn" id="cs-testw" ${src.some((x) => x.is_target) ? '' : 'disabled'} title="Lager og sletter en testavtale i den faste kalenderen">Test skriving</button><button class="btn primary" id="cs-sync" ${src.length ? '' : 'disabled'}>Hent nå</button></div>
      <p class="muted">Kontor leser avtalene (30 dager tilbake og 6 måneder fram) hvert 15. minutt, og endrer ingenting i kalenderne den leser. Avtaler merket «Privat» vises bare som «Opptatt».</p>
      <p class="muted">Kryss av <b>Fast</b> på kalenderen som avtaler fra Kontor skal legges i (f.eks. kontor@). Kontor skriver bare i den.</p>
      <label class="check"><input type="checkbox" id="cs-meet" ${(S.settings().calendar || {}).meetingsToOutlook !== false ? 'checked' : ''}> Legg møter fra Møter i Kontor i Outlook automatisk (med inviterte og sted)</label>
      <p id="cs-msg" class="cal-msg"></p>
      <div class="cs-list">${src.map((s) => `<div class="cs-row${s.active ? '' : ' off'}">
        <div><b>${esc(s.label || mailName(s.mailbox))}</b><span class="muted">${esc(s.mailbox)}</span></div>
        <span class="cs-st ${s.last_error ? 'err' : s.last_sync ? 'ok' : ''}">${s.last_error ? esc(s.last_error) : s.last_sync ? `${s.last_count ?? 0} avtaler · ${ago(s.last_sync)}` : 'Ikke hentet ennå'}
          <small class="cs-live ${s.sub_error ? 'err' : s.sub_expires ? 'ok' : ''}">${s.sub_error ? esc(s.sub_error) : s.sub_expires ? '● Live' : s.active ? 'Live starter ved neste henting' : ''}</small></span>
        <label class="check" title="Avtaler som legges inn i Kontor havner i denne kalenderen"><input type="radio" name="cs-target" data-target="${s.id}" ${s.is_target ? 'checked' : ''}> Fast</label>
        <label class="check" title="Hentes"><input type="checkbox" data-act="${s.id}" ${s.active ? 'checked' : ''}> Aktiv</label>
        <button class="btn sm" data-test="${esc(s.mailbox)}">Test</button>
        <button class="icon cs-del" data-del="${s.id}" title="Fjern">×</button>
      </div>`).join('') || '<p class="muted">Ingen kalendere valgt ennå.</p>'}</div>
      <div class="cs-add">
        <input id="cs-mail" type="email" placeholder="e-postadresse, f.eks. post@fontenehusetsarpsborg.no" list="cs-dl">
        <datalist id="cs-dl">${sugg.map((x) => `<option value="${esc(x.email)}">${esc(x.display_name)}</option>`).join('')}</datalist>
        <input id="cs-label" placeholder="Navn (valgfritt)">
        <button class="btn primary or" id="cs-add">Legg til</button>
      </div>
      ${sugg.length ? `<p class="muted cs-sugg">Brukere i Kontor: ${sugg.map((x) => `<button type="button" class="link-btn" data-sugg="${esc(x.email)}" data-name="${esc(x.display_name)}">${esc(x.display_name)}</button>`).join(' · ')}</p>` : ''}
    </section>
    <section class="card cal-card">
      <h2>SMS-påminnelser <span class="cal-soon">kommer</span></h2>
      <p class="muted">Påminnelse på SMS dagen før omvisning og prøvedag, med mulighet for å avbestille eller flytte. Det er den mest effektive måten å få ned no-show på. Planen er å bruke Phonero (sjekk at API-et kan sende SMS), ellers Sveve eller Link Mobility. Samtykket ved booking må da også nevne SMS.</p>
      <label class="check"><input type="checkbox" disabled> Send SMS-påminnelse kl. 15 dagen før</label>
    </section>
    <details class="card cal-card"><summary><b>Slik kobler du til Microsoft</b></summary>
      <p>Stegene står i <code>KALENDER.md</code> i Kontor-mappen på GitHub. Kort fortalt:</p>
      <ol><li>Registrer en app i Microsoft Entra med tillatelsen <b>Calendars.Read</b> (Application) og gi admin-samtykke.</li>
      <li>Lås tilgangen til de postkassene dere vil hente (anbefalt).</li>
      <li>Legg <b>MS_TENANT_ID</b>, <b>MS_CLIENT_ID</b> og <b>MS_CLIENT_SECRET</b> inn i Supabase › Edge Functions › Secrets. Ikke i chatten.</li>
      <li>Legg inn funksjonen <b>Kalender</b> og kjør <code>011_kalender.sql</code>.</li></ol></details>
    <details class="card cal-card"><summary><b>Fjerne kalenderen igjen</b></summary>
      <p>Kalenderen er et tillegg. Slå av «Vis Kalender i menyen» over for å skjule den. For å fjerne alt: kjør <code>011_kalender_fjern.sql</code>, slett funksjonen «Kalender» og app-registreringen i Microsoft. Resten av Kontor berøres ikke.</p></details>
  </div>`;
  // typer
  const collect = () => {
    const ov = {};
    $$('#cty-list .cty-row').forEach((row) => {
      const key = row.dataset.key, def = DEFAULT_TYPES.find((t) => t.key === key) || null;
      const v = { name: $('.cty-n', row).value.trim() || (def ? def.name : key), c: $('.cty-c', row).value };
      const ti = $('.cty-times', row), mx = $('.cty-max', row), du = $('.cty-dur', row), hd = $('.cty-hid', row);
      if (ti) v.times = ti.value.split(/[,;\s]+/).map((x) => x.trim()).filter((x) => /^\d{1,2}[:.]\d{2}$/.test(x)).map((x) => x.replace('.', ':').padStart(5, '0'));
      if (mx) v.max = +mx.value || 0;
      if (du && !du.disabled) v.dur = Math.max(15, +du.value || 60);
      if (hd) v.hidden = hd.checked;
      const vi = $('.cty-vis', row); if (vi) v.visitor = vi.checked;
      if (!def) v.custom = true;
      ov[key] = v;
    });
    return ov;
  };
  $('#cty-save').onclick = () => {
    S.settings().calendar = { ...(S.settings().calendar || {}), types: collect() };
    S.saveSettings(); toast('Typene er lagret'); renderSetup();
  };
  $('#cty-addb').onclick = () => {
    const name = $('#cty-new').value.trim(); if (!name) return $('#cty-new').focus();
    const key = 'x_' + name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) + '_' + Date.now().toString(36).slice(-3);
    const ov = collect(); ov[key] = { name, c: '#6b655d', custom: true, dur: 60 };
    S.settings().calendar = { ...(S.settings().calendar || {}), types: ov };
    S.saveSettings(); toast(`«${name}» er lagt til`); renderSetup();
  };
  const msg = (t, cls = '') => { const p = $('#cs-msg'); p.textContent = t; p.className = 'cal-msg ' + cls; };
  $('#cs-on').onchange = (e) => { S.settings().calendar = { ...(S.settings().calendar || {}), on: e.target.checked }; S.saveSettings(); toast(e.target.checked ? 'Kalender vises for alle' : 'Kalender vises bare for admin'); if (ctx.onChange) ctx.onChange(); };
  const run = async (btn, body, okText) => {
    btn.disabled = true; msg('Jobber …');
    try { const r = await invoke(body); msg(okText(r), 'ok'); return r; } catch (e) { msg(e.message, 'err'); return null; } finally { btn.disabled = false; }
  };
  $('#cs-test').onclick = (e) => run(e.currentTarget, { action: 'test' }, (r) => r.note || 'Koblingen virker');
  $('#cs-sync').onclick = async (e) => {
    const r = await run(e.currentTarget, { action: 'sync' }, (r) => `Hentet ${r.events} avtaler fra ${r.ok} av ${r.sources} kalendere${r.removed ? `, ${r.removed} slettet i Outlook` : ''}.${Object.keys(r.failed || {}).length ? ' Noen feilet – se under.' : ''}`);
    if (r) setTimeout(renderSetup, 1200);
  };
  $$('[data-test]').forEach((b) => b.onclick = () => run(b, { action: 'test', mailbox: b.dataset.test }, (r) => `${mailName(b.dataset.test)}: ${r.note}`));
  $('#cs-meet').onchange = (e) => { S.settings().calendar = { ...(S.settings().calendar || {}), meetingsToOutlook: e.target.checked }; S.saveSettings(); toast(e.target.checked ? 'Møter legges i Outlook' : 'Møter legges ikke i Outlook'); };
  $('#cs-testw').onclick = (e) => run(e.currentTarget, { action: 'testwrite' }, (r) => r.note || 'Kontor kan skrive');
  $$('[data-target]').forEach((c) => c.onchange = async () => {
    const s0 = src.find((x) => x.id === c.dataset.target);
    await sb().from('cal_sources').update({ is_target: false }).eq('house_id', ctx.house.id).eq('is_target', true);
    const { error } = await sb().from('cal_sources').update({ is_target: true }).eq('id', s0.id);
    if (error) return toast(/is_target/.test(error.message) ? 'Kjør 012_kalender_skriv.sql først (se KALENDER.md)' : error.message);
    S.settings().calendar = { ...(S.settings().calendar || {}), target: s0.mailbox }; S.saveSettings();
    toast(`Avtaler fra Kontor legges i ${s0.mailbox}`); renderSetup();
  });
  $$('[data-act]').forEach((c) => c.onchange = async () => { await sb().from('cal_sources').update({ active: c.checked }).eq('id', c.dataset.act); renderSetup(); });
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm('Slutte å hente denne kalenderen? Avtaler som bare ligger der forsvinner fra Kontor ved neste henting.')) return;
    await sb().from('cal_sources').delete().eq('id', b.dataset.del); renderSetup();
  });
  $$('[data-sugg]').forEach((b) => b.onclick = () => { $('#cs-mail').value = b.dataset.sugg; $('#cs-label').value = b.dataset.name; $('#cs-mail').focus(); });
  $('#cs-add').onclick = async () => {
    const mb = $('#cs-mail').value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mb)) return toast('Skriv en gyldig e-postadresse');
    const { error } = await sb().from('cal_sources').insert({ house_id: ctx.house.id, mailbox: mb, label: $('#cs-label').value.trim() });
    if (error) return toast(/duplicate|unique/i.test(error.message) ? 'Den kalenderen er allerede lagt til' : 'Kunne ikke legge til: ' + error.message);
    renderSetup();
  };
}

// for testing
export const _t = { expand, dedupe, normTitle };
/** BACKOFFICE: «Legg til ny» utenfor kalendersiden – åpner det vanlige skjemaet med typen valgt */
export function quickNew(c, kind, after, pre = {}) {
  // pre: { title, body, date: 'åååå-mm-dd', visitor: { name, phone, consent } } (uten date: omvisning går til første ledige tid) fyller ut skjemaet (f.eks. fra en handleliste eller en e-post)
  if (!ctx) ctx = c;
  ensureCss();
  openEditor(null, after || (() => null), pre.date ? parseDay(pre.date) : new Date(), { kind, title: pre.title, body: pre.body, visitor: pre.visitor, date: pre.date });
}
export const newKinds = () => newTypes();
