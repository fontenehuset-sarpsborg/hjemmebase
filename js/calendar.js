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

const sb = () => api.client();
let ctx = null;
let boardTimer = null;

// ---------- typer (innstillinger) ----------
// Standardtypene. Admin kan endre navn, farge, standardtider og maks per dag, skjule typer og lage nye (Kalender › Oppsett).
// Skjult = tilbys ikke for nye hendelser, men gamle hendelser vises fortsatt med sin farge. Ingenting slettes.
const DEFAULT_TYPES = [
  { key: 'beskjed', name: 'Beskjed', c: '#c98a12', allDay: true, ph: 'F.eks. Kjøkkenet stengt etter lunsj' },
  { key: 'omvisning', name: 'Omvisning', c: '#2f7d4f', times: ['09:30', '13:30'], max: 2, dur: 60, ph: 'F.eks. Omvisning – Kari N.' },
  { key: 'provedag1', name: '1. prøvedag', c: '#00897b', dur: 360, ph: 'F.eks. 1. prøvedag – Kari N.' },
  { key: 'provedag2', name: '2. prøvedag', c: '#00695c', dur: 360, ph: 'F.eks. 2. prøvedag – Kari N.' },
  { key: 'mote', name: 'Møte', c: '#2c4f9e', dur: 60, ph: 'F.eks. Møte med kommunen' },
  { key: 'bursdag', name: 'Bursdag', c: '#c2185b', allDay: true, repeat: 'yearly', noOutlook: true, ph: 'F.eks. Kari fyller 40', note: 'Bare for ansatte, eller medlemmer som selv har sagt ja til at bursdagen står her.' },
  { key: 'annet', name: 'Annet', c: '#6b655d', dur: 60, ph: 'Tittel' },
  // systemtyper: kommer fra Outlook eller andre deler av Kontor, tilbys ikke for nye
  { key: 'teams', name: 'Teams-møte', c: '#5b5fc7', system: true },
  { key: 'provedag', name: 'Prøvedag', c: '#00897b', system: true },
  { key: 'privat', name: 'Opptatt', c: '#9a948c', system: true },
  { key: 'kontormote', name: 'Møte i Kontor', c: '#EE7134', system: true },
  { key: 'frist', name: 'Oppgavefrist', c: '#b3261e', system: true },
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
  return { style: 'grid', hide: [], ...p, mode: isNarrow() ? (p.modeMobile || '3') : (p.mode || '5') };
}
function setPref(patch) {
  const p = { ...rawPref(), ...patch };
  if (patch.mode && isNarrow()) { p.modeMobile = patch.mode; p.mode = rawPref().mode; }
  try { localStorage.setItem(prefKey(), JSON.stringify(p)); } catch { /* ingen lagring */ }
}
const normTitle = (s) => (s || '').toLowerCase().replace(/^((re|sv|fw|vs|fwd|videresend|teams(-møte)?)\s*:\s*)+/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// ---------- data ----------
async function fetchEvents(from, to) {
  if (!sb()) return { rows: [], missing: true };
  const fromIso = new Date(from.getTime() - 864e5).toISOString(), toIso = to.toISOString();
  const [a, b] = await Promise.all([
    sb().from('cal_events').select('*').eq('house_id', ctx.house.id).eq('removed', false).gte('starts_at', fromIso).lt('starts_at', toIso).order('starts_at'),
    sb().from('cal_events').select('*').eq('house_id', ctx.house.id).eq('removed', false).neq('repeat', ''),
  ]);
  const err = a.error || b.error;
  if (err) { if (/cal_events|does not exist|schema cache/i.test(err.message || '')) return { rows: [], missing: true }; throw err; }
  const seen = new Set(); const rows = [];
  for (const r of [...(a.data || []), ...(b.data || [])]) if (!seen.has(r.id)) { seen.add(r.id); rows.push(r); }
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
  }));
}

function kontorItems(from, to) {
  const out = [];
  const f = ymd(from), t = ymd(to);
  for (const m of S.listMeetings()) {
    if (!m.date || m.date < f || m.date >= t) continue;
    const ty = MEETING_TYPES[m.type] || {};
    const [h, mi] = (m.time || ty.time || '10:00').split(':').map(Number);
    const st = parseDay(m.date); st.setHours(h || 0, mi || 0);
    const dur = +(m.duration || ty.duration || 60);
    const dep = m.deptId && ctx.deps ? ctx.deps.find((d) => d.id === m.deptId) : null;
    out.push({ key: 'm' + m.id, src: 'mote', id: m.id, kind: 'kontormote', title: m.title || (dep ? `${ty.name || 'Møte'} – ${dep.name}` : ty.name || 'Møte'),
      start: st, end: new Date(st.getTime() + dur * 60e3), allDay: false, link: `#/moter/m/${m.id}${m.status === 'done' ? '' : '/plan'}`, url: m.teamsUrl || '', copies: [], meeting: m });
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
  const rank = (x) => (x.src === 'mote' ? 0 : x.src === 'kontor' ? 1 : x.src === 'outlook' ? 2 : 3);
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

async function itemsFor(from, to, { hidden = false } = {}) {
  const { rows, missing } = await fetchEvents(from, to);
  let items = [...rows.flatMap((r) => expand(r, from, to)), ...kontorItems(from, to)];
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
  const hash = location.hash;
  const redraw = sub === 'tavle' ? null : sub === 'dag' ? () => renderDay(param ? parseDay(param) : new Date()) : () => renderWeek(param ? parseDay(param) : new Date());
  bgSync(() => { if (location.hash === hash && redraw && !document.querySelector('.cal-modal-bg')) redraw(); });
  if (sub === 'tavle') return renderBoard();
  return redraw();
}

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
    <button class="btn primary or" id="cal-new">+ Legg inn</button>
    ${isAdmin() ? '<a class="btn" href="#/kalender/oppsett" title="Velg kalendere fra Outlook">Oppsett</a>' : ''}
  </div>`;
}
const missingNote = (missing) => (missing ? `<p class="warn-local">Kalenderen er ikke satt opp i databasen ennå. ${isAdmin() ? 'Følg stegene i <code>KALENDER.md</code> (kjør <code>011_kalender.sql</code>).' : 'Be admin om å sette den opp.'}</p>` : '');

function chip(it, opts = {}) {
  const k = KINDS[it.kind] || KINDS.annet;
  const time = it.allDay ? '' : `<span class="cal-t">${hm(it.start)}${opts.end ? '–' + hm(it.end) : ''}</span>`;
  const n = it.copies.length ? `<span class="cal-dup" title="${it.copies.length + 1} like avtaler er slått sammen">×${it.copies.length + 1}</span>` : '';
  return `<button type="button" class="cal-ev k-${it.kind}${it.allDay ? ' allday' : ''}${it.hidden ? ' is-hidden' : ''}${it.cancelled ? ' is-cancel' : ''}" data-ev="${esc(it.key)}" style="--kc:${k.c}">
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
const MODES = [['3', '3 dager'], ['5', 'Man–fre'], ['7', 'Uke'], ['month', 'Måned']];
const DAY_START = 8 * 60, DAY_END = 17 * 60, GRID_H = 540;

function rangeFor(mode, date) {
  if (mode === 'month') {
    const first = new Date(date.getFullYear(), date.getMonth(), 1);
    const from = monday(first), last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    const to = addDays(monday(last), 7);
    return { from, to, days: [], step: (n) => new Date(date.getFullYear(), date.getMonth() + n, 1) };
  }
  const from = mode === '3' ? new Date(date.getFullYear(), date.getMonth(), date.getDate()) : monday(date);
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
  const timed = items.filter((it) => !it.allDay);
  // Standard 08–17. Ligger noe utenfor, krymper rutene så alt får plass (høyden er den samme).
  let s0 = DAY_START, e0 = DAY_END;
  for (const d of days) for (const it of timed.filter((x) => onDay(x, d))) {
    const ds = Math.max(0, (it.start - d) / 60e3), de = Math.min(1440, (it.end - d) / 60e3);
    s0 = Math.min(s0, Math.floor(ds / 30) * 30); e0 = Math.max(e0, Math.ceil(de / 30) * 30);
  }
  const slots = (e0 - s0) / 30, slotH = GRID_H / slots, px = (min) => ((min - s0) / 30) * slotH;
  const today = ymd(new Date()), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const allDay = items.filter((it) => it.allDay);
  const head = days.map((d) => `<a class="cg-dh${ymd(d) === today ? ' today' : ''}" href="#/kalender/dag/${ymd(d)}"><span>${cap(UKEDAG[d.getDay()]).slice(0, 3)}</span><b>${d.getDate()}</b></a>`).join('');
  const adRow = allDay.length ? `<div class="cg-ad"><div class="cg-lab">Hele dagen</div>${days.map((d) => `<div class="cg-adc">${allDay.filter((it) => ymd(it.start) <= ymd(d) && onDay(it, d)).map((it) => chip(it)).join('')}</div>`).join('')}</div>` : '';
  const hours = []; for (let m = Math.ceil(s0 / 60) * 60; m < e0; m += 60) hours.push(`<span style="top:${px(m)}px">${pad(m / 60)}:00</span>`);
  const cols = days.map((d) => {
    const evs = lanes(timed.filter((x) => onDay(x, d)).map((it) => ({ it, s: Math.max(0, (it.start - d) / 60e3), e: Math.min(1440, (it.end - d) / 60e3) })));
    const isToday = ymd(d) === today;
    return `<div class="cg-col${isToday ? ' today' : ''}${d.getDay() % 6 === 0 ? ' weekend' : ''}" data-day="${ymd(d)}" style="--slot:${slotH}px">
      ${evs.map(({ it, s, e, lane, n }) => {
        const k = T(it.kind), h = Math.max(px(e) - px(s), 16);
        return `<button type="button" class="cg-ev${it.hidden ? ' is-hidden' : ''}${it.cancelled ? ' is-cancel' : ''}${h < 30 ? ' tiny' : ''}" data-ev="${esc(it.key)}" style="--kc:${k.c};top:${px(s)}px;height:${h}px;left:calc(${(lane / n) * 100}% + 2px);width:calc(${100 / n}% - 4px)" title="${esc(hm(it.start) + '–' + hm(it.end) + ' ' + it.title)}">
          <span class="cg-t">${hm(it.start)}</span><span class="cg-ti">${esc(it.title)}</span>${it.copies.length ? `<span class="cal-dup">×${it.copies.length + 1}</span>` : ''}</button>`;
      }).join('')}
      ${isToday && nowMin > s0 && nowMin < e0 ? `<i class="cg-now" style="top:${px(nowMin)}px"></i>` : ''}
      <i class="cg-ghost" hidden></i>
    </div>`;
  }).join('');
  return { html: `<div class="cg" style="--cols:${days.length}">
    <div class="cg-head"><div class="cg-lab"></div>${head}</div>${adRow}
    <div class="cg-body" style="height:${GRID_H}px"><div class="cg-hours">${hours.join('')}</div>${cols}</div></div>`, s0, slotH };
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
  return `<details class="cal-filter"><summary class="btn">Vis${hidden.size ? ` <b>(${all.length - all.filter((t) => hidden.has(t.key)).length}/${all.length})</b>` : ''} ▾</summary>
    <div class="cal-fpop">${all.map((t) => `<label class="check" style="--kc:${t.c}"><input type="checkbox" data-show="${esc(t.key)}" ${hidden.has(t.key) ? '' : 'checked'}><i></i>${esc(t.name)}</label>`).join('')}
    <div class="cal-fbtn"><button type="button" class="link-btn" data-showall>Vis alle</button><button type="button" class="link-btn" data-shownone>Skjul alle</button></div>
    <label class="check cal-hid"><input type="checkbox" id="cal-showhid" ${ctx.showHidden ? 'checked' : ''}> Vis også det som er skjult i Kontor</label></div></details>`;
}

async function renderWeek(date) {
  const p = pref();
  const r = rangeFor(p.mode, date);
  const { items: all, missing } = await itemsFor(r.from, r.to, { hidden: ctx.showHidden || false });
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
      <div class="seg cal-modes">${MODES.map(([m, l]) => `<button type="button" data-mode="${m}" class="${p.mode === m ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${p.mode === 'month' ? '' : `<div class="seg cal-styles"><button type="button" data-style="grid" class="${p.style === 'grid' ? 'on' : ''}" title="Tidsrutenett">Rutenett</button><button type="button" data-style="list" class="${p.style === 'list' ? 'on' : ''}" title="Bokser med klokkeslett">Liste</button></div>`}
      ${filterHtml(p)}
    </div>
    ${body.html}
    ${style === 'grid' ? '<p class="muted cal-tip">Dobbeltklikk i en ledig rute for å legge inn noe der.</p>' : style === 'month' ? '<p class="muted cal-tip">Dobbeltklikk på en dag for å legge inn noe.</p>' : ''}
  </div>`;
  const redraw = () => renderWeek(date);
  bindCommon(items, redraw, date);
  autoRefresh(redraw);
  $$('[data-mode]').forEach((b) => b.onclick = () => { setPref({ mode: b.dataset.mode }); redraw(); });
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
    col.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || e.target !== col) { ghost.hidden = true; return; }
      const i = slotAt(e); ghost.hidden = false; ghost.style.top = `${i * g.slotH}px`; ghost.style.height = `${g.slotH}px`;
    });
    col.addEventListener('pointerleave', () => { ghost.hidden = true; });
    col.addEventListener('pointerup', (e) => {
      if (e.target !== col && e.target !== ghost) return;
      const i = slotAt(e), k = col.dataset.day + '|' + i, now = Date.now();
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
  const line = (it) => `<button type="button" class="dp-row k-${it.kind}" data-ev="${esc(it.key)}" style="--kc:${(KINDS[it.kind] || KINDS.annet).c}">
      <span class="dp-t">${it.allDay ? '' : hm(it.start)}</span><span class="dp-ti">${esc(it.title)}${it.location ? `<small>${esc(it.location)}</small>` : ''}${it.body && board && it.kind === 'beskjed' ? `<small>${esc(it.body.slice(0, 160))}</small>` : ''}</span>
      <span class="dp-k">${esc((KINDS[it.kind] || KINDS.annet).name)}</span></button>`;
  const sec = (title, list, empty, cls = '') => `<section class="dp-sec ${cls}"><h3>${title}</h3>${list.length ? list.map(line).join('') : `<p class="muted dp-none">${empty}</p>`}</section>`;
  return `<div class="dp-grid">
    <div>${sec('Beskjeder', g.beskjed, 'Ingen beskjeder i dag', 'dp-msg')}${sec('Tidsplan', g.plan, 'Ingen møter i dag')}</div>
    <div>${sec('Omvisninger og prøvedager', g.besok, 'Ingen i dag')}${sec('Bursdager', g.bursdag, 'Ingen bursdager i dag', 'dp-bday')}${board ? '' : sec('Frister', g.frist, 'Ingen frister i dag')}</div>
  </div>`;
}

async function renderDay(d) {
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate()), to = addDays(from, 1);
  const { items, missing } = await itemsFor(from, to);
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
      <button class="btn" id="dp-print">Skriv ut</button>
      <a class="btn" href="#/kalender/tavle" title="Fullskjerm til skjerm i huset. Oppdateres av seg selv.">Tavlevisning</a>
    </div>
    <div class="dp" id="dp">${dayBody(items, from)}</div>
  </div>`;
  bindCommon(items, () => renderDay(d), d);
  autoRefresh(() => renderDay(d));
  $('#dp-print').onclick = () => printDay(items, from);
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
    const { items } = await itemsFor(from, addDays(from, 1));
    if (!location.hash.startsWith('#/kalender/tavle')) return;
    ctx.root.innerHTML = `<div class="cal-board">
      <div class="cb-head"><div><span class="cb-day">${esc(cap(UKEDAG[d.getDay()]))}</span><b>${d.getDate()}. ${MND[d.getMonth()]}</b></div>
        <span class="cb-clock" id="cb-clock">${hm(d)}</span>
        <a class="cb-exit" href="#/kalender/dag/${ymd(d)}" title="Lukk tavlevisning">×</a></div>
      ${dayBody(items, from, true)}
      <p class="cb-foot">${esc(ctx.house.name)} · oppdatert ${hm(d)}</p>
    </div>`;
    bindCommon(items, draw, d);
  };
  await draw();
  boardTimer = setInterval(() => {
    if (!location.hash.startsWith('#/kalender/tavle')) { clearInterval(boardTimer); boardTimer = null; document.body.classList.remove('cal-board-on'); return; }
    const now = new Date(); const c = $('#cb-clock'); if (c) c.textContent = hm(now);
    if (now.getSeconds() < 30 && now.getMinutes() % 5 === 0) { bgSync(null); draw(); }
  }, 30e3);
}

// ---------- detaljer og innlegging ----------
function bindCommon(items, redraw, date) {
  const byKey = new Map(items.map((x) => [x.key, x]));
  $$('[data-ev]').forEach((b) => b.onclick = () => { const it = byKey.get(b.dataset.ev); if (it) openDetail(it, redraw); });
  const nb = $('#cal-new'); if (nb) nb.onclick = () => openEditor(null, redraw, date);
}

function modal(html, cls = '') {
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg cal-modal-bg';
  bg.innerHTML = `<div class="pu-modal cal-modal ${cls}" role="dialog">${html}</div>`;
  document.body.appendChild(bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  return { el: bg.firstElementChild, close };
}
const whenText = (it) => {
  if (it.allDay) { const last = addDays(it.end, -1); return ymd(last) === ymd(it.start) ? cap(dayLabel(it.start)) : `${cap(dayLabel(it.start))} – ${dayLabel(last)}`; }
  return `${cap(dayLabel(it.start))} kl. ${hm(it.start)}–${hm(it.end)}`;
};
const mailName = (mb) => { const m = people.members().find((x) => (x.email || '').toLowerCase() === mb); return m ? m.display_name : mb; };

function openDetail(it, redraw) {
  const r = it.row || {};
  const k = KINDS[it.kind] || KINDS.annet;
  const outlookRefs = [it, ...it.copies].filter((x) => x.src === 'outlook').flatMap((x) => Object.keys((x.row && x.row.refs) || {}));
  const canKind = it.src === 'outlook' || it.src === 'kontor';
  const m = modal(`
    <div class="cal-dhead" style="--kc:${k.c}"><span class="cal-badge">${esc(k.name)}</span><button class="icon cal-x" data-close aria-label="Lukk">×</button></div>
    <h2>${esc(it.title)}</h2>
    <p class="cal-when">${esc(whenText(it))}${r.repeat ? ` · gjentas ${r.repeat === 'yearly' ? 'hvert år' : 'hver uke'}` : ''}</p>
    ${it.cancelled ? '<p class="warn-local">Avlyst i Outlook</p>' : ''}
    ${it.location ? `<p><b>Sted:</b> ${esc(it.location)}</p>` : ''}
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
    ${canKind ? `<div class="cal-row"><label>Type <select id="cd-kind">${[...newTypes().map((t) => t.key), 'teams', ...(newTypes().some((t) => t.key === it.kind) || it.kind === 'teams' ? [] : [it.kind])].map((x) => `<option value="${x}" ${x === it.kind ? 'selected' : ''}>${esc(T(x).name)}</option>`).join('')}</select></label></div>` : ''}
    <div class="cal-acts">
      ${it.link ? `<a class="btn primary" href="${it.link}">${it.src === 'oppgave' ? 'Gå til oppgaver' : 'Åpne møtet'}</a>` : ''}
      ${it.src === 'kontor' ? '<button class="btn" id="cd-edit">Rediger</button><button class="btn danger" id="cd-del">Slett</button>' : ''}
      ${canKind ? `<button class="btn" id="cd-hide">${it.hidden ? 'Vis i Kontor igjen' : 'Skjul i Kontor'}</button>` : ''}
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
  let kind = (r && (r.kind || r.auto_kind)) || opt.kind || (fromSlot ? (pref().lastKind || 'omvisning') : 'beskjed');
  if (isNew && !newTypes().some((t) => t.key === kind)) kind = (newTypes()[0] || {}).key || 'annet';
  const st = r ? (r.all_day ? parseDay(r.starts_at.slice(0, 10)) : new Date(r.starts_at)) : (date || new Date());
  const en = r && r.ends_at ? (r.all_day ? addDays(parseDay(r.ends_at.slice(0, 10)), -1) : new Date(r.ends_at)) : null;
  const m = modal(`
    <div class="cal-dhead"><b>${isNew ? 'Legg inn i kalenderen' : 'Rediger'}</b><button class="icon cal-x" data-close aria-label="Lukk">×</button></div>
    <div class="seg cal-kinds" id="ce-kind">${[...newTypes(), ...(newTypes().some((t) => t.key === kind) ? [] : [T(kind)])].map((t) => `<button type="button" data-k="${esc(t.key)}" style="--kc:${t.c}" class="${t.key === kind ? 'on' : ''}">${esc(t.name)}</button>`).join('')}</div>
    <label class="cal-f">Tittel<input id="ce-title" value="${esc(r ? r.title : '')}" maxlength="200"></label>
    <div class="cal-frow">
      <label class="cal-f">Dato<input type="date" id="ce-date" value="${ymd(st)}"></label>
      <label class="check cal-ad"><input type="checkbox" id="ce-allday"> Hele dagen</label>
      <div class="ce-std" id="ce-std"></div>
      <label class="cal-f ce-tm">Fra<input type="time" id="ce-from" value="${r && !r.all_day ? hm(st) : opt.time || '10:00'}"></label>
      <label class="cal-f ce-tm">Til<input type="time" id="ce-to" value="${en && !r.all_day ? hm(en) : addMin(opt.time || '10:00', 60)}"></label>
      <label class="cal-f ce-ad">Til og med<input type="date" id="ce-dateto" value="${en && r.all_day ? ymd(en) : ''}"></label>
    </div>
    <label class="cal-f">Gjentas<select id="ce-repeat"><option value="">Nei</option><option value="weekly">Hver uke</option><option value="yearly">Hvert år</option></select></label>
    <label class="cal-f">Notat<textarea id="ce-body" rows="3">${esc(r ? r.body : '')}</textarea></label>
    <p class="muted cal-note" id="ce-note"></p>
    ${target() || (r && r.outlook_id) ? `<div class="cal-olbox">
      <label class="check"><input type="checkbox" id="ce-ol"> Legg også i Outlook-kalenderen <b>${esc((r && r.outlook_mailbox) || target())}</b></label>
      <div class="cal-inv" id="ce-inv"></div>
    </div>` : ''}
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-close>Avbryt</button><button class="btn primary or" id="ce-save">${isNew ? 'Legg inn' : 'Lagre'}</button></div>`);
  $$('[data-close]', m.el).forEach((b) => b.onclick = m.close);
  // Standardtider (f.eks. omvisning 09:30 / 13:30): annet tidspunkt krever et bevisst klikk
  let stdPick = null; // '09:30' | 'annet' | null
  const drawStd = () => {
    const h = T(kind), host = $('#ce-std', m.el), ad = $('#ce-allday', m.el).checked;
    const times = (h.times || []).filter(Boolean);
    host.hidden = ad || !times.length;
    if (host.hidden) { stdPick = 'annet'; return; }
    host.innerHTML = `<span class="cal-flab">Tid</span><div class="seg ce-stdb">${times.map((t) => `<button type="button" data-std="${t}" class="${stdPick === t ? 'on' : ''}">${t}</button>`).join('')}<button type="button" data-std="annet" class="${stdPick === 'annet' ? 'on' : ''}">Annet tidspunkt</button></div>`;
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
    sync();
  };
  const sync = () => { const ad = $('#ce-allday', m.el).checked; $$('.ce-tm', m.el).forEach((x) => x.hidden = ad); $('.ce-ad', m.el).hidden = !ad; drawStd(); };
  $$('#ce-kind [data-k]', m.el).forEach((b) => b.onclick = () => setKind(b.dataset.k));
  $('#ce-allday', m.el).onchange = sync;
  if (r) { $('#ce-allday', m.el).checked = r.all_day; $('#ce-repeat', m.el).value = r.repeat || ''; }
  // Outlook: avkrysning og invitasjoner
  let invite = r ? [...(r.invite || [])] : [];
  const olBox = $('#ce-ol', m.el);
  const drawInv = () => {
    const host = $('#ce-inv', m.el); if (!host) return;
    host.hidden = !olBox.checked;
    const left = people.members().filter((x) => x.email && !invite.some((a) => a.email === x.email.toLowerCase()));
    host.innerHTML = `<span class="muted">Inviter:</span> ${invite.map((a, i) => `<span class="cal-ichip">${esc(a.name || a.email)}<button type="button" data-rmi="${i}" aria-label="Fjern">×</button></span>`).join('')}
      ${left.length ? `<select id="ce-addinv"><option value="">+ legg til …</option>${left.map((x) => `<option value="${esc(x.email.toLowerCase())}">${esc(x.display_name)}</option>`).join('')}</select>` : ''}
      <small class="muted">De inviterte får en vanlig Outlook-invitasjon på e-post.</small>`;
    $$('[data-rmi]', host).forEach((b) => b.onclick = () => { invite.splice(+b.dataset.rmi, 1); drawInv(); });
    const sel = $('#ce-addinv', host); if (sel) sel.onchange = () => { const x = people.members().find((p) => (p.email || '').toLowerCase() === sel.value); if (x) invite.push({ name: x.display_name, email: sel.value }); drawInv(); };
  };
  if (olBox) { olBox.checked = r ? !!r.outlook_id : !T(kind).noOutlook; olBox.onchange = drawInv; drawInv(); }
  setKind(kind, true);
  setTimeout(() => $('#ce-title', m.el).focus(), 30);
  $('#ce-save', m.el).onclick = async () => {
    const title = $('#ce-title', m.el).value.trim();
    if (!title) { $('#ce-title', m.el).focus(); return toast('Skriv en tittel'); }
    const d = $('#ce-date', m.el).value; if (!d) return toast('Velg dato');
    const ad = $('#ce-allday', m.el).checked;
    const ty = T(kind);
    if (!ad && (ty.times || []).length && !stdPick) return toast(`Velg ${ty.times.join(' eller ')}, eller «Annet tidspunkt»`);
    // Maks per dag (f.eks. 2 omvisninger): advar, og la dem overbooke bevisst
    if (ty.max && (isNew || ymd(st) !== d || kind !== (r.kind || r.auto_kind))) {
      const day0 = parseDay(d); const { items: dayItems } = await itemsFor(day0, addDays(day0, 1), { hidden: true });
      const n = dayItems.filter((x) => x.kind === kind && x.id !== (r && r.id)).length;
      if (n >= ty.max) {
        const go = await ask(`Det er allerede ${n} av typen «${ty.name}» ${dayLabel(day0)}. Maks er ${ty.max} per dag.`, [['Avbryt', ''], ['Overbook likevel', 'ok']]);
        if (go !== 'ok') return;
      }
    }
    setPref({ lastKind: kind });
    let starts, ends;
    if (ad) {
      const last = $('#ce-dateto', m.el).value && $('#ce-dateto', m.el).value >= d ? $('#ce-dateto', m.el).value : d;
      starts = `${d}T00:00:00Z`; ends = `${ymd(addDays(parseDay(last), 1))}T00:00:00Z`;
    } else {
      const f = $('#ce-from', m.el).value || '10:00'; let t = $('#ce-to', m.el).value || f;
      const s = parseDay(d); s.setHours(...f.split(':').map(Number));
      const e = parseDay(d); e.setHours(...t.split(':').map(Number));
      if (e <= s) e.setTime(s.getTime() + 3600e3);
      starts = s.toISOString(); ends = e.toISOString();
    }
    const toOl = !!(olBox && olBox.checked);
    const row = { title, body: $('#ce-body', m.el).value.trim(), starts_at: starts, ends_at: ends, all_day: ad, repeat: $('#ce-repeat', m.el).value, kind, auto_kind: kind, invite: toOl ? invite : [] };
    $('#ce-save', m.el).disabled = true;
    const q = isNew
      ? sb().from('cal_events').insert({ ...row, house_id: ctx.house.id, origin: 'kontor', created_by: ctx.me.display_name || ctx.me.email || '' }).select('id').single()
      : sb().from('cal_events').update(row).eq('id', r.id).select('id').single();
    const { data, error } = await q;
    if (error) { $('#ce-save', m.el).disabled = false; return toast('Kunne ikke lagre: ' + error.message); }
    let msg = isNew ? 'Lagt inn' : 'Lagret';
    try {
      if (toOl) { $('#ce-save', m.el).textContent = 'Legger i Outlook …'; await invoke({ action: 'push', event_id: data.id }); msg += ' – også i Outlook'; }
      else if (r && r.outlook_id) { await invoke({ action: 'unpush', event_id: data.id }); msg += ' – tatt ut av Outlook'; }
    } catch (e) { msg += `, men ikke i Outlook: ${e.message}`; }
    toast(msg); m.close(); redraw();
  };
}

// ---------- oppsett (admin) ----------
async function invoke(body) {
  const { data, error } = await sb().functions.invoke('Kalender', { body: { house_id: ctx.house.id, ...body } });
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
      <p id="cs-msg" class="cal-msg"></p>
      <div class="cs-list">${src.map((s) => `<div class="cs-row${s.active ? '' : ' off'}">
        <div><b>${esc(s.label || mailName(s.mailbox))}</b><span class="muted">${esc(s.mailbox)}</span></div>
        <span class="cs-st ${s.last_error ? 'err' : s.last_sync ? 'ok' : ''}">${s.last_error ? esc(s.last_error) : s.last_sync ? `${s.last_count ?? 0} avtaler · ${ago(s.last_sync)}` : 'Ikke hentet ennå'}</span>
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
