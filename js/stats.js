// Statistikk: tallene på rapportens forside (side 1) og demografi.
// Tallene kan skrives inn for hånd, og fylles senere automatisk fra WinOrg via utvidelsen.
import * as api from './api.js';
import { $, $$, esc, toast, copyText, ymLabel, addMonth, fmtTime, safe } from './ui.js';
import { extVersion, onExtReady, fetchFromWinorg } from './winorg-client.js';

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
// Sykefraværet fylles inn på avdelingssiden til Admin og ledelse (der de som har tallene skriver)
export const SICK = 'Sykefravær, ansatte';

/** Sykefravær-boksen på avdelingssiden. Lagrer i samme tall som statistikken. */
export async function mountSickCard(host, c, month) {
  const [cur, prev] = await Promise.all([api.getNumbers(c.house.id, month), api.getNumbers(c.house.id, addMonth(month, -1))]);
  const d = { ...emptyData(), ...(cur ? cur.data : {}) };
  d.values = { ...(d.values || {}) };
  const pv = prev && prev.data ? (prev.data.final || finalValues(prev.data, null)) : null;
  const fields = FIELDS.filter((f) => f.group === SICK);
  const draw = () => {
    host.innerHTML = `<div class="card sick-card"><h2>${SICK}</h2><table class="stats"><tr><th></th><th>Denne</th><th>Forrige</th><th>Endring</th></tr>
      ${fields.map((f) => { const v = d.values[f.k] ?? null, p = prevOf(d, pv, f.k); const x = v != null && p != null ? round(v - p, f.dec) : null;
        return `<tr><td class="label">${esc(f.label)}</td><td><input data-sk="${f.k}" value="${fmt(v, f.dec)}" inputmode="decimal"></td><td class="prev-ro">${fmt(p, f.dec) || '–'}</td>
          <td class="diff">${x == null ? '' : `<span class="${x > 0 ? 'up' : x < 0 ? 'down' : 'flat'}">${x > 0 ? '+' : ''}${fmt(x, f.dec)}</span>`}</td></tr>`; }).join('')}
      </table><span class="muted sick-state"></span></div>`;
    $$('[data-sk]', host).forEach((inp) => inp.onchange = async () => {
      d.values[inp.dataset.sk] = parse(inp.value);
      const st = $('.sick-state', host); st.textContent = 'Lagrer …';
      try {
        const now = await api.getNumbers(c.house.id, month);   // hent nyeste, så vi ikke overskriver statistikken
        const nd = { ...emptyData(), ...(now ? now.data : {}) };
        nd.values = { ...(nd.values || {}), [inp.dataset.sk]: d.values[inp.dataset.sk] };
        nd.final = finalValues(nd, pv);
        await api.saveNumbers(c.house.id, month, nd);
        Object.assign(d, nd); draw(); $('.sick-state', host).textContent = 'Lagret ✓';
      } catch (e) { console.error(e); st.textContent = '⚠ Ikke lagret'; }
    });
  };
  draw();
}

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

let ctx, ym, row, data, prevValues, saveTimer, savePromise, houseRow;
let ext = { running: false, text: '' };
onExtReady(() => refreshWinorg());

export async function show(c, month) {
  ctx = c; ym = month;
  const [cur, prev, prev2] = await Promise.all([api.getNumbers(ctx.house.id, ym), api.getNumbers(ctx.house.id, addMonth(ym, -1)), api.getNumbers(ctx.house.id, addMonth(ym, -2))]);
  row = cur;
  houseRow = ((await api.listHouses().catch(() => [])) || []).find((h) => h.id === ctx.house.id) || null;
  data = { ...emptyData(), ...(cur ? cur.data : {}) };
  prevValues = prev && prev.data ? { ...(prev.data.final || finalValues(prev.data, null)) } : null;
  // Omvisning til medlems-rate for forrige måned: regnes ut fra måneden før den hvis den mangler
  if (prevValues && prevValues.omv_rate == null) {
    const p2 = prev2 && prev2.data ? (prev2.data.final || finalValues(prev2.data, null)) : null;
    const pd = { ...emptyData(), ...prev.data };
    prevValues.omv_rate = round(value(pd, p2, 'omv_rate'), 1);
  }
  render();
}

// Alle gjeldende verdier (lagres som «forrige» for neste måned)
export function finalValues(d, pv) {
  return Object.fromEntries(FIELDS.map((f) => [f.k, round(value(d, pv, f.k), f.dec)]));
}

function render() {
  const groups = [...new Set(FIELDS.map((f) => f.group))].filter((g) => g !== SICK);
  ctx.root.innerHTML = `
    <a class="back" href="#/rapport">‹ Alle avdelinger</a>
    <div class="row" style="align-items:flex-end">
      <div style="flex:1"><h1>STATISTIKK</h1><p class="sub" style="margin:0">Tall til rapportens forside – ${esc(ymLabel(ym).toLowerCase())}</p></div>
      <div class="save-state" id="save-state">${row ? 'Lagret ' + fmtTime(row.updated_at) : ''}</div>
    </div>
    <div class="card winorg" id="winorg">${winorgHtml()}</div>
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
    ${heatHtml()}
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


function winorgHtml() {
  if (!extVersion()) return `<div class="row"><div style="flex:1"><b>Hent tall automatisk fra WinOrg</b><br>
    <span class="muted">Krever Fontenehus-utvidelsen i Chrome eller Edge på denne PC-en. Den tar et par minutter å installere, én gang.</span></div>
    <a class="btn primary" href="download/fontenehus-utvidelse.zip" download>Last ned</a><a class="btn" href="#/hjelp">Hjelp</a></div>`;
  const f = data && data.fetched;
  const last = f ? `<span class="muted">Sist hentet ${fmtTime(f.at)}${f.warnings && f.warnings.length ? ` · ${f.warnings.length} merknad(er)` : ''}</span>` : '<span class="muted">Henter medlemstall, oppmøte, besøk, lunsj, graf og demografi. Du kan rette tallene etterpå.</span>';
  const warn = f && f.warnings && f.warnings.length && !ext.running ? `<details class="warnlist"><summary>Merknader fra hentingen</summary><ul>${f.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>` : '';
  return `<div class="row"><div style="flex:1"><b>Hent fra WinOrg</b><br>${ext.running ? `<span class="progress">⏳ ${esc(ext.text || 'Starter …')}</span>` : ext.text ? `<span class="err">${esc(ext.text)}</span>` : last}</div>
    <button class="primary" id="fetch-winorg" ${ext.running ? 'disabled' : ''}>${ext.running ? 'Henter …' : 'Hent fra WinOrg'}</button><a class="btn" href="#/hjelp">Hjelp</a></div>${warn}`;
}
function refreshWinorg() {
  const el = $('#winorg'); if (!el) return;
  el.innerHTML = winorgHtml();
  const b = $('#fetch-winorg');
  if (b) b.onclick = startFetch;
}
async function startFetch() {
  ext.running = true; ext.text = 'Åpner WinOrg …'; refreshWinorg();
  const needPrev = !prevValues || ['snitt_medlem', 'snitt_besok', 'timesnitt', 'omvisninger', 'lunsj'].some((k) => prevValues[k] == null && data.prev[k] == null);
  const myYm = ym;
  try {
    const r = await fetchFromWinorg({ ym, needPrev, aktorId: houseRow && houseRow.winorg_aktor_id }, (t) => { ext.text = t; refreshWinorg(); });
    ext.running = false; ext.text = '';
    // Lagre også andre måneder som ble hentet (f.eks. forrige måned som manglet)
    const saved = await storeMonths(ctx.house.id, r, ctx.me.display_name || ctx.me.email, [myYm]).catch(() => 0);
    if (saved && ym === myYm) {
      const prev = await api.getNumbers(ctx.house.id, addMonth(ym, -1));
      if (prev && prev.data) prevValues = prev.data.final || finalValues(prev.data, null);
    }
    if (ym === myYm) applyResult(r, saved);
  } catch (e) {
    ext.running = false; ext.text = '⚠ ' + e.message; refreshWinorg(); toast('Hentingen stoppet');
  }
}

/** Lagre månedene i et henteresultat uten å overskrive det som allerede er skrevet inn. Returnerer antall lagrede måneder. */
export async function storeMonths(houseId, result, byName, skip = []) {
  const list = Object.keys(result.months || {}).filter((m) => !skip.includes(m)).sort();
  let saved = 0;
  for (const m of list) {
    const mr = result.months[m];
    const [cur, prev] = await Promise.all([api.getNumbers(houseId, m), api.getNumbers(houseId, addMonth(m, -1))]);
    const d = { ...emptyData(), ...(cur ? cur.data : {}) };
    d.values = { ...(d.values || {}) };
    Object.entries(mr.values || {}).forEach(([k, v]) => { if (v != null && d.values[k] == null) d.values[k] = v; });
    if (!(d.chart && d.chart.length) && mr.chart && mr.chart.length) d.chart = mr.chart;
    if (!d.heat && mr.heat) d.heat = mr.heat;
    if (!d.hoyest && mr.hoyest) d.hoyest = mr.hoyest;
    if (!d.lavest && mr.lavest) d.lavest = mr.lavest;
    if (!d.fetched) d.fetched = { at: result.fetchedAt, warnings: ['Hentet automatisk fra WinOrg sammen med en annen måned. Medlemstall fra dashbordet kan ikke hentes bakover i tid.'] };
    const pv = prev && prev.data ? (prev.data.final || finalValues(prev.data, null)) : null;
    d.final = finalValues(d, pv);
    d.updated_by_name = d.updated_by_name || byName;
    await api.saveNumbers(houseId, m, d);
    saved++;
  }
  return saved;
}
function applyResult(r, savedOther = 0) {
  Object.entries(r.values || {}).forEach(([k, v]) => { if (v != null) data.values[k] = v; });
  if (r.chart && r.chart.length) data.chart = r.chart;
  if (r.hoyest) data.hoyest = r.hoyest;
  if (r.lavest) data.lavest = r.lavest;
  if (r.demografi) data.demografi = { ...(data.demografi || {}), ...r.demografi };
  if (r.heat) data.heat = r.heat;
  let prevFilled = 0;
  Object.entries(r.prevValues || {}).forEach(([k, v]) => {
    if (v != null && data.prev[k] == null && !(prevValues && prevValues[k] != null)) { data.prev[k] = v; prevFilled++; }
  });
  data.fetched = { at: r.fetchedAt, warnings: [...(r.warnings || []), ...(r.info || []),
    ...(prevFilled ? [`Forrige måned manglet tall – ${prevFilled} felt er hentet fra WinOrg (medlemstall må fylles inn for hånd).`] : []),
    ...(savedOther ? [`${savedOther} tidligere måned(er) som manglet, er lagret automatisk.`] : []),
    ...(r.diag || []).map((d) => 'Teknisk: ' + d)] };
  if (r.aktorId && houseRow && !houseRow.winorg_aktor_id && ctx.me.superadmin) {
    api.updateHouse(houseRow.id, { winorg_aktor_id: r.aktorId }).then(() => { houseRow.winorg_aktor_id = r.aktorId; }).catch(() => {});
  }
  render(); queueSave();
  toast(r.warnings && r.warnings.length ? 'Hentet – se merknader' : 'Tallene er hentet fra WinOrg ✓');
}

// ---------- heatmap: aktivitet gjennom dagen ----------
const STOPS = [[255, 248, 240], [244, 166, 50], [232, 112, 42], [110, 40, 12]];
function heatColor(t) {
  t = Math.max(0, Math.min(1, t)) * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(t)), f = t - i;
  const c = STOPS[i].map((v, k) => Math.round(v + (STOPS[i + 1][k] - v) * f));
  return { bg: `rgb(${c})`, fg: t / (STOPS.length - 1) > 0.5 ? '#fff' : '#1d1d1b' };
}
const hh = (h) => String(h).padStart(2, '0');
function heatHtml() {
  const H = data.heat;
  if (!H) return '';
  const max = Math.max(...H.grid.flat().filter((v) => v != null), 1);
  const cell = (v) => { if (v == null) return '<td></td>'; const c = heatColor(v / max); return `<td style="background:${c.bg};color:${c.fg}">${fmt(v, 1)}</td>`; };
  return `<div class="card"><div class="row"><h2 style="margin:0">Aktivitet gjennom dagen</h2><span class="spacer"></span><button id="heat-png">Last ned bilde</button></div>
    <p class="muted">Snitt antall medlemmer på huset per time.${H.peak && H.peak.v > 0 ? ` Travlest: <b>${esc(H.peak.dag)} kl. ${hh(H.peak.time)}–${hh(H.peak.time + 1)}</b>.` : ''}</p>
    <div class="heatwrap"><table class="heat"><tr><th></th>${H.hours.map((h) => `<th>${hh(h)}</th>`).join('')}</tr>
    ${H.grid.map((r, w) => `<tr><th>${esc(H.days[w])}</th>${r.map(cell).join('')}</tr>`).join('')}
    <tr class="alle"><th>Snitt</th>${H.alle.map(cell).join('')}</tr></table></div></div>`;
}
function heatPNG() {
  const H = data.heat; if (!H) return;
  const S = 3, cw = 46, ch = 34, left = 64, top = 70, gap = 3;
  const W = left + H.hours.length * (cw + gap) + 16, Ht = top + 6 * (ch + gap) + 50;
  const cv = document.createElement('canvas'); cv.width = W * S; cv.height = Ht * S;
  const x = cv.getContext('2d'); x.scale(S, S);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, Ht);
  x.fillStyle = '#1d1d1b'; x.font = 'bold 16px system-ui, sans-serif'; x.fillText('Aktivitet gjennom dagen', 12, 26);
  x.fillStyle = '#777'; x.font = '12px system-ui, sans-serif'; x.fillText('Snitt antall medlemmer på huset per time', 12, 44);
  const max = Math.max(...H.grid.flat().filter((v) => v != null), 1);
  x.textAlign = 'center'; x.font = '11px system-ui, sans-serif';
  H.hours.forEach((h, i) => x.fillText(hh(h), left + i * (cw + gap) + cw / 2, top - 8));
  [...H.grid.map((r, w) => [H.days[w], r]), ['Snitt', H.alle]].forEach(([lab, r], ri) => {
    const y = top + ri * (ch + gap) + (ri === 5 ? 10 : 0);
    x.textAlign = 'left'; x.fillStyle = '#1d1d1b'; x.font = (ri === 5 ? 'bold ' : '') + '12px system-ui, sans-serif';
    x.fillText(lab, 12, y + ch / 2 + 4);
    r.forEach((v, i) => {
      if (v == null) return;
      const c = heatColor(v / max), cx = left + i * (cw + gap);
      x.fillStyle = c.bg; x.beginPath(); x.roundRect(cx, y, cw, ch, 4); x.fill();
      x.fillStyle = c.fg; x.textAlign = 'center'; x.font = '12px system-ui, sans-serif'; x.fillText(fmt(v, 1), cx + cw / 2, y + ch / 2 + 4);
    });
  });
  const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `aktivitet-gjennom-dagen-${ym}.png`; a.click();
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
  return `<div class="card"><h2>Demografi</h2>${inner ? `<div class="cols3">${inner}</div>` : '<p class="muted">Alder, kjønn og kommune hentes automatisk med «Hent fra WinOrg».</p>'}
    <label style="margin-top:12px">Merknad under kommunefordelingen <span class="muted">(valgfritt)</span>
      <input type="text" data-t="demo_note" value="${esc(data.demo_note || '')}" placeholder="F.eks. To medlemmer har fått unntak fra bosteds-regler grunnet særskilte forhold."></label></div>`;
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
  refreshWinorg();
  const hp = $('#heat-png'); if (hp) hp.onclick = heatPNG;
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
