// ARRANGEMENTER (tillegg, migrasjon 025): egne sider under #/arrangementer.
// Et arrangement har tittel, mal (stemning på påmeldingslista), dato, tid, påmeldingsfrist, antall plasser,
// sted, kontaktperson, informasjon og lenke. Påmeldingslista skrives ut på A4: én boks per plass og
// fire reserveplasser i en annen farge. Har arrangementet en lenke, får lista en QR-kode til den.
// Etterpå kan ansatte fylle inn hvem som deltok (fornavn + forbokstav i etternavn) – lagret i en egen
// rad (kind arr_p) som bare ansatte kan lese, og aldri brukt til statistikk per person.
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid } from './ui.js';

let ctx = null;
const isStaff = () => ctx.me.superadmin || !/^medlem/.test(ctx.me.role || '');
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const DAGER = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const pd = (s) => { const [y, m, d] = String(s || '').split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const longDate = (s) => { if (!s) return ''; const d = pd(s); return `${DAGER[d.getDay()]} ${d.getDate()}. ${MND[d.getMonth()]}`; };
const daysTo = (s) => Math.round((pd(s) - pd(today())) / 864e5);
const cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;

/** Malene setter stemningen på påmeldingslista (farger og pynt) */
export const TEMPLATES = {
  fest: { name: 'Fest', desc: 'Varm og festlig', a: '#E2574C', b: '#FFF1EC', ink: '#3A1D17',
    deco: '<circle cx="18" cy="16" r="5" fill="#F4B740"/><circle cx="52" cy="10" r="3.5" fill="#E2574C"/><rect x="78" y="14" width="9" height="4" rx="2" transform="rotate(-25 82 16)" fill="#6CB4A8"/><circle cx="112" cy="22" r="4" fill="#6CB4A8"/><rect x="140" y="8" width="10" height="4" rx="2" transform="rotate(30 145 10)" fill="#F4B740"/><circle cx="170" cy="18" r="3" fill="#E2574C"/>' },
  tur: { name: 'Tur og friluft', desc: 'Frisk og grønn', a: '#3E7D5A', b: '#EEF6F0', ink: '#16301F',
    deco: '<path d="M0 34 L34 6 L54 24 L78 2 L112 34 Z" fill="#3E7D5A" opacity=".85"/><path d="M96 34 L126 12 L150 30 L166 18 L190 34 Z" fill="#7FB394"/><circle cx="168" cy="8" r="5" fill="#F2C14E"/>' },
  kultur: { name: 'Kultur og kino', desc: 'Mørk og stjernete', a: '#2B3A67', b: '#F1F2F8', ink: '#141A33',
    deco: '<path d="M20 6l2.4 5 5.6.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.6-.8z" fill="#E8B64C"/><path d="M80 14l1.6 3.3 3.7.5-2.7 2.6.6 3.7-3.2-1.7-3.3 1.7.6-3.7-2.6-2.6 3.6-.5z" fill="#E8B64C"/><path d="M150 4l2 4.2 4.6.7-3.3 3.2.8 4.6-4.1-2.2-4.1 2.2.8-4.6-3.3-3.2 4.6-.7z" fill="#E8B64C"/><circle cx="116" cy="24" r="2" fill="#2B3A67"/><circle cx="48" cy="26" r="1.6" fill="#2B3A67"/>' },
  kurs: { name: 'Kurs og foredrag', desc: 'Ryddig og rolig', a: '#3F6E8C', b: '#F0F5F8', ink: '#1B2E3A',
    deco: '<rect x="0" y="10" width="190" height="2" fill="#3F6E8C" opacity=".25"/><rect x="0" y="18" width="130" height="2" fill="#3F6E8C" opacity=".45"/><rect x="0" y="26" width="70" height="2" fill="#3F6E8C"/>' },
  jul: { name: 'Jul', desc: 'Rød og grønn', a: '#B3282D', b: '#FBF0EE', ink: '#3B0E10',
    deco: '<g stroke="#B3282D" stroke-width="1.6" stroke-linecap="round"><path d="M20 4v20M10 14h20M13 7l14 14M27 7L13 21"/></g><g stroke="#2F6B45" stroke-width="1.4" stroke-linecap="round"><path d="M90 8v14M83 15h14M85 10l10 10M95 10L85 20"/></g><g stroke="#B3282D" stroke-width="1.2" stroke-linecap="round"><path d="M160 6v12M154 12h12M156 8l8 8M164 8l-8 8"/></g>' },
  enkel: { name: 'Enkel', desc: 'Svart på hvitt', a: '#1D1D1B', b: '#F5F4F2', ink: '#1D1D1B', deco: '' },
};
const tplOf = (ev) => TEMPLATES[ev.tpl] || TEMPLATES.fest;
const vipps = () => (S.settings() || {}).vipps || {};

const list = () => S.listItems('arr');
const getEv = (id) => S.getItem('arr', id);
const people = (id) => (S.getItem('arr_p', id) || { names: [] }).names || [];
/** «kari hansen» → «Kari H.», «ole k» → «Ole K.» */
export function shortName(s) {
  const w = String(s || '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '';
  const f = w[0][0].toUpperCase() + w[0].slice(1);
  return w.length > 1 ? `${f} ${w[w.length - 1][0].toUpperCase()}.` : f;
}

// ---------- påmeldingslista (samme HTML i forhåndsvisning og utskrift) ----------
export const SHEET_CSS = `
.evs{width:210mm;min-height:297mm;box-sizing:border-box;padding:14mm 17mm 10mm;background:#fff;color:var(--ink);font-family:'Jost','Century Gothic',Arial,sans-serif;position:relative}
.evs::before{content:'';position:absolute;inset:7mm;border:1.6mm solid var(--a);border-radius:5mm;pointer-events:none}
.evs.t-fest::before{border-style:dashed;border-width:1.4mm}
.evs.t-tur::before{border-width:2mm;border-radius:9mm}
.evs.t-kultur::before{border:2.4mm double var(--a);border-radius:2mm}
.evs.t-kurs::before{border-width:.8mm;border-radius:1mm}
.evs.t-jul::before{border:0;border-radius:3mm;background:repeating-linear-gradient(45deg,#B3282D 0 5mm,#fff 5mm 7mm,#2F6B45 7mm 12mm,#fff 12mm 14mm)}
.evs.t-jul::after{content:'';position:absolute;inset:9.2mm;background:#fff;border-radius:1.4mm;pointer-events:none}  /* hvit flate oppå stripene: virker både ved utskrift og i PDF (maske gjør ikke det) */
.evs>*{position:relative;z-index:1}
.evs.t-enkel::before{border-width:.6mm;border-radius:0}
.evs-top{display:flex;gap:7mm;align-items:flex-start;background:var(--b);border-radius:3.5mm;padding:5mm 6mm;margin-bottom:4.5mm}
.evs-h{flex:1;min-width:0}
.evs-deco{display:block;width:62mm;height:11mm;margin-bottom:2mm}
.evs-k{font-size:10pt;letter-spacing:.18em;text-transform:uppercase;color:var(--a);font-weight:600;margin:0 0 1.5mm}
.evs h1{font-size:26pt;line-height:1.05;margin:0 0 3mm;font-weight:700;color:var(--ink)}
.evs-facts{display:grid;grid-template-columns:auto 1fr;gap:1mm 5mm;font-size:11pt;margin:0}
.evs-facts dt{color:var(--a);font-weight:600}.evs-facts dd{margin:0}
.evs-info{font-size:10.5pt;line-height:1.4;margin:3mm 0 0;white-space:pre-line}
.evs-qr{width:36mm;text-align:center;flex:none}.evs-qr svg{width:36mm;height:36mm;display:block}.evs-qr small{font-size:8.5pt;color:#555;display:block;margin-top:1.5mm}
.evs-how{font-size:10.5pt;margin:0 0 3mm;color:#444}.evs-how b{color:var(--ink)}
.evs-grid{display:grid;grid-template-columns:1fr 1fr;gap:2mm 5mm}
.evs-box{display:flex;align-items:stretch;border:.35mm solid color-mix(in srgb,var(--a) 55%,#fff);border-radius:2mm;height:9.5mm;break-inside:avoid;overflow:hidden}
.evs-box i{font-style:normal;width:9mm;display:flex;align-items:center;justify-content:center;background:var(--a);color:#fff;font-weight:700;font-size:10pt;flex:none}
.evs-box span{flex:1;display:flex;align-items:flex-end;padding:0 3mm 1.4mm;font-size:7.5pt;color:#b5b0aa}
.evs-res-h{font-size:10.5pt;font-weight:700;margin:3.5mm 0 2mm;color:#8a6200}
.evs-box.res{border-color:#E7C46A;border-style:dashed;background:#FFF8E5}.evs-box.res i{background:#E7C46A;color:#4A3600}
.evs-pay{margin:2.5mm 0 0;font-size:10pt;line-height:1.4}.evs-pay b{color:var(--a)}
.evs-qrs{display:flex;flex-direction:column;gap:3mm;flex:none}.evs-qrs .evs-qr{width:30mm}.evs-qrs .evs-qr svg{width:30mm;height:30mm}
.evs-foot{margin-top:3mm;display:flex;justify-content:space-between;font-size:8.5pt;color:#888}
`;
async function qrSvg(text) {
  const { qrMatrix } = await import('./qr.js');
  const m = qrMatrix(text), n = m.length, q = 2;
  let d = ''; m.forEach((row, r) => row.forEach((on, c) => { if (on) d += `M${c + q} ${r + q}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
/** Innholdet på påmeldingslista uten HTML – brukes når lista sendes til Canva (js/canva.js, TILLEGG) */
export async function sheetParts(ev) {
  const t = tplOf(ev), seats = Math.max(0, Math.min(200, +ev.seats || 0)), res = Math.max(0, Math.min(20, ev.reserve == null ? 4 : +ev.reserve));
  const when = [cap(longDate(ev.date)), ev.time ? `kl. ${ev.time}${ev.end ? `–${ev.end}` : ''}` : ''].filter(Boolean).join(' ');
  const price = +ev.price > 0 ? `${(+ev.price).toLocaleString('nb-NO')} kr` : '';
  const facts = [['Når', when], ['Hvor', ev.location], ['Påmelding innen', ev.deadline ? cap(longDate(ev.deadline)) : ''], ['Plasser', seats ? String(seats) : ''], ['Egenandel', price], ['Kontakt', ev.contact]].filter(([, v]) => v);
  const qrs = [];
  if (ev.link) { try { qrs.push({ svg: await qrSvg(ev.link), label: 'Skann for mer info' }); } catch { /* uten QR */ } }
  const vp = vipps(); let pay = '';
  if (price && ev.vipps && vp.number) {
    pay = `Betal med Vipps til ${vp.number}${vp.name ? ` (${vp.name})` : ''}. Skriv navnet ditt og «${ev.title || 'arrangement'}» i meldingen.`;
    if (vp.link) { try { qrs.push({ svg: await qrSvg(vp.link), label: `Betal ${price} med Vipps` }); } catch { /* uten QR */ } }
  }
  return { t, seats, res, facts, pay, qrs };
}

export async function sheetHtml(ev, house) {
  const t = tplOf(ev), seats = Math.max(0, Math.min(200, +ev.seats || 0)), res = Math.max(0, Math.min(20, ev.reserve == null ? 4 : +ev.reserve));
  let qr = '';
  if (ev.link) { try { qr = `<div class="evs-qr">${await qrSvg(ev.link)}<small>Skann for mer info</small></div>`; } catch { qr = ''; } }  // flere QR-koder stables i høyre kolonne
  const when = [cap(longDate(ev.date)), ev.time ? `kl. ${ev.time}${ev.end ? `–${ev.end}` : ''}` : ''].filter(Boolean).join(' ');
  const price = +ev.price > 0 ? `${(+ev.price).toLocaleString('nb-NO')} kr` : '';
  const facts = [['Når', when], ['Hvor', ev.location], ['Påmelding innen', ev.deadline ? cap(longDate(ev.deadline)) : ''], ['Plasser', seats ? String(seats) : ''], ['Egenandel', price], ['Kontakt', ev.contact]].filter(([, v]) => v);
  // Vipps (husets nummer ligger hos Kjøkken › Regnskap)
  let pay = '';
  const vp = vipps();
  if (price && ev.vipps && vp.number) {
    let vq = ''; if (vp.link) { try { vq = await qrSvg(vp.link); } catch { vq = ''; } }
    pay = `<p class="evs-pay"><b>Betal med Vipps til ${esc(vp.number)}</b>${vp.name ? ` (${esc(vp.name)})` : ''}. Skriv navnet ditt og «${esc(ev.title || 'arrangement')}» i meldingen.</p>`;
    if (vq) qr += `<div class="evs-qr vipps">${vq}<small>Betal ${esc(price)} med Vipps</small></div>`;
  }
  const box = (i, cls = '') => `<div class="evs-box ${cls}"><i>${i}</i></div>`;
  return `<div class="evs t-${esc(ev.tpl || 'fest')}" style="--a:${t.a};--b:${t.b};--ink:${t.ink}">
    <div class="evs-top"><div class="evs-h">${t.deco ? `<svg class="evs-deco" viewBox="0 0 190 34" aria-hidden="true">${t.deco}</svg>` : ''}
      <p class="evs-k">Påmelding</p><h1>${esc(ev.title || 'Arrangement')}</h1>
      <dl class="evs-facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      ${ev.info ? `<p class="evs-info">${esc(ev.info)}</p>` : ''}${pay}</div>${qr ? `<div class="evs-qrs">${qr}</div>` : ''}</div>
    <p class="evs-how">Skriv <b>fornavn og første bokstav i etternavnet</b>, f.eks. «Kari H.»</p>
    <div class="evs-grid">${Array.from({ length: seats }, (_, i) => box(i + 1)).join('')}</div>
    ${res ? `<p class="evs-res-h">Reserveliste – hvis noen melder frafall</p><div class="evs-grid">${Array.from({ length: res }, (_, i) => box(`R${i + 1}`, 'res')).join('')}</div>` : ''}
    <div class="evs-foot"><span>${esc((house && house.name) || '')}</span><span>${esc(ev.title || '')}</span></div>
  </div>`;
}
export async function printSheet(ev, house) {
  const w = window.open('', '_blank'); if (!w) { toast('Tillat sprettoppvinduer for å skrive ut'); return; }
  const html = await sheetHtml(ev, house);
  w.document.write(`<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>Påmelding – ${esc(ev.title || '')}</title>
    <link rel="stylesheet" href="https://fonts.bunny.net/css?family=jost:300,400,500,600,700&display=swap"><style>@page{size:A4;margin:0}body{margin:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}${SHEET_CSS}</style></head><body>${html}</body></html>`);
  w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 500);
}

/** Last ned påmeldingslista som A4-PDF (html2canvas + jsPDF, samme som møtereferatet) */
function loadScript(src) {
  return new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('Fikk ikke lastet ' + src)); document.head.appendChild(el); });
}
export async function downloadPdf(ev, house) {
  if (!window.html2canvas) await loadScript('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js');
  if (!window.jspdf) await loadScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
  if (!document.getElementById('evs-css')) { const st = document.createElement('style'); st.id = 'evs-css'; st.textContent = SHEET_CSS; document.head.appendChild(st); }
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;background:#fff';
  host.innerHTML = await sheetHtml(ev, house);
  document.body.appendChild(host);
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const el = host.firstElementChild;
    const canvas = await window.html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
    // lengre enn ett A4-ark (mye tekst): krympes så alt får plass på én side
    let w = 210, h = canvas.height * 210 / canvas.width;
    if (h > 297) { w = 210 * 297 / h; h = 297; }
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', (210 - w) / 2, 0, w, h);
    pdf.save(`Påmelding ${(ev.title || 'arrangement').replace(/[^\p{L}\p{N} ._-]/gu, '').trim()}.pdf`);
  } finally { host.remove(); }
}

// ---------- sider ----------
export async function show(c, sub, param) {
  // CANVA: tilbake fra innlogging hos Canva (?canva=ok|feil|avbrutt|utlopt før #)
  const cv = new URLSearchParams(location.search).get('canva');
  if (cv) { history.replaceState(null, '', location.pathname + location.hash); toast(cv === 'ok' ? 'Canva er koblet til. Trykk «Åpne i Canva» igjen.' : cv === 'avbrutt' ? 'Tilkoblingen til Canva ble avbrutt' : 'Fikk ikke koblet til Canva – prøv igjen'); }
  ctx = c;
  if (!document.getElementById('evs-css')) { const st = document.createElement('style'); st.id = 'evs-css'; st.textContent = SHEET_CSS; document.head.appendChild(st); }
  await S.load(c.house.id);
  if (sub === 'a' && param) return editPage(param);
  if (sub === 'ny') return editPage('ny');
  return listPage();
}
function card(ev, past) {
  const d = pd(ev.date), dl = ev.deadline ? daysTo(ev.deadline) : null, n = past && isStaff() ? people(ev.id).length : null;
  const sub = [ev.time ? `kl. ${ev.time}` : '', ev.location].filter(Boolean).join(' · ');
  const right = past ? (n != null ? `${n} deltok` : '') : dl == null ? '' : dl < 0 ? 'Påmeldingen er stengt' : dl === 0 ? 'Frist i dag' : `Frist om ${dl} d`;
  return `<a class="ev-card${past ? ' past' : ''}" href="#/arrangementer/a/${ev.id}" style="--a:${tplOf(ev).a}">
    <span class="ev-date"><b>${ev.date ? d.getDate() : '?'}</b>${ev.date ? MND[d.getMonth()].slice(0, 3) : ''}</span>
    <span class="ev-m"><b>${esc(ev.title || 'Uten tittel')}</b><small>${esc(cap(longDate(ev.date)))}${sub ? ` · ${esc(sub)}` : ''}</small></span>
    <span class="ev-r">${ev.seats ? `<small>${ev.seats} plasser</small>` : ''}<em class="${dl != null && dl < 0 && !past ? 'shut' : ''}">${esc(right)}</em></span></a>`;
}
function listPage() {
  const t = today(), all = list().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const up = all.filter((e) => !e.date || e.date >= t), past = all.filter((e) => e.date && e.date < t).reverse();
  ctx.root.innerHTML = `<div class="mt ev">
    <div class="row" style="align-items:flex-end"><div><div class="eyebrow">Huset</div><h1 class="mt-h1">Arrangementer</h1></div><span class="spacer"></span><a class="btn primary or" href="#/arrangementer/ny" data-mob-more="Nytt arrangement">+ Nytt arrangement</a></div>
    <p class="sub">Lag arrangementet, skriv ut påmeldingslista og fyll inn hvem som deltok etterpå.</p>
    <section class="mt-sec"><h2>Kommende</h2><div class="ev-list">${up.map((e) => card(e, false)).join('') || '<div class="card empty">Ingen kommende arrangementer. Trykk «+ Nytt arrangement».</div>'}</div></section>
    ${past.length ? `<section class="mt-sec"><h2>Tidligere</h2><div class="ev-list">${past.map((e) => card(e, true)).join('')}</div></section>` : ''}
  </div>`;
}

function editPage(id) {
  const isNew = id === 'ny';
  const ev = isNew ? { id: uid(), title: '', tpl: 'fest', date: '', time: '', end: '', deadline: '', seats: 20, reserve: 4, contact: ctx.me.display_name || '', location: '', info: '', link: '', by: ctx.me.email } : getEv(id);
  if (!ev) { ctx.root.innerHTML = '<div class="mt"><p class="muted">Fant ikke arrangementet.</p><a href="#/arrangementer">‹ Arrangementer</a></div>'; return; }
  let saved = !isNew, names = people(ev.id).slice();
  const f = (k, label, type = 'text', extra = '') => `<label>${label}<input id="ev-${k}" type="${type}" value="${esc(ev[k] == null ? '' : String(ev[k]))}" ${extra}></label>`;
  ctx.root.innerHTML = `<div class="mt ev ev-edit">
    <div class="row" style="align-items:flex-end"><div><div class="eyebrow">Arrangement</div><h1 class="mt-h1" id="ev-h">${esc(ev.title || 'Nytt arrangement')}</h1></div><span class="spacer"></span>
      ${saved ? '<button class="btn" id="ev-del" data-mob-more="Slett">Slett</button>' : ''}<button class="btn" id="ev-canva" data-mob-more="Åpne i Canva" title="Sender påmeldingslista til Canva som et design du kan endre">Åpne i Canva</button><button class="btn" id="ev-pdf" data-mob-more="Last ned PDF">Last ned PDF</button><button class="btn" id="ev-print">Skriv ut påmeldingsliste</button><button class="btn primary or" id="ev-save-top">${isNew ? 'Lagre arrangementet' : 'Lagre endringer'}</button></div>
    <div class="ev-two">
      <div class="ev-col">
        <section class="mt-card kp-form-in"><h2>Om arrangementet</h2>
          ${f('title', 'Tittel', 'text', 'maxlength="80" placeholder="F.eks. Julebord"')}
          <div class="ev-row3">${f('date', 'Dato', 'date')}${f('time', 'Starter', 'time')}${f('end', 'Slutter (valgfritt)', 'time')}</div>
          <div class="ev-row3">${f('deadline', 'Påmeldingsfrist', 'date')}${f('seats', 'Antall plasser', 'number', 'min="0" max="200"')}${f('reserve', 'Reserveplasser', 'number', 'min="0" max="20"')}</div>
          ${f('location', 'Sted', 'text', 'maxlength="100" placeholder="F.eks. Spisesalen"')}
          <div class="ev-pay"><label class="ev-chk"><input type="checkbox" id="ev-haspay" ${+ev.price > 0 ? 'checked' : ''}> Egenandel</label>
            <div class="ev-payf" ${+ev.price > 0 ? '' : 'hidden'}>${f('price', 'Beløp (kr)', 'number', 'min="0" max="100000"')}
              <label class="ev-chk"><input type="checkbox" id="ev-vipps" ${ev.vipps ? 'checked' : ''} ${vipps().number ? '' : 'disabled'}> Vipps-QR på lista ${vipps().number ? `<small class="muted">(${esc(vipps().number)})</small>` : '<small class="muted">– legg inn husets Vipps under Kjøkken › Regnskap</small>'}</label></div></div>
          ${f('contact', 'Kontaktperson', 'text', 'maxlength="60"')}
          <label>Informasjon<textarea id="ev-info" rows="4" maxlength="800" placeholder="Hva skjer, hva koster det, hva bør man ta med?">${esc(ev.info || '')}</textarea></label>
          ${f('link', 'Lenke til arrangementet (valgfritt – gir QR-kode på lista)', 'url', 'placeholder="https://…"')}
        </section>
        <section class="mt-card"><h2>Stemning</h2><p class="muted">Malen bestemmer farger og pynt på påmeldingslista.</p>
          <div class="ev-tpls">${Object.entries(TEMPLATES).map(([k, t]) => `<button type="button" class="ev-tpl${ev.tpl === k ? ' on' : ''}" data-tpl="${k}" style="--a:${t.a};--b:${t.b}"><i></i><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></button>`).join('')}</div>
        </section>
        ${isStaff() ? `<section class="mt-card" id="ev-who"><h2>Hvem deltok</h2><p class="muted">Fylles inn etterpå: fornavn og forbokstav i etternavnet. Bare ansatte ser lista.</p>
          <div class="ev-names" id="ev-names"></div>
          <div class="ev-add"><input id="ev-nm" placeholder="F.eks. Kari H. – trykk Enter" maxlength="40" ${saved ? '' : 'disabled'}><button class="btn" id="ev-nm-add" ${saved ? '' : 'disabled'}>Legg til</button></div>
          ${saved ? '' : '<small class="muted">Lagre arrangementet først.</small>'}</section>` : ''}
        <div class="ev-acts"><a class="btn" href="#/arrangementer">Tilbake</a><span class="spacer"></span><button class="btn primary or" id="ev-save">${isNew ? 'Lagre arrangementet' : 'Lagre endringer'}</button></div>
      </div>
      <div class="ev-prev-w"><div class="ev-prev-h"><b>Påmeldingslista</b><small class="muted">Slik blir utskriften · over ca. 24 plasser blir det to sider</small></div><div class="ev-prev" id="ev-prev"></div></div>
    </div>
  </div>`;
  const read = () => {
    ['title', 'date', 'time', 'end', 'deadline', 'location', 'contact', 'link'].forEach((k) => { ev[k] = $('#ev-' + k).value.trim(); });
    ev.seats = Math.max(0, Math.min(200, parseInt($('#ev-seats').value, 10) || 0));
    ev.reserve = Math.max(0, Math.min(20, parseInt($('#ev-reserve').value, 10) || 0));
    ev.info = $('#ev-info').value.trim();
    const hp = $('#ev-haspay').checked; $('.ev-payf').hidden = !hp;
    ev.price = hp ? Math.max(0, parseInt($('#ev-price').value, 10) || 0) : 0;
    ev.vipps = hp && $('#ev-vipps').checked;
  };
  let pt = null;
  const preview = () => { clearTimeout(pt); pt = setTimeout(async () => { read(); $('#ev-h').textContent = ev.title || 'Nytt arrangement'; const box = $('#ev-prev'); if (box) { box.innerHTML = await sheetHtml(ev, ctx.house); fit(); } }, 150); };
  const fit = () => { const box = $('#ev-prev'), sh = box && box.firstElementChild; if (!sh) return; const sc = box.clientWidth / sh.offsetWidth; sh.style.transform = `scale(${sc})`; box.style.height = `${sh.offsetHeight * sc}px`; };
  window.addEventListener('resize', fit);
  $$('.ev-edit input, .ev-edit textarea').forEach((el) => { if (el.id !== 'ev-nm') { el.addEventListener('input', preview); el.addEventListener('change', preview); } });
  $$('[data-tpl]').forEach((b) => b.onclick = () => { ev.tpl = b.dataset.tpl; $$('[data-tpl]').forEach((x) => x.classList.toggle('on', x === b)); preview(); });
  const save = () => {
    read();
    if (!ev.title) { toast('Gi arrangementet en tittel'); $('#ev-title').focus(); return false; }
    if (!ev.date) { toast('Velg dato'); $('#ev-date').focus(); return false; }
    if (ev.link && !/^https?:\/\//.test(ev.link)) { toast('Lenken må starte med https://'); return false; }
    if (ev.deadline && ev.deadline > ev.date) { toast('Påmeldingsfristen er etter arrangementet'); return false; }
    S.saveItem('arr', ev);
    if (!saved) { saved = true; toast('Arrangementet er lagret'); ctx.go(`#/arrangementer/a/${ev.id}`); return true; }
    toast('Endringene er lagret'); return true;
  };
  $('#ev-save').onclick = save;
  $('#ev-save-top').onclick = save;  // UX runde 2: lagre står øverst som hovedknapp
  $('#ev-pdf').onclick = async (e) => {
    read(); if (!ev.title || !ev.date) { toast('Fyll inn tittel og dato først'); return; }
    if (saved) S.saveItem('arr', ev);
    const b = e.currentTarget; b.disabled = true; const t0 = b.textContent; b.textContent = 'Lager PDF …';
    try { await downloadPdf(ev, ctx.house); } catch (er) { console.error(er); toast('Fikk ikke laget PDF: ' + er.message); }
    b.disabled = false; b.textContent = t0;
  };
  // CANVA (tillegg, js/canva.js): påmeldingslista som redigerbart design
  $('#ev-canva').onclick = async () => {
    read(); if (!ev.title || !ev.date) { toast('Fyll inn tittel og dato først'); return; }
    if (saved) S.saveItem('arr', ev);
    (await import('./canva.js')).openInCanva(ctx, ev);
  };
  $('#ev-print').onclick = () => { read(); if (!ev.title || !ev.date) { toast('Fyll inn tittel og dato først'); return; } if (saved) S.saveItem('arr', ev); printSheet(ev, ctx.house); };
  const del = $('#ev-del'); if (del) del.onclick = () => { if (!confirm('Slette arrangementet? Deltakerlista slettes også.')) return; S.deleteItem('arr', ev.id); if (S.getItem('arr_p', ev.id)) S.deleteItem('arr_p', ev.id); toast('Arrangementet er slettet'); ctx.go('#/arrangementer'); };
  // deltakere (bare ansatte)
  const drawNames = () => {
    const host = $('#ev-names'); if (!host) return;
    host.innerHTML = names.length ? `<p class="ev-cnt"><b>${names.length}</b> deltok${ev.seats ? ` av ${ev.seats} plasser` : ''}</p>${names.map((n, i) => `<span class="ev-nm">${esc(n)}<button type="button" data-rm="${i}" aria-label="Fjern ${esc(n)}">×</button></span>`).join('')}` : '<p class="muted">Ingen registrert ennå.</p>';
    $$('[data-rm]', host).forEach((b) => b.onclick = () => { names.splice(+b.dataset.rm, 1); persist(); });
  };
  const persist = () => { if (names.length) S.saveItem('arr_p', { id: ev.id, names }); else if (S.getItem('arr_p', ev.id)) S.deleteItem('arr_p', ev.id); drawNames(); };
  const add = () => { const inp = $('#ev-nm'); const n = shortName(inp.value); if (!n) return; if (names.includes(n)) { toast(`${n} står allerede på lista`); return; } names.push(n); inp.value = ''; persist(); inp.focus(); };
  if ($('#ev-nm')) { $('#ev-nm').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }; $('#ev-nm-add').onclick = add; }
  drawNames();
  preview();
}
