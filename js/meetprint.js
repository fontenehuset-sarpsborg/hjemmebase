// Utskrift for møter: dagsorden og referat på A4 (smale marger), PDF-nedlasting og tekst til e-post.
import { ELEMENTS, elementHtml, elementHasContent } from './blockdoc.js';
import { sanitize, htmlToPlain } from './richtext.js';
import { MEETING_TYPES, SETTINGS } from './meetconfig.js';
import * as S from './meetstore.js';
import { getDeps } from './tasks.js';
import { esc, MND } from './ui.js';

const UKEDAG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
export const fmtLong = (d, year = true) => { const x = S.parseDay(d); return `${UKEDAG[x.getDay()]} ${x.getDate()}. ${MND[x.getMonth()]}${year ? ' ' + x.getFullYear() : ''}`; };
export const fmtShortDate = (d) => { const x = S.parseDay(d); return `${String(x.getDate()).padStart(2, '0')}.${String(x.getMonth() + 1).padStart(2, '0')}.${x.getFullYear()}`; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }) : '–');
/** Tid brukt i møtet (millisekunder), uten pauser */
export function elapsedMs(m) {
  if (!m.startedAt) return 0;
  const now = Date.now();
  const end = m.endedAt ? new Date(m.endedAt).getTime() : now;
  const pauseNow = m.pausedAt && !m.endedAt ? now - new Date(m.pausedAt).getTime() : 0;
  return Math.max(0, end - new Date(m.startedAt).getTime() - (m.pausedMs || 0) - pauseNow);
}
export function usedMinutes(m) { return Math.round(elapsedMs(m) / 60000); }
export const fmtDur = (min) => (min >= 60 ? `${Math.floor(min / 60)} t ${min % 60} min` : `${min} min`);
const endTime = (m) => { const [h, mi] = m.time.split(':').map(Number); const t = h * 60 + mi + (+m.duration || 0); return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const plain = (h) => htmlToPlain(h || '').trim();
/** Navn på møtet, f.eks. «Avdelingsmøte · Kjøkken» */
export function meetName(m) {
  const T = MEETING_TYPES[m.type];
  if (m.type === 'avd') { const d = getDeps().find((x) => x.id === m.deptId); return `${T.name}${d ? ' · ' + d.name : ''}`; }
  if (T.free) return m.title || T.name;
  return T.name;
}
export const meetColor = (m) => (m.type === 'avd' ? S.deptColor(m.deptId, getDeps()) : '#EE7134');
const deptName = (m) => { const d = m.type === 'avd' && getDeps().find((x) => x.id === m.deptId); return d ? d.name : ''; };
const logoImg = (ctx, cls) => (ctx.logo ? `<img class="${cls}" src="${esc(ctx.logo)}" alt="">` : `<div class="${cls} mp-logo-txt">${esc((ctx.houseName || '').toUpperCase())}</div>`);

// ---------- dagsorden ----------
/** Tomt ark for å melde inn saker på papir – riktig oppsett for hver møtetype */
export function blankListHtml(m, ctx) {
  const std = m.type === 'standard';
  const head = std ? ['Standard nr.', 'Hvorfor ønsker du denne standarden?', 'Navn'] : ['Sak', 'Fortell litt mer', 'Navn'];
  const rows = Array.from({ length: std ? 12 : 14 }, () => `<tr><td></td><td></td><td></td></tr>`).join('');
  const title = std ? 'Ønske om standard' : 'Meld inn sak';
  const sub = m.type === 'avd' ? `Avdelingsmøte · ${esc(deptName(m))}` : m.type === 'hus' ? 'Husmøte' : 'Standardmøte';
  return `<div class="mp"><div class="mp-page agenda blank" style="--or:${meetColor(m)}">
    <div class="ag-top">${logoImg(ctx, 'ag-logo')}<div class="ag-kind">Saksliste</div></div>
    <div class="ag-head"><h1>${title}</h1><div class="ag-when">${sub} · ${esc(cap(fmtLong(m.date)))}</div>
      <div class="ag-by">${std ? 'Skriv nummeret på standarden du vil snakke om, og gjerne hvorfor.' : 'Skriv saken du vil ta opp. Den tas med når møtet planlegges.'}</div></div>
    <table class="bl-t"><colgroup><col style="width:${std ? '24mm' : '58mm'}"><col><col style="width:38mm"></colgroup>
      <thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
    <div class="ag-foot">Lever arket i resepsjonen, eller meld inn i Kontor.</div>
  </div></div>`;
}
export function agendaHtml(m, ctx) {
  if (m.type === 'standard') return stdAgendaHtml(m, ctx);
  const T = MEETING_TYPES[m.type];
  const isAvd = m.type === 'avd';
  const prev = S.refreshPrev(m);
  const saker = (m.saker || []).filter((s) => !s.adhoc);
  const kultur = (m.type === 'hus' ? m.kultur || [] : []).filter((k) => !k.adhoc);
  const orient = m.orient || [];
  return `<div class="mp"><div class="mp-page agenda ${isAvd ? 'avd' : ''}" style="--or:${meetColor(m)}">
    <div class="ag-top">${logoImg(ctx, 'ag-logo')}<div class="ag-kind">Dagsorden</div></div>
    <div class="ag-head">
      <h1>${esc(T.name)}${isAvd ? ` <span class="ag-dep">${esc(deptName(m))}</span>` : ''}</h1>
      <div class="ag-when">${esc(cap(fmtLong(m.date)))} · kl. ${esc(m.time)}–${endTime(m)}</div>
      ${m.preparedBy ? `<div class="ag-by">Forberedt av <b>${esc(m.preparedBy)}</b></div>` : ''}
    </div>
    <div class="ag-cols ${isAvd && !plain(m.intro || '') ? 'ag-one' : ''}">
      <div class="ag-l">
        ${isAvd ? (plain(m.intro || '') ? `<h2>Notat</h2><div class="ag-desc">${sanitize(m.intro)}</div>` : '') : `<h2>Forrige ukes saker</h2>
        ${prev.items.length ? prev.items.map((p) => `<div class="ag-prev"><b>${esc(p.title)}</b>${p.tldr ? `<span>${esc(p.tldr)}</span>` : ''}</div>`).join('') : '<p class="ag-none">Ingen saker fra forrige møte.</p>'}`}
        ${isAvd ? '' : `<h2>Orientering</h2>
        ${orient.length ? orient.map((o) => `<div class="ag-or"><b>${esc(o.who || 'Orientering')}</b>${o.topic ? `<span>${esc(o.topic)}</span>` : ''}</div>`).join('') : '<p class="ag-none">Ordet er fritt.</p>'}`}
      </div>
      <div class="ag-r">
        <h2>Saker</h2>
        ${saker.length ? saker.map((s, i) => `<div class="ag-sak"><div class="ag-n">${i + 1}</div><div><b>${esc(s.title || 'Sak')}</b>${plain(s.desc) ? `<div class="ag-desc">${sanitize(s.desc)}</div>` : ''}${s.from && isAvd ? `<div class="ag-from">Fra ${esc(s.from)}</div>` : ''}</div></div>`).join('') : '<p class="ag-none">Ingen saker meldt inn.</p>'}
        ${kultur.length ? `<h2>Kulturbygging</h2>${kultur.map((k) => `<div class="ag-kul"><b>${esc(k.title || 'Punkt')}</b>${plain(k.desc) ? `<div class="ag-desc">${sanitize(k.desc)}</div>` : ''}</div>`).join('')}` : ''}
      </div>
    </div>
    <div class="ag-foot">Har du en sak til neste møte? Si fra i resepsjonen, eller meld den inn i Kontor.</div>
  </div></div>`;
}

function stdAgendaHtml(m, ctx) {
  const T = MEETING_TYPES[m.type];
  const blocks = (m.stds || []).map((b) => S.getStandard(b.n)).filter(Boolean);
  const gen = S.generalQuestions().slice(0, 3);
  return `<div class="mp"><div class="mp-page agenda std">
    <div class="ag-top">${logoImg(ctx, 'ag-logo')}<div class="ag-kind">Dagsorden</div></div>
    <div class="ag-head">
      <h1>${esc(T.name)}</h1>
      <div class="ag-when">${esc(cap(fmtLong(m.date)))} · kl. ${esc(m.time)}–${endTime(m)}</div>
      ${m.preparedBy ? `<div class="ag-by">Forberedt av <b>${esc(m.preparedBy)}</b></div>` : ''}
    </div>
    ${blocks.length ? blocks.map((s) => `<div class="ag-std">
      <div class="ag-std-n"><span>Standard</span><b>${s.n}</b></div>
      <div><div class="ag-sec">${esc(s.section)}</div>${s.text ? `<div class="ag-kort">${esc(s.text)}</div>` : '<div class="ag-none">Offisiell tekst mangler.</div>'}${s.textEn ? `<div class="ag-text">${esc(s.textEn)}</div>` : ''}</div></div>
      <div class="ag-qs"><h2>Spørsmål vi kan snakke om</h2><ul>${[...s.q, ...gen].map((q) => `<li>${esc(q)}</li>`).join('')}</ul></div>`).join('')
      : '<p class="ag-none">Ingen standard valgt ennå.</p>'}
    <div class="ag-foot">Alle er velkomne – medlemmer og ansatte.</div>
  </div></div>`;
}

// ---------- referat ----------
// Del et tekstfelt i biter (avsnitt / listepunkt) så sideskift kan skje inne i lange elementer
function splitRich(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = sanitize(html || '');
  const out = [];
  let buf = '';
  const flush = () => { if (buf.replace(/<br>/g, '').trim()) out.push(`<p>${buf}</p>`); buf = ''; };
  for (const n of tpl.content.childNodes) {
    if (n.nodeType === 3) buf += esc(n.textContent);
    else if (/^(UL|OL)$/.test(n.tagName)) {
      flush();
      let i = 0;
      for (const li of n.children) {
        if (li.tagName !== 'LI') { out.push(`<${n.tagName.toLowerCase()}>${li.outerHTML}</${n.tagName.toLowerCase()}>`); continue; }
        i++;
        out.push(n.tagName === 'OL' ? `<ol start="${i}">${li.outerHTML}</ol>` : `<ul>${li.outerHTML}</ul>`);
      }
    } else if (/^(P|DIV)$/.test(n.tagName)) { flush(); if (n.textContent.trim()) out.push(`<p>${n.innerHTML}</p>`); }
    else if (n.tagName === 'BR') { flush(); }
    else buf += n.outerHTML;
  }
  flush();
  return out;
}
function elementPieces(e, keyBase) {
  if (!elementHasContent(e)) return [];
  const def = ELEMENTS[e.t] || ELEMENTS.tekst;
  if (def.kind !== 'rich') return [{ key: keyBase, html: elementHtml(e) }];
  const parts = splitRich(e.html);
  return parts.map((p, i) => ({
    key: `${keyBase}:${i}`, keep: i === 0 && parts.length > 1 && e.t !== 'tekst' ? false : false,
    html: `<div class="el el-${e.t} pc ${i === 0 ? 'first' : ''} ${i === parts.length - 1 ? 'last' : ''}">${i === 0 && e.t !== 'tekst' ? `<div class="el-lab">${def.label}</div>` : ''}<div class="el-tx">${p}</div></div>`,
  }));
}
const docPieces = (doc, base) => (doc || []).flatMap((e) => elementPieces(e, `${base}:${e.id}`));

function stdItems(m) {
  const items = [];
  (m.stds || []).forEach((b, i) => {
    const s = S.getStandard(b.n);
    items.push({ key: `std:${b.id}`, html: `<div class="mp-std"><span class="mp-std-n">${s.n}</span><div><div class="mp-std-sec">Standard ${s.n} · ${esc(s.section)}</div><div class="mp-std-k">${esc(s.text || 'Offisiell tekst mangler.')}</div>${s.textEn ? `<div class="mp-std-en">${esc(s.textEn)}</div>` : ''}</div></div>`, keep: true, force: i === 0 });
    items.push(...docPieces(b.doc, `std:${b.id}`));
  });
  return items;
}
function referatItems(m) {
  if (m.type === 'standard') return stdItems(m);
  const items = [];
  const saker = S.sakerInOrder(m);
  const planned = saker.filter((s) => !s.adhoc), adhoc = saker.filter((s) => s.adhoc);
  const label = (s) => (s.adhoc ? '(+)' : `Sak ${planned.indexOf(s) + 1}`);
  // TLDR (side 2)
  items.push({ key: 'tldr:h', html: '<h2 class="mp-h2">Kort oppsummert</h2>', keep: true });
  if (saker.length) saker.forEach((s) => items.push({ key: `tldr:${s.id}`, html: `<div class="mp-tl ${s.adhoc ? 'adhoc' : ''}"><span class="mp-n">${label(s)}</span><div><b>${esc(s.title || 'Sak')}</b><span>${esc((m.tldr || {})[s.id] || '')}</span></div></div>` }));
  else items.push({ key: 'tldr:none', html: '<p class="mp-none">Ingen saker.</p>' });
  // innhold – alltid ny side
  let n = 0;
  const section = (key, title) => items.push({ key, html: `<h2 class="mp-h2"><span>${++n}.</span> ${esc(title)}</h2>`, keep: true, force: n === 1 });
  if (m.type === 'avd' && plain(m.intro || '')) {
    section('intro:h', 'Notat');
    items.push({ key: 'intro:t', html: `<div class="mp-text">${sanitize(m.intro)}</div>` });
  }
  const orient = (m.type === 'hus' ? m.orient || [] : []).filter((o) => (o.who || '').trim() || (o.doc || []).some(elementHasContent));
  if (orient.length) {
    section('or:h', 'Orientering');
    orient.forEach((o) => {
      const generic = /^(orientering|informasjon|påminnelse|status)/i.test(o.who || 'Orientering');
      items.push({ key: `or:${o.id}`, html: `<h3 class="mp-h3">${esc(o.who || 'Orientering')}${generic ? '' : ' <span class="mp-light">orienterte</span>'}</h3>`, keep: true });
      items.push(...docPieces(o.doc, `or:${o.id}`));
    });
  }
  const sakBlock = (s) => {
    items.push({ key: `sak:${s.id}`, html: `<h3 class="mp-h3"><span class="mp-tag ${s.adhoc ? 'adhoc' : ''}">${label(s)}</span> ${esc(s.title || 'Sak')}</h3>`, keep: true });
    if (plain(s.desc)) items.push({ key: `sak:${s.id}:desc`, html: `<div class="mp-desc">${sanitize(s.desc)}</div>` });
    items.push(...docPieces(s.doc, `sak:${s.id}`));
  };
  if (planned.length) { section('saker:h', 'Saker'); planned.forEach(sakBlock); }
  if (adhoc.length) { section('adhoc:h', 'Saker tatt opp i møtet'); adhoc.forEach(sakBlock); }
  const kultur = (m.type === 'hus' ? m.kultur || [] : []).filter((k) => (k.title || '').trim() || plain(k.desc) || (k.doc || []).some(elementHasContent));
  if (kultur.length) {
    section('kul:h', 'Kulturbygging');
    kultur.forEach((k) => {
      items.push({ key: `kul:${k.id}`, html: `<h3 class="mp-h3">${k.adhoc ? '<span class="mp-tag adhoc">(+)</span> ' : ''}${esc(k.title || 'Punkt')}</h3>`, keep: true });
      if (plain(k.desc)) items.push({ key: `kul:${k.id}:desc`, html: `<div class="mp-desc">${sanitize(k.desc)}</div>` });
      items.push(...docPieces(k.doc, `kul:${k.id}`));
    });
  }
  return items;
}

export function referatStats(m) {
  const saker = (m.saker || []).filter((s) => (s.title || '').trim());
  return {
    words: S.wordCount(S.meetingText(m)),
    saker: saker.length, adhoc: saker.filter((s) => s.adhoc).length,
    present: (m.present || []).length, used: usedMinutes(m),
  };
}

function frontPage(m, ctx) {
  const T = MEETING_TYPES[m.type];
  const st = referatStats(m);
  const cell = (k, v, wide) => `<div class="mp-stat ${wide ? 'wide' : ''}"><span>${k}</span><b>${v}</b></div>`;
  return `<div class="mp-page front" style="--or:${meetColor(m)}">
    <div class="fr-top">${logoImg(ctx, 'fr-logo')}</div>
    <div class="fr-title"><h1>${esc(T.name)} <em>referat</em></h1>${m.type === 'avd' ? `<div class="fr-dep">${esc(deptName(m))}</div>` : ''}<div class="fr-date">${esc(cap(fmtLong(m.date)))}</div></div>
    <div class="mp-stats">
      ${cell('Dato', fmtShortDate(m.date))}${cell('Møtestart', hhmm(m.startedAt))}${cell('Tid brukt', m.startedAt && m.endedAt ? fmtDur(st.used) : '–')}${cell('Deltakere', st.present || '–')}
      ${cell('Ordstyrer', esc(m.chair || '–'), true)}${cell('Referent', esc(m.minutes || '–'), true)}
      ${m.type === 'standard' ? cell('Standarder', (m.stds || []).map((b) => b.n).join(', ') || '–', true) : cell('Saker', st.saker + (st.adhoc ? ` <small>(${st.adhoc} tatt opp i møtet)</small>` : ''), true)}${cell('Ord i referatet', st.words.toLocaleString('nb-NO'), true)}
    </div>
    <div class="fr-foot">${esc(ctx.houseName || '')} · ${esc(meetName(m))} ${fmtShortDate(m.date)}</div>
  </div>`;
}

/**
 * Tegn referatet i `container` side for side. opts.editable gir knapper for manuelle sideskift.
 * opts.onBreak(key) kalles når man slår av/på et sideskift.
 */
export async function renderReferat(container, m, ctx, opts = {}) {
  const T = MEETING_TYPES[m.type];
  container.innerHTML = `<div class="mp ${opts.editable ? 'editable' : ''}" style="--or:${meetColor(m)}">${frontPage(m, ctx)}</div>`;
  const root = container.firstElementChild;
  try { await document.fonts.ready; } catch (_) { /* */ }
  const items = referatItems(m);
  const breaks = new Set(m.breaks || []);
  let page = null, body = null, pageNo = 1;
  const newPage = () => {
    pageNo++;
    root.insertAdjacentHTML('beforeend', `<div class="mp-page flowp"><div class="mp-run">${logoImg(ctx, 'run-logo')}<span>${esc(meetName(m))} · referat · ${fmtShortDate(m.date)}</span></div><div class="mp-body"></div><div class="mp-pn">${pageNo}</div></div>`);
    page = root.lastElementChild; body = page.querySelector('.mp-body');
  };
  const mk = (it) => {
    const el = document.createElement('div');
    el.className = 'mp-it' + (breaks.has(it.key) ? ' forced' : '');
    el.dataset.key = it.key;
    el.innerHTML = it.html;
    return el;
  };
  const over = () => body.scrollHeight > body.clientHeight + 1;
  newPage();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if ((it.force || breaks.has(it.key)) && body.childElementCount) newPage();
    const el = mk(it);
    body.appendChild(el);
    let extra = null;
    if (it.keep && items[i + 1]) { extra = mk(items[i + 1]); body.appendChild(extra); }
    const o = over();
    if (extra) extra.remove();
    if (o && body.childElementCount > 1) { el.remove(); newPage(); body.appendChild(el); }
  }
  // knapper for sideskift
  if (opts.editable) {
    root.querySelectorAll('.mp-it').forEach((el, idx) => {
      if (idx === 0 || el.dataset.key === 'or:h' || items.find((x) => x.key === el.dataset.key && x.force)) return;
      const on = breaks.has(el.dataset.key);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'mp-brk' + (on ? ' on' : '');
      b.textContent = on ? '✕ Fjern sideskift' : '↧ Start ny side her';
      b.onclick = () => opts.onBreak && opts.onBreak(el.dataset.key);
      el.appendChild(b);
    });
  }
  return root.querySelectorAll('.mp-page').length;
}

/** Referatet som ren tekst (e-post) */
export function referatText(m, ctx) {
  const T = MEETING_TYPES[m.type];
  const st = referatStats(m);
  const saker = S.sakerInOrder(m);
  const planned = saker.filter((s) => !s.adhoc);
  const lines = [`${meetName(m)} ${fmtShortDate(m.date)} – referat`, '',
    `Møtestart ${hhmm(m.startedAt)} · ${m.startedAt && m.endedAt ? fmtDur(st.used) : '–'} · ${st.present} til stede`,
    `Ordstyrer: ${m.chair || '–'} · Referent: ${m.minutes || '–'}`, '', 'KORT OPPSUMMERT'];
  if (m.type === 'standard') (m.stds || []).forEach((b) => { const s = S.getStandard(b.n); lines.push(`Standard ${s.n}: ${s.text || s.section}`); });
  saker.forEach((s) => lines.push(`${s.adhoc ? '(+)' : `Sak ${planned.indexOf(s) + 1}`} ${s.title}${(m.tldr || {})[s.id] ? ' – ' + m.tldr[s.id] : ''}`));
  lines.push('', 'Fullstendig referat ligger vedlagt som PDF.', '', ctx.houseName || '');
  return lines.join('\n');
}

// ---------- utskrift og PDF ----------
export function printHtml(html, title, pageCss) {
  let box = document.getElementById('mprint');
  if (!box) { box = document.createElement('div'); box.id = 'mprint'; document.body.appendChild(box); }
  box.innerHTML = html;
  let ps = document.getElementById('mprint-page');
  if (!ps) { ps = document.createElement('style'); ps.id = 'mprint-page'; document.head.appendChild(ps); }
  ps.textContent = pageCss ? `@media print { ${pageCss} }` : '';
  const old = document.title;
  if (title) document.title = title;
  document.body.classList.add('print-meet');
  const done = () => { document.body.classList.remove('print-meet'); box.innerHTML = ''; ps.textContent = ''; document.title = old; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
}

const loadScript = (src) => new Promise((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) return res();
  const s = document.createElement('script');
  s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error('Fikk ikke lastet PDF-verktøyet'));
  document.head.appendChild(s);
});
/** Last ned sidene som PDF direkte (bilde av hver side). Faller tilbake til utskrift hvis noe feiler. */
export async function downloadPdf(pages, filename, size = [210, 297], opts = {}) {
  await loadScript('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js');
  await loadScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: 'mm', format: size, compress: true });
  document.body.classList.add('mp-capturing');
  try {
    const list = [...pages];
    for (let i = 0; i < list.length; i++) {
      const c = await window.html2canvas(list[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
      if (i) pdf.addPage();
      pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, size[0], size[1]);
    }
  } finally { document.body.classList.remove('mp-capturing'); }
  if (opts.blob) return pdf.output('blob');
  pdf.save(filename);
}
/** TLDR-arket: bare «Kort oppsummert» */
export function tldrHtml(m, ctx) {
  const saker = S.sakerInOrder(m);
  const planned = saker.filter((s) => !s.adhoc);
  return `<div class="mp"><div class="mp-page agenda tldr-sheet" style="--or:${meetColor(m)}">
    <div class="ag-top">${logoImg(ctx, 'ag-logo')}<div class="ag-kind">Kort oppsummert</div></div>
    <div class="ag-head"><h1>${esc(meetName(m))}</h1><div class="ag-when">${esc(cap(fmtLong(m.date)))}</div></div>
    ${saker.length ? saker.map((s) => `<div class="mp-tl ${s.adhoc ? 'adhoc' : ''}"><span class="mp-n">${s.adhoc ? '(+)' : 'Sak ' + (planned.indexOf(s) + 1)}</span><div><b>${esc(s.title || 'Sak')}</b><span>${esc((m.tldr || {})[s.id] || '')}</span></div></div>`).join('') : '<p class="ag-none">Ingen saker.</p>'}
  </div></div>`;
}
/** Lag sidene utenfor skjermen og last ned (dagsorden fra dashbordet) */
export async function downloadHtmlPdf(html, filename, sel = '.mp-page', size) {
  const box = document.createElement('div');
  box.className = 'mp-offscreen';
  box.innerHTML = html;
  document.body.appendChild(box);
  try { try { await document.fonts.ready; } catch (_) { /* */ } await downloadPdf(box.querySelectorAll(sel), filename, size); }
  finally { box.remove(); }
}
export const pdfName = (m, kind) => `${meetName(m).replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ')} ${kind} ${m.date}.pdf`;
export { SETTINGS };
