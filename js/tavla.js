// TAVLA: husets tavle som egen side (#/tavla/<dag|uke>/<åååå-mm-dd>), med dag- og ukevisning.
// Rekkefølge: Beskjeder → Husplan (møter, omvisninger, arrangementer og lapper med klokkeslett) →
// Besøksdager og bursdager → avdelingene (oppgaver med frist den dagen + lapper for avdelingen).
// «Sett på tavla» (Ctrl/⌘+klikk på Tavla i menyen, + eller høyreklikk på en rute): velg dag øverst,
// kategori og tekst; den som setter noe på tavla, lagres. For en avdeling blir det en oppgave med frist den dagen.
// Lappene ligger i board_pins (018, utvidet i 026). Kalenderavtalene hentes fra kalenderen.
// Oppgaver står hos avdelingen de hører til (t.dept), ellers hos avdelingen de tagget personene har som hovedavdeling,
// på fristen – eller hver dag i perioden (t.start–t.due). Dra en oppgave eller lapp til en annen avdeling (og dag) for å flytte den.
import * as S from './meetstore.js';
import * as BD from './board.js';
import { $, $$, esc, toast, uid } from './ui.js';
import { popup } from './modal.js';
import * as People from './people.js';

let ctx = null;
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const pd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = (d) => addDays(d, -((d.getDay() + 6) % 7));
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const DAG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;
const dayLabel = (d) => `${DAG[d.getDay()]} ${d.getDate()}. ${MND[d.getMonth()]}`;
const canEdit = () => ctx && ctx.me && (ctx.me.superadmin || !/^medlem/.test(ctx.me.role || ''));  // flytte og ta av: ansatte
const canAdd = () => !!(ctx && ctx.me);  // sette på: alle, også midlertidige medlemmer (UX 19.12, migrasjon 030)
const today0 = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const deps = () => (ctx.deps || []).filter((d) => !d.archived);

export const CATS = [['beskjed', 'Påminnelser'],  // UX 19.12: «Beskjeder» er beskjedene til avdelingene (egen side)
 ['husplan', 'Husplan'], ['besok', 'Besøksdager og bursdager']];
const VISIT_DAY = ['provedag', 'provedag1', 'provedag2'];

// ---------- data ----------
function catOfItem(it) {
  if (it.kind === 'frist' || it.kind === 'tavle') return null;
  if (it.kind === 'bursdag' || VISIT_DAY.includes(it.kind)) return 'besok';
  if (it.kind === 'beskjed' || (it.allDay && ['annet', 'mote', 'teams'].includes(it.kind))) return 'beskjed';
  return it.allDay ? 'beskjed' : 'husplan';  // omvisninger, møter og arrangementer med klokkeslett står i husplanen
}
const catOfPin = (p) => p.category || (p.dept_id ? 'avd' : p.at_time ? 'husplan' : 'beskjed');
/** Avdelingene en oppgave hører hjemme hos på tavla: valgt avdeling, ellers avdeling eller hovedavdelingen til personene */
function taskDepts(t) {
  const ds = deps();
  if (t.dept && ds.some((d) => d.id === t.dept)) return [t.dept];
  const out = new Set();
  for (const w of t.who || []) {
    const k = String(w).toLowerCase();
    const d = ds.find((x) => String(x.name).toLowerCase() === k);
    if (d) { out.add(d.id); continue; }
    const m = People.members().find((x) => String(x.display_name).toLowerCase() === k);
    const main = m && (m.department_ids || []).find((id) => ds.some((x) => x.id === id));
    if (main) out.add(main);
  }
  return [...out];
}
const shortDay = (s) => { const d = pd(s); return `${d.getDate()}. ${MND[d.getMonth()].slice(0, 3)}`; };

/** Alt på tavla fra og med from, til (ikke med) to: { [ymd]: { beskjed:[], husplan:[], besok:[], avd:{[id]:[]} } } */
async function load(from, to) {
  await S.load(ctx.house.id);
  const days = {};
  for (let d = new Date(from); d < to; d = addDays(d, 1)) days[ymd(d)] = { beskjed: [], husplan: [], besok: [], avd: Object.fromEntries(deps().map((x) => [x.id, []])) };
  let items = [];
  try { const cal = await import('./calendar.js'); items = await cal.itemsBetween(ctx, from, to); } catch { items = []; }
  for (const it of items) {
    const c = catOfItem(it); if (!c) continue;
    const k = ymd(it.start); if (!days[k]) continue;
    days[k][c].push({ t: it.allDay ? '' : hm(it.start), title: it.title, sub: [it.location, it.who].filter(Boolean).join(' · '), kind: it.kind, link: it.link || '', src: 'cal' });
  }
  BD.setCtx(ctx);
  const pins = await BD.pinsFor(ctx.house.id, ymd(from), ymd(addDays(to, -1)));
  for (const p of pins) {
    const day = days[p.day]; if (!day) continue;
    const e = { t: p.at_time || '', title: p.title, note: p.note || '', by: p.by_name || '', prio: p.prio, pin: p.id, src: 'pin' };
    const c = catOfPin(p);
    if (c === 'avd') { if (day.avd[p.dept_id]) day.avd[p.dept_id].push({ ...e, pinDept: p.dept_id }); else day.beskjed.push(e); } else day[c].push(e);
  }
  try { await People.load(ctx.house.id); } catch { /* uten hovedavdelinger */ }
  for (const t of S.listTasks()) {
    if (t.done || !t.due) continue;
    const first = t.start && t.start < t.due ? t.start : t.due;
    const ids = taskDepts(t); if (!ids.length) continue;
    for (let d = pd(first < ymd(from) ? ymd(from) : first); ymd(d) <= t.due && days[ymd(d)]; d = addDays(d, 1)) {
      const k = ymd(d), per = first !== t.due;
      ids.forEach((id) => {
        const dn = (deps().find((x) => x.id === id) || {}).name || '';
        const who = (t.who || []).filter((w) => w.toLowerCase() !== dn.toLowerCase()).join(', ');
        days[k].avd[id].push({ t: '', title: (t.title || '').trim() || 'Oppgave', task: t.id, period: per, src: 'task',
          sub: [per ? (k === t.due ? 'frist i dag' : `periode til ${shortDay(t.due)}`) : '', who].filter(Boolean).join(' · ') });
      });
    }
  }
  // åpne beskjeder til avdelingene står i avdelingsboksen i dag (UX 19.12: før fantes de ikke på tavla)
  const tk = ymd(today0());
  if (days[tk]) for (const m of S.listItems('beskjed')) { if (m.done) continue; for (const id of m.depts || []) if (days[tk].avd[id]) days[tk].avd[id].push({ t: '', title: m.text || '', sub: `Beskjed${m.sign ? ' – ' + m.sign : ''}`, src: 'msg', link: '#/beskjeder' }); }
  const byTime = (a, b) => (b.prio ? 1 : 0) - (a.prio ? 1 : 0) || (a.t || '99').localeCompare(b.t || '99');
  Object.values(days).forEach((d) => { CATS.forEach(([c]) => d[c].sort(byTime)); Object.values(d.avd).forEach((l) => l.sort(byTime)); });
  return days;
}

/** Kort utdrag av tavla i dag til forsiden og widgeten «På tavla i dag» (samme kilde som tavla) */
export async function todayHtml(c, max = 6) {
  if (!ctx || !ctx.house || ctx.house.id !== c.house.id) ctx = c;
  if (!ctx.deps) { try { ctx.deps = await (await import('./api.js')).listDepartments(c.house.id); } catch { ctx.deps = []; } }
  const d0 = today0(), x = (await load(d0, addDays(d0, 1)))[ymd(d0)];
  const all = [...x.beskjed, ...x.husplan, ...x.besok].sort((a, b) => (b.prio ? 1 : 0) - (a.prio ? 1 : 0) || (a.t || '').localeCompare(b.t || ''));
  const msgs = Object.values(x.avd).flat().filter((e) => e.src === 'msg').length;
  if (!all.length) return `<p class="muted">Ingenting står på tavla i dag.${msgs ? ` Avdelingene har ${msgs} beskjed${msgs === 1 ? '' : 'er'}.` : ''}</p>`;
  return `<div class="tv-mini">${all.slice(0, max).map((e) => line(e, true)).join('')}</div>${all.length > max ? `<p class="muted" style="margin:6px 0 0">+ ${all.length - max} til</p>` : ''}`;
}

// ---------- visning ----------
const WARN = '<svg class="tv-warn" viewBox="0 0 24 24" aria-label="Viktig"><path d="M12 3 2 21h20L12 3z" fill="currentColor"/><path d="M12 10v5M12 18v.01" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>';
function line(e, compact) {
  const inner = `<span class="tv-t">${esc(e.t)}</span><span class="tv-ti"><span class="tv-tt">${e.prio ? WARN : ''}${esc(e.title)}</span>${!compact && e.sub ? `<small>${esc(e.sub)}</small>` : ''}${!compact && e.note ? `<small class="tv-note">${esc(e.note)}</small>` : ''}${!compact && e.by ? `<small class="tv-by">– ${esc(e.by)}</small>` : ''}</span>`;
  const rm = !compact && e.pin && canEdit() ? `<button type="button" class="icon tv-rm" data-unpin="${e.pin}" title="Ta av tavla" aria-label="Ta av tavla">×</button>` : '';
  const cls = `tv-line${e.src === 'pin' ? ' tv-pinl' : ''}${e.prio ? ' prio' : ''} k-${esc(e.kind || e.src)}`;
  const title = compact ? ` title="${esc([e.t, e.title, e.note, e.by && '– ' + e.by].filter(Boolean).join(' '))}"` : '';
  // oppgaver og avdelingslapper kan dras til en annen avdeling (og dag)
  const drag = canEdit() && (e.task || e.pinDept) ? ` draggable="true" data-drag="${e.task ? 'task:' + esc(e.task) : 'pin:' + esc(e.pin)}"` : '';
  if (e.link) return `<a class="${cls}" href="${esc(e.link)}"${title}>${inner}</a>`;
  if (e.task) return `<a class="${cls}" href="#/oppgaver"${title}${drag}>${inner}</a>`;
  return `<div class="${cls}"${title}${drag}>${inner}${rm}</div>`;
}
const list = (arr, empty, compact) => arr.length ? arr.map((e) => line(e, compact)).join('') : `<p class="muted tv-none">${empty}</p>`;

export async function show(c, sub, param) {
  ctx = c;
  if (sub === 'ny') { history.replaceState(null, '', '#/tavla'); await renderDay(today0()); return openSetup(c, {}, () => renderDay(today0())); }
  const view = sub === 'uke' ? 'uke' : 'dag';
  const d = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? pd(param) : new Date();
  return view === 'uke' ? renderWeek(monday(d)) : renderDay(new Date(d.getFullYear(), d.getMonth(), d.getDate()));
}
function head(view, d, label) {
  const step = view === 'uke' ? 7 : 1;
  return `<div class="row tv-top"><div><div class="eyebrow">Huset</div><h1 class="mt-h1">Tavla</h1></div><span class="spacer"></span>
      ${canAdd() ? '<button class="btn primary or" id="tv-new" data-mob-more="Sett på tavla">+ Sett på tavla</button>' : ''}</div>
    <div class="tv-nav">
      <a class="btn" href="#/tavla/${view}/${ymd(addDays(d, -step))}" aria-label="Forrige">‹</a>
      <input type="date" id="tv-date" value="${ymd(d)}" aria-label="Velg dag">
      <a class="btn" href="#/tavla/${view}/${ymd(addDays(d, step))}" aria-label="Neste">›</a>
      <a class="btn" href="#/tavla/${view}/${ymd(new Date())}">I dag</a>
      <b class="tv-lbl">${esc(label)}</b><span class="spacer"></span>
      <div class="seg"><a href="#/tavla/dag/${ymd(d)}" class="${view === 'dag' ? 'on' : ''}">Dag</a><a href="#/tavla/uke/${ymd(d)}" class="${view === 'uke' ? 'on' : ''}">Uke</a></div>
      <a class="btn" href="#/kalender/tavle" data-mob-more="Vis på skjerm" title="Tavla i fullskjerm for skjermen i resepsjonen">Vis på skjerm</a>
    </div>`;
}
function bindCommon(view, d, redraw) {
  const di = $('#tv-date'); if (di) di.onchange = () => { if (di.value) ctx.go(`#/tavla/${view}/${di.value}`); };
  const nb = $('#tv-new'); if (nb) nb.onclick = () => openSetup(ctx, { day: view === 'dag' ? ymd(d) : ymd(new Date()) }, redraw);
  $$('[data-add]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); const [day, cat] = b.dataset.add.split('|'); openSetup(ctx, { day, cat }, redraw); });
  $$('[data-unpin]').forEach((b) => b.onclick = async (e) => { e.preventDefault(); e.stopPropagation(); if (!confirm('Ta lappen av tavla?')) return; try { await BD.unpin(b.dataset.unpin); toast('Tatt av tavla'); redraw(); } catch (er) { toast(er.message); } });
  bindDrag(redraw);
  // høyreklikk på en rute: sett på tavla akkurat her
  $$('[data-cell]').forEach((cell) => cell.addEventListener('contextmenu', (e) => {
    if (!canAdd() || e.target.closest('input, textarea')) return;
    e.preventDefault(); e.stopPropagation();
    const [day, cat] = cell.dataset.cell.split('|');
    cellMenu(e.clientX, e.clientY, day, cat, redraw);
  }));
}
/** Dra og slipp: oppgaver og avdelingslapper mellom avdelinger (og dager i ukevisningen) */
function bindDrag(redraw) {
  if (!canEdit()) return;
  let src = null;
  $$('[data-drag]').forEach((el) => {
    el.addEventListener('dragstart', (e) => {
      const cell = el.closest('[data-cell]'); src = { ref: el.dataset.drag, cell: cell ? cell.dataset.cell : '' };
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', el.dataset.drag);
      el.classList.add('tv-dragging'); document.body.classList.add('tv-dnd');
    });
    el.addEventListener('dragend', () => { el.classList.remove('tv-dragging'); document.body.classList.remove('tv-dnd'); $$('.tv-over').forEach((x) => x.classList.remove('tv-over')); });
  });
  $$('[data-cell*="|avd:"]').forEach((cell) => {
    cell.addEventListener('dragover', (e) => { if (!src) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; cell.classList.add('tv-over'); });
    cell.addEventListener('dragleave', (e) => { if (!cell.contains(e.relatedTarget)) cell.classList.remove('tv-over'); });
    cell.addEventListener('drop', async (e) => {
      e.preventDefault(); cell.classList.remove('tv-over');
      if (!src || src.cell === cell.dataset.cell) { src = null; return; }
      const [day, cat] = cell.dataset.cell.split('|'), [fromDay] = src.cell.split('|'), deptId = cat.slice(4);
      const dn = (deps().find((x) => x.id === deptId) || {}).name || 'avdelingen';
      const [kind, id] = src.ref.split(':'); src = null;
      try {
        if (kind === 'task') {
          const t = S.getTask(id); if (!t) return;
          t.dept = deptId;
          let note = '';
          if (day !== fromDay) { if (t.start && t.start < t.due) note = ' (perioden er den samme)'; else t.due = day; }
          S.saveTask(t);
          toast(`«${t.title || 'Oppgaven'}» er flyttet til ${dn}${day !== fromDay && !note ? `, frist ${shortDay(day)}` : note}`);
        } else {
          await BD.movePin(id, { dept_id: deptId, day, category: 'avd' });
          toast(`Lappen er flyttet til ${dn}`);
        }
        redraw();
      } catch (er) { toast(er.message); }
    });
  });
}
function catName(cat) {
  if (cat && cat.startsWith('avd:')) { const d = deps().find((x) => x.id === cat.slice(4)); return d ? d.name : 'Avdeling'; }
  return (CATS.find(([k]) => k === cat) || [, 'Tavla'])[1];
}
function cellMenu(x, y, day, cat, redraw) {
  document.querySelectorAll('.cal-ctx').forEach((e) => e.remove());
  const el = document.createElement('div'); el.className = 'cal-ctx'; el.setAttribute('role', 'menu');
  el.innerHTML = `<div class="cal-ctx-h">${esc(cap(dayLabel(pd(day))))} · ${esc(catName(cat))}</div><button type="button" role="menuitem">${cat.startsWith('avd:') ? 'Ny oppgave for avdelingen …' : 'Sett på tavla her …'}</button>`;
  document.body.appendChild(el);
  el.style.left = `${Math.min(x, innerWidth - el.offsetWidth - 8)}px`; el.style.top = `${Math.min(y, innerHeight - el.offsetHeight - 8)}px`;
  $('button', el).onclick = () => { el.remove(); openSetup(ctx, { day, cat }, redraw); };
  setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!el.contains(e.target)) { el.remove(); document.removeEventListener('pointerdown', off, true); } }, true), 0);
}
const addBtn = (day, cat) => (canAdd() ? `<button type="button" class="icon tv-add" data-add="${day}|${cat}" title="Legg til" aria-label="Legg til">+</button>` : '');

async function renderDay(d) {
  const key = ymd(d), days = await load(d, addDays(d, 1)), x = days[key];
  if (!location.hash.startsWith('#/tavla') && location.hash !== '') return;
  const sec = (cat, title, empty) => `<section class="tv-sec tv-${cat}" data-cell="${key}|${cat}"><h2>${title}${addBtn(key, cat)}</h2>${list(x[cat], empty)}</section>`;
  ctx.root.innerHTML = `<div class="mt tv">
    ${head('dag', d, cap(dayLabel(d)))}
    <div class="tv-day">
      ${sec('beskjed', 'Påminnelser', 'Ingen påminnelser')}
      ${sec('husplan', 'Husplan', 'Ingenting planlagt')}
      ${sec('besok', 'Besøksdager og bursdager', 'Ingen besøksdager eller bursdager')}
    </div>
    <h2 class="tv-h2">Avdelingene</h2>
    <div class="tv-deps">${deps().map((dp) => `<section class="tv-sec tv-dep" data-cell="${key}|avd:${dp.id}" style="--dc:${S.deptColor(dp.id, ctx.deps)}"><h3><a href="#/avd/${dp.id}">${esc(dp.name)}</a>${addBtn(key, 'avd:' + dp.id)}</h3>${list(x.avd[dp.id] || [], 'Ingen oppgaver denne dagen')}</section>`).join('') || '<p class="muted">Ingen avdelinger.</p>'}</div>
    <p class="muted tv-tip">${canAdd() ? 'Trykk + i en boks for å sette noe på tavla akkurat der. ' : ''}Omvisninger og møter med klokkeslett står i husplanen.</p>
  </div>`;
  bindCommon('dag', d, () => renderDay(d));
}

async function renderWeek(mon) {
  const n = 5, days = await load(mon, addDays(mon, n));
  const keys = Array.from({ length: n }, (_, i) => ymd(addDays(mon, i))), today = ymd(new Date());
  const wk = (() => { const t = new Date(mon); t.setDate(t.getDate() + 3); const j = new Date(t.getFullYear(), 0, 4); return 1 + Math.round(((t - j) / 864e5 - 3 + ((j.getDay() + 6) % 7)) / 7); })();
  const row = (label, cat, get, style = '') => `<tr${style}><th scope="row">${label}</th>${keys.map((k) => `<td data-cell="${k}|${cat}" class="${k === today ? 'today' : ''}">${list(get(days[k]), '', true)}${addBtn(k, cat)}</td>`).join('')}</tr>`;
  ctx.root.innerHTML = `<div class="mt tv">
    ${head('uke', mon, `Uke ${wk} · ${mon.getDate()}. ${MND[mon.getMonth()].slice(0, 3)} – ${addDays(mon, n - 1).getDate()}. ${MND[addDays(mon, n - 1).getMonth()].slice(0, 3)}`)}
    <div class="tv-wk-w"><table class="tv-wk"><thead><tr><th></th>${keys.map((k) => { const d = pd(k); return `<th class="${k === today ? 'today' : ''}"><a href="#/tavla/dag/${k}">${cap(DAG[d.getDay()]).slice(0, 3)} <b>${d.getDate()}</b></a></th>`; }).join('')}</tr></thead>
    <tbody>
      ${row('Påminnelser', 'beskjed', (x) => x.beskjed)}
      ${row('Husplan', 'husplan', (x) => x.husplan)}
      ${row('Besøk og bursdager', 'besok', (x) => x.besok)}
      <tr class="tv-sep"><th colspan="${n + 1}">Avdelingene</th></tr>
      ${deps().map((dp) => row(`<a href="#/avd/${dp.id}">${esc(dp.name)}</a>`, 'avd:' + dp.id, (x) => x.avd[dp.id] || [], ` style="--dc:${S.deptColor(dp.id, ctx.deps)}" class="tv-drow"`)).join('')}
    </tbody></table></div>
    <p class="muted tv-tip">${canAdd() ? 'Trykk + i en rute for å sette noe på tavla den dagen. ' : ''}Trykk på en dag for å se den.</p>
  </div>`;
  bindCommon('uke', mon, () => renderWeek(mon));
}

// ---------- sett på tavla (popup) ----------
/** opt: { day: 'åååå-mm-dd', cat: 'beskjed'|'husplan'|'besok'|'avd:<id>' } */
export async function openSetup(c, opt = {}, after) {
  ctx = c;
  if (!canAdd()) return;
  if (!ctx.deps) { try { ctx.deps = await (await import('./api.js')).listDepartments(ctx.house.id); } catch { ctx.deps = []; } }
  await S.load(ctx.house.id);
  let day = opt.day || ymd(new Date());
  let shared = false; try { shared = (await import('./deptmsg.js')).isShared(ctx.me); } catch { /* */ }  // fellesbruker (kontor@): skriv navnet
  const p = popup({ title: 'Sett på tavla', size: 'l', cls: 'kp-form tv-pop', dirty: () => !!(($('#tp-title', p.body) || {}).value || '').trim(),
    body: `<div class="tv-pnav"><button type="button" class="btn" data-step="-1" aria-label="Forrige dag">‹</button><input type="date" id="tp-day" aria-label="Velg dag" value="${day}"><button type="button" class="btn" data-step="1" aria-label="Neste dag">›</button><b id="tp-lbl"></b></div>
      <div class="tv-pgrid"><div>
        <label>Hvor på tavla<select id="tp-cat">${CATS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}<optgroup label="Oppgave for en avdeling">${deps().map((d) => `<option value="avd:${d.id}">${esc(d.name)}</option>`).join('')}</optgroup></select></label>
        <label id="tp-timel">Klokkeslett<input type="time" id="tp-time"></label>
        <label>Tittel<input id="tp-title" maxlength="200" placeholder="Hva skal stå på tavla?"></label>
        ${shared ? '<label>Navnet ditt<input id="tp-name" maxlength="60" placeholder="Må fylles ut, så vi vet hvem som satte det på"></label>' : ''}

        <label>Mer informasjon (valgfritt)<textarea id="tp-note" rows="3" maxlength="2000"></textarea></label>
        <label class="check tp-prio"><input type="checkbox" id="tp-prio"> Viktig (varseltrekant)</label>
        <p class="muted tp-hint" id="tp-hint"></p>
      </div>
      <div class="tv-pprev"><h3>På tavla denne dagen</h3><div id="tp-prev"><p class="muted">Henter …</p></div></div></div>`,
    foot: `${shared ? '' : `<small class="muted">Lagres med navnet ditt: ${esc(ctx.me.display_name || ctx.me.email)}</small>`}<span class="spacer"></span><button type="button" class="btn" data-x>Lukk</button><button type="button" class="btn primary or" data-ok>Sett på tavla</button>` });
  const cat = $('#tp-cat', p.body); cat.value = opt.cat && [...cat.options].some((o) => o.value === opt.cat) ? opt.cat : 'beskjed';
  const upd = () => {
    const v = cat.value, isAvd = v.startsWith('avd:');
    $('#tp-timel', p.body).hidden = v !== 'husplan';
    $('#tp-hint', p.body).textContent = isAvd ? 'Blir en oppgave for avdelingen med frist denne dagen. Den vises også under avdelingens oppgaver.' : v === 'husplan' ? 'Står i husplanen på klokkeslettet.' : '';
    $('[data-ok]', p.el).textContent = isAvd ? 'Legg til oppgaven' : 'Sett på tavla';
  };
  cat.onchange = upd; upd();
  const preview = async () => {
    $('#tp-lbl', p.body).textContent = cap(dayLabel(pd(day)));
    const all = await load(pd(day), addDays(pd(day), 1)), x = all[day];
    const box = $('#tp-prev', p.body); if (!box) return;
    box.innerHTML = [...CATS.map(([k, l]) => x[k].length ? `<h4>${l}</h4>${list(x[k], '', true)}` : ''), ...deps().map((d) => (x.avd[d.id] || []).length ? `<h4>${esc(d.name)}</h4>${list(x.avd[d.id], '', true)}` : '')].join('') || '<p class="muted">Ingenting ennå.</p>';
  };
  const setDay = (v) => { if (!v) return; day = v; $('#tp-day', p.body).value = v; preview(); };
  $('#tp-day', p.body).onchange = (e) => setDay(e.target.value);
  $$('[data-step]', p.body).forEach((b) => b.onclick = () => setDay(ymd(addDays(pd(day), +b.dataset.step))));
  $('[data-x]', p.el).onclick = () => { if ($('#tp-title', p.body).value.trim() && !confirm('Lappen er ikke satt på tavla ennå. Lukke likevel?')) return; p.forceClose(); after && after(); };
  $('[data-ok]', p.el).onclick = async () => {
    const title = $('#tp-title', p.body).value.trim(), note = $('#tp-note', p.body).value.trim(), v = cat.value, prio = $('#tp-prio', p.body).checked;
    const FE = (await import('./deptmsg.js')).fieldErr;
    if (!title) { FE($('#tp-title', p.body), 'Skriv hva som skal stå på tavla.'); return; }
    const byName = shared ? ($('#tp-name', p.body).value || '').trim() : (ctx.me.display_name || ctx.me.email);
    if (shared && !byName) { FE($('#tp-name', p.body), 'Skriv navnet ditt, så vi vet hvem som satte det på.'); return; }
    if (v.startsWith('avd:')) {
      S.saveTask({ id: uid(), title, dept: v.slice(4), due: day, who: [], html: '', doc: [{ id: uid(), t: 'tekst', html: note ? `<p>${esc(note).replace(/\n/g, '<br>')}</p>` : '' }], steps: [], notes: [], done: false, prio });
      toast(`Oppgaven er lagt til ${catName(v)}`);
    } else {
      const at = v === 'husplan' ? ($('#tp-time', p.body).value || null) : null;
      if (v === 'husplan' && !at) { toast('Velg klokkeslett for husplanen'); $('#tp-time', p.body).focus(); return; }
      const row = { house_id: ctx.house.id, ref_kind: 'free', ref_id: '', title: title.slice(0, 200), day, at_time: at, prio, category: v, note: note || null, by_name: byName };
      const sb = (await import('./api.js')).client();
      let { error } = await sb.from('board_pins').insert(row);
      if (error && /category|note|by_name/.test(error.message || '')) {  // 026 er ikke kjørt ennå
        const { category, note: _n, by_name, ...old } = row; ({ error } = await sb.from('board_pins').insert({ ...old, title: by_name ? `${old.title} – ${by_name}` : old.title }));
        if (!error) toast('Satt på tavla (kjør migrasjon 026 for kategori og mer informasjon)');
      } else if (!error) toast(`Satt på tavla: ${catName(v).toLowerCase()}`);
      if (error) { toast(/board_pins/.test(error.message) ? 'Tavla krever migrasjon 018' : error.message); return; }
    }
    $('#tp-title', p.body).value = ''; $('#tp-note', p.body).value = ''; $('#tp-prio', p.body).checked = false;
    $('#tp-title', p.body).focus(); preview(); after && after();
  };
  preview();
  setTimeout(() => $('#tp-title', p.body).focus(), 60);
}
