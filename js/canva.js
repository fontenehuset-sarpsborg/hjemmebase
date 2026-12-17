// CANVA (tillegg, kan fjernes: se CANVA.md). «Åpne i Canva» på et arrangement.
// Påmeldingslista bygges som en PowerPoint-fil (A4 stående) med ekte tekst, bokser og QR-bilder, så alt kan
// endres i Canva. Med Canva-koblingen (Edge Function «Canva») sendes fila rett inn i Canva og åpnes der;
// uten kobling kan fila lastes ned og importeres i Canva for hånd (Opprett design › Importer fil).
import * as api from './api.js';
import { $, esc, toast } from './ui.js';
import { popup } from './modal.js';
import { sheetParts } from './events.js';

const LIB = 'https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js';
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

function loadScript(src) {
  return new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('Fikk ikke lastet ' + src)); document.head.appendChild(el); });
}
async function call(ctx, action, body = {}) {
  const { data, error } = await api.client().functions.invoke('Canva', { body: { house_id: ctx.house.id, action, ...body } });
  if (error) {
    let msg = error.message || String(error);
    try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch { /* ingen detaljer */ }
    if (/Failed to send a request|not found|404/i.test(msg)) msg = 'Funksjonen «Canva» finnes ikke i Supabase ennå (se CANVA.md).';
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}

/** SVG-tekst → PNG (base64 uten «data:») for PowerPoint */
function svgToPng(svg, w, h) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0)'; g.drawImage(img, 0, 0, w, h); res(c.toDataURL('image/png').slice(5)); };
    img.onerror = () => rej(new Error('Kunne ikke tegne bildet'));
    const s = /xmlns=/.test(svg) ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  });
}
const hex = (c) => String(c || '#000000').replace('#', '').slice(0, 6).toUpperCase();
const DASH = { fest: 'dash', tur: 'solid', kultur: 'solid', kurs: 'solid', jul: 'lgDash', enkel: 'solid' };

/** Bygger påmeldingslista som PowerPoint (pptxgenjs). Returnerer pptx-objektet. */
export async function buildPptx(ev, house) {
  if (!window.PptxGenJS) await loadScript(LIB);
  const P = await sheetParts(ev);
  const { t } = P, A = hex(t.a), B = hex(t.b), INK = hex(t.ink), FONT = 'Arial';
  const pptx = new window.PptxGenJS();
  pptx.defineLayout({ name: 'A4P', width: 8.27, height: 11.69 });
  pptx.layout = 'A4P';
  pptx.title = ev.title || 'Påmeldingsliste';
  const W = 8.27, H = 11.69, M = 0.55, IW = W - 2 * M;
  const frame = (s) => s.addShape(pptx.ShapeType.rect, { x: 0.3, y: 0.3, w: W - 0.6, h: H - 0.6, fill: { type: 'none' }, line: { color: A, width: ev.tpl === 'kurs' ? 1 : 2.25, dashType: DASH[ev.tpl] || 'solid' } });
  const foot = (s) => {
    s.addText((house && house.name) || '', { x: M, y: H - 0.72, w: IW / 2, h: 0.25, fontFace: FONT, fontSize: 8, color: '8A847C' });
    s.addText(ev.title || '', { x: M + IW / 2, y: H - 0.72, w: IW / 2, h: 0.25, fontFace: FONT, fontSize: 8, color: '8A847C', align: 'right' });
  };

  // ---------- side 1: toppen ----------
  let s = pptx.addSlide(); s.background = { color: 'FFFFFF' }; frame(s);
  const qrW = P.qrs.length ? 1.35 : 0, textW = IW - 0.4 - (qrW ? qrW + 0.25 : 0);
  const infoLines = ev.info ? Math.ceil(String(ev.info).length / (qrW ? 78 : 100)) + (String(ev.info).match(/\n/g) || []).length : 0;
  const factsH = P.facts.length * 0.24;
  const bandH = Math.max(qrW ? 0.35 + P.qrs.length * 1.65 : 0, 1.25 + factsH + (infoLines ? 0.12 + infoLines * 0.19 : 0) + (P.pay ? 0.5 : 0) + 0.2);
  s.addShape(pptx.ShapeType.roundRect, { x: M, y: M, w: IW, h: bandH, fill: { color: B }, line: { type: 'none' }, rectRadius: 0.12 });
  if (t.deco) { try { s.addImage({ data: await svgToPng(`<svg viewBox="0 0 190 34">${t.deco}</svg>`, 570, 102), x: M + 0.2, y: M + 0.12, w: 1.9, h: 0.34 }); } catch { /* uten pynt */ } }
  let y = M + 0.5;
  s.addText('PÅMELDING', { x: M + 0.2, y, w: textW, h: 0.22, fontFace: FONT, fontSize: 9, bold: true, color: A, charSpacing: 3 }); y += 0.22;
  s.addText(ev.title || 'Arrangement', { x: M + 0.2, y, w: textW, h: 0.5, fontFace: FONT, fontSize: 24, bold: true, color: INK, valign: 'top', fit: 'shrink' }); y += 0.55;
  P.facts.forEach(([k, v]) => {
    s.addText(k, { x: M + 0.2, y, w: 1.35, h: 0.24, fontFace: FONT, fontSize: 9.5, bold: true, color: A });
    s.addText(v, { x: M + 1.55, y, w: textW - 1.35, h: 0.24, fontFace: FONT, fontSize: 10, color: INK });
    y += 0.24;
  });
  if (ev.info) { y += 0.08; s.addText(String(ev.info), { x: M + 0.2, y, w: textW, h: infoLines * 0.19 + 0.05, fontFace: FONT, fontSize: 9.5, color: INK, valign: 'top' }); y += infoLines * 0.19 + 0.05; }
  if (P.pay) { y += 0.08; s.addText(P.pay, { x: M + 0.2, y, w: textW, h: 0.4, fontFace: FONT, fontSize: 9.5, bold: true, color: INK, valign: 'top' }); }
  for (let i = 0; i < P.qrs.length; i++) {
    const q = P.qrs[i], qx = M + IW - qrW - 0.2, qy = M + 0.2 + i * 1.65;
    try { s.addImage({ data: await svgToPng(q.svg, 540, 540), x: qx, y: qy, w: qrW, h: qrW }); } catch { /* uten QR */ }
    s.addText(q.label, { x: qx - 0.1, y: qy + qrW, w: qrW + 0.2, h: 0.22, fontFace: FONT, fontSize: 7, color: '6F6A63', align: 'center' });
  }
  y = M + bandH + 0.15;
  s.addText([{ text: 'Skriv ' }, { text: 'fornavn og første bokstav i etternavnet', options: { bold: true } }, { text: ', f.eks. «Kari H.»' }], { x: M, y, w: IW, h: 0.26, fontFace: FONT, fontSize: 9.5, color: '555555' });
  y += 0.34;

  // ---------- boksene (to kolonner, går over på neste side ved behov) ----------
  const colW = (IW - 0.2) / 2, minH = 0.34, maxH = 0.6, bottom = H - 0.85;
  const boxes = [...Array.from({ length: P.seats }, (_, i) => ({ n: String(i + 1), res: false })), ...Array.from({ length: P.res }, (_, i) => ({ n: `R${i + 1}`, res: true }))];
  const seatRows = Math.ceil(P.seats / 2), resRows = Math.ceil(P.res / 2);
  const firstSpace = bottom - y - (P.res ? 0.35 : 0);
  const rowH = Math.max(minH, Math.min(maxH, firstSpace / Math.max(1, seatRows + resRows)));
  let col = 0, resHeader = false;
  for (const b of boxes) {
    if (b.res && !resHeader) {
      if (col) { col = 0; y += rowH; }
      if (y + 0.3 + rowH > bottom) { foot(s); s = pptx.addSlide(); s.background = { color: 'FFFFFF' }; frame(s); y = M + 0.1; }
      s.addText('Reserveliste – hvis noen melder frafall', { x: M, y: y + 0.04, w: IW, h: 0.24, fontFace: FONT, fontSize: 9.5, bold: true, color: '9A7A1E' });
      y += 0.32; resHeader = true;
    }
    if (y + rowH > bottom) { foot(s); s = pptx.addSlide(); s.background = { color: 'FFFFFF' }; frame(s); y = M + 0.1; }
    const x = M + col * (colW + 0.2), h = rowH - 0.08;
    const lc = b.res ? 'E0B43A' : A;
    s.addShape(pptx.ShapeType.roundRect, { x, y, w: colW, h, fill: { color: b.res ? 'FFF6D6' : 'FFFFFF' }, line: { color: lc, width: 0.75 }, rectRadius: 0.05 });
    s.addShape(pptx.ShapeType.roundRect, { x, y, w: 0.38, h, fill: { color: lc }, line: { type: 'none' }, rectRadius: 0.05 });
    s.addText(b.n, { x, y, w: 0.38, h, fontFace: FONT, fontSize: 8.5, bold: true, color: b.res ? '3B2E0A' : 'FFFFFF', align: 'center', valign: 'middle' });
    col = 1 - col; if (!col) y += rowH;
  }
  foot(s);
  return pptx;
}

const fileName = (ev) => `Påmelding ${(ev.title || 'arrangement').replace(/[^\p{L}\p{N} ._-]/gu, '').trim()}`.slice(0, 80);

/** Popupen bak «Åpne i Canva» */
export async function openInCanva(ctx, ev) {
  const p = popup({ title: 'Åpne i Canva', sub: ev.title, size: 's', cls: 'kp-form',
    body: `<p class="muted" id="cv-st">Sjekker Canva-koblingen …</p><div class="cv-acts" id="cv-acts"></div>
      <details class="cv-how"><summary>Uten kobling: last ned og importer selv</summary>
        <p class="muted small">Last ned fila under. I Canva: <b>Opprett design › Importer fil</b> (eller dra fila inn). Tekst, bokser og QR-koder blir egne deler du kan endre.</p>
        <button type="button" class="btn" id="cv-dl">Last ned for Canva (.pptx)</button></details>` });
  const st = $('#cv-st', p.body), acts = $('#cv-acts', p.body);
  $('#cv-dl', p.body).onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { const x = await buildPptx(ev, ctx.house); await x.writeFile({ fileName: fileName(ev) + '.pptx' }); } catch (er) { toast(er.message); }
    b.disabled = false;
  };
  let s = { configured: false, connected: false };
  try { s = await call(ctx, 'status'); } catch (e) { st.textContent = e.message; }
  if (!s.configured) { st.innerHTML = 'Canva-koblingen er ikke satt opp ennå (admin: se CANVA.md). Du kan laste ned fila og importere den i Canva selv.'; $('.cv-how', p.body).open = true; return; }
  if (!s.connected) {
    st.textContent = 'Koble din Canva-konto til Kontor én gang. Etterpå havner lista rett i din Canva.';
    acts.innerHTML = '<button type="button" class="btn primary or" id="cv-con">Koble til Canva</button>';
    $('#cv-con', p.body).onclick = async () => { try { const r = await call(ctx, 'start', { return_to: location.href }); location.href = r.url; } catch (e) { toast(e.message); } };
    return;
  }
  st.textContent = 'Lista blir et nytt design i din Canva, med tekst og bokser du kan endre.';
  acts.innerHTML = '<button type="button" class="btn primary or" id="cv-go">Send til Canva</button><button type="button" class="link-add" id="cv-off">Koble fra</button>';
  $('#cv-off', p.body).onclick = async () => { try { await call(ctx, 'disconnect'); toast('Canva er koblet fra'); p.forceClose(); } catch (e) { toast(e.message); } };
  $('#cv-go', p.body).onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Lager designet …';
    const win = window.open('about:blank', '_blank');   // åpnes med en gang, ellers stopper nettleseren den
    try {
      const x = await buildPptx(ev, ctx.house);
      const data = await x.write({ outputType: 'base64' });
      let r = await call(ctx, 'import', { title: ev.title || 'Påmeldingsliste', mime: PPTX_MIME, data });
      for (let i = 0; i < 6 && r.job && !r.edit_url; i++) { b.textContent = 'Canva jobber …'; r = await call(ctx, 'job', { id: r.job }); }
      if (!r.edit_url) throw new Error('Canva bruker lang tid. Se etter designet i Canva om litt.');
      if (win) win.location.href = r.edit_url; else window.open(r.edit_url, '_blank');
      st.innerHTML = `✓ Designet er laget i Canva. <a href="${esc(r.edit_url)}" target="_blank" rel="noopener">Åpne det igjen</a>`;
      b.textContent = 'Send på nytt'; b.disabled = false;
    } catch (er) {
      if (win) win.close();
      toast(er.message); b.disabled = false; b.textContent = 'Send til Canva';
      if (/Koble til Canva igjen/.test(er.message)) openInCanva(ctx, ev);
    }
  };
}
