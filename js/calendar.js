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

export const KINDS = {
  beskjed: { name: 'Beskjed', c: '#c98a12' },
  mote: { name: 'Møte', c: '#2c4f9e' },
  teams: { name: 'Teams-møte', c: '#5b5fc7' },
  omvisning: { name: 'Omvisning', c: '#2f7d4f' },
  provedag: { name: 'Prøvedag', c: '#00897b' },
  bursdag: { name: 'Bursdag', c: '#c2185b' },
  annet: { name: 'Annet', c: '#6b655d' },
  privat: { name: 'Opptatt', c: '#9a948c' },
  kontormote: { name: 'Møte i Kontor', c: '#EE7134' },
  frist: { name: 'Frist', c: '#b3261e' },
};
const NEW_KINDS = ['beskjed', 'omvisning', 'provedag', 'bursdag', 'mote', 'annet'];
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
    <div class="cal-tabs seg"><a href="#/kalender/dag/${d}" class="${active === 'dag' ? 'on' : ''}">Dagsplan</a><a href="#/kalender/uke/${d}" class="${active === 'uke' ? 'on' : ''}">Uke</a></div>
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

async function renderWeek(date) {
  const from = monday(date), to = addDays(from, 7);
  const showHidden = ctx.showHidden || false;
  const { items, missing } = await itemsFor(from, to, { hidden: showHidden });
  const today = ymd(new Date());
  const days = [...Array(7)].map((_, i) => addDays(from, i));
  ctx.root.innerHTML = `<div class="mt cal">
    ${topbar('uke', date)}
    ${missingNote(missing)}
    <div class="cal-nav">
      <a class="btn" href="#/kalender/uke/${ymd(addDays(from, -7))}" aria-label="Forrige uke">‹</a>
      <a class="btn" href="#/kalender/uke/${today}">I dag</a>
      <a class="btn" href="#/kalender/uke/${ymd(addDays(from, 7))}" aria-label="Neste uke">›</a>
      <b class="cal-wk">Uke ${isoWeek(from)} · ${from.getDate()}. ${MND[from.getMonth()].slice(0, 3)} – ${addDays(from, 6).getDate()}. ${MND[addDays(from, 6).getMonth()].slice(0, 3)} ${addDays(from, 6).getFullYear()}</b>
      <span class="spacer"></span>
      <label class="check cal-hid"><input type="checkbox" id="cal-showhid" ${showHidden ? 'checked' : ''}> Vis skjulte</label>
    </div>
    <div class="cal-week">${days.map((d) => {
      const di = items.filter((it) => it.start < addDays(d, 1) && it.end > d && (!it.allDay || ymd(it.start) <= ymd(d)));
      const wk = d.getDay() === 0 || d.getDay() === 6;
      return `<div class="cal-day${ymd(d) === today ? ' today' : ''}${wk ? ' weekend' : ''}">
        <a class="cal-dh" href="#/kalender/dag/${ymd(d)}"><span>${cap(UKEDAG[d.getDay()]).slice(0, 3)}</span><b>${d.getDate()}</b></a>
        <div class="cal-dl">${di.map((it) => chip(it)).join('') || '<span class="cal-empty"></span>'}</div>
      </div>`;
    }).join('')}</div>
    <div class="cal-legend">${['beskjed', 'mote', 'teams', 'kontormote', 'omvisning', 'provedag', 'bursdag', 'frist'].map((k) => `<span style="--kc:${KINDS[k].c}"><i></i>${KINDS[k].name}</span>`).join('')}</div>
  </div>`;
  bindCommon(items, () => renderWeek(date), date);
  autoRefresh(() => renderWeek(date));
  $('#cal-showhid').onchange = (e) => { ctx.showHidden = e.target.checked; renderWeek(date); };
}

function dayGroups(items, d) {
  const di = items.filter((it) => it.start < addDays(d, 1) && it.end > d);
  return {
    beskjed: di.filter((x) => x.kind === 'beskjed' || (x.allDay && ['annet', 'mote', 'teams'].includes(x.kind))),
    bursdag: di.filter((x) => x.kind === 'bursdag'),
    besok: di.filter((x) => x.kind === 'omvisning' || x.kind === 'provedag'),
    plan: di.filter((x) => !x.allDay && !['beskjed', 'bursdag', 'omvisning', 'provedag'].includes(x.kind)),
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
    ${canKind ? `<div class="cal-row"><label>Type <select id="cd-kind">${[...NEW_KINDS, 'teams', ...(it.kind === 'privat' ? ['privat'] : [])].map((x) => `<option value="${x}" ${x === it.kind ? 'selected' : ''}>${KINDS[x].name}</option>`).join('')}</select></label></div>` : ''}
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

const HINTS = {
  beskjed: { ph: 'F.eks. Kjøkkenet stengt etter lunsj', allDay: true },
  omvisning: { ph: 'F.eks. Omvisning – NAV Sarpsborg', allDay: false },
  provedag: { ph: 'F.eks. Prøvedag – bruk fornavn eller initialer', allDay: false },
  bursdag: { ph: 'F.eks. Kari fyller 40', allDay: true, repeat: 'yearly', note: 'Bare for ansatte, eller medlemmer som selv har sagt ja til at bursdagen står her.' },
  mote: { ph: 'F.eks. Møte med kommunen', allDay: false },
  annet: { ph: 'Tittel', allDay: false },
};

function openEditor(r, redraw, date) {
  const isNew = !r;
  let kind = (r && (r.kind || r.auto_kind)) || 'beskjed';
  const st = r ? (r.all_day ? parseDay(r.starts_at.slice(0, 10)) : new Date(r.starts_at)) : (date || new Date());
  const en = r && r.ends_at ? (r.all_day ? addDays(parseDay(r.ends_at.slice(0, 10)), -1) : new Date(r.ends_at)) : null;
  const m = modal(`
    <div class="cal-dhead"><b>${isNew ? 'Legg inn i kalenderen' : 'Rediger'}</b><button class="icon cal-x" data-close aria-label="Lukk">×</button></div>
    <div class="seg cal-kinds" id="ce-kind">${NEW_KINDS.map((k) => `<button type="button" data-k="${k}" style="--kc:${KINDS[k].c}" class="${k === kind ? 'on' : ''}">${KINDS[k].name}</button>`).join('')}</div>
    <label class="cal-f">Tittel<input id="ce-title" value="${esc(r ? r.title : '')}" maxlength="200"></label>
    <div class="cal-frow">
      <label class="cal-f">Dato<input type="date" id="ce-date" value="${ymd(st)}"></label>
      <label class="check cal-ad"><input type="checkbox" id="ce-allday"> Hele dagen</label>
      <label class="cal-f ce-tm">Fra<input type="time" id="ce-from" value="${r && !r.all_day ? hm(st) : '10:00'}"></label>
      <label class="cal-f ce-tm">Til<input type="time" id="ce-to" value="${en && !r.all_day ? hm(en) : '11:00'}"></label>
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
  const setKind = (k, init) => {
    kind = k; const h = HINTS[k] || HINTS.annet;
    $$('#ce-kind [data-k]', m.el).forEach((b) => b.classList.toggle('on', b.dataset.k === k));
    $('#ce-title', m.el).placeholder = h.ph;
    $('#ce-note', m.el).textContent = h.note || '';
    if (!init || isNew) { $('#ce-allday', m.el).checked = h.allDay; $('#ce-repeat', m.el).value = h.repeat || ''; }
    const ob = $('#ce-ol', m.el); if (ob && isNew && !init) { ob.checked = k !== 'bursdag'; ob.dispatchEvent(new Event('change')); }
    sync();
  };
  const sync = () => { const ad = $('#ce-allday', m.el).checked; $$('.ce-tm', m.el).forEach((x) => x.hidden = ad); $('.ce-ad', m.el).hidden = !ad; };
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
  if (olBox) { olBox.checked = r ? !!r.outlook_id : kind !== 'bursdag'; olBox.onchange = drawInv; drawInv(); }
  setKind(kind, true);
  setTimeout(() => $('#ce-title', m.el).focus(), 30);
  $('#ce-save', m.el).onclick = async () => {
    const title = $('#ce-title', m.el).value.trim();
    if (!title) { $('#ce-title', m.el).focus(); return toast('Skriv en tittel'); }
    const d = $('#ce-date', m.el).value; if (!d) return toast('Velg dato');
    const ad = $('#ce-allday', m.el).checked;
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
