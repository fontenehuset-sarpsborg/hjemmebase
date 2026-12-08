// Månedsrapport som ferdige A4-sider (lagres som PDF via nettleserens «Skriv ut»).
// Layouten følger Canva-originalen målt i pt.
import * as api from './api.js';
import { FIELDS, value, prevOf, finalValues, emptyData } from './stats.js';
import { esc, ymLabel, addMonth, MND } from './ui.js';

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
  const dm = df('medlemmer'); h += TR(254.6, 175.8, 'd20', diffText(dm, 0, true)) + tri(260.7, 174, dm && dm.dir, true);

  // Oppmøtesnitt
  h += card(305.4, 144.3, 248.1, 253.2);
  const big = (y, label, k, heavy) => {
    const x = df(k);
    return T(319.2, y, heavy ? 'h10' : 't10', label) + T(319.2, y + 19.3, 'v20', nf(v(k), 2)) +
      TR(508.5, y + 19.3, 'd20', diffText(x, 2, true)) + tri(514.2, y + 17.5, x && x.dir, true);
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
    h += T(56.7, y, 't10', label) + TR(226.6, y, 'h10', nf(v(k), F[k].dec) + (pct && v(k) != null ? ' %' : '')) +
      tri(232, y + 0.3, x && x.dir, false) + T(248.4, pct ? y + 1.2 : y, pct ? 'd8' : 'd10', diffText(x, F[k].dec, false, pct));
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
      s += T(x0 + 13.8, y, 't10', label) + TR(vRight, y, 'h10', nfv(v(k), F[k].dec) + (pct && v(k) != null ? ' %' : '')) +
        tri(triX, y + 0.2, x && x.dir, false) + T(dX, y + 1.5, 'd8', x ? diffText({ ...x, d: x.d }, Number.isInteger(x.d) ? 0 : F[k].dec, false, false) : '');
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

// ---------- avdelingssider ----------
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>');
const MARK = /^\s*([•*·▪◦○\-–]|\d+[.)]|o(?=\s))\s*/;

function blockItems(b, big) {
  const items = [];
  const title = (b.title || '').trim();
  const text = (b.text || '').replace(/\r/g, '');
  if (!text.trim()) return items;
  if (title) items.push({ k: 'h', html: inline(title), big });
  if (b.type === 'tekst') {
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
    const lis = items.filter((x) => x.k === 'li');
    const nested = lis.some((x) => x.level > 1);
    lis.forEach((x, i) => {
      if (nested && x.level === 1 && lis[i + 1] && lis[i + 1].level > 1) x.parent = true;
      if (nested && x.level === 1 && i > 0) x.gap = true;
    });
  }
  return items;
}

function projectBox(b) {
  const rows = (b.text || '').split('\n').map((l) => l.replace(MARK, '').trim()).filter(Boolean).map((l) => {
    let m = l.match(/^(.+?)\s*(\(.+\))\s*$/);
    if (m) return `<b>${inline(m[1])}</b> ${inline(m[2])}`;
    m = l.match(/^(.+?)\s*(?::|\s[–-]\s)\s*(.+)$/);
    if (m) return `<b>${inline(m[1])}</b> (${inline(m[2])})`;
    return `<b>${inline(l)}</b>`;
  });
  return { k: 'box', html: `<div class="bh">${inline(b.title)}</div>${rows.map((r) => `<div class="row">${r}</div>`).join('')}` };
}

function deptColumns(section) {
  const blocks = ((section && section.blocks) || []).filter((b) => !b.skip && (b.text || '').trim());
  const L = [], R = [];
  for (const b of blocks) {
    if (b.col == 2) {
      if (/oppgaver og aktive prosjekter/i.test(b.title || '')) R.push([projectBox(b)]);
      else R.push(blockItems(b, true));
    } else L.push(blockItems(b, false));
  }
  return { L, R };
}

function deptPageShell(ctx, dep, n) {
  return `<div class="page"><div class="pg">${header(ctx, n)}${T(43, 90.8, 'title', esc(dep.name))}${dep.subtitle ? T(43, 135.4, 'subtitle', `(${esc(dep.subtitle)})`) : ''}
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
  const { L, R } = deptColumns(section);
  const pages = [];
  const newPage = () => {
    const tmp = document.createElement('div');
    tmp.innerHTML = deptPageShell(ctx, dep, startNo + pages.length);
    const page = tmp.firstElementChild;
    container.appendChild(page);
    pages.push({ page, l: page.querySelector('.col.l'), r: page.querySelector('.col.r') });
  };
  newPage();
  const fill = (sections, side) => {
    let pi = 0;
    for (const items of sections) {
      let firstInSection = true;
      for (let j = 0; j < items.length; j++) {
        const it = items[j];
        let col = pages[pi][side];
        const el = itemEl(it);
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
          pi++;
          if (!pages[pi]) newPage();
          col = pages[pi][side];
          el.classList.remove('fsec'); el.classList.add('first');
          if (it.k === 'p') el.classList.add('cont');
          col.appendChild(el);
        }
        firstInSection = false;
      }
    }
  };
  fill(L, 'l');
  fill(R, 'r');
  return pages.length;
}

// ---------- inngang ----------
export async function show(ctx0, ym) {
  const root = ctx0.root;
  root.innerHTML = '<div class="loading">Lager rapporten …</div>';
  const houseId = ctx0.house.id;
  const [houses, departments, sections, cur, prev] = await Promise.all([
    api.listHouses().catch(() => []), api.listDepartments(houseId), api.getMonth(houseId, ym),
    api.getNumbers(houseId, ym), api.getNumbers(houseId, addMonth(ym, -1)),
  ]);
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
      <button class="primary" id="rp-print">Lagre som PDF / skriv ut</button>
    </div>
    <div class="rp-wrap"><div class="rp" id="rp"></div></div>`;
  document.getElementById('rp-print').onclick = () => window.print();
  const rp = document.getElementById('rp');
  rp.innerHTML = frontPage(ctx);
  try { await document.fonts.ready; } catch (_) { /* */ }
  let n = 2;
  for (const dep of departments) {
    const sec = sections[dep.id];
    if (!sec || !(sec.blocks || []).some((b) => !b.skip && (b.text || '').trim())) continue;
    n += paginateDept(rp, ctx, dep, sec, n);
  }
  document.title = `Månedsrapport ${ymLabel(ym)}`;
}

// For testing uten app
export const _internals = { frontPage, paginateDept, deptColumns };
