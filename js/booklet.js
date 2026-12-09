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

// Skriftstørrelser vi prøver, fra stor til liten. Korte standarder får stor tekst, midtstilt på siden.
const SIZES = [17, 16, 15, 14, 13, 12.5, 12, 11.5, 11, 10.5, 10];
const MIN_SPLIT = 10.5;

/** Mål hvor mye som får plass: returnerer en funksjon som sier om avsnittene passer på én side i gitt størrelse */
function fitter(stage, mode, s, lang, side) {
  stage.innerHTML = pageShell(mode, `std ${side} ${lang}`, stdPageInner(s, lang, 0, 1).replace('__FOOT__', foot('00')));
  const body = stage.querySelector('.bk-body');
  return (paras, size) => {
    body.style.fontSize = size + 'pt';
    body.innerHTML = paras.map((p) => `<p>${esc(p)}</p>`).join('');
    return body.scrollHeight <= body.clientHeight + 1;
  };
}
/** Fordel avsnitt på k sider så hver side får omtrent like mye tekst */
function distribute(paras, k) {
  if (k <= 1) return [paras];
  // del lange avsnitt i setninger så fordelingen blir jevn, men husk hvilket avsnitt de kom fra
  const parts = paras.flatMap((p, i) => (p.length > 400 ? sentences(p).map((x) => ({ t: x.trim(), i })) : [{ t: p, i }]));
  const total = parts.reduce((n, p) => n + p.t.length, 0);
  const out = [[]];
  let acc = 0;
  parts.forEach((p) => {
    const target = (total / k) * out.length;
    if (acc + p.t.length / 2 > target && out.length < k && out[out.length - 1].length) out.push([]);
    out[out.length - 1].push(p); acc += p.t.length;
  });
  while (out.length < k) out.push([]);
  // setninger fra samme avsnitt på samme side settes sammen igjen
  return out.map((page) => page.reduce((acc2, p) => {
    const last = acc2[acc2.length - 1];
    if (last && last.i === p.i) last.t += ' ' + p.t; else acc2.push({ ...p });
    return acc2;
  }, []).map((p) => p.t));
}
/** Største skrift der alle sidene i oppdelingen får plass */
function bestSize(fits, groups) {
  for (const size of SIZES) if (groups.every((g) => !g.length || fits(g, size))) return size;
  return null;
}

/** Bygg sidene for én standard: like mange norske og engelske sider, norsk venstre og engelsk høyre */
function standardSpreads(stage, mode, s) {
  const langs = { no: s.text, en: s.textEn };
  const fit = { no: fitter(stage, mode, s, 'no', 'left'), en: fitter(stage, mode, s, 'en', 'right') };
  const paras = { no: paragraphs(langs.no), en: paragraphs(langs.en) };
  // hvor mange sider trengs? Øk til begge språk får plass med minst MIN_SPLIT pt
  let plan = null;
  for (let k = 1; k <= 6 && !plan; k++) {
    const groups = { no: distribute(paras.no, k), en: distribute(paras.en, k) };
    const size = { no: paras.no.length ? bestSize(fit.no, groups.no) : SIZES[0], en: paras.en.length ? bestSize(fit.en, groups.en) : SIZES[0] };
    if (size.no >= MIN_SPLIT && size.en >= MIN_SPLIT) plan = { groups, size };
  }
  if (!plan) plan = { groups: { no: distribute(paras.no, 6), en: distribute(paras.en, 6) }, size: { no: 10, en: 10 } };
  // samme størrelse på begge språk ser roligst ut
  const size = Math.min(plan.size.no || 99, plan.size.en || 99);
  const out = [];
  const n = plan.groups.no.length;
  const html = (lang, g) => (langs[lang] ? g.map((p) => `<p>${esc(p)}</p>`).join('')
    : `<p class="bk-missing">${lang === 'no' ? 'Den offisielle teksten er ikke lagt inn ennå.' : 'The official text has not been added yet.'}</p>`);
  for (let i = 0; i < n; i++) {
    out.push({ side: 'left', lang: 'no', html: html('no', plan.groups.no[i] || []), s, part: i, total: n, size, center: n === 1 });
    out.push({ side: 'right', lang: 'en', html: html('en', plan.groups.en[i] || []), s, part: i, total: n, size, center: n === 1 });
  }
  return out;
}
function renderStdPage(mode, p, pageNo) {
  const body = `<div class="bk-body${p.center ? ' center' : ''}" style="font-size:${p.size}pt">${p.html}</div>`;
  const inner = stdPageInner(p.s, p.lang, p.part, p.total).replace('<div class="bk-body"></div>', body).replace('__FOOT__', foot(pageNo));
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
    <p>${esc(ctx.houseName || '')}</p><p class="bk-links">fontenehus.no · clubhouse-intl.org</p>
    ${S.settings().stdIntro ? `<p class="bk-credit">${esc(S.settings().stdIntro.credit)}</p>` : ''}</div>`, true);
}
function introPage(mode, lang, side, pageNo) {
  const no = lang === 'no';
  const o = S.settings().stdIntro;   // offisiell innledning, hvis importert
  const title = o ? (no ? o.titleNo : o.titleEn) : (no ? 'Om standardene' : 'About the standards');
  const paras = o ? o[lang] : INTRO[lang];
  return pageShell(mode, `intro ${side}`, `
    <div class="bk-head"><span class="bk-lang">${no ? 'Norsk' : 'English'}</span></div>
    <h1 class="bk-h1 intro-h">${esc(title)}</h1>
    <div class="bk-intro">${paras.map((p) => `<p>${esc(p)}</p>`).join('')}</div>${foot(pageNo)}`);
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
