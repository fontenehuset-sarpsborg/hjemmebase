// Leser en gammel månedsrapport (PDF fra Canva-malen) og gjør den om til tall og avdelingstekst i Kontor.
// Ren tolkning: tar imot tekstbiter med posisjon ({ s, x, y, size, bold }) per side og returnerer et forslag
// som vises i forhåndsvisningen før noe lagres. Grafer kan ikke leses (de er tegninger i PDF-en).

const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const LABELS = [
  ['medlemmer', /^Totalt antall medlemmer/i],
  ['snitt_medlem', /^Medlems\s*oppmøtesnitt/i],
  ['snitt_besok', /^Besøks\s*oppmøtesnitt/i],
  ['snitt_total', /^Totalt oppmøtesnitt/i],
  ['timesnitt', /^Timesnitt/i],
  ['omvisninger', /^Antall omvisninger/i],
  ['omv_rate', /^Omvisning til medlems/i],
  ['lunsj', /^Lunsjserveringer/i],
  ['aktive90', /^Aktive medlemmer/i],
  ['jobb', /^Medlemmer ut i jobb/i],
  ['rehab', /^Medlemmer i rehab/i],
  ['syk_dager', /^Sykefravær dager/i],
  ['syk_pst', /^Sykefravær i prosent/i],
  ['vikar', /^Dager med vikar/i],
];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Tekstbiter på samme linje som ligger tett sammen, slås sammen til segmenter */
function segments(items, gap = 9) {
  const rows = [];
  [...items].sort((a, b) => a.y - b.y || a.x - b.x).forEach((it) => {
    if (!it.s.trim()) return;
    const r = rows.find((q) => Math.abs(q.y - it.y) < 2.2);
    if (r) r.items.push(it); else rows.push({ y: it.y, items: [it] });
  });
  const segs = [];
  rows.forEach((r) => {
    r.items.sort((a, b) => a.x - b.x);
    let cur = null;
    r.items.forEach((it) => {
      if (cur && it.x - cur.x2 < gap && Math.abs(it.size - cur.size) < 3) { cur.s += (it.x - cur.x2 > 1.2 && !/\s$/.test(cur.s) && !/^\s/.test(it.s) ? ' ' : '') + it.s; cur.x2 = it.x2; cur.bold = cur.bold && it.bold; }
      else { cur = { s: it.s, x: it.x, x2: it.x2, y: r.y, size: it.size, bold: it.bold }; segs.push(cur); }
    });
  });
  segs.forEach((g) => { g.s = g.s.replace(/\s+/g, ' ').trim(); });
  return segs;
}
/** «– 1.41», «+ 80,8 %», «24,86», «2 %» → tall */
function nums(str) {
  const out = [];
  const re = /([+–\-−]?)\s*(\d+(?:[.,]\d+)?)\s*%?/g; let m;
  while ((m = re.exec(str))) {
    let v = parseFloat(m[2].replace(',', '.'));
    if (m[1] && m[1] !== '+') v = -v;
    out.push({ v, signed: !!m[1] });
  }
  return out;
}

export function monthOf(pages) {
  for (const p of pages) for (const it of p.items) {
    const m = it.s.match(/\b(januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember)\s+(\d{4})\b/i);
    if (m && it.y < 80) return `${m[2]}-${String(MONTHS.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}`;
  }
  return null;
}

// ---------- side 1: nøkkeltall ----------
function parseNumbers(page) {
  const segs = segments(page.items);
  const labels = [];
  segs.forEach((g) => { const L = LABELS.find(([, re]) => re.test(g.s)); if (L) labels.push({ k: L[0], g }); });
  const values = {}, prev = {};
  labels.forEach(({ k, g }) => {
    const same = segs.filter((x) => x !== g && Math.abs(x.y - g.y) < 3 && x.x > g.x && /\d/.test(x.s));
    const nextLabelX = Math.min(...labels.filter((l) => l.g !== g && Math.abs(l.g.y - g.y) < 3 && l.g.x > g.x).map((l) => l.g.x), Infinity);
    let pool = same.filter((x) => x.x < nextLabelX).sort((a, b) => a.x - b.x);
    // tallet i labelen selv («Timesnitt pr. dag siste 30 d 3,96»)
    const rest = g.s.replace(LABELS.find(([kk]) => kk === k)[1], '').replace(/siste 30 (d|dager)\b/i, '').replace(/\(90d\)/, '');
    let ns = nums(rest);
    if (!pool.length && !ns.length) {
      // stort tall under labelen (toppkortene)
      pool = segs.filter((x) => x.size >= 15 && x.y > g.y && x.y - g.y < 45 && x.x >= g.x - 6 && x.x < g.x + 230).sort((a, b) => a.y - b.y || a.x - b.x);
      const y0 = pool.length ? pool[0].y : 0; pool = pool.filter((x) => Math.abs(x.y - y0) < 3);
      // endringen kan stå litt mindre ved siden av
      if (pool.length) pool = pool.concat(segs.filter((x) => !pool.includes(x) && Math.abs(x.y - y0) < 8 && x.x > pool[0].x && x.x < g.x + 230 && /\d/.test(x.s)));
    }
    ns = ns.concat(nums(pool.map((x) => x.s).join('  ')));
    if (!ns.length) return;
    values[k] = ns[0].v;
    if (ns[1] && ns[1].signed) prev[k] = Math.round((ns[0].v - ns[1].v) * 1000) / 1000;
  });
  const find = (re) => { const g = segs.find((x) => re.test(x.s)); return g ? g.s.replace(re, '').trim() : ''; };
  return { values, prev, hoyest: find(/^Høyest oppmøtte?:?\s*/i), lavest: find(/^Færrest oppmøtte?:?\s*/i) };
}

// ---------- side 2: demografi ----------
function parseDemo(page) {
  const segs = segments(page.items);
  const out = { kommune: [], kjonn: [], note: '' };
  const kh = segs.find((g) => /^Kommunefordeling/i.test(g.s));
  if (kh) {
    const rows = {};
    segs.filter((g) => g.y > kh.y + 4 && g.y < kh.y + 110 && g.x < 300 && g !== kh).forEach((g) => { const k = Math.round(g.y); (rows[k] = rows[k] || []).push(g); });
    Object.values(rows).forEach((r) => {
      const t = r.sort((a, b) => a.x - b.x).map((g) => g.s).join(' ');
      const m = t.match(/^([A-ZÆØÅ][\wæøåÆØÅ .\-]+?)\s+(\d+)$/);
      if (m) out.kommune.push({ label: m[1].trim(), antall: +m[2] });
    });
  }
  // kjønn: små etiketter med prosent rett under
  ['Kvinne', 'Mann', 'Transperson', 'Ikke oppgitt'].forEach((lab) => {
    for (const g of segs.filter((x) => x.size < 9 && x.s === lab)) {
      const p = segs.filter((x) => /%$/.test(x.s) && x.y > g.y && x.y - g.y < 16 && Math.abs(x.x - g.x) < 30).sort((a, b) => a.y - b.y)[0];
      if (p) { out.kjonn.push({ label: lab, pct: parseFloat(p.s.replace(',', '.')) }); break; }
    }
  });
  out.note = segs.filter((g) => g.y > 745 && g.y < 800 && g.x < 300).sort((a, b) => a.y - b.y).map((g) => g.s).join(' ').trim();
  const tot = segs.find((g) => /^Totalt antall medlemmer/i.test(g.s));
  if (tot) { const v = segs.find((x) => x.size >= 15 && x.y > tot.y && x.y - tot.y < 45 && Math.abs(x.x - tot.x) < 30); if (v) out.medlemmer = nums(v.s)[0] && nums(v.s)[0].v; }
  return out;
}

// ---------- avdelingssider ----------
const CONNECT = /(\s(og|i|til|av|med|for|på|om|ved|fra|at|som|en|et|de|den|det|har|er|å|vedr\.?|samt|eller)|,|-|–)$/i;
const ABBR = /\b(St|ca|nr|vedr|bl\.a|f\.eks|jf|evt|mht)\.$/i;
const NUMSTART = /^\d{1,2}[.)](?!\d)\s*\S/;
function columnHtml(segs, base) {
  // linjer i rekkefølge; overskrift = fet og minst 11 pt; fet 10 pt = uthevet punkt
  const lines = segs.sort((a, b) => a.y - b.y || a.x - b.x);
  const right = lines.length ? Math.max(...lines.map((l) => l.x2)) : 0;
  const entries = [];
  let cur = null;
  lines.forEach((l, i) => {
    const ind = Math.max(0, l.x - base);
    const head = l.bold && l.size >= 11;
    const prev = lines[i - 1];
    const near = prev && l.y - prev.y < 17;
    const sameInd = cur && Math.abs(ind - cur.ind) < 3;
    const cont = cur && !head && !cur.head && near && l.bold === cur.bold && (
      (ind > cur.ind + 3 && ind - cur.ind < 16 && NUMSTART.test(cur.text) && !NUMSTART.test(l.s)) ||
      (sameInd && !NUMSTART.test(l.s) && (/^[a-zæøå(«"]/.test(l.s) || CONNECT.test(cur.text) || ABBR.test(cur.text)) && !/[:]$/.test(cur.text)));
    if (cont) { cur.text += (/[a-zæøå]-$/i.test(cur.text) ? '' : ' ') + l.s; return; }
    cur = { text: l.s, ind, head, bold: l.bold && !head, y: l.y };
    entries.push(cur);
  });
  // innrykk → nivå, regnet for hver overskrift for seg (0 = avsnitt, 1.. = punktliste)
  let html = '';
  const stack = [];   // ['ul'|'ol', ...]
  const open = (n, type) => {
    while (stack.length > n) html += `</${stack.pop()}>`;
    if (stack.length === n && n > 0 && stack[n - 1] !== type) { html += `</${stack.pop()}>`; }
    while (stack.length < n) { const t = stack.length === n - 1 ? type : 'ul'; html += `<${t}>`; stack.push(t); }
  };
  let sec = [], lastHead = null;
  const flush = () => {
    const steps = [...new Set(sec.map((e) => Math.round(e.ind / 8)))].sort((a, b) => a - b);
    sec.forEach((e) => {
      let lvl = steps.indexOf(Math.round(e.ind / 8));
      if (steps[0] > 0) lvl += 1;       // alt er innrykket: laveste innrykk er også punkter
      const num = NUMSTART.test(e.text);
      const txt = num ? e.text.replace(/^\d{1,2}[.)]\s*/, '') : e.text;
      const t = e.bold ? `<b>${esc(txt)}</b>` : esc(txt);
      if (lvl <= 0 && !num) { open(0); html += `<p>${t}</p>`; }
      else { open(Math.max(1, lvl), num ? 'ol' : 'ul'); html += `<li>${t}</li>`; }
    });
    sec = [];
  };
  entries.forEach((e) => {
    if (e.head) { if (lastHead === e.text && !sec.length) return; flush(); open(0); html += `<p><b>${esc(e.text)}</b></p>`; lastHead = e.text; return; }
    lastHead = null;
    sec.push(e);
  });
  flush(); open(0);
  return html;
}
function parseDept(page) {
  const segs = segments(page.items, 6);
  const title = segs.filter((g) => g.size >= 26).sort((a, b) => a.y - b.y)[0];
  const sub = title ? segs.find((g) => g.size >= 16 && g.size < 26 && g.y > title.y && g.y - title.y < 70) : null;
  const body = segs.filter((g) => g !== title && g !== sub && g.y > (sub || title || { y: 120 }).y + 4 && g.y < 795 && !/^Side \d+$|^\d+$/.test(g.s) && g.size < 26);
  const mid = page.width / 2 - 10;
  const left = body.filter((g) => g.x < mid), right = body.filter((g) => g.x >= mid);
  const baseOf = (l) => (l.length ? Math.min(...l.map((g) => g.x)) : 0);
  const html = columnHtml(left, baseOf(left)) + columnHtml(right, baseOf(right));
  return { title: title ? title.s : '', subtitle: sub ? sub.s.replace(/^\(|\)$/g, '') : '', html };
}

/** pages: [{ width, height, items: [{ s, x, x2, y, size, bold }] }] (y fra toppen) */
export function parseReport(pages) {
  const res = { month: monthOf(pages), numbers: null, demo: null, depts: [] };
  pages.forEach((p, i) => {
    const big = p.items.filter((it) => it.size >= 26).map((it) => it.s).join(' ');
    if (/Månedlig rapport|Nøkkeltall/i.test(big) || p.items.some((it) => /^Nøkkeltall$/i.test(it.s.trim()))) { res.numbers = parseNumbers(p); return; }
    if (/^Demografi/i.test(big.trim())) { res.demo = parseDemo(p); return; }
    const d = parseDept(p);
    if (!d.title && !d.html) return;
    const last = res.depts[res.depts.length - 1];
    if (last && (!d.title || d.title === last.title)) { last.html += d.html; last.pages.push(i + 1); }
    else res.depts.push({ ...d, pages: [i + 1] });
  });
  return res;
}

// ---------- koble PDF-overskrift til avdeling i Kontor ----------
const words = (s) => String(s || '').toLowerCase().replace(/&/g, ' og ').replace(/[^a-zæøå0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['og', 'and', 'for', 'med'].includes(w));
export function matchDept(d, departments) {
  let best = null, bs = 0;
  departments.forEach((dep) => {
    const a = new Set(words(dep.name + ' ' + (dep.subtitle || '')));
    const t = words(d.title), s = words(d.subtitle);
    let sc = t.filter((w) => a.has(w)).length * 3 + s.filter((w) => a.has(w)).length;
    if (words(dep.name).join(' ') === t.join(' ')) sc += 10;
    if (sc > bs) { bs = sc; best = dep; }
  });
  return best;
}

// ---------- pdf.js: PDF-fil → sider med tekstbiter ----------
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
const WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
export async function readPdf(file) {
  const pdfjs = await import(/* @vite-ignore */ PDFJS);
  pdfjs.GlobalWorkerOptions.workerSrc = WORKER;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    await page.getOperatorList();   // laster skriftene, så vi ser hvilke som er fete
    const tc = await page.getTextContent();
    const fontName = (f) => { try { const o = page.commonObjs.get(f); return (o && o.name) || ''; } catch { return ''; } };
    const items = tc.items.filter((it) => it.str != null).map((it) => {
      const [a, b, , , e, f] = it.transform;
      const size = Math.hypot(a, b);
      const fn = fontName(it.fontName) + ' ' + ((tc.styles[it.fontName] || {}).fontFamily || '');
      return { s: it.str, x: e, x2: e + it.width, y: vp.height - f, size: Math.round(size * 10) / 10, bold: /heavy|bold|black|semibold|medium/i.test(fn) && !/book|regular|light/i.test(fn.split(' ')[0]) };
    });
    pages.push({ width: vp.width, height: vp.height, items });
  }
  return pages;
}
