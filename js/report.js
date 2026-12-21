// Månedsrapport: avdelingene skriver tekst i blokker, eksport til Canva.
import * as api from './api.js';
import { can } from './perms.js';
import * as stats from './stats.js';
import * as printView from './print.js';
import * as trend from './trend.js';
import * as notices from './notices.js';
import * as people from './people.js';
import { openImport } from './reportimport.js';
import { createEditor, blockHtml, htmlToPlain } from './richtext.js';
import { $, $$, esc, store, toast, copyText, ymLabel, addMonth, thisMonth, fmtTime, safe } from './ui.js';

let ctx = null;           // { me, house, root, go }
let departments = [];      // avdelingene som fantes den valgte måneden (navn slik det var)
let allDeps = [];          // alle, også arkiverte
let monthData = {};
let numbersRow = null;
let cur = null;           // { dep, block, done }
let saveTimer = null, savePromise = null, tplTimer = null;

const getYm = () => store.get('hb_ym') || addMonth(thisMonth(), -1);  // rapporten gjelder forrige måned
const setYm = (v) => store.set('hb_ym', v);
const isAdm = () => !!(ctx.me.superadmin || (ctx.me.role === 'admin' && ctx.me.house_id === ctx.house.id));
const hasText = (blocks) => (blocks || []).some((b) => !b.skip && (b.text || '').trim());

export async function show(c, sub, param) {
  ctx = c;
  await flushSave();
  allDeps = await api.listDepartmentsAll(ctx.house.id).catch(() => api.listDepartments(ctx.house.id));
  departments = allDeps.filter((d) => !d.archived);
  if (sub === 'statistikk') return stats.show(ctx, getYm());
  if (sub === 'utskrift') return printView.show(ctx, getYm());
  if (sub === 'utvikling') return trend.show(ctx, getYm());
  if (sub === 'arkiv') return renderArchive();
  [monthData, numbersRow] = await Promise.all([api.getMonth(ctx.house.id, getYm()), api.getNumbers(ctx.house.id, getYm())]);
  departments = api.monthDepartments(allDeps, getYm(), monthData);
  if (sub === 'avd') {
    const dep = departments.find((d) => d.id === param);
    if (!dep) return ctx.go('#/rapport');
    return renderEditor(dep);
  }
  if (sub === 'eksport') return renderExport();
  return renderHome();
}

function monthBar() {
  return `<div class="monthbar"><button class="icon" data-m="-1" title="Forrige måned">‹</button><b>${ymLabel(getYm())}</b><button class="icon" data-m="1" title="Neste måned">›</button></div>`;
}
function bindMonthBar(after) {
  $$('[data-m]').forEach((b) => b.onclick = async () => {
    await flushSave();
    setYm(addMonth(getYm(), +b.dataset.m));
    [monthData, numbersRow] = await Promise.all([api.getMonth(ctx.house.id, getYm()), api.getNumbers(ctx.house.id, getYm())]);
    departments = api.monthDepartments(allDeps, getYm(), monthData);
    after();
  });
}

// ---------- oversikt ----------
/** Hovedavdelingen til den som er logget inn (første i department_ids) */
function myDeptId() {
  const em = (ctx.me.email || '').toLowerCase();
  const r = (people.members ? people.members() : []).find((m) => (m.email || '').toLowerCase() === em);
  return ((r && r.department_ids) || ctx.me.department_ids || [])[0] || '';
}
/** UX 20.12: én linje om fristen og hvem som mangler (tekster innen den 4., ferdig innen den 6. i måneden etter) */
function deadlineLine() {
  const ym = getYm(); if (!/^\d{4}-\d\d/.test(ym || '')) return '';
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const dTxt = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 4), dRep = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 6);
  const days = (d) => Math.round((d - t0) / 864e5), dd = (d) => `${d.getDate()}.${d.getMonth() + 1}.`;
  const missing = departments.filter((d) => !(monthData[d.id] && monthData[d.id].done)).map((d) => d.name);
  if (!missing.length) return '<p class="rp-dl ok">✓ Alle avdelingene er ferdige.</p>';
  if (days(dRep) < -40) return '';  // gamle måneder: ingen fristlinje
  const n = days(dTxt), r = days(dRep);
  const when = n >= 0 ? `Tekstfrist ${dd(dTxt)} (${n === 0 ? 'i dag' : n === 1 ? 'i morgen' : `om ${n} dager`}) · ferdig innen ${dd(dRep)}`
    : r >= 0 ? `Tekstfristen ${dd(dTxt)} er passert · ferdig innen ${dd(dRep)}` : `${-r} ${-r === 1 ? 'dag' : 'dager'} over fristen (${dd(dRep)})`;
  return `<p class="rp-dl ${r < 0 ? 'late' : n <= 3 ? 'near' : ''}"><b>${when}</b><br><span>Mangler: ${missing.map(esc).join(', ')}</span></p>`;
}
function renderHome() {
  const root = ctx.root;
  root.innerHTML = `
    <a class="back" href="#/">‹ Hjem</a>
    <div class="row"><h1>Månedsrapport</h1><span class="spacer"></span>${monthBar()}</div>
    <p class="sub">Velg avdelingen din og skriv inn hva som har skjedd. Alt lagres automatisk.</p>
    ${deadlineLine()}
    <div id="dept-list"></div>
    <div class="row" style="margin-top:16px">
      ${can(ctx.me, 'avdelinger') ? '<a class="btn" href="#/avd/endre" data-mob-more="Endre avdelinger">Endre avdelinger</a>' : ''}<span class="spacer"></span>
      <a class="btn" href="#/rapport/utvikling" data-mob-more="Utvikling over året">📈 Utvikling over året</a>
      <a class="btn" href="#/rapport/eksport" data-mob-more="Tekst til Canva">Tekst til Canva</a>
      ${isAdm() ? '<button type="button" class="btn" id="nv-send" data-mob-more="Send varsel">🔔 Send varsel</button>' : ''}
      ${isAdm() ? '<button type="button" class="btn" id="ri-open" data-mob-more="Importer PDF" title="Last opp en tidligere rapport fra Canva">Importer PDF</button>' : ''}
      <a class="btn primary" href="#/rapport/utskrift">Lag rapporten (PDF) →</a>
    </div>`;
  const list = $('#dept-list');
  if (!departments.length) list.innerHTML = '<p class="muted">Ingen avdelinger ennå.</p>';
  const nd = numbersRow && numbersRow.data;
  const sChip = nd && nd.done ? '<span class="chip done">✓ Ferdig</span>' : stats.hasNumbers(nd) ? '<span class="chip wip">Påbegynt</span>' : '<span class="chip">Ikke startet</span>';
  const sInfo = numbersRow ? `Sist endret ${fmtTime(numbersRow.updated_at)}${nd.updated_by_name ? ' av ' + esc(people.name(nd.updated_by_name)) : ''}` : 'Tall til forsiden: oppmøte, nøkkeltall, medlemmer og demografi';
  list.innerHTML = `<a class="card dept stat" href="#/rapport/statistikk"><div style="flex:1"><div class="name">Statistikk</div><div class="muted">${sInfo}</div></div>${sChip}<span class="muted">›</span></a>` + (() => { const my = myDeptId(); return my ? [...departments].sort((a, b) => (b.id === my) - (a.id === my)) : departments; })().map((d) => {
    const mine = d.id === myDeptId();  // UX 19.12: din avdeling øverst og merket
    const m = monthData[d.id];
    const chip = m && m.done ? '<span class="chip done">✓ Ferdig</span>' : m && hasText(m.blocks) ? '<span class="chip wip">Påbegynt</span>' : '<span class="chip">Ikke startet</span>';
    const info = m ? `Sist endret ${fmtTime(m.updated_at)}${m.updated_by_name ? ' av ' + esc(people.name(m.updated_by_name)) : ''}` : esc(d.subtitle);
    return `<a class="card dept" href="#/rapport/avd/${d.id}"><div style="flex:1"><div class="name">${esc(d.name)}${mine ? ' <span class="chip mine">Din avdeling</span>' : ''}</div><div class="muted">${info}</div></div>${chip}<span class="muted">›</span></a>`;
  }).join('');
  bindMonthBar(renderHome);
  const nv = $('#nv-send'); if (nv) nv.onclick = () => notices.sendDialog(ctx.house.id, 'report', getYm());
  const ri = $('#ri-open'); if (ri) ri.onclick = () => openImport(ctx, departments, () => show(ctx));
}

// ---------- arkiv: tidligere måneder ----------
async function renderArchive() {
  const root = ctx.root;
  root.innerHTML = '<div class="loading">Laster …</div>';
  const [secs, nums] = await Promise.all([api.reportMonths(ctx.house.id).catch(() => []), api.getNumbersRange(ctx.house.id, '2000-01', '2999-12').catch(() => [])]);
  const months = {};
  const M = (ym) => (months[ym] = months[ym] || { ym, done: 0, wip: 0, stat: null, at: '' });
  secs.forEach((r) => { const m = M(r.month); if (r.done) m.done++; else m.wip++; if (r.updated_at > m.at) m.at = r.updated_at; });
  nums.forEach((r) => { const m = M(r.month); m.stat = r.data && r.data.done ? 'done' : 'wip'; if (r.updated_at > m.at) m.at = r.updated_at; });
  const list = Object.values(months).sort((a, b) => b.ym.localeCompare(a.ym));
  const byYear = {};
  list.forEach((m) => { (byYear[m.ym.slice(0, 4)] = byYear[m.ym.slice(0, 4)] || []).push(m); });
  root.innerHTML = `
    <a class="back" href="#/rapport">‹ Månedsrapport</a>
    <div class="row"><h1>Arkiv</h1><span class="spacer"></span>${isAdm() ? '<button type="button" class="btn primary" id="ri-open">Importer tidligere rapport (PDF)</button>' : ''}</div>
    <p class="sub">Tidligere månedsrapporter. Åpne en måned for å lese eller endre, eller lag PDF-en på nytt.</p>
    ${list.length ? Object.entries(byYear).sort((a, b) => b[0].localeCompare(a[0])).map(([y, ms]) => `<h2 class="ra-year">${y}</h2><div class="ra-grid">${ms.map((m) => {
      const total = api.monthDepartments(allDeps, m.ym, Object.fromEntries(secs.filter((r) => r.month === m.ym).map((r) => [r.department_id, r]))).length + 1, ok2 = m.done + (m.stat === 'done' ? 1 : 0);
      const all = ok2 >= total;
      return `<div class="card ra-card"><div class="ra-top"><b>${esc(ymLabel(m.ym))}</b><span class="chip ${all ? 'done' : ok2 ? 'wip' : ''}">${all ? '✓ Ferdig' : `${ok2} av ${total} ferdig`}</span></div>
        <div class="muted ra-meta">${m.stat ? 'Statistikk' + (m.stat === 'done' ? ' ✓' : ' påbegynt') : 'Ingen statistikk'} · ${m.done + m.wip} avdeling${m.done + m.wip === 1 ? '' : 'er'} med tekst</div>
        <div class="row ra-btns"><button type="button" class="btn" data-open="${m.ym}">Åpne</button><button type="button" class="btn" data-pdf="${m.ym}">PDF</button></div></div>`;
    }).join('')}</div>`).join('') : '<p class="muted">Ingen rapporter ennå.</p>'}`;
  $$('[data-open]').forEach((b) => b.onclick = () => { setYm(b.dataset.open); ctx.go('#/rapport'); });
  $$('[data-pdf]').forEach((b) => b.onclick = () => { setYm(b.dataset.pdf); ctx.go('#/rapport/utskrift'); });
  const ri = $('#ri-open'); if (ri) ri.onclick = () => openImport(ctx, departments, () => renderArchive());
}

// ---------- redigering ----------
// Én tekstboks per avdeling. Lagres som én blokk uten overskrift; overskrifter skrives som fet linje.
const isSingle = (blocks) => (blocks || []).length === 1 && !(blocks[0].title || '').trim();
const headHtml = (t) => `<p><b>${esc(t)}</b></p>`;
/** Gamle blokker (eller faste punkter) -> én samlet HTML */
export function mergeBlocks(blocks) {
  if (isSingle(blocks)) return blockHtml(blocks[0]);
  return (blocks || []).filter((b) => !b.skip && ((b.text || '').trim() || (b.title || '').trim()))
    .map((b) => ((b.title || '').trim() ? headHtml(b.title.trim()) : '') + ((b.text || '').trim() ? blockHtml(b) : '')).join('');
}
function skeleton(dep) {
  const f = (dep.fixed_blocks || []).filter((b) => (b.title || '').trim());
  if (!f.length) return '<ul><li><br></li></ul>';
  return f.map((b) => headHtml(b.title.trim()) + (b.type === 'nummerert' ? '<ol><li><br></li></ol>' : b.type === 'tekst' ? '<p><br></p>' : '<ul><li><br></li></ul>')).join('');
}

function renderEditor(dep) {
  const m = monthData[dep.id];
  const has = m && hasText(m.blocks);
  const html = has ? mergeBlocks(m.blocks) : skeleton(dep);
  cur = { dep, block: { id: 'main', title: '', type: 'tekst', col: 1, html, text: has ? htmlToPlain(html, { bullets: false }) : '' }, done: !!(m && m.done) };

  ctx.root.innerHTML = `
    <a class="back" href="#/rapport">‹ Alle avdelinger</a>
    <div class="row" style="align-items:flex-end">
      <div style="flex:1;min-width:220px">
        <h1>${esc(dep.name)}</h1>
        <input type="text" id="ed-sub" class="subtitle-input" value="${esc(dep.subtitle)}" title="Undertittel – klikk for å endre">
      </div>
      <div style="text-align:right">${monthBar()}<div class="save-state" id="save-state">${m ? 'Lagret' : ''}</div></div>
    </div>
    <div class="row" style="margin:12px 0 4px">
      <label class="writer"><span class="muted">Skrevet av</span><input type="text" id="writer" value="${esc(writerName())}" placeholder="Hvem skriver nå?" autocomplete="name"></label>
      <span class="spacer"></span>
      <button id="from-prev">Hent fra forrige måned</button>
    </div>
    <p class="hint">Skriv alt i boksen under. Lag overskrifter med <b>fet</b> skrift på egen linje. <b>Tab</b> lager underpunkt, <b>Shift+Tab</b> tar det tilbake.</p>
    <div class="card onebox"><div class="rt"></div></div>
    ${/admin/i.test(dep.name) ? '<div id="sick-host"></div>' : ''}
    <label class="donebox"><input type="checkbox" id="done" ${cur.done ? 'checked' : ''}> Ferdig – teksten er klar for rapporten</label>`;
  mountEditor();
  bindMonthBar(() => renderEditor(dep));
  $('#writer').onchange = (e) => { const v = e.target.value.trim(); try { localStorage.setItem('hb_writer', v); } catch (_) {} if (v) queueSave(); };
  $('#done').onchange = (e) => {
    if (e.target.checked && !$('#writer').value.trim()) {
      e.target.checked = false; const w = $('#writer'); w.classList.add('need'); w.focus();
      toast('Skriv hvem som har skrevet teksten før du merker den som ferdig'); return;
    }
    cur.done = e.target.checked; queueSave(); if (cur.done) toast('Flott, takk! 🎉');
  };
  $('#writer').addEventListener('input', (e) => e.target.classList.remove('need'));
  const sh = $('#sick-host'); if (sh) stats.mountSickCard(sh, ctx, getYm()).catch((e) => console.error(e));
  $('#ed-sub').onchange = (e) => { cur.dep.subtitle = e.target.value.trim(); queueTemplate(); };
  $('#from-prev').onclick = () => safe(async () => {
    const prevYm = addMonth(getYm(), -1);
    const prev = (await api.getMonth(ctx.house.id, prevYm))[dep.id];
    if (!prev || !hasText(prev.blocks)) return toast('Fant ingen tekst fra ' + ymLabel(prevYm).toLowerCase());
    if ((cur.block.text || '').trim() && !confirm('Erstatte teksten du har skrevet med teksten fra forrige måned?')) return;
    cur.block.html = mergeBlocks(prev.blocks);
    cur.block.text = htmlToPlain(cur.block.html, { bullets: false });
    mountEditor(); queueSave(); toast('Hentet – husk å oppdatere teksten');
  });
}

/** Navnet til den som skriver nå. Kan være en annen enn den som er logget inn (felles PC). */
function writerName() { let v = ''; try { v = localStorage.getItem('hb_writer') || ''; } catch (_) {} return v || ctx.me.display_name || ''; }
const byName = () => { const el = $('#writer'); return (el && el.value.trim()) || writerName() || ctx.me.email; };
function mountEditor() {
  createEditor($('.onebox .rt'), cur.block.html, 'Skriv her …', (html, plain) => { cur.block.html = html; cur.block.text = plain; queueSave(); });
}

// ---------- autolagring ----------
function setState(t) { const el = $('#save-state'); if (el) el.textContent = t; }
function queueSave() { setState('Endringer…'); clearTimeout(saveTimer); saveTimer = setTimeout(doSave, 1200); }
async function doSave() {
  saveTimer = null;
  if (!cur) return;
  setState('Lagrer…');
  const c = cur, ym = getYm();
  const { id, title, type, col, text, html } = c.block;
  const blocks = [{ id, title, type, col, text, html, skip: false }];
  savePromise = api.saveSection(ctx.house.id, c.dep.id, ym, blocks, c.done, byName());
  try {
    const r = await savePromise;
    monthData[c.dep.id] = { ...(monthData[c.dep.id] || {}), blocks, done: c.done, updated_at: r.updated_at, updated_by_name: byName() };
    if (cur === c) setState('Lagret ✓');
  } catch (e) {
    console.error(e);
    if (cur === c) { setState('⚠ Ikke lagret – prøver igjen'); setTimeout(queueSave, 4000); }
  }
  savePromise = null;
}
export async function flushSave() {
  await stats.flushSave();
  if (saveTimer) { clearTimeout(saveTimer); await doSave(); }
  else if (savePromise) await savePromise.catch(() => {});
}
function queueTemplate() {
  clearTimeout(tplTimer);
  const c = cur;
  tplTimer = setTimeout(() => safe(async () => {
    await api.updateDepartment(c.dep.id, { subtitle: c.dep.subtitle });
  }, 'Kunne ikke lagre undertittelen'), 1500);
}

// ---------- tekst til Canva ----------
const SUB = /^(\s{2,}|\t|[-–◦○]\s*|o\s)/;
const MARK = /^\s*([•*·▪◦○\-–]|\d+[.)]|o(?=\s))\s*/;
export function blockToText(b) {
  if (b.html != null) {
    const body = htmlToPlain(b.html);
    if (!body.trim()) return '';
    const head = (b.title || '').trim();
    return head ? head + '\n' + body : body;
  }
  const lines = (b.text || '').split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim());
  if (!lines.length) return '';
  const head = (b.title || '').trim();
  let body;
  if (b.type === 'tekst') body = (b.text || '').trim().replace(/\n{3,}/g, '\n\n');
  else {
    let n = 0;
    body = lines.map((l) => {
      const t = l.replace(MARK, '').trim();
      if (SUB.test(l)) return '   ◦ ' + t;
      return b.type === 'nummerert' ? `${++n}. ${t}` : '• ' + t;
    }).join('\n');
  }
  return head ? head + '\n' + body : body;
}
export function columns(section) {
  const blocks = ((section && section.blocks) || []).filter((b) => !b.skip);
  const col = (c) => blocks.filter((b) => (b.col == 2 ? 2 : 1) === c).map(blockToText).filter(Boolean).join('\n\n');
  return { c1: col(1), c2: col(2) };
}

function renderExport() {
  const ym = getYm();
  const list = departments.map((d) => ({ d, m: monthData[d.id] })).filter((x) => x.m && hasText(x.m.blocks));
  const missing = departments.filter((d) => !list.some((x) => x.d === d)).map((d) => d.name);
  ctx.root.innerHTML = `
    <a class="back" href="#/rapport">‹ Alle avdelinger</a>
    <div class="row"><h1>Tekst til Canva</h1><span class="spacer"></span>${monthBar()}</div>
    <p class="sub">Kopier én kolonne om gangen og lim den inn i tekstboksen i Canva.</p>
    <div class="row" style="margin-bottom:12px"><button id="csv" ${list.length ? '' : 'disabled'}>Last ned CSV (Canva «Bulk create»)</button></div>
    ${missing.length && list.length ? `<p class="muted">Mangler tekst fra: ${missing.map(esc).join(', ')}</p>` : ''}
    ${numbersRow && stats.hasNumbers(numbersRow.data) ? `<div class="card"><div class="row"><h2>Statistikk</h2>${numbersRow.data.done ? '<span class="chip done">✓ Ferdig</span>' : '<span class="chip wip">Ikke markert ferdig</span>'}<span class="spacer"></span><button id="copy-stats">Kopier alle tall</button><a class="btn" href="#/rapport/statistikk">Åpne</a></div></div>` : '<p class="muted">Statistikk er ikke fylt ut ennå.</p>'}
    ${list.length ? '' : `<p class="muted">Ingen avdelinger har skrevet noe for ${ymLabel(ym).toLowerCase()} ennå.</p>`}
    ${list.map(({ d, m }, i) => {
      const c = columns(m);
      return `<div class="card">
        <div class="row"><h2>${esc(d.name)}</h2>${m.done ? '<span class="chip done">✓ Ferdig</span>' : '<span class="chip wip">Ikke markert ferdig</span>'}
          <span class="spacer"></span><button data-copy="${i}:t">Kopier tittel</button></div>
        <p class="muted" style="margin:2px 0 8px">(${esc(d.subtitle)})</p>
        ${!c.c2 ? `<div><div class="row"><b>Tekst</b><span class="spacer"></span><button data-copy="${i}:1">Kopier</button></div><pre>${esc(c.c1) || '–'}</pre></div></div>` : `<div class="cols">
          <div><div class="row"><b>Venstre kolonne</b><span class="spacer"></span><button data-copy="${i}:1">Kopier</button></div><pre>${esc(c.c1) || '–'}</pre></div>
          <div><div class="row"><b>Høyre kolonne</b><span class="spacer"></span><button data-copy="${i}:2">Kopier</button></div><pre>${esc(c.c2) || '–'}</pre></div>
        </div></div>`}`;
    }).join('')}`;
  bindMonthBar(renderExport);
  $$('[data-copy]').forEach((btn) => btn.onclick = () => {
    const [i, what] = btn.dataset.copy.split(':');
    const { d, m } = list[+i];
    const c = columns(m);
    copyText(what === 't' ? d.name : what === '1' ? c.c1 : c.c2, 'Kopiert – lim inn i Canva');
  });
  const cs = $('#copy-stats');
  if (cs) cs.onclick = async () => {
    const prev = await api.getNumbers(ctx.house.id, addMonth(ym, -1));
    const pv = prev && prev.data ? (prev.data.final || stats.finalValues(prev.data, null)) : null;
    copyText(stats.overviewText({ ...stats.emptyData(), ...numbersRow.data }, pv, ym), 'Alle tall kopiert');
  };
  const csv = $('#csv');
  if (csv) csv.onclick = () => {
    const q = (s) => '"' + String(s || '').replace(/"/g, '""') + '"';
    const rows = [['Tittel', 'Undertittel', 'Venstre', 'Høyre', 'Måned'].map(q).join(',')];
    list.forEach(({ d, m }) => { const c = columns(m); rows.push([d.name, `(${d.subtitle})`, c.c1, c.c2, ymLabel(ym)].map(q).join(',')); });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `manedsrapport-${ym}.csv`; a.click();
  };
}
