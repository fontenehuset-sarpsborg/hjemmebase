// Denne funksjonen sendes inn i WinOrg-fanen og kjøres der (chrome.scripting, world: MAIN).
// Den må derfor være helt selvstendig. Navn hashes INNE på siden og forlater den aldri.
async function scrapeGrid(opts) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').replace(/[ \s]+/g, ' ').trim();
  const toIso = (s) => { const m = /(\d{2})\.(\d{2})\.(\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
  const num = (s) => { const v = parseFloat(norm(s).replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? 0 : v; };
  const visible = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  // cyrb53 – rask, ikke-reverserbar nok til å telle unike personer uten å lagre navn
  const hash = (str, seed = 7) => {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  };

  // Finn riktig tabell
  const grids = [...document.querySelectorAll('table[id$="_DXMainTable"]')].filter(visible).map((t) => {
    const id = t.id.replace(/_DXMainTable$/, '');
    const hdr = t.querySelector('tr[id$="_DXHeadersRow0"]');
    const headers = hdr ? [...hdr.children].map((td) => norm(td.textContent)) : [];
    const summary = norm(document.getElementById(id + '_DXPagerTop')?.querySelector('.dxp-summary')?.textContent);
    const total = parseInt(((summary.match(/av\s+([\d ]+)/) || [])[1] || '0').replace(/\s/g, ''), 10);
    const kind = headers.includes('Aktivitet') ? 'oppmote' : headers.includes('Omvisninger') ? 'besok' : null;
    return { id, headers, total, kind };
  }).filter((g) => g.kind && g.headers.includes('Dato'));
  if (!grids.length) return { error: 'Fant ingen oppmøte- eller besøksliste på denne siden.' };
  const g = grids.sort((a, b) => b.total - a.total)[0];
  const col = (name) => g.headers.indexOf(name);
  const C = g.kind === 'oppmote'
    ? { navn: col('Navn'), akt: col('Aktivitet'), dato: col('Dato'), tid: col('Tid'), inn: col('Inn'), ut: col('Ut') }
    : { dato: col('Dato'), besok: col('Besøkende'), omv: col('Omvisninger'), lunsj: col('Lunsj') };
  const stopBefore = g.kind === 'oppmote' ? opts.stopBeforeAtt : opts.stopBeforeVisit;

  const main = () => document.getElementById(g.id + '_DXMainTable');
  const summaryEl = () => document.getElementById(g.id + '_DXPagerTop')?.querySelector('.dxp-summary') || document.getElementById(g.id + '_DXPagerBottom')?.querySelector('.dxp-summary');
  const summaryText = () => norm(summaryEl()?.textContent);
  const dataRows = () => [...(main()?.querySelectorAll('tr[id*="_DXDataRow"]') || [])].filter((tr) => tr.closest('table') === main());
  const firstRowText = () => norm(dataRows()[0]?.textContent);
  const pagerBtn = (kind) => document.getElementById(g.id + '_DXPagerTop_' + kind) || document.getElementById(g.id + '_DXPagerBottom_' + kind);
  const disabled = (el) => !el || el.classList.contains('dxp-disabledButton') || el.tagName !== 'A';
  const warnings = [];

  // Står vi på «Sist registrerte»? Da er «Se hele listen»-knappen fortsatt synlig i samme fane.
  const pane = main()?.closest('.tab-pane') || document;
  const showAll = [...pane.querySelectorAll('.wof-show-all a')].find((a) => visible(a) && /^Se (hele listen|fullstendig liste)$/.test(norm(a.textContent)));
  if (showAll) return { error: 'Den fullstendige listen er ikke åpnet (står på «Sist registrerte»).' };

  // Samme metode som innsjekk-utvidelsen: vanlig klikk, og vent til teller eller første rad endrer seg.
  const clickAndWait = async (btn, ms = 30000) => {
    const s0 = summaryText(), r0 = firstRowText();
    btn.click();
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      await sleep(150);
      if ((summaryText() && summaryText() !== s0) || (firstRowText() && firstRowText() !== r0)) { await sleep(250); return true; }
    }
    return false;
  };

  // 0) WinOrg sin egen grid-styring (DevExpress), brukt med ett kall om gangen
  let api = null;
  try {
    const coll = window.ASPx && ASPx.GetControlCollection ? ASPx.GetControlCollection() : null;
    if (coll) {
      api = (coll.Get && coll.Get(g.id)) || (coll.GetByName && coll.GetByName(g.id)) || null;
      if (!api && coll.elements) {
        for (const k in coll.elements) {
          const c = coll.elements[k];
          try { if (c && c.GetMainElement && c.GetMainElement() && c.GetMainElement().id === g.id) { api = c; break; } } catch (_) { /* */ }
        }
      }
    }
    if (api && typeof api.NextPage !== 'function') api = null;
  } catch (_) { api = null; }
  const waitChange = async (s0, r0, ms = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      await sleep(200);
      if (api && api.InCallback && api.InCallback()) continue;
      if ((summaryText() && summaryText() !== s0) || (firstRowText() && firstRowText() !== r0)) { await sleep(300); return true; }
    }
    return false;
  };
  const pageDates = () => dataRows().map((tr) => toIso(norm(tr.children[C.dato]?.textContent))).filter(Boolean);
  const isDesc = () => { const d = pageDates(); return d.length < 2 || d[0] >= d[d.length - 1]; };

  // Sorter med nyeste dato øverst, så vi kan stoppe når måneden er lest
  if (!isDesc()) {
    let col = null;
    try { for (let i = 0; i < api.GetColumnCount(); i++) { const c = api.GetColumn(i); if (/dato/i.test((c.fieldName || '') + ' ' + (c.name || ''))) { col = c; break; } } } catch (_) { /* */ }
    if (api && col && api.SortBy) {
      const s0 = summaryText(), r0 = firstRowText();
      try { api.SortBy(col, 'DSC'); await waitChange(s0, r0); } catch (_) { /* */ }
    }
    if (!isDesc()) warnings.push('Klarte ikke å sortere listen på dato automatisk – den leses i sin helhet.');
  }

  // Be om 200 rader per side (færre sider å bla)
  try {
    if (api && api.SetPageSize && g.total > 40 && dataRows().length < 100) {
      const s0 = summaryText(), r0 = firstRowText();
      api.SetPageSize(200);
      if (!(await waitChange(s0, r0))) warnings.push('WinOrg ville ikke vise 200 rader per side – blar 20 og 20.');
    }
  } catch (_) { /* fortsett med vanlig sidestørrelse */ }

  // 1) Gå til side 1
  let back = 0;
  while (!disabled(pagerBtn('PBP')) && back < 300) {
    if (!(await clickAndWait(pagerBtn('PBP')))) { warnings.push('Kom ikke tilbake til første side.'); break; }
    back++;
  }

  // 2) Les side for side til vi passerer starten på perioden
  const rows = [];
  let pages = 0, sorted = true, lastDate = null, firstDate = null, oldest = null;
  while (pages < opts.maxPages) {
    pages++;
    let pageMin = null;
    for (const tr of dataRows()) {
      const td = [...tr.children].map((c) => norm(c.textContent));
      const date = toIso(td[C.dato]);
      if (!date) continue;
      if (!firstDate) firstDate = date;
      if (lastDate && date > lastDate) sorted = false;
      lastDate = date;
      if (!oldest || date < oldest) oldest = date;
      if (!pageMin || date < pageMin) pageMin = date;
      if (date < stopBefore || date > opts.monthEnd) continue;
      if (g.kind === 'oppmote') {
        rows.push({ date, akt: td[C.akt], timer: num(td[C.tid]), inn: td[C.inn] || '', ut: C.ut >= 0 ? td[C.ut] || '' : '', pid: hash(td[C.navn] || '') });
      } else {
        rows.push({ date, besok: num(td[C.besok]), omv: num(td[C.omv]), lunsj: num(td[C.lunsj]) });
      }
    }
    if (sorted && pageMin && pageMin < stopBefore) break; // ferdig – resten er eldre
    const next = pagerBtn('PBN');
    if (disabled(next)) break;
    if (!(await clickAndWait(next))) { warnings.push(`WinOrg svarte ikke da vi skulle bla videre (stoppet etter side ${pages}).`); break; }
  }
  if (!sorted) warnings.push('Listen i WinOrg er ikke sortert med nyeste dato først, så hele listen måtte leses. Klikk på «Dato»-kolonnen i WinOrg til nyeste står øverst.');
  if (pages >= opts.maxPages) warnings.push(`Stoppet etter ${opts.maxPages} sider for sikkerhets skyld.`);
  const diag = `${g.kind}: ${pages} side(r) à ${dataRows().length}, ${rows.length} rader i perioden, totalt ${g.total}, datoer ${firstDate || '–'} → ${oldest || '–'}, styring: ${api ? 'ja' : 'nei'}`;
  return { kind: g.kind, rows, pages, total: g.total, warnings, diag };
}
