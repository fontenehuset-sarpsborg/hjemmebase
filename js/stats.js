// Statistikk: tallene på rapportens forside (side 1) og demografi.
// Tallene kan skrives inn for hånd, og fylles senere automatisk fra WinOrg via utvidelsen.
import * as api from './api.js';
import { $, $$, esc, toast, copyText, ymLabel, addMonth, fmtTime, safe } from './ui.js';

// src: input = skrives/hentes, derived = regnes ut av andre felt
export const FIELDS = [
  { k: 'medlemmer', label: 'Totalt antall medlemmer', dec: 0, group: 'Toppkort' },
  { k: 'snitt_medlem', label: 'Medlemsoppmøtesnitt', dec: 2, group: 'Toppkort', hint: 'unike medlemmer per åpen dag' },
  { k: 'snitt_besok', label: 'Besøksoppmøtesnitt', dec: 2, group: 'Toppkort', hint: 'besøkende per åpen dag' },
  { k: 'snitt_total', label: 'Totalt oppmøtesnitt', dec: 2, group: 'Toppkort', derived: true, hint: 'medlem + besøk' },
  { k: 'timesnitt', label: 'Timesnitt pr. dag', dec: 2, group: 'Nøkkeltall', hint: 'timer per medlem per dag' },
  { k: 'omvisninger', label: 'Antall omvisninger', dec: 0, group: 'Nøkkeltall' },
  { k: 'omv_rate', label: 'Omvisning til medlems-rate', dec: 1, group: 'Nøkkeltall', derived: true, hint: 'nye medlemmer ÷ omvisninger × 100' },
  { k: 'lunsj', label: 'Lunsjserveringer', dec: 0, group: 'Nøkkeltall' },
  { k: 'aktive90', label: 'Aktive medlemmer (90d)', dec: 0, group: 'Medlemsstatistikk' },
  { k: 'jobb', label: 'Medlemmer ut i jobb/studie', dec: 0, group: 'Medlemsstatistikk' },
  { k: 'rehab', label: 'Medlemmer i rehabilitering', dec: 0, group: 'Medlemsstatistikk' },
  { k: 'syk_dager', label: 'Sykefravær dager', dec: 0, group: 'Sykefravær, ansatte' },
  { k: 'syk_pst', label: 'Sykefravær i prosent', dec: 1, group: 'Sykefravær, ansatte' },
  { k: 'vikar', label: 'Dager med vikar', dec: 0, group: 'Sykefravær, ansatte' },
];
const F = Object.fromEntries(FIELDS.map((f) => [f.k, f]));

const fmt = (v, dec) => (v == null || isNaN(v) ? '' : Number(v).toLocaleString('nb-NO', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace('−', '-'));
const parse = (s) => { s = String(s ?? '').replace(/[\s %]/g, '').replace('−', '-').replace(',', '.'); if (s === '') return null; const v = parseFloat(s); return isNaN(v) ? null : v; };
const round = (v, dec) => (v == null ? null : Math.round(v * 10 ** dec) / 10 ** dec);

export const emptyData = () => ({ values: {}, prev: {}, hoyest: '', lavest: '', kommentar: '', chart: [], demografi: {}, done: false });

// Verdien som gjelder (manuell/innhentet, ellers utregnet)
export function value(data, prevValues, k) {
  const v = data.values[k];
  if (v != null) return v;
  const r = (x) => round(value(data, prevValues, x), F[x].dec);
  if (k === 'snitt_total') { const a = r('snitt_medlem'), b = r('snitt_besok'); return a == null && b == null ? null : (a || 0) + (b || 0); }
  if (k === 'omv_rate') {
    const now = r('medlemmer'), prev = prevOf(data, prevValues, 'medlemmer'), omv = r('omvisninger');
    return now == null || prev == null || !omv ? null : ((now - prev) / omv) * 100;
  }
  return null;
}
export const prevOf = (data, prevValues, k) => (data.prev[k] != null ? data.prev[k] : prevValues ? prevValues[k] ?? null : null);
export const isDone = (row) => !!(row && row.data && row.data.done);

let ctx, ym, row, data, prevValues, saveTimer, savePromise;

export async function show(c, month) {
  ctx = c; ym = month;
  const [cur, prev] = await Promise.all([api.getNumbers(ctx.house.id, ym), api.getNumbers(ctx.house.id, addMonth(ym, -1))]);
  row = cur;
  data = { ...emptyData(), ...(cur ? cur.data : {}) };
  prevValues = prev && prev.data ? (prev.data.final || finalValues(prev.data, null)) : null;
  render();
}

// Alle gjeldende verdier (lagres som «forrige» for neste måned)
export function finalValues(d, pv) {
  return Object.fromEntries(FIELDS.map((f) => [f.k, round(value(d, pv, f.k), f.dec)]));
}

function render() {
  const groups = [...new Set(FIELDS.map((f) => f.group))];
  ctx.root.innerHTML = `
    <a class="back" href="#/rapport">‹ Alle avdelinger</a>
    <div class="row" style="align-items:flex-end">
      <div style="flex:1"><h1>STATISTIKK</h1><p class="sub" style="margin:0">Tall til rapportens forside – ${esc(ymLabel(ym).toLowerCase())}</p></div>
      <div class="save-state" id="save-state">${row ? 'Lagret ' + fmtTime(row.updated_at) : ''}</div>
    </div>
    <div class="card winorg row">
      <div style="flex:1"><b>Hent fra WinOrg</b><br><span class="muted">Automatisk henting med Fontenehus-utvidelsen kommer snart. Til da kan tallene skrives inn her.</span></div>
      <button disabled>Hent fra WinOrg</button>
    </div>
    ${groups.map((g) => `<div class="card"><h2>${esc(g)}</h2>
      <table class="stats"><tr><th></th><th>Denne</th><th>Forrige</th><th>Endring</th><th></th></tr>
      ${FIELDS.filter((f) => f.group === g).map(rowHtml).join('')}</table></div>`).join('')}
    <div class="card"><h2>Oppmøte over tid</h2>
      <div class="cols2">
        <label>Høyest oppmøte<input type="text" data-t="hoyest" value="${esc(data.hoyest)}" placeholder="19. okt = 61"></label>
        <label>Færrest oppmøte<input type="text" data-t="lavest" value="${esc(data.lavest)}" placeholder="7. okt = 17"></label>
      </div>
      ${data.chart && data.chart.length ? `<div class="row"><span class="muted">${data.chart.length} dager fra WinOrg</span><span class="spacer"></span><button id="copy-chart">Kopier graftabell</button></div>`
        : '<p class="muted">Graftabellen (medlemmer, besøkende og total per dag) fylles inn automatisk når henting fra WinOrg er på plass.</p>'}
    </div>
    ${demoHtml()}
    <div class="card"><h2>Kommentar</h2>
      <textarea data-t="kommentar" placeholder="Valgfritt – f.eks. forklaring på avvik">${esc(data.kommentar)}</textarea></div>
    <div class="row" style="margin-bottom:8px"><button id="copy-all">Kopier hele oversikten</button></div>
    <label class="donebox"><input type="checkbox" id="done" ${data.done ? 'checked' : ''}> Ferdig – tallene er klare for rapporten</label>`;
  bind();
}

function rowHtml(f) {
  const v = round(value(data, prevValues, f.k), f.dec);
  const p = prevOf(data, prevValues, f.k);
  const manualDerived = f.derived && data.values[f.k] != null;
  let diff = '';
  if (v != null && p != null) {
    const d = round(v - p, f.dec);
    diff = `<span class="${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}">${d > 0 ? '+' : ''}${fmt(d, f.dec)} ${d > 0 ? '▲' : d < 0 ? '▼' : '–'}</span>`;
  }
  return `<tr>
    <td class="label">${esc(f.label)}${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</td>
    <td><input data-k="${f.k}" data-kind="val" class="${f.derived && !manualDerived ? 'calc' : ''}" value="${fmt(v, f.dec)}" inputmode="decimal"></td>
    <td><input data-k="${f.k}" data-kind="prev" class="prev" value="${fmt(p, f.dec)}" inputmode="decimal"></td>
    <td class="diff">${diff}</td>
    <td class="act">${manualDerived ? `<button class="icon" data-reset="${f.k}" title="Regn ut automatisk">↺</button>` : ''}<button class="icon" data-copy="${f.k}" title="Kopier">⧉</button></td></tr>`;
}

function demoHtml() {
  const D = data.demografi || {};
  const block = (key, title, pct) => {
    const list = D[key]; if (!list || !list.length) return '';
    const sum = list.reduce((a, r) => a + r.antall, 0);
    return `<div><div class="row"><b>${title}</b> <span class="muted">(${sum})</span><span class="spacer"></span><button data-demo="${key}">Kopier</button></div>
      <table class="demo">${list.map((r) => `<tr><td>${esc(r.label)}</td><td class="n">${r.antall}</td>${pct ? `<td class="p">${fmt((r.antall / sum) * 100, 1)} %</td>` : ''}</tr>`).join('')}</table></div>`;
  };
  const inner = block('alder', 'Alder', false) + block('kjonn', 'Kjønn', true) + block('kommune', 'Kommune', false);
  return `<div class="card"><h2>Demografi</h2>${inner ? `<div class="cols3">${inner}</div>` : '<p class="muted">Alder, kjønn og kommune hentes automatisk fra WinOrg når utvidelsen er koblet til.</p>'}</div>`;
}

function bind() {
  $$('input[data-k]').forEach((inp) => inp.onchange = () => {
    const { k, kind } = inp.dataset; const v = parse(inp.value);
    if (kind === 'prev') { if (v == null || v === (prevValues ? prevValues[k] : null)) delete data.prev[k]; else data.prev[k] = v; }
    else {
      if (F[k].derived) { const calc = round(value({ ...data, values: { ...data.values, [k]: null } }, prevValues, k), F[k].dec); data.values[k] = v == null || v === calc ? null : v; }
      else data.values[k] = v;
    }
    queueSave(); render();
  });
  $$('[data-t]').forEach((el) => el.oninput = () => { data[el.dataset.t] = el.value; queueSave(); });
  $$('[data-reset]').forEach((b) => b.onclick = () => { data.values[b.dataset.reset] = null; queueSave(); render(); });
  $$('[data-copy]').forEach((b) => b.onclick = () => { const f = F[b.dataset.copy]; copyText(fmt(round(value(data, prevValues, f.k), f.dec), f.dec)); });
  $$('[data-demo]').forEach((b) => b.onclick = () => {
    const k = b.dataset.demo, head = { alder: 'Alder', kjonn: 'Kjønn', kommune: 'Kommune' }[k];
    copyText(`${head}\tAntall\n` + data.demografi[k].map((r) => `${r.label}\t${r.antall}`).join('\n'), `${head} kopiert – lim inn i Canva-grafens data`);
  });
  const cc = $('#copy-chart');
  if (cc) cc.onclick = () => copyText('Dato\tMedlemmer\tBesøkende\tTotal\n' + data.chart.map((d) => [d.date.split('-').reverse().join('.'), d.medlemmer, d.besok, d.total].join('\t')).join('\n'), 'Graftabell kopiert – lim inn i Canva');
  $('#copy-all').onclick = () => copyText(overviewText(data, prevValues, ym), 'Oversikten er kopiert');
  $('#done').onchange = (e) => { data.done = e.target.checked; queueSave(); if (data.done) toast('Flott! 🎉'); };
}

export function overviewText(d, pv, month) {
  const lines = [`STATISTIKK – ${ymLabel(month)}`];
  let g = '';
  for (const f of FIELDS) {
    if (f.group !== g) { g = f.group; lines.push('', g.toUpperCase()); }
    const v = round(value(d, pv, f.k), f.dec), p = prevOf(d, pv, f.k);
    let diff = '';
    if (v != null && p != null) { const x = round(v - p, f.dec); diff = ` (${x > 0 ? '+' : ''}${fmt(x, f.dec)})`; }
    lines.push(`${f.label}: ${v == null ? '–' : fmt(v, f.dec)}${diff}`);
  }
  if (d.hoyest) lines.push('', `Høyest oppmøte: ${d.hoyest}`);
  if (d.lavest) lines.push(`Færrest oppmøte: ${d.lavest}`);
  if (d.kommentar) lines.push('', d.kommentar);
  return lines.join('\n');
}
export const hasNumbers = (d) => !!d && FIELDS.some((f) => d.values && d.values[f.k] != null);

// ---------- lagring ----------
function setState(t) { const el = $('#save-state'); if (el) el.textContent = t; }
function queueSave() { setState('Endringer…'); clearTimeout(saveTimer); saveTimer = setTimeout(doSave, 1000); }
async function doSave() {
  saveTimer = null;
  setState('Lagrer…');
  const snapshot = { ...data, final: finalValues(data, prevValues), updated_by_name: ctx.me.display_name || ctx.me.email };
  savePromise = api.saveNumbers(ctx.house.id, ym, snapshot);
  try { const r = await savePromise; row = { ...(row || {}), data: snapshot, updated_at: r.updated_at }; setState('Lagret ✓'); }
  catch (e) { console.error(e); setState('⚠ Ikke lagret – prøver igjen'); setTimeout(queueSave, 4000); }
  savePromise = null;
}
export async function flushSave() {
  if (saveTimer) { clearTimeout(saveTimer); await doSave(); }
  else if (savePromise) await savePromise.catch(() => {});
}
