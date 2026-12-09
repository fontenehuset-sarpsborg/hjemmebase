// Standardheftet: A5-hefte med norsk på venstre side og engelsk på høyre side.
// Lange standarder deles over flere oppslag, så norsk del 1 står mot engelsk del 1 osv.
// mode 'digital' = rene A5-sider. mode 'print' = A5 + 3 mm utfallende (til trykkeri), sideantall delelig på 4.
import * as S from './meetstore.js';
import { SECTIONS, INTRO } from './standards.js';
import { esc } from './ui.js';

const BLEED = 3; // mm
const SECTION_EN = (s) => S.getStandards().find((x) => x.section === s).sectionEn;

// ---------- tekst -> avsnitt ----------
function paragraphs(text) {
  return (text || '').replace(/\r/g, '').split(/\n\s*\n|\n(?=\s*(?:[-•–]|\d+[.)]|[a-z][.)])\s)/).map((x) => x.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
}
const sentences = (p) => p.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [p];

// ---------- sider ----------
function pageShell(mode, cls, inner, bleedBg = false) {
  return `<div class="bk-page ${mode} ${cls}${bleedBg ? ' bleed' : ''}"><div class="bk-trim">${inner}</div></div>`;
}
const foot = (n) => `<div class="bk-foot"><span class="bk-pn">${n == null ? '' : n}</span><span class="bk-ft">Fontenehus-standardene · Clubhouse Standards</span></div>`;

function stdPageInner(s, lang, part, total) {
  const no = lang === 'no';
  const sec = no ? s.section : s.sectionEn;
  const cont = part > 0;
  return `<div class="bk-head"><span class="bk-lang">${no ? 'Norsk' : 'English'}</span><span class="bk-sec">${esc(sec)}</span></div>
    ${cont ? `<div class="bk-cont"><b>${s.n}</b> ${no ? 'Standard ' + s.n + ' · fortsetter' : 'Standard ' + s.n + ' · continued'}${total > 1 ? ` (${part + 1}/${total})` : ''}</div>`
      : `<div class="bk-num"><span>Standard</span><b>${s.n}</b></div>`}
    <div class="bk-body"></div>__FOOT__`;
}

/** Lag sidene for én standard på ett språk. Returnerer HTML-strenger (uten sidetall). */
function layoutLang(stage, mode, s, lang, side) {
  const no = lang === 'no';
  const official = no ? s.text : s.textEn;
  const simple = no ? s.kort : s.kortEn;
  const queue = official ? paragraphs(official) : [];
  const pages = [];
  const mk = (part) => {
    stage.innerHTML = pageShell(mode, `std ${side} ${lang}`, stdPageInner(s, lang, part, 0).replace('__FOOT__', foot('00')));
    return stage.querySelector('.bk-body');
  };
  const over = (b) => b.scrollHeight > b.clientHeight + 1;
  if (!official) {
    // bare enkel forklaring: stor tekst
    const b = mk(0);
    b.innerHTML = `<p class="bk-simple">${esc(simple)}</p><p class="bk-note">${no ? 'Enkel forklaring. Den offisielle teksten legges inn under Møter › Innstillinger.' : 'Plain-language summary. The official text can be added in the settings.'}</p>`;
    pages.push(b.innerHTML);
    return pages;
  }
  let body = mk(0);
  while (queue.length) {
    const p = queue.shift();
    const el = document.createElement('p');
    el.textContent = p;
    body.appendChild(el);
    if (over(body)) {
      el.remove();
      if (!body.childElementCount) {
        // avsnittet er for langt for en hel side: del i setninger
        const parts = sentences(p);
        if (parts.length > 1) { const half = Math.ceil(parts.length / 2); queue.unshift(parts.slice(0, half).join('').trim(), parts.slice(half).join('').trim()); continue; }
        body.appendChild(el); // én enorm setning – la den stå
      } else { queue.unshift(p); }
      pages.push(body.innerHTML);
      body = mk(pages.length);
    }
  }
  // «Enkelt sagt» nederst hvis det er plass
  const box = document.createElement('div');
  box.className = 'bk-short';
  box.innerHTML = `<span>${no ? 'Enkelt sagt' : 'In short'}</span>${esc(simple)}`;
  body.appendChild(box);
  if (over(body)) box.remove();
  pages.push(body.innerHTML);
  return pages;
}

/** Bygg sidene for én standard: oppslag med norsk venstre og engelsk høyre */
function standardSpreads(stage, mode, s) {
  const no = layoutLang(stage, mode, s, 'no', 'left');
  const en = layoutLang(stage, mode, s, 'en', 'right');
  const n = Math.max(no.length, en.length);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({ side: 'left', lang: 'no', html: no[i] != null ? no[i] : '', s, part: i, total: n });
    out.push({ side: 'right', lang: 'en', html: en[i] != null ? en[i] : '', s, part: i, total: n });
  }
  return out;
}
function renderStdPage(mode, p, pageNo) {
  const inner = stdPageInner(p.s, p.lang, p.part, p.total).replace('<div class="bk-body"></div>', `<div class="bk-body">${p.html}</div>`).replace('__FOOT__', foot(pageNo));
  return pageShell(mode, `std ${p.side} ${p.lang}`, inner);
}

function cover(mode, ctx, year) {
  return pageShell(mode, 'cover right', `
    ${ctx.logoWhite ? `<img class="bk-logo" src="${esc(ctx.logoWhite)}" alt="">` : `<div class="bk-logo-txt">${esc((ctx.houseName || '').toUpperCase())}</div>`}
    <div class="bk-cover-t"><span>Standardene</span><b>for Fontenehus</b></div>
    <div class="bk-cover-s">Internasjonale standarder for Fontenehus<br><i>International Standards for Clubhouse Programs™</i></div>
    <div class="bk-cover-y">${year}</div>`, true);
}
function backCover(mode, ctx) {
  return pageShell(mode, 'cover back left', `
    <div class="bk-back">${ctx.logoWhite ? `<img class="bk-logo small" src="${esc(ctx.logoWhite)}" alt="">` : ''}
    <p>${esc(ctx.houseName || '')}</p><p class="bk-links">fontenehus.no · clubhouse-intl.org</p></div>`, true);
}
function introPage(mode, lang, side, pageNo) {
  const no = lang === 'no';
  return pageShell(mode, `intro ${side}`, `
    <div class="bk-head"><span class="bk-lang">${no ? 'Norsk' : 'English'}</span></div>
    <h1 class="bk-h1">${no ? 'Om standardene' : 'About the standards'}</h1>
    <div class="bk-intro">${INTRO[lang].map((p) => `<p>${esc(p)}</p>`).join('')}</div>${foot(pageNo)}`);
}
function contentsPage(mode, lang, side, pageNo, starts) {
  const no = lang === 'no';
  const rows = SECTIONS.map(([start], i) => {
    const end = (SECTIONS[i + 1] ? SECTIONS[i + 1][0] : 38) - 1;
    const name = no ? SECTIONS[i][1] : SECTION_EN(SECTIONS[i][1]);
    return `<div class="bk-toc"><span class="bk-toc-n">${start === end ? start : `${start}–${end}`}</span><span class="bk-toc-t">${esc(name)}</span><span class="bk-toc-p">${starts[start] || ''}</span></div>`;
  }).join('');
  return pageShell(mode, `toc ${side}`, `
    <div class="bk-head"><span class="bk-lang">${no ? 'Norsk' : 'English'}</span></div>
    <h1 class="bk-h1">${no ? 'Innhold' : 'Contents'}</h1>
    <div class="bk-toc-h"><span>${no ? 'Standard' : 'Standard'}</span><span></span><span>${no ? 'Side' : 'Page'}</span></div>${rows}${foot(pageNo)}`);
}
function notesPage(mode, side, pageNo) {
  return pageShell(mode, `notes ${side}`, `<div class="bk-head"><span class="bk-lang">Notater · Notes</span></div><div class="bk-lines">${'<i></i>'.repeat(17)}</div>${foot(pageNo)}`);
}

function stage(mode) {
  const box = document.createElement('div');
  box.className = 'bk bk-stage';
  document.body.appendChild(box);
  return box;
}

/**
 * Hele heftet. Returnerer { pages: [html], starts: {n: side} }.
 * ctx: { houseName, logoWhite }
 */
export async function buildBooklet(ctx, mode = 'digital') {
  try { await document.fonts.ready; } catch (_) { /* */ }
  const st = stage(mode);
  try {
    const all = S.getStandards();
    const stdPages = all.flatMap((s) => standardSpreads(st, mode, s));
    // side 1 omslag, 2–3 om standardene, 4–5 innhold, standardene fra side 6
    const first = 6;
    const starts = {};
    stdPages.forEach((p, i) => { if (p.part === 0 && p.lang === 'no' && starts[p.s.n] == null) starts[p.s.n] = first + i; });
    const year = new Date().getFullYear();
    const pages = [cover(mode, ctx, year), introPage(mode, 'no', 'left', 2), introPage(mode, 'en', 'right', 3),
      contentsPage(mode, 'no', 'left', 4, starts), contentsPage(mode, 'en', 'right', 5, starts),
      ...stdPages.map((p, i) => renderStdPage(mode, p, first + i))];
    // notatsider til sidetallet (med bakside) er delelig på 4
    while ((pages.length + 1) % 4) pages.push(notesPage(mode, pages.length % 2 ? 'left' : 'right', pages.length + 1));
    pages.push(backCover(mode, ctx));
    return { pages, starts };
  } finally { st.remove(); }
}

/** Bare én (eller flere) standarder – til forhåndsvisning og A4-utskrift */
export async function standardPages(nums, mode = 'digital') {
  try { await document.fonts.ready; } catch (_) { /* */ }
  const st = stage(mode);
  try {
    return nums.map((n) => S.getStandard(n)).filter(Boolean).flatMap((s) => standardSpreads(st, mode, s)).map((p) => renderStdPage(mode, p, null));
  } finally { st.remove(); }
}

/** Visning på skjerm: oppslag ved siden av hverandre */
export function spreadsHtml(pages, cover = true) {
  const out = [];
  let i = 0;
  if (cover) { out.push(`<div class="bk-spread single-r">${pages[0]}</div>`); i = 1; }
  for (; i < pages.length; i += 2) {
    const a = pages[i], b = pages[i + 1];
    if (cover && i === pages.length - 1) out.push(`<div class="bk-spread single-l">${a}</div>`);
    else out.push(`<div class="bk-spread">${a}${b || ''}</div>`);
  }
  return `<div class="bk">${out.join('')}</div>`;
}
/** A4-utskrift av heftesider (forstørret A5 -> A4) */
export const a4Html = (pages) => `<div class="bk bk-a4wrap">${pages.map((p) => `<div class="bk-a4"><div class="bk-a4in">${p}</div></div>`).join('')}</div>`;
export const pageCss = (mode) => (mode === 'print' ? `@page { size: ${148 + 2 * BLEED}mm ${210 + 2 * BLEED}mm; margin: 0; }` : '@page { size: 148mm 210mm; margin: 0; }');
export const A4_CSS = '@page { size: A4; margin: 0; }';
