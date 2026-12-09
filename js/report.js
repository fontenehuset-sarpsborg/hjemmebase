// Månedsrapport: avdelingene skriver tekst i blokker, eksport til Canva.
import * as api from './api.js';
import * as stats from './stats.js';
import * as printView from './print.js';
import * as trend from './trend.js';
import { createEditor, blockHtml, htmlToPlain } from './richtext.js';
import { $, $$, esc, uid, store, toast, copyText, ymLabel, addMonth, thisMonth, fmtTime, safe } from './ui.js';

const TYPES = { liste: 'Punktliste', nummerert: 'Nummerert liste', tekst: 'Tekstavsnitt' };
let ctx = null;           // { me, house, root, go }
let departments = [];
let monthData = {};
let numbersRow = null;
let cur = null;           // { dep, blocks, done }
let saveTimer = null, savePromise = null, tplTimer = null;

const getYm = () => store.get('hb_ym') || addMonth(thisMonth(), -1);  // rapporten gjelder forrige måned
const setYm = (v) => store.set('hb_ym', v);
const hasText = (blocks) => (blocks || []).some((b) => !b.skip && (b.text || '').trim());

export async function show(c, sub, param) {
  ctx = c;
  await flushSave();
  departments = await api.listDepartments(ctx.house.id);
  if (sub === 'statistikk') return stats.show(ctx, getYm());
  if (sub === 'utskrift') return printView.show(ctx, getYm());
  if (sub === 'utvikling') return trend.show(ctx, getYm());
  [monthData, numbersRow] = await Promise.all([api.getMonth(ctx.house.id, getYm()), api.getNumbers(ctx.house.id, getYm())]);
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
    after();
  });
}

// ---------- oversikt ----------
function renderHome() {
  const root = ctx.root;
  root.innerHTML = `
    <a class="back" href="#/">‹ Hjem</a>
    <div class="row"><h1>Månedsrapport</h1><span class="spacer"></span>${monthBar()}</div>
    <p class="sub">Velg avdelingen din og skriv inn hva som har skjedd. Alt lagres automatisk.</p>
    <div id="dept-list"></div>
    <div class="row" style="margin-top:16px">
      <button id="add-dept">+ Ny avdeling</button><span class="spacer"></span>
      <a class="btn" href="#/rapport/utvikling">📈 Utvikling over året</a>
      <a class="btn" href="#/rapport/eksport">Tekst til Canva</a>
      <a class="btn primary" href="#/rapport/utskrift">Lag rapporten (PDF) →</a>
    </div>`;
  const list = $('#dept-list');
  if (!departments.length) list.innerHTML = '<p class="muted">Ingen avdelinger ennå.</p>';
  const nd = numbersRow && numbersRow.data;
  const sChip = nd && nd.done ? '<span class="chip done">✓ Ferdig</span>' : stats.hasNumbers(nd) ? '<span class="chip wip">Påbegynt</span>' : '<span class="chip">Ikke startet</span>';
  const sInfo = numbersRow ? `Sist endret ${fmtTime(numbersRow.updated_at)}${nd.updated_by_name ? ' av ' + esc(nd.updated_by_name) : ''}` : 'Tall til forsiden: oppmøte, nøkkeltall, medlemmer og demografi';
  list.innerHTML = `<a class="card dept stat" href="#/rapport/statistikk"><div style="flex:1"><div class="name">📊 STATISTIKK</div><div class="muted">${sInfo}</div></div>${sChip}<span class="muted">›</span></a>` + departments.map((d) => {
    const m = monthData[d.id];
    const chip = m && m.done ? '<span class="chip done">✓ Ferdig</span>' : m && hasText(m.blocks) ? '<span class="chip wip">Påbegynt</span>' : '<span class="chip">Ikke startet</span>';
    const info = m ? `Sist endret ${fmtTime(m.updated_at)}${m.updated_by_name ? ' av ' + esc(m.updated_by_name) : ''}` : esc(d.subtitle);
    return `<a class="card dept" href="#/rapport/avd/${d.id}"><div style="flex:1"><div class="name">${esc(d.name)}</div><div class="muted">${info}</div></div>${chip}<span class="muted">›</span></a>`;
  }).join('');
  bindMonthBar(renderHome);
  $('#add-dept').onclick = () => safe(async () => {
    const name = (prompt('Navn på avdelingen:') || '').trim().toUpperCase();
    if (!name) return;
    const subtitle = (prompt('Undertittel (vises i parentes under navnet):') || '').trim();
    const sort = Math.max(0, ...departments.map((d) => d.sort)) + 1;
    await api.addDepartment(ctx.house.id, name, subtitle, sort, [{ title: 'Hovedaktiviteter denne måneden', type: 'liste', col: 1 }]);
    departments = await api.listDepartments(ctx.house.id);
    renderHome(); toast('Avdeling lagt til');
  });
}

// ---------- redigering ----------
function renderEditor(dep) {
  const m = monthData[dep.id];
  const fixedTitles = (dep.fixed_blocks || []).map((b) => b.title);
  let blocks;
  if (m && m.blocks && m.blocks.length) {
    blocks = m.blocks.map((b) => ({ ...b, id: b.id || uid(), fixed: fixedTitles.includes(b.title) }));
    (dep.fixed_blocks || []).forEach((fb) => { if (!blocks.some((b) => b.title === fb.title)) blocks.push({ ...fb, id: uid(), text: '', fixed: true }); });
  } else blocks = (dep.fixed_blocks || []).map((b) => ({ ...b, id: uid(), text: '', fixed: true }));
  cur = { dep, blocks, done: !!(m && m.done) };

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
      <span class="muted">Skrevet av <b>${esc(ctx.me.display_name || ctx.me.email)}</b></span>
      <span class="spacer"></span>
      <button id="from-prev">Hent fra forrige måned</button>
    </div>
    <p class="hint">Bruk verktøylinjen for fet, kursiv, understrek, farge og lister. <b>Tab</b> lager underpunkt, <b>Shift+Tab</b> tar det tilbake.</p>
    <div id="blocks"></div>
    <button class="add" id="add-block">+ Legg til blokk</button>
    <label class="donebox"><input type="checkbox" id="done" ${cur.done ? 'checked' : ''}> Ferdig – teksten er klar for rapporten</label>`;
  renderBlocks();
  bindMonthBar(() => renderEditor(dep));
  $('#add-block').onclick = () => {
    cur.blocks.push({ id: uid(), title: '', type: 'liste', col: 1, text: '', fixed: false });
    renderBlocks(); queueSave();
    const t = $$('.block .title'); t[t.length - 1].focus();
  };
  $('#done').onchange = (e) => { cur.done = e.target.checked; queueSave(); if (cur.done) toast('Flott, takk! 🎉'); };
  $('#ed-sub').onchange = (e) => { cur.dep.subtitle = e.target.value.trim(); queueTemplate(); };
  $('#from-prev').onclick = () => safe(async () => {
    const prevYm = addMonth(getYm(), -1);
    const prev = (await api.getMonth(ctx.house.id, prevYm))[dep.id];
    if (!prev || !hasText(prev.blocks)) return toast('Fant ingen tekst fra ' + ymLabel(prevYm).toLowerCase());
    if (hasText(cur.blocks) && !confirm('Erstatte teksten du har skrevet med teksten fra forrige måned?')) return;
    cur.blocks = prev.blocks.filter((b) => !b.skip).map((b) => ({ ...b, id: uid(), fixed: fixedTitles.includes(b.title) }));
    renderBlocks(); queueSave(); toast('Hentet – husk å oppdatere teksten');
  });
}

function renderBlocks() {
  const vis = cur.blocks.filter((b) => !b.skip);
  $('#blocks').innerHTML = vis.map((b, i) => `
    <div class="card block" data-id="${b.id}">
      <div class="top">
        <input type="text" class="title" value="${esc(b.title)}" placeholder="Overskrift">
        <button class="icon pin ${b.fixed ? 'on' : ''}" data-act="pin" title="${b.fixed ? 'Fast punkt – kommer hver måned (klikk for å fjerne)' : 'Gjør til fast punkt hver måned'}">📌</button>
        <button class="icon" data-act="up" title="Flytt opp" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon" data-act="down" title="Flytt ned" ${i === vis.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="icon" data-act="del" title="Fjern denne måneden">✕</button>
      </div>
      <div class="rt"></div>
      <div class="meta">
        <select data-f="col"><option value="1" ${b.col != 2 ? 'selected' : ''}>Venstre kolonne</option><option value="2" ${b.col == 2 ? 'selected' : ''}>Høyre kolonne</option></select>
      </div>
    </div>`).join('');
  $$('.block').forEach((el) => {
    const b = cur.blocks.find((x) => x.id === el.dataset.id);
    // Tom blokk starter som punktliste / nummerert liste / tekst etter malen
    let start = blockHtml(b);
    if (!(b.text || '').trim() && b.html == null) start = b.type === 'nummerert' ? '<ol><li><br></li></ol>' : b.type === 'tekst' ? '' : '<ul><li><br></li></ul>';
    createEditor($('.rt', el), start, b.type === 'tekst' ? 'Skriv tekst her …' : 'Skriv her …', (html, plain) => { b.html = html; b.text = plain; queueSave(); });
    $('.title', el).oninput = (e) => { b.title = e.target.value; queueSave(); if (b.fixed) queueTemplate(); };
    $('[data-f=col]', el).onchange = (e) => { b.col = +e.target.value; queueSave(); if (b.fixed) queueTemplate(); };
    $$('.top [data-act]', el).forEach((btn) => btn.onclick = () => blockAction(btn.dataset.act, b));
  });
}

function blockAction(act, b) {
  const vis = cur.blocks.filter((x) => !x.skip);
  const vi = vis.indexOf(b);
  const swap = (o) => { const a = cur.blocks.indexOf(b), c = cur.blocks.indexOf(o); cur.blocks[a] = o; cur.blocks[c] = b; };
  if (act === 'up' && vi > 0) swap(vis[vi - 1]);
  if (act === 'down' && vi < vis.length - 1) swap(vis[vi + 1]);
  if (act === 'del') {
    if ((b.text || '').trim() && !confirm(`Fjerne «${b.title}» med tekst?`)) return;
    if (b.fixed) { b.skip = true; b.text = ''; toast('Fjernet for denne måneden. Trykk 📌 for å endre faste punkter.'); }
    else cur.blocks.splice(cur.blocks.indexOf(b), 1);
  }
  if (act === 'pin') { b.fixed = !b.fixed; toast(b.fixed ? 'Kommer nå hver måned' : 'Ikke lenger fast punkt'); queueTemplate(); }
  if ((act === 'up' || act === 'down') && cur.blocks.some((x) => x.fixed)) queueTemplate();
  renderBlocks(); queueSave();
}

// ---------- autolagring ----------
function setState(t) { const el = $('#save-state'); if (el) el.textContent = t; }
function queueSave() { setState('Endringer…'); clearTimeout(saveTimer); saveTimer = setTimeout(doSave, 1200); }
async function doSave() {
  saveTimer = null;
  if (!cur) return;
  setState('Lagrer…');
  const c = cur, ym = getYm();
  const blocks = c.blocks.map(({ id, title, type, col, text, html, skip }) => ({ id, title, type, col, text, html: html ?? null, skip: !!skip }));
  savePromise = api.saveSection(ctx.house.id, c.dep.id, ym, blocks, c.done, ctx.me.display_name || ctx.me.email);
  try {
    const r = await savePromise;
    monthData[c.dep.id] = { ...(monthData[c.dep.id] || {}), blocks, done: c.done, updated_at: r.updated_at, updated_by_name: ctx.me.display_name || ctx.me.email };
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
    const fixed = c.blocks.filter((b) => b.fixed && (b.title || '').trim()).map(({ title, type, col }) => ({ title, type, col }));
    c.dep.fixed_blocks = fixed;
    await api.updateDepartment(c.dep.id, { fixed_blocks: fixed, subtitle: c.dep.subtitle });
  }, 'Kunne ikke lagre faste punkter'), 1500);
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
    ${numbersRow && stats.hasNumbers(numbersRow.data) ? `<div class="card"><div class="row"><h2>STATISTIKK</h2>${numbersRow.data.done ? '<span class="chip done">✓ Ferdig</span>' : '<span class="chip wip">Ikke markert ferdig</span>'}<span class="spacer"></span><button id="copy-stats">Kopier alle tall</button><a class="btn" href="#/rapport/statistikk">Åpne</a></div></div>` : '<p class="muted">Statistikk er ikke fylt ut ennå.</p>'}
    ${list.length ? '' : `<p class="muted">Ingen avdelinger har skrevet noe for ${ymLabel(ym).toLowerCase()} ennå.</p>`}
    ${list.map(({ d, m }, i) => {
      const c = columns(m);
      return `<div class="card">
        <div class="row"><h2>${esc(d.name)}</h2>${m.done ? '<span class="chip done">✓ Ferdig</span>' : '<span class="chip wip">Ikke markert ferdig</span>'}
          <span class="spacer"></span><button data-copy="${i}:t">Kopier tittel</button></div>
        <p class="muted" style="margin:2px 0 8px">(${esc(d.subtitle)})</p>
        <div class="cols">
          <div><div class="row"><b>Venstre kolonne</b><span class="spacer"></span><button data-copy="${i}:1">Kopier</button></div><pre>${esc(c.c1) || '–'}</pre></div>
          <div><div class="row"><b>Høyre kolonne</b><span class="spacer"></span><button data-copy="${i}:2">Kopier</button></div><pre>${esc(c.c2) || '–'}</pre></div>
        </div></div>`;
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
