// Oppgaver: tildel til personer eller avdelinger, med frist. Oppgaver laget i møter (/oppgave) havner også her.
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

export const fmtDue = (d) => { if (!d) return ''; const x = S.parseDay(d); return `${x.getDate()}. ${MND[x.getMonth()].slice(0, 3)}`; };
/** Frist («18. des») eller periode («12.–18. des», «28. nov–3. des») */
export const fmtWhen = (t) => {
  if (!t.start || !t.due) return fmtDue(t.due);
  const a = S.parseDay(t.start), b = S.parseDay(t.due);
  return a.getMonth() === b.getMonth() ? `${a.getDate()}.–${fmtDue(t.due)}` : `${fmtDue(t.start)}–${fmtDue(t.due)}`;
};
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
  await S.load(ctx.house.id);
  await loadDeps(ctx.house.id);
  render();
}

function groups() {
  const today = S.ymd(new Date());
  const week = S.ymd(new Date(Date.now() + 7 * 864e5));
  const open = S.listTasks().filter((t) => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  return [
    ['Forfalt', open.filter((t) => t.due && t.due < today), 'late'],
    ['Neste 7 dager', open.filter((t) => t.due && t.due >= today && t.due <= week), ''],
    ['Senere', open.filter((t) => t.due && t.due > week), ''],
    ['Uten frist', open.filter((t) => !t.due), ''],
  ];
}

function row(t) {
  const late = S.isOverdue(t);
  const src = !(t.source && t.source.meetingId) ? '' : t.source.type === 'note'
    ? `<a class="tk-src" href="#/notater/n/${t.source.meetingId}">Fra notat${t.source.label ? ' · ' + esc(t.source.label) : ''}</a>`
    : `<a class="tk-src" href="#/moter/m/${t.source.meetingId}">Fra ${t.source.type === 'hus' ? 'husmøte' : 'møte'} ${fmtDue(t.source.date)}${t.source.label ? ' · ' + esc(t.source.label) : ''}</a>`;
  return `<div class="tk ${t.done ? 'done' : ''}" data-id="${t.id}">
    <label class="tk-check" title="${t.done ? 'Marker som ikke ferdig' : 'Marker som ferdig'}"><input type="checkbox" ${t.done ? 'checked' : ''}><span></span></label>
    <button type="button" class="tk-main">
      <span class="tk-title">${esc(t.title || '(uten tittel)')}</span>
      ${htmlToPlain(t.html || '').trim() ? `<span class="tk-desc">${esc(htmlToPlain(t.html).split('\n')[0].slice(0, 120))}</span>` : ''}
      <span class="tk-meta">${(t.who || []).map((w) => `<span class="el-pill">${esc(w)}</span>`).join('')}${src}</span>
    </button>
    ${t.due ? `<span class="tk-due ${late ? 'late' : ''}">${late ? '⚠ ' : ''}${fmtWhen(t)}</span>` : '<span class="tk-due none">Ingen frist</span>'}
  </div>`;
}

function render() {
  const g = groups();
  const done = S.listTasks().filter((t) => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const openN = g.reduce((n, x) => n + x[1].length, 0);
  ctx.root.innerHTML = `
    <div class="mt">
    <div class="row" style="align-items:flex-end">
      <div><div class="eyebrow">Huset <span class="test-tag">test</span></div><h1 class="mt-h1">Oppgaver</h1>
      <p class="sub" style="margin:0">${openN} åpne${g[0][1].length ? ` · <b class="late-txt">${g[0][1].length} forfalt</b>` : ''}</p></div>
      <span class="spacer"></span>
      <button class="primary or" id="tk-new">+ Ny oppgave</button>
    </div>
    <div id="tk-form"></div>
    ${openN ? g.filter((x) => x[1].length).map(([name, list, cls]) => `<section class="tk-group ${cls}"><h3>${name} <span>${list.length}</span></h3>${list.map(row).join('')}</section>`).join('')
      : '<div class="card empty">Ingen åpne oppgaver. Lag en her, eller skriv <b>/oppgave</b> i et møte.</div>'}
    ${done.length ? `<section class="tk-group donegrp"><button type="button" class="tk-toggle" id="tk-done">${showDone ? '▾' : '▸'} Fullført (${done.length})</button>${showDone ? done.map(row).join('') : ''}</section>` : ''}
    </div>`;
  $('#tk-new').onclick = () => { editing = { id: uid(), title: '', html: '', who: [], due: '', done: false, isNew: true }; drawForm(); };
  const td = $('#tk-done'); if (td) td.onclick = () => { showDone = !showDone; render(); };
  $$('.tk').forEach((el) => {
    const t = S.getTask(el.dataset.id);
    $('input[type=checkbox]', el).onchange = (e) => {
      t.done = e.target.checked; t.doneAt = t.done ? S.now() : null; S.saveTask(t);
      toast(t.done ? 'Ferdig ✓' : 'Åpnet igjen'); render(); ctx.onChange && ctx.onChange();
    };
    $('.tk-main', el).onclick = () => { editing = { ...t }; drawForm(); };
  });
  if (editing) drawForm();
}

function drawForm() {
  const f = $('#tk-form');
  if (!editing) { f.innerHTML = ''; return; }
  const t = editing;
  f.innerHTML = `<div class="card tk-form">
    <input type="text" id="tk-title" class="tk-title-in" placeholder="Hva skal gjøres?" value="${esc(t.title)}">
    <div id="tk-desc"></div>
    <div class="tk-when">
      <div class="tk-seg" role="group" aria-label="Tid"><button type="button" data-mode="frist" class="${t.start ? '' : 'on'}">Frist</button><button type="button" data-mode="periode" class="${t.start ? 'on' : ''}">Periode</button></div>
      <span class="tk-dates">${t.start ? `<input type="date" id="tk-start" value="${esc(t.start)}" aria-label="Fra"><span class="muted">til</span>` : ''}<input type="date" id="tk-due" value="${esc(t.due || '')}" aria-label="${t.start ? 'Til' : 'Frist'}"></span>
    </div>
    ${t.source && t.source.meetingId ? `<p class="muted">Laget i <a href="${t.source.type === 'note' ? '#/notater/n/' : '#/moter/m/'}${t.source.meetingId}">${t.source.type === 'note' ? 'notatet' : 'møtet ' + fmtDue(t.source.date)}</a>. Endringer vises også der.</p>` : ''}
    <div class="tk-bottom"><div id="tk-who"></div>${t.isNew ? '' : '<button class="danger" id="tk-del">Slett</button>'}<button id="tk-cancel">Avbryt</button><button class="primary or" id="tk-save">Lagre</button></div>
  </div>`;
  createEditor($('#tk-desc'), t.html || '', 'Beskrivelse (valgfritt)', (h) => { t.html = h; });
  pillInput($('#tk-who'), t.who || [], (n) => { t.who = n; }, { placeholder: 'Personer', suggest: nameSuggestions });
  $('#tk-title').oninput = (e) => { t.title = e.target.value; };
  $('#tk-due').onchange = (e) => { t.due = e.target.value; if (t.start && t.due && t.due < t.start) { t.start = t.due; drawForm(); } };
  const st = $('#tk-start');
  if (st) st.onchange = (e) => { t.start = e.target.value || S.ymd(new Date()); if (t.due && t.due < t.start) t.due = t.start; drawForm(); };
  $$('[data-mode]').forEach((b) => b.onclick = () => {
    if (b.dataset.mode === 'periode' && !t.start) { t.start = t.due || S.ymd(new Date()); if (!t.due) t.due = t.start; }
    if (b.dataset.mode === 'frist') delete t.start;
    drawForm();
  });
  $('#tk-title').focus();
  $('#tk-cancel').onclick = () => { editing = null; render(); };
  $('#tk-save').onclick = () => {
    if (!t.title.trim()) { toast('Skriv hva som skal gjøres'); $('#tk-title').focus(); return; }
    const pending = $('#tk-who .pill-in');
    if (pending && pending.value.trim()) t.who = [...(t.who || []), pending.value.trim()];
    delete t.isNew; S.saveTask(t); editing = null; toast('Lagret'); render(); ctx.onChange && ctx.onChange();
  };
  const del = $('#tk-del');
  if (del) del.onclick = () => { if (!confirm('Slette oppgaven?')) return; S.deleteTask(t.id); editing = null; render(); ctx.onChange && ctx.onChange(); };
  f.scrollIntoView({ block: 'nearest' });
}
