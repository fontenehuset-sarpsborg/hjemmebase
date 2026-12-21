// Oppgaver: tildel til personer eller avdelinger, med frist eller periode, og eventuelle delmål.
// Oppgaver laget i møter og notater (/oppgave) havner også her.
// Oppgaven skrives i ett tekstfelt; første linje blir «tittelen» som vises i listene.
import * as S from './meetstore.js';
import * as api from './api.js';
import { htmlToPlain } from './richtext.js';
import { createDoc, elementHtml, checklistItems } from './blockdoc.js';
import * as notes from './notes.js';
import { pillInput, userFor } from './pills.js';
import * as people from './people.js';
import { $, $$, esc, uid, toast, MND } from './ui.js';
import * as RT from './routines.js';   // faste oppgaver for avdelingene vises i lista

let ctx = null;
let deps = [];
let editing = null;   // oppgave som redigeres (kopi)
let showDone = false;
const flt = { dept: '', person: '', q: '', show: new Set() };
const SHOW = [['delmal', 'Delmål', 'Vis alle delmål under oppgavene'], ['nodue', 'Uten frist', 'Bare oppgaver uten dato'], ['nofaste', 'Skjul faste oppgaver', 'Avdelingenes faste oppgaver (nyhetsbrev, rapport …) vises ellers i lista'], ['drom', 'Drømmeprosjekter', 'Ta med oppgavene i drømmeprosjektene']];
let scope = null;     // { projectId, ep, local } når listen vises inne i et prosjekt
const DOC_TYPES = ['tekst', 'delmal', 'kommentar', 'forslag', 'resultat', 'ansvarlig', 'tema'];

const DAG = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const SVG = {
  chev: '<svg class="ico" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  cal: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  x: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  clock: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  note: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/></svg>',
  check: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>',
  nodue: '<svg class="ico nodue-ic" viewBox="0 0 24 24" aria-label="Ingen frist"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l2.5 1.6"/><path d="M4 20L20 4"/></svg>',
};
let modal = null;     // { ov, onClose, snap } når en oppgave er åpnet i vindu

export const fmtDue = (d) => { if (!d) return ''; const x = S.parseDay(d); return `${x.getDate()}. ${MND[x.getMonth()].slice(0, 3)}`; };
const fmtDay = (d) => { const x = S.parseDay(d); return `${DAG[x.getDay()]} ${x.getDate()}. ${MND[x.getMonth()].slice(0, 3)}`; };
/** Frist («18. des») eller periode («14.–18. des», «28. nov–3. des») */
export const fmtWhen = (t) => {
  if (!t.start || !t.due) return fmtDue(t.due);
  const a = S.parseDay(t.start), b = S.parseDay(t.due);
  return a.getMonth() === b.getMonth() ? `${a.getDate()}.–${fmtDue(t.due)}` : `${fmtDue(t.start)}–${fmtDue(t.due)}`;
};
const dayDiff = (a, b) => Math.round((S.parseDay(a) - S.parseDay(b)) / 864e5);
/** «3 dager igjen», «i morgen», «starter om 4 dager», «2 dager over fristen» … */
export function daysInfo(t) {
  if (!t.due || t.done) return { text: '', cls: '' };
  const today = S.ymd(new Date());
  const n = (x, one, many) => (x === 1 ? one : many.replace('#', x));
  if (t.start && today < t.start) { const d = dayDiff(t.start, today); return { text: d === 1 ? 'starter i morgen' : `starter om ${d} dager`, cls: 'soon' }; }
  const d = dayDiff(t.due, today);
  if (d < 0) return { text: n(-d, '1 dag over fristen', '# dager over fristen'), cls: 'late' };
  if (t.start) return { text: d === 0 ? 'siste dag i dag' : n(d, '1 dag igjen av perioden', '# dager igjen av perioden'), cls: d <= 2 ? 'near' : 'run' };
  if (d === 0) return { text: 'i dag', cls: 'near' };
  if (d === 1) return { text: 'i morgen', cls: 'near' };
  return { text: `${d} dager igjen`, cls: d <= 3 ? 'near' : '' };
}
/** Datoen som vises i kalenderboksen: start før perioden har begynt, ellers frist/slutt */
const calDate = (t) => { const today = S.ymd(new Date()); return t.start && today < t.start ? t.start : t.due; };
/** Tittel: første tekstlinje (bilder, tabeller o.l. hoppes over) */
export function titleOf(t) {
  if ((t.title || '').trim()) return t.title.trim().slice(0, 90);
  const line = htmlToPlain(t.html || '', { bullets: false }).split('\n').map((x) => x.trim()).find(Boolean) || '';
  return line.slice(0, 90) || '(uten tittel)';
}
/** Alle delmål i oppgaven (alle delmål-seksjoner i teksten, og eldre delmål lagret for seg) */
export const allSteps = (t) => [...checklistItems(t.doc), ...(t.steps || []).filter((x) => (x.text || '').trim())];
export const progress = (t) => { const s = allSteps(t); return s.length ? { done: s.filter((x) => x.done).length, n: s.length } : null; };
const progHtml = (t) => { const p = progress(t); return p ? `<div class="tk-prog" title="${p.done} av ${p.n} delmål"><i style="width:${Math.round((p.done / p.n) * 100)}%"></i></div><span class="tk-prog-n">${p.done}/${p.n}</span>` : ''; };

export function nameSuggestions() {
  const n = new Set([...people.names(), ...deps.map((d) => d.name)]);
  S.listTasks().forEach((t) => (t.who || []).forEach((w) => n.add(w)));
  S.listMeetings().forEach((m) => [...(m.present || []), m.chair, m.minutes].forEach((w) => w && n.add(w)));
  return [...n];
}
export async function loadDeps(houseId) { deps = await api.listDepartments(houseId).catch(() => []); return deps; }
export const getDeps = () => deps;

export async function show(c) {
  ctx = c; scope = null;
  editing = null;
  await S.load(ctx.house.id);
  await loadDeps(ctx.house.id);
  packsFn = (await import('./dept.js')).packsOf;   // dynamisk: dept.js importerer tasks.js
  // UX 19.12: «Mine · Min avdeling · Alle» – «Mine» er standard første gang, valget huskes i nettleseren
  try { const md = (await import('./shell.js')).mainDept(); mainDeptId = md ? md.id : ''; } catch { mainDeptId = ''; }
  if (!segInit) { segInit = true; let v = 'mine'; try { v = localStorage.getItem(SEG_KEY()) || 'mine'; } catch { /* */ } applySeg(v); }
  render();
}
let segInit = false, mainDeptId = '';
/** UX 19.12: vis den nye oppgaven (rull dit og marker den et par sekunder) */
function flash(id) {
  setTimeout(() => { const el = document.querySelector(`.tkc[data-id="${id}"]`); if (!el) return; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('tk-flash'); setTimeout(() => el.classList.remove('tk-flash'), 2400); }, 80);
}
const SEG_KEY = () => `hb_tk_seg_${(ctx && ctx.me && ctx.me.email) || ''}`;
const myName = () => (ctx && ctx.me && ctx.me.display_name) || '';
const shared = () => { const e = String((ctx && ctx.me && ctx.me.email) || '').toLowerCase(); return /^kontor@/.test(e) || ((S.settings().sharedAccounts || []).map((x) => String(x).toLowerCase()).includes(e)); };
function applySeg(v) {
  if (v === 'mine' && !myName()) v = 'alle';
  if (v === 'avd' && !mainDeptId) v = 'alle';
  flt.person = v === 'mine' ? myName() : ''; flt.dept = v === 'avd' ? mainDeptId : '';
  try { localStorage.setItem(SEG_KEY(), v); } catch { /* */ }
}
const curSeg = () => (flt.person && flt.person === myName() && !flt.dept ? 'mine' : flt.dept && flt.dept === mainDeptId && !flt.person ? 'avd' : !flt.dept && !flt.person ? 'alle' : '');
let packsFn = null;
/** Faste oppgaver (fra avdelingene) som passer filteret: { k: datonøkkel, html } */
function fasteRows() {
  if (scope || !packsFn || flt.show.has('nofaste') || flt.show.has('nodue')) return [];
  const q = flt.q.trim().toLowerCase();
  const p = flt.person && people.members().find((m) => m.display_name === flt.person);
  return RT.openAll(deps, packsFn)
    .filter((x) => !flt.dept || x.d.id === flt.dept)
    .filter((x) => !flt.person || (p && (p.department_ids || []).includes(x.d.id)))
    .filter((x) => !q || `${x.r.title} ${x.d.name}`.toLowerCase().includes(q))
    .map((x) => ({ k: x.s.due, html: fastRow(x) }));
}
function fastRow({ d, r, s }) {
  const x = S.parseDay(s.due), late = s.days < 0, href = RT.linkOf(r) || `#/avd/${d.id}/faste`;
  return `<div class="tkc tk-fast" data-fast="${esc(d.id)}:${esc(r.id)}">
    <label class="tk-check" title="Merk som gjort for denne gang"><input type="checkbox"><span></span></label>
    <span class="cal tk-cal ${late ? 'late' : ''}"><b>${x.getDate()}</b>${MND[x.getMonth()].slice(0, 3)}</span>
    <div class="tk-mainwrap"><a class="tk-main" href="${esc(href)}">
      <span class="tk-title">${esc(r.title)}</span>
      <span class="tk-meta"><span class="tk-left ${late ? 'late' : s.days <= 2 ? 'soon' : ''}">${esc(RT.daysText(s))}</span><span class="tk-fastlab" title="Fast oppgave – kommer igjen"><svg viewBox="0 0 24 24" class="ico"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/></svg>${esc(RT.ruleText(r))}</span><span class="el-pill">${esc(d.name)}</span></span>
    </a></div>
    <a class="tk-chev" href="#/avd/${esc(d.id)}/faste" title="Alle faste oppgaver for ${esc(d.name)}">${SVG.chev}</a>
  </div>`;
}

/** Oppgavelisten inne i et prosjekt (eller én episode) */
export function mountProject(c, host, sc) {
  ctx = { ...c, root: host }; scope = sc; editing = null;
  render();
}
/** Oppgavene listen bygger på */
const pool = () => (scope ? S.projectTasks(scope.projectId, scope.ep).filter((t) => !scope.phase || (t.project.phase || '') === scope.phase) : S.listTasks().filter((t) => S.inTaskList(t, { drom: flt.show.has('drom') })));
const useF = (t) => (scope ? true : matchesFilter(t));

const norm = (x) => String(x || '').trim().toLowerCase();
/** Navnene i «who» som peker på en bruker (fullt navn, eller fornavn hvis det er unikt) */
function memberOf(name) {
  const ms = people.members(); const n = norm(name);
  const full = ms.filter((m) => norm(m.display_name) === n); if (full.length) return full;
  const first = ms.filter((m) => norm(m.display_name).split(/\s+/)[0] === n); return first.length === 1 ? first : [];
}
/** Hører oppgaven til avdelingen? (avdelingen selv er ansvarlig, eller noen som hører til den) */
export function taskInDept(t, d) {
  if (t.dept === d.id) return true;
  return (t.who || []).some((w) => norm(w) === norm(d.name) || memberOf(w).some((m) => (m.department_ids || []).includes(d.id)));
}
function matchesFilter(t) {
  const who = t.who || [];
  if (flt.dept) {
    const d = deps.find((x) => x.id === flt.dept); if (!d) return true;
    // avdelingen selv, eller noen som hører til avdelingen
    if (!who.some((w) => norm(w) === norm(d.name) || memberOf(w).some((m) => (m.department_ids || []).includes(d.id)))) return false;
  }
  if (flt.person) {
    const p = people.members().find((m) => m.display_name === flt.person);
    const myDeps = p ? (p.department_ids || []).map((id) => (deps.find((d) => d.id === id) || {}).name).filter(Boolean).map(norm) : [];
    if (!who.some((w) => memberOf(w).some((m) => m.display_name === flt.person) || norm(w) === norm(flt.person) || myDeps.includes(norm(w)))) return false;
  }
  return true;
}
const searchText = (t) => [titleOf(t), htmlToPlain(t.html || ''), ...(t.who || []), ...allSteps(t).map((x) => x.text)].join(' ').toLowerCase();
function openSorted() {
  const key = (t) => calDate(t) || '9999';
  const q = scope ? '' : flt.q.trim().toLowerCase();
  let l = pool().filter((t) => (q && !scope ? true : !t.done)).filter(useF);   // søk finner også utførte
  if (q) l = l.filter((t) => searchText(t).includes(q));
  if (flt.show.has('nodue')) l = l.filter((t) => !t.due);
  return l.sort((a, b) => (a.done - b.done) || key(a).localeCompare(key(b)));
}
function filterBar() {
  const names = [...new Set([...people.members().map((m) => m.display_name)])].sort((a, b) => a.localeCompare(b, 'nb'));
  const vis = flt.show.size ? SHOW.filter(([k]) => flt.show.has(k)).map(([, l]) => l).join(', ') : 'Alle';
  const cs = curSeg();
  const seg = `<div class="seg tk-seg" role="tablist" aria-label="Hvem sine oppgaver">${[['mine', 'Mine'], ...(mainDeptId ? [['avd', 'Min avdeling']] : []), ['alle', 'Alle']].map(([k, l]) => `<button type="button" role="tab" data-seg="${k}" class="${cs === k ? 'on' : ''}" aria-selected="${cs === k}">${l}</button>`).join('')}</div>`;
  return `${myName() ? seg : ''}<div class="tk-filter mf-fold">
    <label class="tk-search mf-keep"><svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" id="tf-q" placeholder="Søk i oppgaver (også utførte)" value="${esc(flt.q)}" autocomplete="off"></label>
    <div class="tk-vis"><button type="button" class="tk-vis-btn" id="tf-vis"><span class="muted">Vis:</span> ${esc(vis)} ▾</button>
      <div class="tk-vis-pop" hidden>${SHOW.map(([k, l, h]) => `<label class="${k === 'drom' ? 'last' : ''}"><input type="checkbox" data-show="${k}" ${flt.show.has(k) ? 'checked' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}</div></div>
    ${(cs === 'mine' || cs === 'avd') && myName() ? '' : /* UX 20.12: avdeling og person velges bare under «Alle» – «Mine» og «Min avdeling» er allerede valget */ `<select id="tf-dept" aria-label="Avdeling"><option value="">Alle avdelinger</option>${deps.map((d) => `<option value="${d.id}" ${flt.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>
    <select id="tf-person" aria-label="Person"><option value="">Alle personer</option>${names.map((n) => `<option ${flt.person === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`}
    ${flt.dept || flt.person || flt.q || flt.show.size ? '<button type="button" class="link-add" id="tf-clear">Nullstill</button>' : ''}
  </div>`;
}

function calBox(t) {
  const d = calDate(t);
  if (!d) return `<span class="cal tk-cal none" title="Ingen frist">${SVG.nodue}</span>`;
  const x = S.parseDay(d);
  return `<span class="cal tk-cal ${S.isOverdue(t) ? 'late' : ''}"><b>${x.getDate()}</b>${MND[x.getMonth()].slice(0, 3)}</span>`;
}
function row(t) {
  const info = daysInfo(t);
  const src = !(t.source && t.source.meetingId) ? '' : t.source.type === 'note'
    ? `<a class="tk-src" href="#/notater/n/${t.source.meetingId}">Fra notat${t.source.label ? ' · ' + esc(t.source.label) : ''}</a>`
    : `<a class="tk-src" href="#/moter/m/${t.source.meetingId}">Fra ${t.source.type === 'hus' ? 'husmøte' : 'møte'} ${fmtDue(t.source.date)}${t.source.label ? ' · ' + esc(t.source.label) : ''}</a>`;
  const pr = t.project && S.getProject(t.project.id);
  const ep = pr && t.project.ep && (pr.episodes || []).find((e) => e.id === t.project.ep);
  const ph = pr && t.project.phase && (pr.phases || []).find((e) => e.id === t.project.phase);
  const prj = !pr ? '' : scope
    ? `${ph && !scope.phase ? `<span class="tk-ep">${esc(ph.name || 'Fase')}</span>` : ''}${ep && !scope.ep ? `<span class="tk-ep">${esc(ep.title || 'Episode')}</span>` : ''}${t.local ? '<span class="tk-local" title="Vises bare i prosjektet">Kun i prosjektet</span>' : ''}`
    : `<a class="tk-src tk-prj" href="#/prosjekter/p/${pr.id}">${pr.status === 'drom' ? 'Drømmeprosjekt' : 'Prosjekt'} · ${esc(pr.title || 'Uten navn')}${ph ? ' · ' + esc(ph.name || 'Fase') : ''}${ep ? ' · ' + esc(ep.title || 'Episode') : ''}</a>`;
  // søknadssteg: lenke til søknaden
  const gr = t.grant && S.getItem('grant', t.grant.id);
  const grl = gr ? `<a class="tk-src tk-prj" href="#/avd/${gr.dept}/soknad/${gr.id}">Søknad · ${esc(gr.title || gr.funder || 'Uten navn')}</a>` : '';
  return `<div class="tkc ${t.done ? 'done' : ''}" data-id="${t.id}" data-nid="task:${t.id}" data-pin-kind="task" data-pin-id="${esc(t.id)}" data-pin-title="${esc(titleOf(t))}">
    <label class="tk-check" title="${t.done ? 'Marker som ikke ferdig' : 'Marker som ferdig'}"><input type="checkbox" ${t.done ? 'checked' : ''}><span></span></label>
    ${calBox(t)}
    <div class="tk-mainwrap"><button type="button" class="tk-main">
      <span class="tk-title">${esc(titleOf(t))}${(t.notes || []).length ? `<span class="tk-noteic" title="${t.notes.length} notat">${SVG.note}</span>` : ''}</span>
      ${progress(t) ? `<span class="tk-progrow wide"><span class="tk-prog-pct">${Math.round((progress(t).done / progress(t).n) * 100)} %</span>${progHtml(t)}</span>` : ''}
      <span class="tk-meta">${t.start ? `<span class="tk-per">Periode ${esc(fmtWhen(t))}</span>` : ''}${info.text ? `<span class="tk-left ${info.cls}">${esc(info.text)}</span>` : ''}${(t.who || []).map((w) => `<span class="el-pill ${userFor(w) ? 'u' : ''}" title="${userFor(w) ? 'Bruker i Kontor' : ''}">${esc(w)}</span>`).join('')}${src}${prj}${grl}</span>
    </button>
      ${flt.show.has('delmal') && progress(t) ? `<div class="tk-steps-inline">${allSteps(t).map((x) => `<label class="dt-step ${x.done ? 'done' : ''}"><input type="checkbox" data-sid="${x.id}" ${x.done ? 'checked' : ''}> <span>${esc(x.text)}</span>${x.due ? `<small>${esc(fmtDay(x.due))}</small>` : ''}</label>`).join('')}</div>` : ''}
    </div>
    <span class="tk-chev">${SVG.chev}</span>
  </div>`;
}

function render() {
  const open = openSorted();
  const allOpen = pool().filter((t) => !t.done);
  const lateN = (scope ? allOpen : open).filter((t) => !t.done && S.isOverdue(t)).length;  // følger lista som vises
  const done = pool().filter((t) => t.done).filter(useF).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const isNew = editing && editing.isNew;
  const fasteN = scope ? 0 : fasteRows().length;   // faste oppgaver teller med i «åpne»
  ctx.root.innerHTML = `
    <div class="mt tk-page ${scope ? 'tk-embed' : ''}">
    ${scope ? `<div class="row pj-sec-h"><h2>Oppgaver <span class="muted">${allOpen.length} åpne${lateN ? ` · <b class="late-txt">${lateN} over fristen</b>` : ''}</span></h2><span class="spacer"></span><button class="btn primary or" id="tk-new">+ Ny oppgave</button></div>` : `
    <div class="row" style="align-items:flex-end">
      <div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Oppgaver</h1>
      <p class="sub" style="margin:0">${open.length + fasteN} ${curSeg() === 'alle' ? 'åpne' : curSeg() === 'mine' ? 'åpne til deg' : 'åpne her'}${fasteN ? ` <span class="muted">(${fasteN} som gjentas)</span>` : ''}${lateN ? ` · <b class="late-txt">${lateN} over fristen</b>` : ''}</p></div>
      <span class="spacer"></span>
      <button class="primary or" id="tk-new">+ Ny oppgave</button>
    </div>
    ${filterBar()}`}
    ${isNew ? '<div class="tk-slot" data-slot="new"></div>' : ''}
    <section class="tk-list">${[...open.map((t) => ({ k: calDate(t) || '9999', html: row(t), t })), ...fasteRows()].sort((a, b) => ((a.t ? a.t.done : 0) - (b.t ? b.t.done : 0)) || a.k.localeCompare(b.k)).map((x) => x.html).join('') || (flt.q && !scope ? `<div class="card empty">Ingen oppgaver passer «${esc(flt.q)}».</div>` : '') || (isNew ? '' : scope ? '<p class="muted pj-empty">Ingen åpne oppgaver i prosjektet.</p>' : `<div class="card empty">${flt.dept || flt.person ? 'Ingen åpne oppgaver for dette filteret.' : 'Ingen åpne oppgaver. Lag en her, eller skriv <b>/oppgave</b> i et møte eller notat.'}</div>`)}</section>
    ${done.length ? `<section class="tk-group donegrp"><button type="button" class="tk-toggle" id="tk-done">${showDone ? '▾' : '▸'} Fullført (${done.length})</button>${showDone ? done.map(row).join('') : ''}</section>` : ''}
    </div>`;
  $('#tk-new').onclick = () => {
    const draft = { id: uid(), title: '', html: '', doc: [{ id: uid(), t: 'tekst', html: '' }], who: myName() && !shared() ? [myName()] : [], due: '', steps: [], notes: [], done: false, isNew: true, ...(scope ? { project: { id: scope.projectId, ...(scope.ep ? { ep: scope.ep } : {}), ...(scope.phase ? { phase: scope.phase } : {}) }, local: !!scope.local } : {}) };
    openModal(ctx, draft, () => { render(); ctx.onChange && ctx.onChange(); flash(draft.id); });   // DESIGN 2026: ny oppgave i popup
  };
  const td = $('#tk-done'); if (td) td.onclick = () => { showDone = !showDone; render(); };
  if (!scope) bindFilters();
  bindRowsAndForm();
}
function bindFilters() {
  document.querySelectorAll('[data-seg]').forEach((b) => b.onclick = () => { applySeg(b.dataset.seg); render(); });
  const tfd = $('#tf-dept'); if (tfd) tfd.onchange = (e) => { flt.dept = e.target.value; render(); };
  const tfp = $('#tf-person'); if (tfp) tfp.onchange = (e) => { flt.person = e.target.value; render(); };
  const tc = $('#tf-clear'); if (tc) tc.onclick = () => { flt.dept = ''; flt.person = ''; flt.q = ''; flt.show.clear(); render(); };
  const tq = $('#tf-q');
  tq.oninput = () => { flt.q = tq.value; const pos = tq.selectionStart; render(); const n = $('#tf-q'); n.focus(); n.setSelectionRange(pos, pos); };
  const vb = $('#tf-vis'), vp = $('.tk-vis-pop');
  vb.onclick = (e) => { e.stopPropagation(); vp.hidden = !vp.hidden; };
  document.addEventListener('click', (e) => { if (vp.isConnected && !vp.contains(e.target) && e.target !== vb) vp.hidden = true; }, { once: true });
  $$('[data-show]').forEach((cb) => cb.onchange = () => { if (cb.checked) flt.show.add(cb.dataset.show); else flt.show.delete(cb.dataset.show); render(); const p2 = $('.tk-vis-pop'); if (p2) p2.hidden = false; });
}
function bindRowsAndForm() {
  $$('.tkc [data-sid]').forEach((cb) => cb.onchange = () => {
    const t = S.getTask(cb.closest('.tkc').dataset.id); const st = t && allSteps(t).find((x) => x.id === cb.dataset.sid); if (!st) return;
    st.done = cb.checked; S.saveTask(t);
    const row = cb.closest('.dt-step'); row.classList.toggle('done', cb.checked);
    if (cb.checked) { row.classList.remove('cl-pop'); void row.offsetWidth; row.classList.add('cl-pop'); }
    const p = progress(t), card = cb.closest('.tkc');
    const bar = $('.tk-prog i', card); if (bar) bar.style.width = Math.round((p.done / p.n) * 100) + '%';
    const pc = $('.tk-prog-pct', card); if (pc) pc.textContent = Math.round((p.done / p.n) * 100) + ' %';
    const num = $('.tk-prog-n', card); if (num) num.textContent = `${p.done}/${p.n}`;
  });
  $$('.tkc[data-fast]').forEach((el) => {
    $('input[type=checkbox]', el).onchange = () => {
      const [did, rid] = el.dataset.fast.split(':'); const d = deps.find((x) => x.id === did); if (!d) return;
      const r = RT.markDone(d, packsFn(d), rid, true); if (!r) return;
      toast(`«${r.title}» er gjort for denne gang`); ctx.onChange && ctx.onChange();
      animateDone(el, () => render());
    };
  });
  $$('.tkc:not([data-fast])').forEach((el) => {
    const t = S.getTask(el.dataset.id);
    $('input[type=checkbox]', el).onchange = (e) => {
      t.done = e.target.checked; t.doneAt = t.done ? S.now() : null; S.saveTask(t);
      if (t.done && t.grant) import('./grants.js').then((g) => g.stepDone(t)).catch(() => null);   // søknadssteg: neste frist og status følger med
      ctx.onChange && ctx.onChange();
      if (t.done && !el.closest('.donegrp')) animateDone(el, () => render()); else { toast('Åpnet igjen'); render(); }
    };
    $('.tk-main', el).onclick = (e) => { if (e.target.closest('a')) return; openEdit(t); };
    $('.tk-chev', el).onclick = () => openEdit(t);
  });
  if (editing) drawForm();
}
// DESIGN 2026: oppgaver åpnes som popup
function openEdit(t) {
  if (ctx && ctx.root) { openModal(ctx, t.id, () => { render(); ctx.onChange && ctx.onChange(); }); return; }
  if (editing && editing.id === t.id) { editing = null; render(); return; }
  const copy = JSON.parse(JSON.stringify(t));
  // teksten er en rekke elementer (samme som i notater). Eldre oppgaver har bare html.
  if (!Array.isArray(copy.doc) || !copy.doc.length) copy.doc = [{ id: uid(), t: 'tekst', html: copy.html || '' }];
  else if (copy.docHtml !== undefined && copy.html !== copy.docHtml) {   // teksten er endret i møtet
    const first = copy.doc.find((e) => e.t === 'tekst'); if (first) first.html = copy.html || '';
  }
  if ((copy.steps || []).some((x) => (x.text || '').trim())) {
    copy.doc.push({ id: uid(), t: 'delmal', items: copy.steps.filter((x) => (x.text || '').trim()) });
    copy.steps = [];
  }
  editing = copy; render();
}
const docToHtml = (doc) => (doc || []).map((e) => (e.t === 'tekst' ? e.html || '' : elementHtml(e))).join('');

// ---------- skjema (åpnes der oppgaven står, ikke øverst) ----------
function drawForm() {
  const t = editing;
  const slot = modal ? $('.tk-modal-slot', modal.ov) : t.isNew ? $('[data-slot="new"]') : $(`.tkc[data-id="${t.id}"]`);
  if (!slot) { editing = null; return; }
  t.steps = t.steps || []; t.notes = t.notes || [];
  if (!t.doc || !t.doc.length) t.doc = [{ id: uid(), t: 'tekst', html: '' }];
  const box = document.createElement('div');
  box.className = 'card tk-form';
  box.innerHTML = `
    <div class="tk-top">
      <label class="tk-f"><span class="tk-lbl">Hva skal gjøres?</span><input type="text" id="tk-title" class="tk-title-in" placeholder="F.eks. Vanne blomstene" value="${esc(t.title || '')}"></label>
      <div class="tk-f"><span class="tk-lbl">Frist</span><div class="tk-when-wrap"><button type="button" class="tk-when-btn ${t.due ? 'set' : ''}" id="tk-when">${SVG.cal}<span>${whenLabel(t)}</span></button>${t.due ? `<button type="button" class="icon tk-when-x" id="tk-when-x" title="Fjern dato" aria-label="Fjern dato">${SVG.x}</button>` : ''}</div></div>
      ${t.project ? `<button type="button" class="tk-scope-btn ${t.local ? 'local' : ''}" id="tk-scope" title="Velg om oppgaven også skal vises i den felles oppgavelisten">${t.local ? '<span>Kun i prosjektet</span>' : '<span>Også i Oppgaver</span>'}</button>` : ''}
    </div>
    <span class="tk-lbl tk-lbl-doc">Mer informasjon <small>(valgfritt)</small></span>
    <div id="tk-doc" class="tk-doc"></div>
    <div id="tk-notes"></div>
    ${t.project && !scope && S.getProject(t.project.id) ? `<p class="muted tk-from">Del av prosjektet <a href="#/prosjekter/p/${t.project.id}">${esc(S.getProject(t.project.id).title || 'Uten navn')}</a>.</p>` : ''}
    ${t.source && t.source.meetingId ? `<p class="muted tk-from">Laget i <a href="${t.source.type === 'note' ? '#/notater/n/' : '#/moter/m/'}${t.source.meetingId}">${t.source.type === 'note' ? 'notatet' : 'møtet ' + fmtDue(t.source.date)}</a>. Endringer vises også der.</p>` : ''}
    <div class="tk-bottom"><div class="tk-f tk-f-who"><span class="tk-lbl">Hvem skal gjøre det?</span><div id="tk-who"></div></div>${t.isNew ? '' : '<button class="danger" id="tk-del">Slett</button>'}<button id="tk-cancel">${t.isNew ? 'Avbryt' : 'Lukk'}</button><button class="primary or" id="tk-save">Lagre</button></div>`;
  slot.replaceWith(box);
  box.dataset.id = t.id;
  $('#tk-title', box).oninput = (e) => { t.title = e.target.value; };
  createDoc($('#tk-doc', box), t.doc, {
    types: DOC_TYPES,
    names: nameSuggestions,
    onChange: () => {},
    pickDate: (anchor, item, done) => datePicker(anchor, item, done, { fristOnly: true }),
    commands: {
      notat: { label: 'Notat', hint: 'Lag et notat som kobles til oppgaven', alias: ['notat', 'note'], icon: SVG.note, run: () => newNote() },
    },
  });
  pillInput($('#tk-who', box), t.who || [], (n) => { t.who = n; }, { placeholder: 'Skriv et navn', suggest: nameSuggestions });
  drawNotes();
  const sb = $('#tk-scope', box);
  if (sb) sb.onclick = () => { t.local = !t.local; sb.classList.toggle('local', t.local); sb.innerHTML = t.local ? '<span>Kun i prosjektet</span>' : '<span>Også i Oppgaver</span>'; };
  $('#tk-when', box).onclick = (e) => { e.stopPropagation(); datePicker(e.currentTarget, t, () => drawFormKeep()); };
  const wx = $('#tk-when-x', box); if (wx) wx.onclick = () => { t.due = ''; delete t.start; drawFormKeep(); };
  $('#tk-cancel', box).onclick = () => { if (modal) return tryClose(); editing = null; render(); };
  $('#tk-save', box).onclick = () => {
    if (!(t.title || '').trim()) {
      const first = htmlToPlain(docToHtml(t.doc), { bullets: false }).split('\n').map((x) => x.trim()).find(Boolean);
      if (!first) { toast('Skriv hva som skal gjøres'); $('#tk-title', box).focus(); return; }
      t.title = first.slice(0, 90);
    }
    const pending = $('#tk-who .pill-in', box);
    if (pending && pending.value.trim()) t.who = [...(t.who || []), pending.value.trim()];
    t.steps = [];
    t.doc.forEach((e) => { if (e.t === 'delmal') e.items = (e.items || []).filter((x) => (x.text || '').trim()); });
    t.doc = t.doc.filter((e) => e.t !== 'delmal' || e.items.length);
    t.html = docToHtml(t.doc); t.docHtml = t.html;
    delete t.isNew; S.saveTask(t); editing = null; toast('Lagret');
    if (modal) { closeModal(true); return; }
    render(); ctx.onChange && ctx.onChange();
  };
  const del = $('#tk-del', box);
  if (del) del.onclick = () => { if (!confirm('Slette oppgaven?')) return; S.deleteTask(t.id); editing = null; if (modal) { closeModal(true); return; } render(); ctx.onChange && ctx.onChange(); };
  if (t.isNew) $('#tk-title', box).focus();
  if (!modal) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

  // ----- notater koblet til oppgaven -----
  function drawNotes() {
    const host = $('#tk-notes', box);
    const list = t.notes.map((id) => S.getNote(id)).filter(Boolean);
    host.innerHTML = list.map((n) => { const sn = notes.snippet(n); return `<a class="tk-note" href="#/notater/n/${n.id}" target="_blank" rel="noopener" title="Åpnes i ny fane">${SVG.note}<span><b>${esc(sn.title)}</b>${sn.text ? `<small>${esc(sn.text)}</small>` : ''}</span></a>`; }).join('');
  }
  function newNote() {
    const n = S.newNote('diverse', ctx.me.display_name || ctx.me.email);
    n.title = t.title ? `Notat: ${t.title}` : ''; n.taskId = t.id; S.saveNote(n);
    t.notes.push(n.id);
    notes.openModal(ctx, n.id, () => drawNotes());
  }
}
/** Tegn skjemaet på nytt uten å miste det som er skrevet */
function drawFormKeep() { const box = $('.tk-form'); if (box) { const ph = document.createElement('div'); ph.className = modal ? 'tk-modal-slot' : editing.isNew ? 'tk-slot' : 'tkc'; if (editing.isNew) ph.dataset.slot = 'new'; else ph.dataset.id = editing.id; box.replaceWith(ph); } drawForm(); }
const whenLabel = (t) => (!t.due ? 'Sett frist / periode' : t.start ? `Periode: ${fmtDay(t.start)} – ${fmtDay(t.due)}` : `Frist: ${fmtDay(t.due)}`);

// ---------- datovelger: frist (én dag) eller periode (første klikk = fra, andre = til) ----------
function datePicker(anchor, t, done, o = {}) {
  $$('.tk-dp').forEach((x) => x.remove());
  let mode = t.start && !o.fristOnly ? 'periode' : 'frist';
  let from = t.start || null, to = t.start ? t.due : null;     // valgt periode (lokalt til den er ferdig)
  const view = S.parseDay(t.start || t.due || S.ymd(new Date())); view.setDate(1);
  const pop = document.createElement('div');
  pop.className = 'tk-dp';
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(r.left + window.scrollX, window.innerWidth - 300)) + 'px';
  const close = () => { pop.remove(); document.removeEventListener('click', outside, true); };
  const outside = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener('click', outside, true), 0);
  const draw = () => {
    const y = view.getFullYear(), mo = view.getMonth();
    const first = (new Date(y, mo, 1).getDay() + 6) % 7;      // mandag først
    const days = new Date(y, mo + 1, 0).getDate();
    const today = S.ymd(new Date());
    const cells = [];
    for (let i = 0; i < first; i++) cells.push('<span></span>');
    for (let d = 1; d <= days; d++) {
      const v = S.ymd(new Date(y, mo, d));
      const sel = mode === 'frist' ? (!t.start && v === t.due) : (v === from || v === to);
      const inRange = mode === 'periode' && from && to && v > from && v < to;
      cells.push(`<button type="button" data-d="${v}" class="${v === today ? 'today' : ''} ${sel ? 'sel' : ''} ${inRange ? 'range' : ''}">${d}</button>`);
    }
    const top = o.fristOnly
      ? `<div class="dp-top"><b>Frist for delmålet</b>${t.due ? '<button type="button" class="link-add" data-clear>Fjern</button>' : ''}</div>`
      : `<div class="dp-top"><div class="tk-seg"><button type="button" data-m="frist" class="${mode === 'frist' ? 'on' : ''}">Frist</button><button type="button" data-m="periode" class="${mode === 'periode' ? 'on' : ''}">Periode</button></div>${t.due ? '<button type="button" class="link-add" data-clear>Fjern</button>' : ''}</div>`;
    pop.innerHTML = `${top}
      <div class="dp-h"><button type="button" class="icon" data-nav="-1">‹</button><b>${MND[mo][0].toUpperCase() + MND[mo].slice(1)} ${y}</b><button type="button" class="icon" data-nav="1">›</button></div>
      <div class="dp-w">${['ma', 'ti', 'on', 'to', 'fr', 'lø', 'sø'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="dp-g">${cells.join('')}</div>
      <p class="dp-hint muted">${mode === 'frist' ? 'Velg fristen.' : from && !to ? 'Velg siste dag i perioden.' : 'Velg første dag i perioden.'}</p>`;
    $$('[data-m]', pop).forEach((b) => b.onclick = () => { mode = b.dataset.m; draw(); });
    const clr = $('[data-clear]', pop); if (clr) clr.onclick = () => { t.due = ''; delete t.start; close(); done(); };
    $$('[data-nav]', pop).forEach((b) => b.onclick = () => { view.setMonth(view.getMonth() + +b.dataset.nav); draw(); });
    $$('[data-d]', pop).forEach((b) => b.onclick = () => {
      const v = b.dataset.d;
      if (mode === 'frist') { delete t.start; t.due = v; close(); done(); return; }
      if (!from || to) { from = v; to = null; draw(); return; }      // første klikk: fra
      [from, to] = v < from ? [v, from] : [from, v];                  // andre klikk: til
      t.start = from; t.due = to; close(); done();
    });
  };
  draw();
}

// ---------- «ferdig»-effekten (oppgavesiden, dashbordet, møter og notater) ----------
/** Fargen sveiper over, haken spretter, kortet glir ut og plassen lukkes mykt. then() kalles til slutt. */
export function animateDone(el, then, { leave = true } = {}) {
  if (!el) { if (then) then(); return; }
  el.classList.add('tk-completing');
  if (!leave) { setTimeout(() => { el.classList.remove('tk-completing'); el.classList.add('tk-completed'); if (then) then(); }, 650); return; }
  setTimeout(() => el.classList.add('tk-leave'), 520);
  setTimeout(() => {
    const h = el.getBoundingClientRect().height;
    el.style.height = h + 'px'; el.style.overflow = 'hidden';
    void el.offsetHeight;
    el.classList.add('tk-collapse');
    el.style.height = '0px';
  }, 760);
  setTimeout(() => { if (then) then(); }, 1080);
}
/** Nye rader glir mykt inn */
function markEntering(container, before) {
  $$('[data-tid],[data-id]', container).forEach((el) => { const id = el.dataset.tid || el.dataset.id; if (!before.has(id)) el.classList.add('tk-enter'); });
}

// ---------- dashbordet ----------
const sortKey = (t) => calDate(t) || '9999';
export const openForDash = () => S.listTasks().filter((t) => !t.done && S.inTaskList(t)).sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
export function dashListHtml() {
  const open = openForDash();
  return open.length ? dashRows(open.slice(0, 5)) : '<p class="muted dt-none">Ingen åpne oppgaver. 🎉</p>';
}
/** Pillen på dashbordet: «i dag», «i morgen», «forfalt» – ellers datoen («17. des») */
function dashPill(t, info) {
  if (!t.due) return `<button type="button" class="tk-left dpill none" title="Ingen frist – trykk for å sette">${SVG.nodue}</button>`;
  const b = (cls, txt) => `<button type="button" class="tk-left dpill ${cls}" title="${esc(info.text)} – trykk for å endre">${txt}</button>`;
  if (info.cls === 'late') return b('late', 'over fristen');
  if (info.text === 'i dag' || info.text === 'i morgen' || info.text === 'siste dag i dag') return b('near', info.text === 'siste dag i dag' ? 'i dag' : info.text);
  const today = S.ymd(new Date());
  if (t.start && today < t.start) return b('soon', `fra ${fmtDue(t.start)}`);
  if (t.start) return b('run', `til ${fmtDue(t.due)}`);
  return b('', fmtDue(t.due));
}
export function dashRows(list) {
  return list.map((t) => {
    const info = daysInfo(t); const p = progress(t);
    return `<div class="dash-task" data-tid="${t.id}" data-pin-kind="task" data-pin-id="${esc(t.id)}" data-pin-title="${esc(titleOf(t))}">
      <div class="dash-row"><label class="tk-check dt-check" title="Marker som ferdig"><input type="checkbox"><span></span></label>
        ${dashPill(t, info)}
        <a class="nm" href="#/oppgaver" title="Åpne oppgaven">${esc(titleOf(t))}</a>
        <span class="muted st">${esc((t.who || []).join(', '))}</span>
        ${p ? `<button type="button" class="dt-tog" title="Vis delmål">${SVG.chev}</button>` : ''}</div>
      ${p ? `<div class="dt-prog" title="Vis delmål">${progHtml(t)}</div>
        <div class="dt-steps">${allSteps(t).map((s) => `<label class="dt-step ${s.done ? 'done' : ''}"><input type="checkbox" data-sid="${s.id}" ${s.done ? 'checked' : ''}> <span>${esc(s.text)}</span>${s.due ? `<small>${esc(fmtDay(s.due))}</small>` : ''}</label>`).join('')}</div>` : ''}
    </div>`;
  }).join('');
}
let dashCtx = null;
/** ctx: { me, house } – trengs for å åpne oppgaver i vindu */
export function bindDash(root, onChange, c) {
  if (c) dashCtx = c;
  const sec = $('.dash-tasks', root); if (!sec) return;
  const list = $('.dt-list', sec);
  $$('.dash-task', sec).forEach((el) => {
    const tog = $('.dt-tog', el); if (tog) tog.onclick = () => el.classList.toggle('open');
    const pr = $('.dt-prog', el); if (pr) pr.onclick = () => el.classList.toggle('open');
    const redraw = () => { const open = [...$$('.dash-task.open', sec)].map((x) => x.dataset.tid); list.innerHTML = dashListHtml(); open.forEach((id) => { const x = $(`.dash-task[data-tid="${id}"]`, list); if (x) x.classList.add('open'); }); bindDash(root, onChange); if (onChange) onChange(); };
    $('.dpill', el).onclick = (e) => {
      e.stopPropagation();
      const t = S.getTask(el.dataset.tid); if (!t) return;
      datePicker(e.currentTarget, t, () => { S.saveTask(t); toast(t.due ? `Frist: ${fmtWhen(t)}` : 'Fristen er fjernet'); redraw(); });
    };
    $('.nm', el).onclick = (e) => { e.preventDefault(); openModal(dashCtx, el.dataset.tid, redraw); };
    $$('[data-sid]', el).forEach((cb) => cb.onchange = () => {
      const t = S.getTask(el.dataset.tid); if (!t) return;
      const st = allSteps(t).find((x) => x.id === cb.dataset.sid); if (!st) return;
      st.done = cb.checked; S.saveTask(t);
      const row = cb.closest('.dt-step');
      row.classList.toggle('done', cb.checked);
      if (cb.checked) { row.classList.remove('cl-pop'); void row.offsetWidth; row.classList.add('cl-pop'); }
      const p = progress(t);
      const bar = $('.dt-prog .tk-prog i', el); if (bar) bar.style.width = Math.round((p.done / p.n) * 100) + '%';
      const num = $('.dt-prog .tk-prog-n', el); if (num) num.textContent = `${p.done}/${p.n}`;
      if (p.done === p.n) toast('Alle delmål er gjort 🎉 Kryss av oppgaven når den er ferdig.');
      if (onChange) onChange();
    });
    const done = $('.dt-check input', el);
    done.onchange = () => {
      const t = S.getTask(el.dataset.tid); if (!t || !done.checked) return;
      t.done = true; t.doneAt = S.now(); S.saveTask(t);
      if (t.grant) import('./grants.js').then((g) => g.stepDone(t)).catch(() => null);
      const open = [...$$('.dash-task.open', sec)].map((x) => x.dataset.tid);
      animateDone(el, () => {
        const before = new Set($$('.dash-task', sec).map((x) => x.dataset.tid));
        list.innerHTML = dashListHtml();
        open.forEach((id) => { const x = $(`.dash-task[data-tid="${id}"]`, list); if (x) x.classList.add('open'); });
        markEntering(list, before);
        bindDash(root, onChange);
        if (onChange) onChange();
      });
    };
  });
}
/** Fristvelger for delmål (brukes også i prosjekter) */
export const pickStepDate = (anchor, item, done) => datePicker(anchor, item, done, { fristOnly: true });

// ---------- oppgave i vindu (fra dashbordet) ----------
/** Åpner oppgaven midt på skjermen. Klikk utenfor lukker uten å lagre – men spør først hvis noe er endret. */
export async function openModal(c, taskId, onClose) {
  if (modal) return;
  const t = typeof taskId === 'object' && taskId ? taskId : S.getTask(taskId); if (!t) return;
  const prev = { ctx, scope };
  ctx = { ...(c || ctx || {}), root: null }; scope = null;
  await loadDeps(ctx.house.id);
  // samme forberedelse som openEdit
  const copy = JSON.parse(JSON.stringify(t));
  if (!Array.isArray(copy.doc) || !copy.doc.length) copy.doc = [{ id: uid(), t: 'tekst', html: copy.html || '' }];
  if ((copy.steps || []).some((x) => (x.text || '').trim())) { copy.doc.push({ id: uid(), t: 'delmal', items: copy.steps.filter((x) => (x.text || '').trim()) }); copy.steps = []; }
  editing = copy;
  const ov = document.createElement('div');
  ov.className = 'pu-modal-bg tk-modal-bg';
  ov.innerHTML = '<div class="pu-modal tk-modal" role="dialog" aria-modal="true"><button type="button" class="pu-x" aria-label="Lukk" title="Lukk">×</button><div class="tk-modal-slot"></div></div>';
  document.body.appendChild(ov);
  document.body.classList.add('modal-open');
  modal = { ov, onClose, snap: null, prev };
  drawForm();
  modal.snap = snapOf(editing);
  ov.addEventListener('mousedown', (e) => { modal && (modal.downOut = e.target === ov); });
  ov.addEventListener('click', (e) => { if (e.target === ov && modal && modal.downOut) tryClose(); });
  $('.pu-x', ov).onclick = () => tryClose();
  modal.key = (e) => { if (e.key === 'Escape' && !$('.tk-dp') && !$('.tk-ask', ov)) tryClose(); };
  document.addEventListener('keydown', modal.key);
}
const snapOf = (t) => JSON.stringify({ title: t.title || '', doc: t.doc, who: t.who || [], due: t.due || '', start: t.start || '', local: !!t.local, notes: t.notes || [] });
function closeModal(changed) {
  if (!modal) return;
  const { ov, onClose, key, prev } = modal;
  document.removeEventListener('keydown', key);
  $$('.tk-dp').forEach((x) => x.remove());
  ov.classList.add('closing');
  setTimeout(() => ov.remove(), 160);
  document.body.classList.remove('modal-open');
  modal = null; editing = null;
  if (prev) { ctx = prev.ctx; scope = prev.scope; }   // listen bak vinduet fortsetter som før
  if (onClose) onClose(changed);
}
function tryClose() {
  if (!modal) return;
  const pend = $('#tk-who .pill-in', modal.ov);
  const dirty = snapOf(editing) !== modal.snap || (pend && pend.value.trim());
  if (!dirty) return closeModal(false);
  if ($('.tk-ask', modal.ov)) return;
  const ask = document.createElement('div');
  ask.className = 'tk-ask';
  ask.innerHTML = `<div class="tk-ask-box" role="alertdialog"><b>Vil du lagre endringene før du lukker?</b><p class="muted">Du har endret oppgaven uten å lagre.</p>
    <div class="row"><button type="button" data-a="back">Fortsett å redigere</button><span class="spacer"></span><button type="button" class="danger" data-a="drop">Ikke lagre</button><button type="button" class="primary or" data-a="save">Lagre</button></div></div>`;
  $('.tk-modal', modal.ov).appendChild(ask);
  $('[data-a="save"]', ask).focus();
  $('[data-a="back"]', ask).onclick = () => ask.remove();
  $('[data-a="drop"]', ask).onclick = () => { closeModal(false); toast('Endringene ble ikke lagret'); };
  $('[data-a="save"]', ask).onclick = () => { ask.remove(); $('#tk-save', modal.ov).click(); };
}
