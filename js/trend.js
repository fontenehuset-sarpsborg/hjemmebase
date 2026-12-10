// Utvikling over året: kurver per nøkkeltall, månedstabell og heatmap for hele året.
import * as api from './api.js';
import { FIELDS, finalValues, storeMonths } from './stats.js';
import { $, $$, esc, toast, copyText, MND, addMonth, thisMonth, safe } from './ui.js';
import { extVersion, onExtReady, fetchFromWinorg, isBusy } from './winorg-client.js';

const F = Object.fromEntries(FIELDS.map((f) => [f.k, f]));
const SHORT = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
const nf = (v, dec) => (v == null || isNaN(v) ? '–' : Number(v).toLocaleString('nb-NO', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
const CHARTS = [
  { title: 'Oppmøtesnitt per dag', keys: [['snitt_total', 'Total', '#8CB5CA'], ['snitt_medlem', 'Medlemmer', '#545454'], ['snitt_besok', 'Besøkende', '#EE7134']], dec: 1 },
  { title: 'Medlemmer', keys: [['medlemmer', 'Totalt', '#545454'], ['aktive90', 'Aktive (90d)', '#EE7134']], dec: 0 },
  { title: 'Omvisninger', keys: [['omvisninger', 'Omvisninger', '#EE7134']], dec: 0, bars: true },
  { title: 'Lunsjserveringer', keys: [['lunsj', 'Lunsj', '#8CB5CA']], dec: 0, bars: true },
  { title: 'Timesnitt pr. dag', keys: [['timesnitt', 'Timer', '#545454']], dec: 2 },
];

let ctx, year, rows = {}, status = '';
const lastDataMonth = () => addMonth(thisMonth(), -1); // siste hele måned

export async function show(c, ymHint) {
  ctx = c;
  year = year || Number((ymHint || lastDataMonth()).slice(0, 4));
  await load();
}

async function load() {
  ctx.root.innerHTML = '<div class="loading">Laster …</div>';
  const list = await api.getNumbersRange(ctx.house.id, `${year}-01`, `${year}-12`);
  rows = {};
  let prevFinal = null;
  const before = await api.getNumbers(ctx.house.id, `${year - 1}-12`);
  if (before && before.data) prevFinal = before.data.final || finalValues(before.data, null);
  for (const r of list) {
    const fin = r.data.final || finalValues(r.data, prevFinal);
    rows[r.month] = { data: r.data, v: fin };
    prevFinal = fin;
  }
  render();
}

function monthsOfYear() {
  const last = lastDataMonth();
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= last);
}

function render() {
  const months = monthsOfYear();
  const missing = months.filter((m) => !rows[m] || !rows[m].data.chart || !rows[m].data.chart.length);
  ctx.root.innerHTML = `
    <a class="back" href="#/rapport">‹ Månedsrapport</a>
    <div class="row"><h1>Utvikling ${year}</h1><span class="spacer"></span>
      <div class="monthbar"><button class="icon" data-y="-1">‹</button><b>${year}</b><button class="icon" data-y="1" ${year >= Number(lastDataMonth().slice(0, 4)) ? 'disabled' : ''}>›</button></div></div>
    <p class="sub">Tallene fra månedsrapportene samlet. Måneder som mangler kan hentes fra WinOrg.</p>
    <div class="card winorg" id="year-fetch">${fetchHtml(missing)}</div>
    <div class="trend-grid">${CHARTS.map((c, i) => `<div class="card"><h2>${esc(c.title)}</h2>${lineChart(c, months)}${c.title === 'Medlemmer' && months.filter((m) => rows[m] && rows[m].v.medlemmer != null).length < 2
      ? '<p class="muted tnote">WinOrg viser bare dagens medlemstall, så det lagres én måned om gangen når statistikken hentes. Grafen fylles ut fremover. Eldre måneder kan skrives inn for hånd under Statistikk.</p>' : ''}</div>`).join('')}</div>
    ${heatCard(months)}
    <div class="card"><div class="row"><h2 style="margin:0">Måned for måned</h2><span class="spacer"></span><button id="copy-table">Kopier tabell</button></div>
      <div class="tablewrap">${tableHtml(months)}</div></div>`;
  $$('[data-y]').forEach((b) => b.onclick = () => { year += +b.dataset.y; load(); });
  bindFetch(missing);
  $('#copy-table').onclick = () => copyText(tableTSV(months), 'Tabellen er kopiert');
  const hp = $('#yheat-png'); if (hp) hp.onclick = () => heatPNG(combinedHeat(months));
}

// ---------- henting av hele året ----------
function fetchHtml(missing) {
  if (!extVersion()) return `<div class="row"><div style="flex:1"><b>Hent hele året fra WinOrg</b><br><span class="muted">Krever Fontenehus-utvidelsen.</span></div><a class="btn" href="#/hjelp">Hjelp</a></div>`;
  const info = status || (missing.length ? `Mangler tall for ${missing.map((m) => SHORT[+m.slice(5) - 1]).join(', ')}.` : 'Alle måneder i året har tall.');
  return `<div class="row"><div style="flex:1"><b>Hent hele året fra WinOrg</b><br><span class="${isBusy() ? 'progress' : 'muted'}">${esc(info)}</span></div>
    <button class="primary" id="fetch-year" ${isBusy() || !missing.length ? 'disabled' : ''}>${isBusy() ? 'Henter …' : `Hent ${missing.length} måned${missing.length === 1 ? '' : 'er'}`}</button></div>
    <p class="muted" style="margin:8px 0 0">Oppmøte, besøk, omvisninger, lunsj, graf og heatmap lagres per måned. Det som allerede er skrevet inn, overskrives ikke. Kan ta noen minutter.</p>`;
}
function bindFetch(missing) {
  const b = $('#fetch-year');
  if (b) b.onclick = () => safe(async () => {
    const months = missing.slice();
    const ym = months[months.length - 1];
    status = 'Åpner WinOrg …'; refreshFetch(missing);
    const houses = await api.listHouses().catch(() => []);
    const h = (houses || []).find((x) => x.id === ctx.house.id);
    try {
      const r = await fetchFromWinorg({ ym, months, skipDemografi: true, aktorId: h && h.winorg_aktor_id }, (t) => { status = '⏳ ' + t; refreshFetch(missing); });
      // valgt måned (ym) lagres også – sammen med de andre, uten å overskrive
      r.months = r.months || {};
      if (!r.months[ym]) {
        // Dashbord-tallene (medlemmer o.l.) gjelder i dag – bruk dem bare for siste hele måned
        const keep = ym === lastDataMonth() ? Object.keys(r.values || {}) : ['snitt_medlem', 'snitt_besok', 'timesnitt', 'omvisninger', 'lunsj'];
        const values = Object.fromEntries(Object.entries(r.values || {}).filter(([k]) => keep.includes(k)));
        r.months[ym] = { values, chart: r.chart, heat: r.heat, hoyest: r.hoyest, lavest: r.lavest };
      }
      status = 'Lagrer …'; refreshFetch(missing);
      const n = await storeMonths(ctx.house.id, r, ctx.me.display_name || ctx.me.email, []);
      status = `✓ ${n} måned${n === 1 ? '' : 'er'} lagret.` + ((r.warnings || []).length ? ` Merknader: ${r.warnings.join(' · ')}` : '');
      await load();
    } catch (e) { status = '⚠ ' + e.message; refreshFetch(missing); }
  });
}
function refreshFetch(missing) { const el = $('#year-fetch'); if (el) { el.innerHTML = fetchHtml(missing); bindFetch(missing); } }
onExtReady(() => { if ($('#year-fetch')) render(); });

// ---------- grafer ----------
function lineChart(c, months) {
  const W = 360, H = 170, L = 34, R = 10, T = 12, B = 26;
  const series = c.keys.map(([k, label, col]) => ({ k, label, col, pts: months.map((m) => (rows[m] ? rows[m].v[k] : null)) }));
  const all = series.flatMap((s) => s.pts).filter((v) => v != null);
  if (!all.length) return '<p class="muted">Ingen tall ennå.</p>';
  const step = niceStep(Math.max(...all) / 4), max = Math.max(step, Math.ceil(Math.max(...all) / step) * step), n = 12;
  const X = (i) => L + ((W - L - R) * (i + 0.5)) / n;
  const Y = (v) => T + (H - T - B) * (1 - v / max);
  let svg = '';
  for (let v = 0; v <= max + 1e-9; v += step) {
    svg += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v ? '#eee' : '#bbb'}"/><text x="${L - 5}" y="${Y(v) + 3.5}" text-anchor="end" font-size="10" fill="#888">${nf(v, step < 1 ? 1 : 0)}</text>`;
  }
  SHORT.forEach((m, i) => { svg += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#888">${m}</text>`; });
  for (const s of series) {
    if (c.bars) {
      const bw = ((W - L - R) / n) * 0.6;
      s.pts.forEach((v, i) => { if (v != null) svg += `<rect x="${X(i) - bw / 2}" y="${Y(v)}" width="${bw}" height="${Y(0) - Y(v)}" fill="${s.col}" rx="2"><title>${SHORT[i]}: ${nf(v, c.dec)}</title></rect>`; });
    } else {
      let d = '', pen = false;
      s.pts.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)} `; pen = true; });
      svg += `<path d="${d}" fill="none" stroke="${s.col}" stroke-width="2.2" stroke-linejoin="round"/>`;
      s.pts.forEach((v, i) => { if (v != null) svg += `<circle cx="${X(i)}" cy="${Y(v)}" r="3" fill="${s.col}"><title>${SHORT[i]}: ${nf(v, c.dec)}</title></circle>`; });
    }
  }
  const legend = series.length > 1 ? `<div class="tlegend">${series.map((s) => `<span><i style="background:${s.col}"></i>${esc(s.label)}</span>`).join('')}</div>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" class="tchart">${svg}</svg>${legend}`;
}
function niceStep(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

// ---------- tabell ----------
const TABLE_KEYS = ['medlemmer', 'aktive90', 'snitt_total', 'snitt_medlem', 'snitt_besok', 'timesnitt', 'omvisninger', 'omv_rate', 'lunsj', 'jobb'];
function tableHtml(months) {
  return `<table class="ttable"><tr><th></th>${months.map((m) => `<th>${SHORT[+m.slice(5) - 1]}</th>`).join('')}</tr>
    ${TABLE_KEYS.map((k) => `<tr><td>${esc(F[k].label)}</td>${months.map((m) => `<td>${rows[m] ? nf(rows[m].v[k], F[k].dec) : '–'}</td>`).join('')}</tr>`).join('')}</table>`;
}
function tableTSV(months) {
  return ['', ...months.map((m) => SHORT[+m.slice(5) - 1])].join('\t') + '\n' +
    TABLE_KEYS.map((k) => [F[k].label, ...months.map((m) => (rows[m] ? nf(rows[m].v[k], F[k].dec) : ''))].join('\t')).join('\n');
}

// ---------- heatmap for hele året (vektet med antall åpne dager) ----------
function combinedHeat(months) {
  const heats = months.map((m) => rows[m] && rows[m].data.heat).filter(Boolean);
  if (!heats.length) return null;
  const hours = [...new Set(heats.flatMap((h) => h.hours))].sort((a, b) => a - b);
  const days = ['Man', 'Tir', 'Ons', 'Tor', 'Fre'];
  const sum = days.map(() => hours.map(() => 0)), cnt = days.map(() => hours.map(() => 0));
  const nDays = days.map(() => 0);
  for (const h of heats) {
    h.nDays.forEach((n, w) => { nDays[w] += n; });
    h.grid.forEach((row, w) => row.forEach((v, i) => {
      if (v == null) return;
      const hi = hours.indexOf(h.hours[i]);
      sum[w][hi] += v * h.nDays[w]; cnt[w][hi] += h.nDays[w];
    }));
  }
  const grid = sum.map((row, w) => row.map((s, i) => (cnt[w][i] ? s / cnt[w][i] : null)));
  const alle = hours.map((_, i) => { let s = 0, c = 0; for (let w = 0; w < 5; w++) { s += sum[w][i]; c += cnt[w][i]; } return c ? s / c : null; });
  let peak = { v: -1 };
  grid.forEach((row, w) => row.forEach((v, i) => { if (v != null && v > peak.v) peak = { v, dag: days[w], time: hours[i] }; }));
  return { hours, days, grid, alle, nDays, peak, months: heats.length };
}
const STOPS = [[255, 248, 240], [244, 166, 50], [232, 112, 42], [110, 40, 12]];
function heatColor(t) {
  t = Math.max(0, Math.min(1, t)) * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(t)), f = t - i;
  const c = STOPS[i].map((v, k) => Math.round(v + (STOPS[i + 1][k] - v) * f));
  return { bg: `rgb(${c})`, fg: t / (STOPS.length - 1) > 0.5 ? '#fff' : '#1d1d1b' };
}
const hh = (h) => String(h).padStart(2, '0');
function heatCard(months) {
  const H = combinedHeat(months);
  if (!H) return `<div class="card"><h2>Aktivitet gjennom dagen – hele året</h2><p class="muted">Ingen heatmap-data ennå. Hent fra WinOrg.</p></div>`;
  const max = Math.max(...H.grid.flat().filter((v) => v != null), 1);
  const cell = (v) => { if (v == null) return '<td></td>'; const c = heatColor(v / max); return `<td style="background:${c.bg};color:${c.fg}">${nf(v, 1)}</td>`; };
  return `<div class="card"><div class="row"><h2 style="margin:0">Aktivitet gjennom dagen – ${year}</h2><span class="spacer"></span><button id="yheat-png">Last ned bilde</button></div>
    <p class="muted">Snitt antall medlemmer på huset per time, basert på ${H.months} måned${H.months === 1 ? '' : 'er'} (${H.nDays.reduce((a, b) => a + b, 0)} dager).${H.peak.v > 0 ? ` Travlest: <b>${H.peak.dag} kl. ${hh(H.peak.time)}–${hh(H.peak.time + 1)}</b>.` : ''}</p>
    <div class="heatwrap"><table class="heat"><tr><th></th>${H.hours.map((h) => `<th>${hh(h)}</th>`).join('')}</tr>
    ${H.grid.map((r, w) => `<tr><th>${H.days[w]}</th>${r.map(cell).join('')}</tr>`).join('')}
    <tr class="alle"><th>Snitt</th>${H.alle.map(cell).join('')}</tr></table></div></div>`;
}
function heatPNG(H) {
  if (!H) return;
  const S = 3, cw = 46, ch = 34, left = 64, top = 70, gap = 3;
  const Wd = left + H.hours.length * (cw + gap) + 16, Ht = top + 6 * (ch + gap) + 50;
  const cv = document.createElement('canvas'); cv.width = Wd * S; cv.height = Ht * S;
  const x = cv.getContext('2d'); x.scale(S, S);
  x.fillStyle = '#fff'; x.fillRect(0, 0, Wd, Ht);
  x.fillStyle = '#1d1d1b'; x.font = 'bold 16px system-ui, sans-serif'; x.fillText(`Aktivitet gjennom dagen – ${year}`, 12, 26);
  x.fillStyle = '#777'; x.font = '12px system-ui, sans-serif'; x.fillText('Snitt antall medlemmer på huset per time', 12, 44);
  const max = Math.max(...H.grid.flat().filter((v) => v != null), 1);
  x.textAlign = 'center'; x.font = '11px system-ui, sans-serif';
  H.hours.forEach((h, i) => x.fillText(hh(h), left + i * (cw + gap) + cw / 2, top - 8));
  [...H.grid.map((r, w) => [H.days[w], r]), ['Snitt', H.alle]].forEach(([lab, r], ri) => {
    const y = top + ri * (ch + gap) + (ri === 5 ? 10 : 0);
    x.textAlign = 'left'; x.fillStyle = '#1d1d1b'; x.font = (ri === 5 ? 'bold ' : '') + '12px system-ui, sans-serif'; x.fillText(lab, 12, y + ch / 2 + 4);
    r.forEach((v, i) => {
      if (v == null) return;
      const c = heatColor(v / max), cx = left + i * (cw + gap);
      x.fillStyle = c.bg; x.beginPath(); x.roundRect(cx, y, cw, ch, 4); x.fill();
      x.fillStyle = c.fg; x.textAlign = 'center'; x.font = '12px system-ui, sans-serif'; x.fillText(nf(v, 1), cx + cw / 2, y + ch / 2 + 4);
    });
  });
  const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `aktivitet-gjennom-dagen-${year}.png`; a.click();
}
