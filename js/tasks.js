// Oppgaver: tildel til personer eller avdelinger, med frist eller periode, og eventuelle delmål.
// Oppgaver laget i møter og notater (/oppgave) havner også her.
// Oppgaven skrives i ett tekstfelt; første linje blir «tittelen» som vises i listene.
import * as S from './meetstore.js';
import * as api from './api.js';
import { createEditor, htmlToPlain } from './richtext.js';
import { pillInput } from './pills.js';
import * as people from './people.js';
import { $, $$, esc, uid, toast, MND } from './ui.js';

let ctx = null;
let deps = [];
let editing = null;   // oppgave som redigeres (kopi)
let showDone = false;

const DAG = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const SVG = {
  chev: '<svg class="ico" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  cal: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  x: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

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
  const line = htmlToPlain(t.html || '', { bullets: false }).split('\n').map((x) => x.trim()).find(Boolean) || '';
  // eldre oppgaver og oppgaver fra møter har egen tittel som ikke står i teksten
  if (t.title && !line.startsWith(t.title.trim())) return t.title.slice(0, 90);
  return (line || t.title || '').slice(0, 90) || '(uten tekst)';
}
export const progress = (t) => { const s = t.steps || []; return s.length ? { done: s.filter((x) => x.done).length, n: s.length } : null; };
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
  ctx = c;
  editing = null;
  await S.load(ctx.house.id);
  await loadDeps(ctx.house.id);
  render();
}

function groups() {
  const today = S.ymd(new Date());
  const week = S.ymd(new Date(Date.now() + 7 * 864e5));
  const key = (t) => calDate(t) || '9999';
  const open = S.listTasks().filter((t) => !t.done).sort((a, b) => key(a).localeCompare(key(b)));
  return [
    ['Forfalt', open.filter((t) => t.due && t.due < today), 'late'],
    ['Pågår og neste 7 dager', open.filter((t) => t.due && t.due >= today && calDate(t) <= week), ''],
    ['Senere', open.filter((t) => t.due && t.due >= today && calDate(t) > week), ''],
    ['Uten frist', open.filter((t) => !t.due), ''],
  ];
}

function calBox(t) {
  const d = calDate(t);
  if (!d) return '<span class="cal tk-cal none">–</span>';
  const x = S.parseDay(d);
  return `<span class="cal tk-cal ${S.isOverdue(t) ? 'late' : ''}"><b>${x.getDate()}</b>${MND[x.getMonth()].slice(0, 3)}</span>`;
}
function row(t) {
  const info = daysInfo(t);
  const src = !(t.source && t.source.meetingId) ? '' : t.source.type === 'note'
    ? `<a class="tk-src" href="#/notater/n/${t.source.meetingId}">Fra notat${t.source.label ? ' · ' + esc(t.source.label) : ''}</a>`
    : `<a class="tk-src" href="#/moter/m/${t.source.meetingId}">Fra ${t.source.type === 'hus' ? 'husmøte' : 'møte'} ${fmtDue(t.source.date)}${t.source.label ? ' · ' + esc(t.source.label) : ''}</a>`;
  return `<div class="tkc ${t.done ? 'done' : ''}" data-id="${t.id}">
    <label class="tk-check" title="${t.done ? 'Marker som ikke ferdig' : 'Marker som ferdig'}"><input type="checkbox" ${t.done ? 'checked' : ''}><span></span></label>
    ${calBox(t)}
    <button type="button" class="tk-main">
      <span class="tk-title">${esc(titleOf(t))}</span>
      <span class="tk-meta">${t.start ? `<span class="tk-per">Periode ${esc(fmtWhen(t))}</span>` : ''}${info.text ? `<span class="tk-left ${info.cls}">${esc(info.text)}</span>` : ''}${(t.who || []).map((w) => `<span class="el-pill">${esc(w)}</span>`).join('')}${src}</span>
      ${progress(t) ? `<span class="tk-progrow">${progHtml(t)}</span>` : ''}
    </button>
    <span class="tk-chev">${SVG.chev}</span>
  </div>`;
}

function render() {
  const g = groups();
  const done = S.listTasks().filter((t) => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const openN = g.reduce((n, x) => n + x[1].length, 0);
  const isNew = editing && editing.isNew;
  ctx.root.innerHTML = `
    <div class="mt tk-page">
    <div class="row" style="align-items:flex-end">
      <div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Oppgaver</h1>
      <p class="sub" style="margin:0">${openN} åpne${g[0][1].length ? ` · <b class="late-txt">${g[0][1].length} forfalt</b>` : ''}</p></div>
      <span class="spacer"></span>
      <button class="primary or" id="tk-new">+ Ny oppgave</button>
    </div>
    ${isNew ? '<div class="tk-slot" data-slot="new"></div>' : ''}
    ${openN ? g.filter((x) => x[1].length).map(([name, list, cls]) => `<section class="tk-group ${cls}"><h3>${name} <span>${list.length}</span></h3>${list.map(row).join('')}</section>`).join('')
      : isNew ? '' : '<div class="card empty">Ingen åpne oppgaver. Lag en her, eller skriv <b>/oppgave</b> i et møte eller notat.</div>'}
    ${done.length ? `<section class="tk-group donegrp"><button type="button" class="tk-toggle" id="tk-done">${showDone ? '▾' : '▸'} Fullført (${done.length})</button>${showDone ? done.map(row).join('') : ''}</section>` : ''}
    </div>`;
  $('#tk-new').onclick = () => { editing = { id: uid(), title: '', html: '', who: [], due: '', steps: [], done: false, isNew: true }; render(); };
  const td = $('#tk-done'); if (td) td.onclick = () => { showDone = !showDone; render(); };
  $$('.tkc').forEach((el) => {
    const t = S.getTask(el.dataset.id);
    $('input[type=checkbox]', el).onchange = (e) => {
      t.done = e.target.checked; t.doneAt = t.done ? S.now() : null; S.saveTask(t);
      toast(t.done ? 'Ferdig ✓' : 'Åpnet igjen'); render(); ctx.onChange && ctx.onChange();
    };
    $('.tk-main', el).onclick = (e) => { if (e.target.closest('a')) return; openEdit(t); };
    $('.tk-chev', el).onclick = () => openEdit(t);
  });
  if (editing) drawForm();
}
function openEdit(t) {
  if (editing && editing.id === t.id) { editing = null; render(); return; }
  const copy = JSON.parse(JSON.stringify(t));
  // eldre oppgaver og oppgaver fra møter har egen tittel: vis den som første linje i teksten
  if (copy.title && !htmlToPlain(copy.html || '').trim().startsWith(copy.title.trim())) copy.html = `<div>${esc(copy.title)}</div>${copy.html || ''}`;
  editing = copy; render();
}

// ---------- skjema (åpnes der oppgaven står, ikke øverst) ----------
function drawForm() {
  const t = editing;
  const slot = t.isNew ? $('[data-slot="new"]') : $(`.tkc[data-id="${t.id}"]`);
  if (!slot) { editing = null; return; }
  const box = document.createElement('div');
  box.className = 'card tk-form';
  box.innerHTML = `
    <div class="tk-top">
      <div class="tk-when-wrap"><button type="button" class="tk-when-btn ${t.due ? 'set' : ''}" id="tk-when">${SVG.cal}<span>${whenLabel(t)}</span></button>${t.due ? `<button type="button" class="icon tk-when-x" id="tk-when-x" title="Fjern dato">${SVG.x}</button>` : ''}</div>
      <div id="tk-who"></div>
    </div>
    <div id="tk-desc"></div>
    <div id="tk-steps"></div>
    ${t.source && t.source.meetingId ? `<p class="muted tk-from">Laget i <a href="${t.source.type === 'note' ? '#/notater/n/' : '#/moter/m/'}${t.source.meetingId}">${t.source.type === 'note' ? 'notatet' : 'møtet ' + fmtDue(t.source.date)}</a>. Endringer vises også der.</p>` : ''}
    <div class="tk-bottom">${(t.steps || []).length ? '' : '<button type="button" class="link-add" id="tk-addstep">+ Delmål</button>'}<span class="spacer"></span>${t.isNew ? '' : '<button class="danger" id="tk-del">Slett</button>'}<button id="tk-cancel">Avbryt</button><button class="primary or" id="tk-save">Lagre</button></div>`;
  slot.replaceWith(box);
  box.dataset.id = t.id;
  const ed = createEditor($('#tk-desc', box), t.html || '', 'Hva skal gjøres? Første linje blir tittelen. Skriv /delmål for å legge til delmål.', (h, plain) => {
    t.html = h;
    if (/\/delm[åa]l/i.test(plain)) {           // «/delmål» i teksten: legg til et delmål
      ed.el.innerHTML = ed.el.innerHTML.replace(/\/delm[åa]l/gi, '');
      t.html = ed.el.innerHTML;
      addStep();
    }
  });
  pillInput($('#tk-who', box), t.who || [], (n) => { t.who = n; }, { placeholder: 'Personer', suggest: nameSuggestions });
  drawSteps();
  const as = $('#tk-addstep', box); if (as) as.onclick = addStep;
  $('#tk-when', box).onclick = (e) => { e.stopPropagation(); datePicker(e.currentTarget, t, () => drawFormKeep()); };
  const wx = $('#tk-when-x', box); if (wx) wx.onclick = () => { t.due = ''; delete t.start; drawFormKeep(); };
  $('#tk-cancel', box).onclick = () => { editing = null; render(); };
  $('#tk-save', box).onclick = () => {
    if (!htmlToPlain(t.html || '').trim()) { toast('Skriv hva som skal gjøres'); ed.el.focus(); return; }
    const pending = $('#tk-who .pill-in', box);
    if (pending && pending.value.trim()) t.who = [...(t.who || []), pending.value.trim()];
    t.steps = (t.steps || []).filter((s) => s.text.trim());
    t.title = titleOf({ html: t.html });
    delete t.isNew; S.saveTask(t); editing = null; toast('Lagret'); render(); ctx.onChange && ctx.onChange();
  };
  const del = $('#tk-del', box);
  if (del) del.onclick = () => { if (!confirm('Slette oppgaven?')) return; S.deleteTask(t.id); editing = null; render(); ctx.onChange && ctx.onChange(); };
  if (t.isNew) ed.el.focus();
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

  function drawSteps() {
    const host = $('#tk-steps', box);
    const steps = t.steps || [];
    if (!steps.length) { host.innerHTML = ''; return; }
    const p = progress(t);
    host.innerHTML = `<div class="tk-steps-h"><b>Delmål</b><span class="muted">${p.done} av ${p.n}</span><div class="tk-prog big"><i style="width:${Math.round((p.done / p.n) * 100)}%"></i></div></div>
      ${steps.map((s, i) => `<div class="tk-step ${s.done ? 'done' : ''}" data-i="${i}"><label class="tk-check small"><input type="checkbox" ${s.done ? 'checked' : ''}><span></span></label>
        <input type="text" class="tk-step-in" value="${esc(s.text)}" placeholder="Delmål …"><button type="button" class="icon tk-step-x" title="Fjern">${SVG.x}</button></div>`).join('')}
      <button type="button" class="link-add" id="tk-addstep2">+ Delmål</button>`;
    $$('.tk-step', host).forEach((r) => {
      const s = steps[+r.dataset.i];
      $('input[type=checkbox]', r).onchange = (e) => { s.done = e.target.checked; drawSteps(); };
      const inp = $('.tk-step-in', r);
      inp.oninput = () => { s.text = inp.value; };
      inp.onkeydown = (e) => {
        if (e.key === 'Enter') { e.preventDefault(); addStep(+r.dataset.i + 1); }
        else if (e.key === 'Backspace' && !inp.value) { e.preventDefault(); steps.splice(+r.dataset.i, 1); drawSteps(); focusStep(Math.max(0, +r.dataset.i - 1)); }
      };
      $('.tk-step-x', r).onclick = () => { steps.splice(+r.dataset.i, 1); drawSteps(); if (!steps.length) drawFormKeep(); };
    });
    $('#tk-addstep2', host).onclick = () => addStep();
  }
  function addStep(at) {
    t.steps = t.steps || [];
    const i = at == null ? t.steps.length : at;
    t.steps.splice(i, 0, { id: uid(), text: '', done: false });
    const ab = $('#tk-addstep', box); if (ab) ab.remove();
    drawSteps(); focusStep(i);
  }
  function focusStep(i) { const el = $$('.tk-step-in', box)[i]; if (el) el.focus(); }
}
/** Tegn skjemaet på nytt uten å miste det som er skrevet */
function drawFormKeep() { const box = $('.tk-form'); if (box) { const ph = document.createElement('div'); ph.className = editing.isNew ? 'tk-slot' : 'tkc'; if (editing.isNew) ph.dataset.slot = 'new'; else ph.dataset.id = editing.id; box.replaceWith(ph); } drawForm(); }
const whenLabel = (t) => (!t.due ? 'Sett frist / periode' : t.start ? `Periode: ${fmtDay(t.start)} – ${fmtDay(t.due)}` : `Frist: ${fmtDay(t.due)}`);

// ---------- datovelger: frist (én dag) eller periode (første klikk = fra, andre = til) ----------
function datePicker(anchor, t, done) {
  $$('.tk-dp').forEach((x) => x.remove());
  let mode = t.start ? 'periode' : 'frist';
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
    pop.innerHTML = `<div class="tk-seg"><button type="button" data-m="frist" class="${mode === 'frist' ? 'on' : ''}">Frist</button><button type="button" data-m="periode" class="${mode === 'periode' ? 'on' : ''}">Periode</button></div>
      <div class="dp-h"><button type="button" class="icon" data-nav="-1">‹</button><b>${MND[mo][0].toUpperCase() + MND[mo].slice(1)} ${y}</b><button type="button" class="icon" data-nav="1">›</button></div>
      <div class="dp-w">${['ma', 'ti', 'on', 'to', 'fr', 'lø', 'sø'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="dp-g">${cells.join('')}</div>
      <p class="dp-hint muted">${mode === 'frist' ? 'Velg fristen.' : from && !to ? 'Velg siste dag i perioden.' : 'Velg første dag i perioden.'}</p>`;
    $$('[data-m]', pop).forEach((b) => b.onclick = () => { mode = b.dataset.m; draw(); });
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

// ---------- dashbordet: oppgaver med delmål kan krysses av direkte ----------
export function dashRows(list) {
  return list.map((t) => {
    const info = daysInfo(t); const p = progress(t);
    return `<div class="dash-task" data-tid="${t.id}">
      <div class="dash-row">${p ? `<button type="button" class="dt-tog" title="Vis delmål">${SVG.chev}</button>` : `<span class="dot-st ${S.isOverdue(t) ? 'late' : 'wip'}"></span>`}
        <a class="nm" href="#/oppgaver">${esc(titleOf(t))}</a>
        <span class="muted st">${info.text ? `<span class="tk-left ${info.cls}">${esc(info.text)}</span>` : t.due ? fmtWhen(t) : ''}${(t.who || []).length ? ` ${esc((t.who || []).join(', '))}` : ''}</span></div>
      ${p ? `<div class="dt-prog">${progHtml(t)}</div>
        <div class="dt-steps">${t.steps.map((s, i) => `<label class="dt-step ${s.done ? 'done' : ''}"><input type="checkbox" data-si="${i}" ${s.done ? 'checked' : ''}> <span>${esc(s.text)}</span></label>`).join('')}</div>` : ''}
    </div>`;
  }).join('');
}
export function bindDash(root, onChange) {
  $$('.dash-task', root).forEach((el) => {
    const tog = $('.dt-tog', el); if (tog) tog.onclick = () => el.classList.toggle('open');
    $$('[data-si]', el).forEach((cb) => cb.onchange = () => {
      const t = S.getTask(el.dataset.tid); if (!t) return;
      t.steps[+cb.dataset.si].done = cb.checked; S.saveTask(t);
      cb.closest('.dt-step').classList.toggle('done', cb.checked);
      const p = progress(t);
      $('.dt-prog', el).innerHTML = progHtml(t);
      if (p.done === p.n) toast('Alle delmål er gjort 🎉 Husk å krysse av oppgaven når den er ferdig.');
      if (onChange) onChange();
    });
  });
}
