// Automatiske sjekker av det som er synlig på skjermen akkurat nå. Kjøres av run.py i nettleseren.
// Gir tall og eksempler; vurderingen gjør UX-agentene (se docs/UX-AGENTER.md).
(({ mobile, jargon }) => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const label = (el) => ((el.labels && el.labels[0] && el.labels[0].innerText) || el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.value || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim();
  const short = (s) => (s.length > 50 ? s.slice(0, 49) + '…' : s);
  const where = (el) => { const r = el.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)}`; };

  // farger og kontrast (WCAG)
  // alle fargeformater (rgb, color-mix, oklab …) gjøres om via et lite lerret
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { if (!c || c === 'transparent') return null; const m = c.match(/^rgba?\(([^)]+)\)$/); if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] == null ? 1 : p[3] }; }
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c && c.a > 0.5) return c; if (getComputedStyle(e).backgroundImage !== 'none') return null; } return { r: 255, g: 255, b: 255, a: 1 }; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

  const inter = [...document.querySelectorAll('button, a[href], [role=button], input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter(vis);
  const small = [], noName = [];
  for (const el of inter) {
    const r = el.getBoundingClientRect();
    const name = label(el);
    if (!name && !el.querySelector('img[alt]:not([alt=""])')) noName.push({ tag: el.tagName.toLowerCase(), cls: (el.className || '').toString().slice(0, 40), at: where(el) });
    const min = mobile ? 44 : 24;
    if ((r.width < min || r.height < min) && !['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) small.push({ text: short(name || '(uten navn)'), w: Math.round(r.width), h: Math.round(r.height), at: where(el) });
  }
  const fields = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea')].filter(vis);
  const unlabeled = fields.filter((f) => !(f.labels && f.labels.length) && !f.getAttribute('aria-label') && !f.closest('label')).map((f) => ({ placeholder: f.getAttribute('placeholder') || '', type: f.type, at: where(f) }));

  // tekst: størrelse og kontrast
  const tiny = [], lowContrast = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set(); let words = 0, textNodes = 0;
  while (walker.nextNode()) {
    const t = walker.currentNode; const txt = t.textContent.replace(/\s+/g, ' ').trim();
    if (!txt) continue; const el = t.parentElement; if (!el || seen.has(el) || !vis(el)) continue; seen.add(el); textNodes++;
    words += txt.split(' ').length;
    const s = getComputedStyle(el), fs = parseFloat(s.fontSize);
    if (fs < (mobile ? 14 : 12) && txt.length > 2) tiny.push({ text: short(txt), px: fs });
    const fg = rgb(s.color), bg = bgOf(el);
    if (fg && bg) { const c = ratio(fg, bg), big = fs >= 24 || (fs >= 18.6 && +s.fontWeight >= 700); if (c < (big ? 3 : 4.5)) lowContrast.push({ text: short(txt), ratio: Math.round(c * 10) / 10, px: fs }); }
  }

  // ord en nybegynner kan stusse på
  const body = document.body.innerText;
  const jargonHits = jargon.map((w) => { const m = body.match(new RegExp(`(^|[^\\wæøå])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[^\\wæøå]|$)`, 'gi')); return m ? { word: w, n: m.length } : null; }).filter(Boolean);

  const uniq = (a, k) => { const s = new Set(); return a.filter((x) => { const v = k(x); if (s.has(v)) return false; s.add(v); return true; }); };
  return {
    url: location.hash,
    title: (document.querySelector('h1, .kp-h h2') || {}).innerText || '',
    overflowX: document.documentElement.scrollWidth > innerWidth + 2,
    pageHeight: document.documentElement.scrollHeight,
    interactive: inter.length, words, textNodes,
    smallTargets: uniq(small, (x) => x.text).slice(0, 15), smallTargetCount: small.length,
    noName: noName.slice(0, 10), noNameCount: noName.length,
    unlabeledFields: unlabeled.slice(0, 10),
    tinyText: uniq(tiny, (x) => x.text).slice(0, 12), tinyTextCount: tiny.length,
    lowContrast: uniq(lowContrast, (x) => x.text).slice(0, 12), lowContrastCount: lowContrast.length,
    jargon: jargonHits,
    popupOpen: !!document.querySelector('.kp-bg'),
  };
});
