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
  const press = (el) => {
    if (!el) return false;
    for (const t of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
    return true;
  };

  // Ikke kjør på "Sist registrerte"-visningen
  const h3s = [...document.querySelectorAll('h3')].filter(visible).map((h) => norm(h.textContent));
  if (h3s.includes('Sist registrerte') && !h3s.includes('Alle registreringer')) {
    return { error: 'Dette er «Sist registrerte». Klikk «Se hele listen» / «Se fullstendig liste» først, og prøv igjen.' };
  }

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
  const summaryText = () => norm(document.getElementById(g.id + '_DXPagerTop')?.querySelector('.dxp-summary')?.textContent);
  const dataRows = () => [...(main()?.querySelectorAll('tr[id*="_DXDataRow"]') || [])].filter((tr) => tr.closest('table') === main());
  const signature = () => summaryText() + '|' + norm(dataRows()[0]?.textContent);

  // DevExpress' egen klient-API hvis tilgjengelig, ellers klikk i pageren
  let api = null;
  try {
    const coll = window.ASPx && ASPx.GetControlCollection && ASPx.GetControlCollection();
    api = (coll && ((coll.Get && coll.Get(g.id)) || (coll.GetByName && coll.GetByName(g.id)))) || window[g.id] || null;
    if (api && typeof api.NextPage !== 'function') api = null;
  } catch (e) { api = null; }

  const waitChange = async (sig) => {
    const t0 = Date.now();
    while (Date.now() - t0 < 30000) {
      await sleep(150);
      if (api && api.InCallback && api.InCallback()) continue;
      if (signature() !== sig) { await sleep(150); return true; }
    }
    return false;
  };

  const warnings = [];

  // 1) Sidestørrelse 200
  const psi = document.getElementById(g.id + '_DXPagerTop_PSI');
  if (psi && parseInt(psi.value, 10) !== opts.pageSize && g.total > parseInt(psi.value, 10)) {
    const sig = signature();
    if (api && api.SetPageSize) api.SetPageSize(opts.pageSize);
    else {
      press(document.getElementById(g.id + '_DXPagerTop_DDB'));
      await sleep(400);
      const pop = document.getElementById(g.id + '_DXPagerTop_PSP');
      const item = [...(pop ? pop.querySelectorAll('*') : [])].find((e) => !e.children.length && norm(e.textContent) === String(opts.pageSize));
      if (!press(item)) warnings.push('Fikk ikke satt sidestørrelse til 200 – henter med vanlig sidestørrelse (tar litt lenger tid).');
    }
    if (!(await waitChange(sig))) warnings.push('Sidestørrelsen så ikke ut til å endre seg.');
  }

  // 2) Start på side 1
  const curPage = () => api && api.GetPageIndex ? api.GetPageIndex() : parseInt(norm(document.getElementById(g.id + '_DXPagerTop')?.querySelector('.dxp-current')?.textContent) || '1', 10) - 1;
  if (curPage() > 0) {
    const sig = signature();
    if (api && api.GotoPage) api.GotoPage(0);
    else press([...document.getElementById(g.id + '_DXPagerTop').querySelectorAll('a.dxp-num')].find((a) => norm(a.textContent) === '1'));
    await waitChange(sig);
  }

  // 3) Les side for side til vi passerer starten på perioden
  const rows = [];
  let pages = 0, sorted = true, lastDate = null;
  while (pages < opts.maxPages) {
    pages++;
    let pageMin = null;
    for (const tr of dataRows()) {
      const td = [...tr.children].map((c) => norm(c.textContent));
      const date = toIso(td[C.dato]);
      if (!date) continue;
      if (lastDate && date > lastDate) sorted = false;
      lastDate = date;
      if (!pageMin || date < pageMin) pageMin = date;
      if (date < stopBefore || date > opts.monthEnd) continue;
      if (g.kind === 'oppmote') {
        rows.push({ date, akt: td[C.akt], timer: num(td[C.tid]), inn: td[C.inn] || '', ut: C.ut >= 0 ? td[C.ut] || '' : '', pid: hash(td[C.navn] || '') });
      } else {
        rows.push({ date, besok: num(td[C.besok]), omv: num(td[C.omv]), lunsj: num(td[C.lunsj]) });
      }
    }
    if (sorted && pageMin && pageMin < stopBefore) break; // ferdig – resten er eldre

    const sig = signature();
    if (api) {
      if (api.GetPageIndex() >= api.GetPageCount() - 1) break;
      api.NextPage();
    } else {
      const next = document.getElementById(g.id + '_DXPagerTop_PBN');
      if (!next || next.classList.contains('dxp-disabledButton') || next.tagName !== 'A') break;
      press(next);
    }
    if (!(await waitChange(sig))) { warnings.push(`Neste side lastet ikke (stoppet etter side ${pages}).`); break; }
  }
  if (!sorted) warnings.push('Listen var ikke sortert på dato (nyest først), så alle sider ble lest. Klikk på «Dato»-kolonnen for raskere henting neste gang.');
  if (pages >= opts.maxPages) warnings.push(`Stoppet etter ${opts.maxPages} sider for sikkerhets skyld.`);

  return { kind: g.kind, rows, pages, total: g.total, usedApi: !!api, warnings };
}
