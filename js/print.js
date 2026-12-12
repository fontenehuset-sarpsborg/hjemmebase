// Månedsrapport som ferdige A4-sider (lagres som PDF via nettleserens «Skriv ut»).
// Layouten følger Canva-originalen målt i pt.
import * as api from './api.js';
import { FIELDS, value, prevOf, finalValues, emptyData } from './stats.js';
import { esc, ymLabel, addMonth, MND } from './ui.js';
import { htmlToItems, htmlToPlain } from './richtext.js';

const W = 595.5;
const F = Object.fromEntries(FIELDS.map((f) => [f.k, f]));
const nf = (v, dec) => (v == null || isNaN(v) ? '–' : Number(v).toLocaleString('nb-NO', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace('−', '-'));
const round = (v, d) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const nfv = (v, dec) => nf(v, v != null && Number.isInteger(v) ? 0 : dec);

// ---------- små byggeklosser ----------
const T = (x, y, cls, html, style = '') => `<div class="abs ${cls}" style="left:${x}pt;top:${y}pt;${style}">${html}</div>`;
const TR = (right, y, cls, html) => `<div class="abs ${cls}" style="right:${(W - right).toFixed(1)}pt;top:${y}pt">${html}</div>`;
const card = (x, y, w, h) => `<div class="cbox" style="left:${x}pt;top:${y}pt;width:${w}pt;height:${h}pt"></div>`;
const rule = (x, y, w) => `<div class="rule" style="left:${x}pt;top:${y}pt;width:${w}pt"></div>`;
function tri(x, y, dir, big) {
  if (!dir) return '';
  const w = big ? 21.8 : 10.7, h = big ? 19 : 9.3;
  const pts = dir > 0 ? `0,${h} ${w / 2},0 ${w},${h}` : `0,0 ${w},0 ${w / 2},${h}`;
  return `<svg class="tri" style="left:${x}pt;top:${y}pt;width:${w}pt;height:${h}pt" viewBox="0 0 ${w} ${h}"><polygon points="${pts}" fill="${dir > 0 ? '#FFBD59' : '#FF3131'}"/></svg>`;
}
/** Pil som står i teksten og midtstilles på sifrenes høyde (ca. 0,36 em over grunnlinjen), uansett skrift og størrelse */
function triIn(dir, big, gap) {
  const w = big ? 21.8 : 10.7, h = big ? 19 : 9.3;
  if (!dir) return `<span style="display:inline-block;width:${w + gap}pt"></span>`;
  const pts = dir > 0 ? `0,${h} ${w / 2},0 ${w},${h}` : `0,0 ${w},0 ${w / 2},${h}`;
  return `<svg class="tri-in" style="width:${w}pt;height:${h}pt;margin-left:${gap}pt;vertical-align:calc(0.36em - ${h / 2}pt)" viewBox="0 0 ${w} ${h}"><polygon points="${pts}" fill="${dir > 0 ? '#FFBD59' : '#FF3131'}"/></svg>`;
}
function diffOf(cur, prev, dec) {
  if (cur == null || prev == null) return null;
  const d = round(cur - prev, dec);
  return { d, dir: d > 0 ? 1 : d < 0 ? -1 : 0 };
}
const diffText = (x, dec, big, pct) => {
  if (!x) return '';
  const s = nf(Math.abs(x.d), dec) + (pct ? ' %' : '');
  if (x.dir === 0) return big ? '± 0' : '±0';
  return (x.dir > 0 ? (big ? '+ ' : '+') : '– ') + s;
};

function header(ctx, n) {
  const logo = ctx.logo ? `<img class="logo" src="${esc(ctx.logo)}" alt="">` : `<div class="logo-text">${esc(ctx.houseTop)}<span>${esc(ctx.houseBottom)}</span></div>`;
  return logo +
    TR(553.5, 34.5, 'hdr-month', esc(ymLabel(ctx.ym))) +
    (ctx.presentedBy ? TR(553.5, 51.6, 'hdr-by', esc(ctx.presentedBy)) : '') +
    '<div class="hdr-line"></div>' +
    (n > 1 ? TR(553.5, 808.6, 'pgno', String(n)) : '');
}

// ---------- side 1: forsiden ----------
function frontPage(ctx) {
  const d = ctx.stats, pv = ctx.prevValues;
  const v = (k) => round(value(d, pv, k), F[k].dec);
  const p = (k) => prevOf(d, pv, k);
  const df = (k) => diffOf(v(k), p(k), F[k].dec);
  const month = MND[+ctx.ym.slice(5, 7) - 1];
  let h = header(ctx, 1);
  h += T(43, 90.8, 'title', `Månedlig rapport, <span class="m">${month[0].toUpperCase() + month.slice(1)}</span>`);

  // Totalt antall medlemmer
  h += card(42.9, 144.3, 248.1, 65.9);
  h += T(56.7, 156.5, 't10', 'Totalt antall medlemmer') + T(56.7, 175.8, 'v20', nf(v('medlemmer'), 0));
  const dm = df('medlemmer'); h += TR(260.7 + 21.8, 175.8, 'd20', diffText(dm, 0, true) + triIn(dm && dm.dir, true, 6.1));

  // Oppmøtesnitt
  h += card(305.4, 144.3, 248.1, 253.2);
  const big = (y, label, k, heavy) => {
    const x = df(k);
    return T(319.2, y, heavy ? 'h10' : 't10', label) + T(319.2, y + 19.3, 'v20', nf(v(k), 2)) +
      TR(514.2 + 21.8, y + 19.3, 'd20', diffText(x, 2, true) + triIn(x && x.dir, true, 5.7));
  };
  h += big(156.5, 'Totalt oppmøtesnitt siste 30 dager', 'snitt_total', true);
  h += `<div class="bar" style="left:320pt;top:213.5pt;width:214.8pt"></div>`;
  h += big(232.1, 'Medlems oppmøtesnitt siste 30 dager', 'snitt_medlem');
  h += big(286.6, 'Besøks oppmøtesnitt siste 30 dager', 'snitt_besok');
  h += T(320.1, 343.7, 'note', 'Besøkende inkluderer potensielle medlemmer på omvisning eller prøvedag, støttekontakter, møtevirksomhet og andre besøkende som blir invitert til huset.');

  // Nøkkeltall
  h += card(43.7, 224.4, 248.1, 173.1) + T(56.7, 238.9, 'h12', 'Nøkkeltall');
  const rowsK = [['Timesnitt pr. dag siste 30 d', 'timesnitt'], ['Antall omvisninger', 'omvisninger'], ['Omvisning til medlems-rate', 'omv_rate', true], ['Lunsjserveringer', 'lunsj']];
  rowsK.forEach(([label, k, pct], i) => {
    const y = 274.5 + i * 33.43, x = df(k);
    h += T(56.7, y, 't10', label) + TR(232 + 10.7, y, 'h10', nf(v(k), F[k].dec) + (pct && v(k) != null ? ' %' : '') + triIn(x && x.dir, false, 5.4)) +
      T(248.4, pct ? y + 1.2 : y, pct ? 'd8' : 'd10', diffText(x, F[k].dec, false, pct));
    if (i < 3) h += rule(56.7, y + 22.4, 219.5);
  });

  // Oppmøte over tid
  h += card(43, 409.6, 511, 251.8) + T(56.7, 422.5, 'h12', 'Oppmøte over tid');
  h += chart(ctx);
  if (d.hoyest) h += T(56.7, 627.3, 't10', `Høyest oppmøte: ${esc(d.hoyest)}`);
  if (d.lavest) h += TR(539.3, 627.3, 't10', `Færrest oppmøte: ${esc(d.lavest)}`);

  // Medlemsstatistikk + Sykefravær
  const small = (x0, title, rows, vRight, triX, dX) => {
    let s = card(x0, 673.4, 248.1, 144.9) + T(x0 + 13.8, 687.8, 'h12', title);
    rows.forEach(([label, k, pct], i) => {
      const y = 723.4 + i * 33.4, x = df(k);
      s += T(x0 + 13.8, y, 't10', label) + TR(triX + 10.7, y, 'h10', nfv(v(k), F[k].dec) + (pct && v(k) != null ? ' %' : '') + triIn(x && x.dir, false, triX - vRight)) +
        T(dX, y + 1.5, 'd8', x ? diffText({ ...x, d: x.d }, Number.isInteger(x.d) ? 0 : F[k].dec, false, false) : '');
      if (i < rows.length - 1) s += rule(x0 + 13.8, y + 22.8, 219.5);
    });
    return s;
  };
  h += small(42.9, 'Medlemsstatistikk', [['Aktive medlemmer (90d)', 'aktive90'], ['Medlemmer ut i jobb/studie', 'jobb'], ['Medlemmer i rehabilitering', 'rehab']], 237.6, 242.8, 259.2);
  h += small(305.9, 'Sykefravær, ansatte', [['Sykefravær dager', 'syk_dager'], ['Sykefravær i prosent', 'syk_pst', true], ['Dager med vikar', 'vikar']], 500.6, 505.8, 522.2);
  return `<div class="page"><div class="pg">${h}</div></div>`;
}

function chart(ctx) {
  const c = (ctx.stats.chart || []);
  const x0 = 94.9, x1 = 522.7, y0 = 458.9, y1 = 592.7;
  let h = `<div class="legend"><span><i style="background:#545454"></i>Medlemmer</span><span><i style="background:#EE7134"></i>Besøkende</span><span><i style="background:#8CB5CA"></i>Total</span></div>`;
  if (!c.length) return h + T(250, 520, 't10', '<span style="color:#999">Ingen oppmøtedata</span>');
  const max = Math.max(10, Math.ceil(Math.max(...c.map((d) => d.total)) / 10) * 10);
  const X = (i) => x0 + (i * (x1 - x0)) / Math.max(1, c.length - 1);
  const Y = (v) => y1 - (v * (y1 - y0)) / max;
  let svg = '';
  for (let t = 0; t <= max; t += 10) {
    svg += `<line x1="${x0}" x2="${x1}" y1="${Y(t)}" y2="${Y(t)}" stroke="${t === 0 ? '#000' : '#d9d9d9'}" stroke-width="${t === 0 ? 0.8 : 0.5}"/>`;
    h += TR(88, Y(t) - 6.3, 't10', String(t));
  }
  const line = (k, col) => `<polyline fill="none" stroke="${col}" stroke-width="2.3" stroke-linejoin="round" points="${c.map((d, i) => `${X(i).toFixed(1)},${Y(d[k]).toFixed(1)}`).join(' ')}"/>` +
    c.map((d, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(d[k]).toFixed(1)}" r="3.1" fill="${col}"/>`).join('');
  svg += line('total', '#8CB5CA') + line('medlemmer', '#545454') + line('besok', '#EE7134');
  const dd = (iso) => iso.split('-').reverse().join('.');
  h += T(79.3, 597.6, 't10', dd(c[0].date)) + TR(530.5, 597.6, 't10', dd(c[c.length - 1].date));
  return h + `<svg class="chart" style="width:${W}pt;height:842.25pt" viewBox="0 0 ${W} 842.25">${svg}</svg>`;
}


// ---------- side 2: demografi ----------
const AGE_COLORS = ['#4F7CF6', '#A78BFA', '#F4B66A', '#FFDA5B', '#F2777E', '#E97AC8', '#5DD6D0', '#66C47A', '#7BA84A', '#9AA5B1'];
const GENDER_COLORS = { Kvinne: '#4F86F7', Mann: '#B596F7', Transperson: '#F5B466', 'Ikke oppgitt': '#FFDA5B' };
const HEAT = [[255, 248, 240], [244, 166, 50], [232, 112, 42], [110, 40, 12]];
function heatCol(t) {
  t = Math.max(0, Math.min(1, t)) * (HEAT.length - 1);
  const i = Math.min(HEAT.length - 2, Math.floor(t)), f = t - i;
  const c = HEAT[i].map((v, k) => Math.round(v + (HEAT[i + 1][k] - v) * f));
  return { bg: `rgb(${c})`, fg: t / (HEAT.length - 1) > 0.5 ? '#fff' : '#1d1d1b' };
}
const hh = (h) => String(h).padStart(2, '0');

function ageChart(list) {
  if (!list || !list.length) return T(60, 280, 't10', '<span style="color:#999">Ingen aldersdata</span>');
  const x0 = 60, x1 = 286, yTop = 224.5, yBase = 350.9;
  const max = Math.max(5, Math.ceil(Math.max(...list.map((r) => r.antall)) / 5) * 5);
  const Y = (v) => yBase - (v * (yBase - yTop)) / max;
  let svg = '', h = '';
  for (let t = 0; t <= max; t += 5) {
    svg += `<line x1="${x0}" x2="${x1}" y1="${Y(t)}" y2="${Y(t)}" stroke="${t ? '#e3e3e3' : '#999'}" stroke-width="0.5"/>`;
    h += TR(56.7, Y(t) - 4, 't6', String(t));
  }
  const slot = (x1 - x0) / list.length, bw = Math.min(17, slot * 0.66);
  list.forEach((r, i) => {
    const cx = x0 + slot * (i + 0.5);
    svg += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${Y(r.antall).toFixed(1)}" width="${bw.toFixed(1)}" height="${(yBase - Y(r.antall)).toFixed(1)}" fill="${AGE_COLORS[i % AGE_COLORS.length]}" rx="1"/>`;
    h += `<div class="abs t6" style="left:${(cx - slot / 2).toFixed(1)}pt;width:${slot.toFixed(1)}pt;top:353.5pt;text-align:center">${esc(r.label)}</div>`;
  });
  return h + `<svg class="chart" style="width:${W}pt;height:842.25pt" viewBox="0 0 ${W} 842.25">${svg}</svg>`;
}

const GENDER_ORDER = ['Kvinne', 'Mann', 'Transperson', 'Ikke oppgitt'];
function genderChart(list0) {
  if (!list0 || !list0.length) return '';
  const list = list0.slice().sort((a, b) => ((GENDER_ORDER.indexOf(a.label) + 1) || 99) - ((GENDER_ORDER.indexOf(b.label) + 1) || 99));
  const sum = list.reduce((a, r) => a + r.antall, 0) || 1;
  const cx = 436.5, cy = 267, R = 86, r0 = 43;
  let a = -Math.PI / 2, svg = '', h = '';
  const pt = (ang, rad) => [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
  // tegnforklaring
  h += `<div class="glegend">${list.map((r) => `<span><i class="dot" style="background:${GENDER_COLORS[r.label] || '#ccc'}"></i>${esc(r.label)}</span>`).join('')}</div>`;
  let smallShown = false;
  list.forEach((r) => {
    const frac = r.antall / sum, a2 = a + frac * Math.PI * 2;
    const large = a2 - a > Math.PI ? 1 : 0;
    const [x1, y1] = pt(a, R), [x2, y2] = pt(a2, R), [x3, y3] = pt(a2, r0), [x4, y4] = pt(a, r0);
    svg += `<path d="M${x1},${y1} A${R},${R} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${r0},${r0} 0 ${large} 0 ${x4},${y4} Z" fill="${GENDER_COLORS[r.label] || '#ccc'}"/>`;
    const small = frac < 0.05;
    if (frac >= 0.015 && !(small && smallShown)) {
      if (small) smallShown = true;
      const mid = (a + a2) / 2, top = Math.sin(mid) < -0.7, [lxp, lyp] = pt(mid, top ? R + 4 : R + 14);
      const right = Math.cos(mid) >= 0.2, left = Math.cos(mid) <= -0.2;
      const pct = (frac * 100).toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %';
      const style = right ? `left:${lxp.toFixed(1)}pt` : left ? `right:${(W - lxp).toFixed(1)}pt;text-align:right` : `left:${(lxp - 30).toFixed(1)}pt;width:60pt;text-align:center`;
      h += `<div class="abs t7" style="${style};top:${(lyp - (top ? 21 : 7)).toFixed(1)}pt;line-height:8.5pt">${esc(r.label)}<br>${pct}</div>`;
    }
    a = a2;
  });
  return h + `<svg class="chart" style="width:${W}pt;height:842.25pt" viewBox="0 0 ${W} 842.25">${svg}</svg>`;
}

function heatTable(H) {
  if (!H) return T(56.7, 470, 't10', '<span style="color:#999">Hent fra WinOrg for å få aktivitet gjennom dagen.</span>');
  const max = Math.max(...H.grid.flat().filter((v) => v != null), 1);
  const left = 101, right = 525, cols = H.hours.length, gap = 2.8;
  const cw = (right - left - gap * (cols - 1)) / cols, ch = 24, top = 448;
  let h = '';
  H.hours.forEach((hr, i) => { h += `<div class="abs t7 c-mut" style="left:${(left + i * (cw + gap)).toFixed(1)}pt;width:${cw.toFixed(1)}pt;top:${top - 13}pt;text-align:center">${hh(hr)}</div>`; });
  const rows = [...H.grid.map((r, w) => [H.days[w], r]), ['Snitt', H.alle]];
  rows.forEach(([lab, r], ri) => {
    const y = top + ri * (ch + gap) + (ri === 5 ? 8 : 0);
    h += T(62, y + 6.5, ri === 5 ? 'h8' : 't8', esc(lab));
    r.forEach((v, i) => {
      if (v == null) return;
      const c = heatCol(v / max);
      h += `<div class="hcell" style="left:${(left + i * (cw + gap)).toFixed(1)}pt;top:${y}pt;width:${cw.toFixed(1)}pt;height:${ch}pt;background:${c.bg};color:${c.fg}">${nf(v, 1)}</div>`;
    });
  });
  return h;
}

function demoPage(ctx, n) {
  const d = ctx.stats, D = d.demografi || {};
  const v = round(value(d, ctx.prevValues, 'medlemmer'), 0);
  let h = header(ctx, n) + T(43, 90.8, 'title light', 'Demografi');
  h += card(42.9, 144.3, 248.1, 65.9) + T(56.7, 156.5, 't10', 'Totalt antall medlemmer') + T(56.7, 175.8, 'v20', nf(v, 0));
  h += ageChart(D.alder) + genderChart(D.kjonn);
  h += card(46.6, 380.8, 507.4, 247.1) + T(56.7, 393.8, 'h12', 'Aktivitet gjennom dagen') + T(56.7, 408.9, 't10', 'Snitt antall medlemmer på huset pr. time') + heatTable(d.heat);
  // kommuner
  h += card(46.6, 646, 248.1, 101.1) + T(56.7, 656, 'h12', 'Kommunefordeling');
  let kl = (D.kommune || []).slice();
  if (kl.length > 3) { const rest = kl.slice(2); kl = kl.slice(0, 2).concat([{ label: `Andre (${rest.length})`, antall: rest.reduce((a, r) => a + r.antall, 0) }]); }
  kl.forEach((r, i) => {
    const y = 675.8 + i * 24.5;
    h += T(56.7, y, 't10', esc(r.label)) + TR(276.2, y, 'h10', String(r.antall));
    if (i < kl.length - 1) h += rule(56.7, y + 17.6, 219.5);
  });
  // savner dere data?
  h += `<div class="missbox"><svg viewBox="0 0 24 24" width="28" height="28"><circle cx="10" cy="10" r="6.5" fill="none" stroke="#1f6f8b" stroke-width="2.2"/><rect x="7" y="9" width="1.8" height="4" fill="#EE7134"/><rect x="9.4" y="7" width="1.8" height="6" fill="#FFBD59"/><rect x="11.8" y="8" width="1.8" height="5" fill="#EE7134"/><line x1="15" y1="15" x2="21" y2="21" stroke="#1f6f8b" stroke-width="2.6" stroke-linecap="round"/></svg>
    <b>Savner dere data?</b><span>Gi oss gjerne beskjed om hva som<br>kunne vært interessant og få med!</span></div>`;
  if (d.demo_note) h += `<div class="abs t10 wrap" style="left:53.7pt;top:758pt;width:245pt">${esc(d.demo_note)}</div>`;
  const avvik = (D.alder || []).find((r) => r.label === 'Avvik*');
  if (avvik && avvik.antall) h += `<div class="abs t8 wrap" style="left:313.7pt;top:758.2pt;width:236pt"><b>*Avvik</b> gjelder ${avvik.antall} medlemsregistrering${avvik.antall === 1 ? '' : 'er'} som mangler eller har ugyldig fødselsdato i WinOrg.</div>`;
  return `<div class="page demo"><div class="pg">${h}</div></div>`;
}

// ---------- avdelingssider ----------
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>');
const MARK = /^\s*([•*·▪◦○\-–]|\d+[.)]|o(?=\s))\s*/;

function blockItems(b, big) {
  const items = [];
  const title = (b.title || '').trim();
  const text = (b.text || '').replace(/\r/g, '');
  if (!text.trim()) return items;
  if (title) items.push({ k: 'h', html: inline(title), big });
  if (b.html != null) {
    items.push(...htmlToItems(b.html));
  } else if (b.type === 'tekst') {
    text.trim().split(/\n\s*\n/).forEach((para, i) => items.push({ k: 'p', html: inline(para.trim()), cont: i === 0 }));
  } else {
    let n = 0;
    text.split('\n').filter((l) => l.trim()).forEach((l) => {
      // nivå: «- » = 2, «-- » = 3 (eller innrykk med 2/4 mellomrom)
      const m = l.match(/^(\s*)(-+|[◦○])?/);
      const dashes = m[2] ? (m[2][0] === '-' ? m[2].length : 1) : 0;
      const level = Math.min(3, 1 + Math.max(dashes, Math.floor(m[1].replace(/\t/g, '  ').length / 2)));
      const t = l.replace(/^\s*(-+|[•*·▪◦○–]|\d+[.)])?\s*/, '').trim();
      if (b.type === 'nummerert' && level === 1) n++;
      items.push({ k: 'li', html: inline(t), level, n: b.type === 'nummerert' && level === 1 ? n : null });
    });
  }
  // Overpunkt med underpunkter blir fete, med luft før hver ny gruppe (som i Canva-originalen)
  const lis = items.filter((x) => x.k === 'li');
  const nested = lis.some((x) => x.level > 1);
  lis.forEach((x, i) => {
    if (nested && x.level === 1 && lis[i + 1] && lis[i + 1].level > 1) x.parent = true;
    if (nested && x.level === 1 && i > 0) x.gap = true;
  });
  return items;
}

function projectBox(b) {
  const src = b.html != null ? htmlToPlain(b.html, { bullets: false }) : (b.text || '');
  const rows = src.split('\n').map((l) => l.replace(MARK, '').trim()).filter(Boolean).map((l) => {
    let m = l.match(/^(.+?)\s*(\(.+\))\s*$/);
    if (m) return `<b>${inline(m[1])}</b> ${inline(m[2])}`;
    m = l.match(/^(.+?)\s*(?::|\s[–-]\s)\s*(.+)$/);
    if (m) return `<b>${inline(m[1])}</b> (${inline(m[2])})`;
    return `<b>${inline(l)}</b>`;
  });
  return { k: 'box', html: `<div class="bh">${inline(b.title)}</div>${rows.map((r) => `<div class="row">${r}</div>`).join('')}` };
}

// Fet linje alene = overskrift
const BOLDLINE = /^\s*<(b|strong)>([\s\S]*?)<\/\1>\s*(<br>\s*)?$/i;
function markParents(items) {
  const lis = items.filter((x) => x.k === 'li');
  const nested = lis.some((x) => x.level > 1);
  lis.forEach((x, i) => {
    if (nested && x.level === 1 && lis[i + 1] && lis[i + 1].level > 1) x.parent = true;
    if (nested && x.level === 1 && i > 0 && items[items.indexOf(x) - 1].k === 'li') x.gap = true;
  });
  return items;
}
/** Én tekstboks -> seksjoner delt på overskrifter */
function singleSections(b) {
  const secs = [];
  let curSec = null;
  for (const it of htmlToItems(b.html != null ? b.html : '')) {
    const m = it.k === 'p' && it.html.match(BOLDLINE);
    if (m && m[2].replace(/<[^>]+>/g, '').trim().length <= 90) {
      curSec = { title: m[2].replace(/<[^>]+>/g, '').trim(), items: [{ k: 'h', html: m[2].trim() }] };
      secs.push(curSec);
    } else {
      if (!curSec) { curSec = { title: '', items: [] }; secs.push(curSec); }
      curSec.items.push(it);
    }
  }
  return secs.filter((x) => x.items.some((i) => i.k !== 'h'));
}

function deptColumns(section) {
  const blocks = ((section && section.blocks) || []).filter((b) => !b.skip && (b.text || '').trim());
  const L = [], R = [];
  if (blocks.length === 1 && !(blocks[0].title || '').trim()) {
    for (const sec of singleSections(blocks[0])) {
      if (/oppgaver og aktive prosjekter/i.test(sec.title)) {
        const plain = sec.items.filter((i) => i.k !== 'h').map((i) => i.html.replace(/<[^>]+>/g, '')).join('\n');
        R.push([projectBox({ title: sec.title, text: plain })]);
      } else L.push(markParents(sec.items));
    }
    return { L, R, flow: true };
  }
  for (const b of blocks) {
    if (b.col == 2) {
      if (/oppgaver og aktive prosjekter/i.test(b.title || '')) R.push([projectBox(b)]);
      else R.push(blockItems(b, true));
    } else L.push(blockItems(b, false));
  }
  return { L, R, flow: false };
}

function deptPageShell(ctx, dep, n) {
  return `<div class="page"><div class="pg">${header(ctx, n)}${T(43, 90.8, 'title', esc(String(dep.name || '').toLocaleUpperCase('nb')))}${dep.subtitle ? T(43, 135.4, 'subtitle', `(${esc(dep.subtitle)})`) : ''}
    <div class="col l flow"></div><div class="col r flow"></div></div></div>`;
}

function itemEl(it) {
  const el = document.createElement('div');
  if (it.k === 'h') { el.className = 'fh' + (it.big ? ' big' : ''); el.innerHTML = it.html; }
  else if (it.k === 'p') { el.className = 'fp'; el.innerHTML = it.html; }
  else if (it.k === 'li') { el.className = 'li' + (it.level >= 2 ? ' l' + it.level : '') + (it.n ? ' num' : ''); if (it.n) el.dataset.n = it.n; if (it.parent) el.classList.add('parent'); if (it.gap) el.classList.add('gap'); el.innerHTML = it.html; }
  else if (it.k === 'box') { el.className = 'box'; el.innerHTML = it.html; }
  return el;
}

// Legg avdelingens innhold inn side for side; ny side når en kolonne er full.
function paginateDept(container, ctx, dep, section, startNo) {
  const { L, R, flow } = deptColumns(section);
  const pages = [];
  const newPage = () => {
    const tmp = document.createElement('div');
    tmp.innerHTML = deptPageShell(ctx, dep, startNo + pages.length);
    const page = tmp.firstElementChild;
    container.appendChild(page);
    pages.push({ page, l: page.querySelector('.col.l'), r: page.querySelector('.col.r') });
  };
  newPage();
  // flow: venstre kolonne, så høyre, så neste side
  const fill = (sections, side) => {
    let pi = 0;
    const next = () => {
      if (flow && side === 'l') side = 'r';
      else { pi++; if (flow) side = 'l'; }
      if (!pages[pi]) newPage();
    };
    for (const items of sections) {
      let firstInSection = true;
      for (let j = 0; j < items.length; j++) {
        const it = items[j];
        let col = pages[pi][side];
        const el = itemEl(it);
        if (flow && side === 'r' && it.k === 'h') el.classList.add('big');
        if (firstInSection && it.k !== 'p' && it.k !== 'li') el.classList.add('fsec');
        else if (firstInSection) el.classList.add('fsec');
        if (!col.childElementCount) el.classList.add('first');
        col.appendChild(el);
        // Overskrift skal ikke stå alene nederst: test med neste element også
        let extra = null;
        if (it.k === 'h' && items[j + 1]) { extra = itemEl(items[j + 1]); col.appendChild(extra); }
        const overflow = col.scrollHeight > col.clientHeight + 0.5;
        if (extra) extra.remove();
        if (overflow && col.childElementCount > 1) {
          el.remove();
          next();
          col = pages[pi][side];
          el.classList.remove('fsec'); el.classList.add('first');
          if (it.k === 'p') el.classList.add('cont');
          col.appendChild(el);
        }
        firstInSection = false;
      }
    }
  };
  if (flow) { fill(R, 'r'); fill(L, 'l'); } // én boks: prosjektboksen øverst til høyre, teksten flyter rundt
  else { fill(L, 'l'); fill(R, 'r'); }
  return pages.length;
}

// ---------- inngang ----------
export async function show(ctx0, ym) {
  const root = ctx0.root;
  root.innerHTML = '<div class="loading">Lager rapporten …</div>';
  const houseId = ctx0.house.id;
  const [houses, allDeps, sections, cur, prev] = await Promise.all([
    api.listHouses().catch(() => []), api.listDepartmentsAll(houseId).catch(() => api.listDepartments(houseId)), api.getMonth(houseId, ym),
    api.getNumbers(houseId, ym), api.getNumbers(houseId, addMonth(ym, -1)),
  ]);
  const departments = api.monthDepartments(allDeps, ym, sections);  // avdelingene den måneden, med navnet de hadde
  const house = (houses || []).find((h) => h.id === houseId) || { name: ctx0.house.name };
  const stats = { ...emptyData(), ...(cur ? cur.data : {}) };
  const prevValues = prev && prev.data ? (prev.data.final || finalValues(prev.data, null)) : null;
  const words = (house.name || '').trim().split(/\s+/);
  const ctx = {
    ym, stats, prevValues,
    logo: (house.logos && house.logos.tertiar) || (/sarpsborg/i.test(house.name || '') ? 'assets/logos/sarpsborg/tertiar.svg' : null),
    houseTop: (words.slice(0, -1).join(' ') || house.name || '').toUpperCase(), houseBottom: (words.length > 1 ? words[words.length - 1] : '').toUpperCase(),
    presentedBy: house.report_presented_by || (/sarpsborg/i.test(house.name || '') ? 'Presentert av Nørds-gruppa' : ''),
  };
  root.innerHTML = `
    <div class="rp-toolbar">
      <a class="back" href="#/rapport" style="margin:0">‹ Tilbake</a><span class="spacer"></span>
      <span class="muted">${esc(ymLabel(ym))}</span>
      <button id="rp-print-demo">Skriv ut bare demografi</button>
      <button class="primary" id="rp-print">Lagre som PDF / skriv ut</button>
    </div>
    <div class="rp-wrap"><div class="rp" id="rp"></div></div>`;
  document.getElementById('rp-print').onclick = () => window.print();
  document.getElementById('rp-print-demo').onclick = () => {
    if (!document.querySelector('.rp .page.demo')) { alert('Det finnes ingen demografi for denne måneden ennå. Hent fra WinOrg under Statistikk.'); return; }
    document.body.classList.add('only-demo');
    const off = () => { document.body.classList.remove('only-demo'); window.removeEventListener('afterprint', off); };
    window.addEventListener('afterprint', off);
    window.print();
  };
  const rp = document.getElementById('rp');
  const hasDemo = !!(stats.heat || (stats.demografi && Object.keys(stats.demografi).length));
  rp.innerHTML = frontPage(ctx) + (hasDemo ? demoPage(ctx, 2) : '');
  try { await document.fonts.ready; } catch (_) { /* */ }
  let n = hasDemo ? 3 : 2;
  for (const dep of departments) {
    const sec = sections[dep.id];
    if (!sec || !(sec.blocks || []).some((b) => !b.skip && (b.text || '').trim())) continue;
    n += paginateDept(rp, ctx, dep, sec, n);
  }
  document.title = `Månedsrapport ${ymLabel(ym)}`;
}

// For testing uten app
export const _internals = { frontPage, demoPage, paginateDept, deptColumns };
