// Lager HTML-dokumentet som skrives ut, i samme design som «Lunsjliste.pdf»:
// oransje banner, logo, grå felt, sirkler for betalt. Ren funksjon uten avhengighet til Winorg.
(function () {
  const ROWS = 22;          // antall rader per side (som i PDF-en)
  const ROW_TOP = 60.3;     // mm
  const ROW_PITCH = 9.07;   // mm
  const ROW_H = 8.2;        // mm

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const ALLERGENS = [['G', 'Gluten'], ['Sk', 'Skalldyr'], ['E', 'Egg'], ['F', 'Fisk'], ['P', 'Peanøtter'], ['So', 'Soya'],
    ['M', 'Melk/laktose'], ['N', 'Nøtter'], ['Sel', 'Selleri'], ['Sen', 'Sennep'], ['SS', 'Sesamfrø'],
    ['Sv', 'Svoveldioksid og sulfitter'], ['L', 'Lupin'], ['B', 'Bløtdyr']];
  const allergyLine = list => list.map(([k, v]) => `<b>${k}:</b> ${v}`).join(', ');

  // second: {label, value, labelLeft, labelSize, boxLeft, boxW} eller null. dateW = bredde på datofeltet (mm).
  function frame(title, dateText, second, inner, footer, dateW) {
    const w = dateW || 76.5;
    let sec = '';
    if (second) {
      sec = `<div class="lbl" style="left:${second.labelLeft || 120.5}mm;top:41.7mm;font-size:${second.labelSize || 15}pt">${esc(second.label)}</div>
      <div class="field" style="left:${second.boxLeft || 151.7}mm;top:42.7mm;width:${second.boxW || 37.2}mm">${esc(second.value || '')}</div>`;
    }
    return `<section class="page">
      <div class="banner"><span>${esc(title)}</span></div>
      <img class="logo" src="${window.WI_LOGO || ''}" alt="Fontenehuset Sarpsborg">
      <div class="lbl" style="left:25.9mm;top:41.7mm">Dato:</div>
      <div class="field" style="left:39.7mm;top:42.7mm;width:${w}mm">${esc(dateText)}</div>
      ${sec}${inner}${footer || ''}
    </section>`;
  }

  const rowTop = i => (ROW_TOP + i * ROW_PITCH).toFixed(2) + 'mm';

  function lunchPage(dateText) {
    let h = `<div class="sm" style="left:25.9mm;top:54.2mm">Betalt</div>
      <div class="sm" style="left:39.7mm;top:54.2mm">Navn</div>
      <div class="sm" style="left:151.7mm;top:54.2mm">Allergier</div>`;
    for (let i = 0; i < ROWS; i++) {
      h += `<div class="circle" style="left:25.9mm;top:${rowTop(i)}"></div>
        <div class="field r" style="left:39.7mm;top:${rowTop(i)};width:107.4mm"></div>
        <div class="field r" style="left:151.7mm;top:${rowTop(i)};width:37.2mm"></div>`;
    }
    const footer = `<div class="legend" style="left:25.9mm;top:263mm"><b>V</b> = Vipps<br><b>K</b> = Klippekort</div>
      <div class="lbl center" style="left:0;width:210mm;top:265mm;padding-left:10mm">Allergi oversikt</div>
      <div class="allergy" style="top:274mm">${allergyLine(ALLERGENS.slice(0, 8))}<br>${allergyLine(ALLERGENS.slice(8))}</div>`;
    return frame('Lunsjliste', dateText, { label: 'Antall serveringer:', labelLeft: 100, labelSize: 13, boxLeft: 151.7, boxW: 37.2 }, h, footer, 56);
  }

  function memberPage(dateText, count, names, pageNo, pageTotal) {
    let h = `<div class="sm" style="left:25.9mm;top:54.2mm">Navn</div>
      <div class="sm" style="left:123mm;top:54.2mm">Innsjekk</div>
      <div class="sm" style="left:158mm;top:54.2mm">Utsjekk</div>`;
    for (let i = 0; i < ROWS; i++) {
      const n = names[i] || '';
      h += `<div class="field r name" style="left:25.9mm;top:${rowTop(i)};width:93.1mm">${esc(n)}</div>
        <div class="field r" style="left:123mm;top:${rowTop(i)};width:31mm"></div>
        <div class="field r" style="left:158mm;top:${rowTop(i)};width:30.9mm"></div>`;
    }
    return frame('Medlemmer', dateText, { label: 'Medlemmer:', value: String(count) }, h,
      `<div class="pageno">Side ${pageNo} av ${pageTotal}</div>`);
  }

  // Besøksside. staff/guests = lister med navn (kan være tomme). Uten lister: ren besøksside.
  const SLOTS = 23, SLOT_TOP = 52.5;
  const NAME_X = 25.9, NAME_W = 79.1, IN_X = 109, OUT_X = 137, OMV_X = 165, BOX_W = 24, CIRCLE_X = 25.9, NAME2_X = 37.3, NAME2_W = 67.7;
  function visitPage(dateText, staff, guests, extraOnly) {
    const nStaff = extraOnly ? 0 : staff.length, nGuest = extraOnly ? 0 : guests.length;
    const headers = extraOnly ? 1 : 1 + (nStaff ? 1 : 0) + (nGuest ? 1 : 0);
    const visitorRows = Math.max(0, SLOTS - headers - nStaff - nGuest);
    const y = i => (SLOT_TOP + i * ROW_PITCH).toFixed(2) + 'mm';
    let h = '', slot = 0;
    const header = (title, withOmv) => {
      h += `<div class="sect" style="left:${NAME_X}mm;top:${(SLOT_TOP + slot * ROW_PITCH + 1.3).toFixed(2)}mm">${esc(title)}</div>
        <div class="sm" style="left:${IN_X + 2.5}mm;top:${(SLOT_TOP + slot * ROW_PITCH + 4.6).toFixed(2)}mm">Innsjekk</div>
        <div class="sm" style="left:${OUT_X + 2.5}mm;top:${(SLOT_TOP + slot * ROW_PITCH + 4.6).toFixed(2)}mm">Utsjekk</div>
        ${withOmv ? `<div class="sm" style="left:${OMV_X + 2.5}mm;top:${(SLOT_TOP + slot * ROW_PITCH + 4.6).toFixed(2)}mm">Omvisning</div>` : ''}`;
      slot++;
    };
    const boxes = (withOmv) => `<div class="field r" style="left:${IN_X}mm;top:${y(slot)};width:${BOX_W}mm"></div>
        <div class="field r" style="left:${OUT_X}mm;top:${y(slot)};width:${BOX_W}mm"></div>
        ${withOmv ? `<div class="field r" style="left:${OMV_X}mm;top:${y(slot)};width:${BOX_W - 0.1}mm"></div>` : ''}`;
    header('Besøkende', true);
    for (let i = 0; i < visitorRows; i++, slot++) {
      h += `<div class="field r" style="left:${NAME_X}mm;top:${y(slot)};width:${NAME_W}mm"></div>${boxes(true)}`;
    }
    const people = (title, list) => {
      if (!list.length) return;
      header(title, false);
      list.forEach(n => {
        h += `<div class="circle" style="left:${CIRCLE_X}mm;top:${y(slot)}"></div>
          <div class="field r name" style="left:${NAME2_X}mm;top:${y(slot)};width:${NAME2_W}mm">${esc(n)}</div>${boxes(false)}`;
        slot++;
      });
    };
    if (!extraOnly) { people('Medarbeidere', staff); people('Vikar / Praksis', guests); }
    return frame('Innsjekk', dateText, null, h, '');
  }

  const BLANK = '<section class="page"></section>';

  // Rekkefølge (dobbeltsidig utskrift):
  //  1. Besøksside (enkeltark: bakside blank), evt. ekstra besøkssider (enkeltark)
  //  2. Medlemsliste, partall antall sider (tosidig)
  //  3. Lunsjliste (enkeltark, bakerst)
  window.buildPrintDocument = function ({ members, dateText, extraVisit, staff, guests }) {
    const pages = [];
    pages.push(visitPage(dateText, staff || [], guests || [], false), BLANK);
    for (let i = 0; i < (extraVisit || 0); i++) pages.push(visitPage(dateText, [], [], true), BLANK);

    const names = members.map(m => `${m.first} ${m.last}`.trim());
    const nMember = Math.max(1, Math.ceil(names.length / ROWS));
    for (let i = 0; i < nMember; i++) {
      pages.push(memberPage(dateText, names.length, names.slice(i * ROWS, (i + 1) * ROWS), i + 1, nMember));
    }
    if (nMember % 2 === 1) pages.push(BLANK); // fyll opp arket så lunsjlisten får eget ark

    pages.push(lunchPage(dateText));

    return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>Innsjekkliste</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; color: #111;
    font-family: "Futura", "Futura PT", "Century Gothic", "Avenir Next", "Trebuchet MS", Arial, sans-serif;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { position: relative; width: 210mm; height: 297mm; overflow: hidden; page-break-after: always; break-after: page; background: #fff; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .page > * { position: absolute; }
  .banner { left: 0; top: 15.5mm; width: 100.5mm; height: 20mm; background: #ee7134;
    clip-path: polygon(0 0, 92% 0, 100% 50%, 92% 100%, 0 100%); }
  .banner span { position: absolute; left: 20.8mm; top: 0; line-height: 20mm; color: #fff; font-size: 31pt; font-weight: 800; letter-spacing: .2px; }
  .logo { left: 105mm; top: 19.1mm; width: 84mm; }
  .lbl { font-size: 15pt; font-weight: 800; line-height: 10mm; white-space: nowrap; }
  .lbl.center { text-align: center; }
  .sect { font-size: 13pt; font-weight: 800; line-height: 6mm; white-space: nowrap; }
  .sm { font-size: 8.5pt; font-weight: 400; line-height: 4mm; color: #222; }
  .field { background: #e1e2e7; height: 8mm; font-size: 11pt; line-height: 8mm; padding: 0 2.5mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .field.r { height: ${ROW_H}mm; line-height: ${ROW_H}mm; }
  .circle { width: ${ROW_H}mm; height: ${ROW_H}mm; border-radius: 50%; background: #e1e2e7; }
  .legend { font-size: 9pt; line-height: 4.2mm; }
  .allergy { left: 0; width: 210mm; text-align: center; font-size: 9pt; line-height: 4.4mm; padding: 0 14mm; }
  .pageno { right: 21mm; bottom: 10mm; font-size: 8pt; color: #666; }
</style></head><body>${pages.join('')}</body></html>`;
  };
})();
