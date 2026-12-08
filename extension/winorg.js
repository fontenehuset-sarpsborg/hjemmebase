// Funksjoner som sendes inn i WinOrg-fanen (chrome.scripting, world: MAIN).
// Hver funksjon må være selvstendig – ingen delte hjelpere.

// Hvilken side er dette?
function detectPage() {
  const visible = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  // Innlogget = vi ser tydelige tegn på WinOrg-appen (sidemeny, dashbord, lister).
  // Alt annet (passord, SMS-kode, BankID, ukjente sider) regnes som «innlogging pågår», så vi aldri avbryter.
  const codeField = [...document.querySelectorAll('input')].some((i) => visible(i) &&
    (i.type === 'password' || i.autocomplete === 'one-time-code' || /kode|code|otp|pin|sms|verif/i.test((i.name || '') + ' ' + (i.id || '') + ' ' + (i.placeholder || ''))));
  const appMarkers = !!(document.querySelector('.ledetekst') || document.querySelector('[wo-query] .wo-Box-Number') ||
    document.querySelector('table[id$="_DXMainTable"]') || document.querySelector('a[data-bs-toggle=tab][href*="Oppm"]'));
  if (codeField || !appMarkers || /\/(account\/)?(log(on|in)|signin)/i.test(location.pathname)) return { page: 'login' };
  if (document.querySelector('[wo-query] .wo-Box-Number')) return { page: 'dashboard' };
  const rep = [...document.querySelectorAll('table[id^="WDA_MEDLEM_"][id$="_DXMainTable"]')].find(visible);
  if (rep) return { page: 'report', gridId: rep.id.replace(/_DXMainTable$/, '') };
  if (document.querySelector('table[id$="_DXMainTable"]')) return { page: 'grid' };
  return { page: 'app' };
}

// Dashbord: vent til alle tallboksene er lastet, les dem
async function readDashboard() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').replace(/[ \s]+/g, ' ').trim();
  const t0 = Date.now();
  while (Date.now() - t0 < 25000) {
    if (document.querySelector('input[type=password]')) return { error: 'Du er ikke logget inn i WinOrg.' };
    const boxes = [...document.querySelectorAll('[wo-query]')].filter((b) => b.querySelector('.wo-Box-Number'));
    if (boxes.length && boxes.every((b) => norm(b.querySelector('.wo-Box-Number').textContent) !== '')) {
      await sleep(300);
      const out = {};
      for (const b of boxes) {
        const raw = norm(b.querySelector('.wo-Box-Number').textContent);
        const v = parseFloat(raw.replace(/\s/g, '').replace(',', '.'));
        out[b.getAttribute('wo-query')] = { value: isNaN(v) ? null : v, text: norm(b.querySelector('.wo-Box-Text')?.textContent) };
      }
      return { dashboard: out };
    }
    await sleep(300);
  }
  return { error: 'Tallene på dashbordet ble ikke lastet.' };
}

// Rapport: les en liten DevExpress-tabell (alder, kjønn, kommune). Klikker seg fram via «Rapporter» hvis den ikke er åpen.
async function readReport(gridId, reportName, navigate) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').replace(/[ \s]+/g, ' ').trim();
  const visible = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  const find = () => { const t = document.getElementById(gridId + '_DXMainTable'); return visible(t) ? t : null; };
  const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const r = fn(); if (r) return r; await sleep(250); } return null; };

  let table = await waitFor(find, navigate ? 400 : 6000);
  if (!table) {
    // Gå via menyen: Rapporter -> rapportnavn
    const menu = [...document.querySelectorAll('a')].find((a) => norm(a.querySelector('.ledetekst')?.textContent) === 'Rapporter');
    if (menu) { menu.click(); await sleep(800); }
    const findLink = () => [...document.querySelectorAll('a.wo-kurs-visning-header-link, a')].find((a) => norm(a.textContent) === reportName && visible(a));
    // Rapportene ligger i sammenleggbare bokser («Medlemskap» osv.) som må åpnes først
    const header = await waitFor(() => document.getElementById('wo-toggle-header-MEDLEMSKAP') ||
      [...document.querySelectorAll('.wos-box-toggler')].find((h) => norm(h.querySelector('h3')?.textContent) === 'Medlemskap'), 10000);
    if (!findLink() && header) {
      const content = document.getElementById(header.getAttribute('aria-controls') || 'wo-toggle-content-MEDLEMSKAP');
      if (!content || !content.classList.contains('show')) header.click();
    }
    let link = await waitFor(findLink, 8000);
    if (!link) {
      // Siste utvei: «Åpne alle»
      const all = document.querySelector('.wof-collapse-all-boxes-trigger');
      if (all) { all.click(); link = await waitFor(findLink, 8000); }
    }
    if (!link) return { error: `Fant ikke rapporten «${reportName}».` };
    link.click();
    table = await waitFor(find, 15000);
    if (!table) return { error: `Rapporten «${reportName}» lastet ikke.` };
  }
  await sleep(300);
  table = find();
  const hdr = table.querySelector('tr[id$="_DXHeadersRow0"]');
  const headers = hdr ? [...hdr.children].map((td) => norm(td.textContent)) : [];
  const rows = [...table.querySelectorAll('tr[id*="_DXDataRow"]')].filter((tr) => tr.closest('table') === table).map((tr) => {
    const cells = [...tr.children].map((td) => norm(td.textContent));
    const o = {};
    headers.forEach((h, i) => { if (h) o[h] = cells[i]; });
    return o;
  });
  const summary = norm(document.getElementById(gridId + '_DXPagerTop')?.querySelector('.dxp-summary')?.textContent);
  const total = parseInt(((summary.match(/av\s+([\d ]+)/) || [])[1] || String(rows.length)).replace(/\s/g, ''), 10);
  return { rows, headers, warning: total > rows.length ? `Rapporten har ${total} rader, men bare ${rows.length} ble lest.` : null };
}

// Oppmøteregistrering: bytt fane og åpne fullstendig liste
async function openList(kind) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').replace(/[ \s]+/g, ' ').trim();
  const visible = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  const label = kind === 'oppmote' ? 'Oppmøte' : 'Besøk, omvisning og lunsj';
  const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const r = fn(); if (r) return r; await sleep(250); } return null; };

  const tab = await waitFor(() => [...document.querySelectorAll('a.nav-link[data-bs-toggle=tab], a[data-bs-toggle=tab]')].find((a) => norm(a.textContent) === label), 15000);
  if (!tab) {
    if (document.querySelector('input[type=password]')) return { error: 'Du er ikke logget inn i WinOrg.' };
    return { error: `Fant ikke fanen «${label}».` };
  }
  tab.click();
  await sleep(700);
  const pane = document.getElementById(decodeURIComponent((tab.getAttribute('href') || '').replace(/^#/, ''))) || document;
  const showAllBtn = () => [...pane.querySelectorAll('.wof-show-all a')].find((a) => visible(a) && /^Se (hele listen|fullstendig liste)$/.test(norm(a.textContent)));
  const grids = () => [...pane.querySelectorAll('table[id$="_DXMainTable"]')].filter((t) => visible(t));
  const totalOf = (t) => { const id = t.id.replace(/_DXMainTable$/, ''); const m = norm(document.getElementById(id + '_DXPagerTop')?.querySelector('.dxp-summary')?.textContent).match(/av\s+([\d ]+)/); return m ? parseInt(m[1].replace(/\s/g, ''), 10) : t.querySelectorAll('tr[id*="_DXDataRow"]').length; };
  const maxTotal = () => Math.max(0, ...grids().map(totalOf));
  const gridWithRows = () => grids().some((t) => t.querySelector('tr[id*="_DXDataRow"]'));
  const hasAll = () => !showAllBtn() && gridWithRows();
  if (!hasAll()) {
    const btn = await waitFor(showAllBtn, 10000);
    if (!btn) {
      if (await waitFor(hasAll, 5000)) return { ok: true };
      return { error: `Fant ikke «Se hele listen» under «${label}».` };
    }
    const before = maxTotal();
    btn.click();
    // WinOrg kan være treg: vent opptil 60 sek på at listen byttes ut
    const ok = await waitFor(() => hasAll() || (maxTotal() > before && gridWithRows()), 60000);
    if (!ok) return { error: `Den fullstendige listen under «${label}» lastet ikke (knapp synlig: ${showAllBtn() ? 'ja' : 'nei'}, tabeller: ${grids().length}, største antall: ${maxTotal()}).` };
  }
  // vent til tabellen har rader
  await waitFor(() => [...pane.querySelectorAll('table[id$="_DXMainTable"]')].some((t) => visible(t) && t.querySelector('tr[id*="_DXDataRow"]')), 10000);
  await sleep(400);
  return { ok: true };
}

// Finn husets WinOrg-ID i lenker på siden (f.eks. /Tillitsvalgtsverktoy/Tillitsvalgtsverktoy/Index/10116986)
function findAktorId() {
  const re = /\/Tillitsvalgtsverktoy\/(?:Tillitsvalgtsverktoy|Rapport)\/index\/(\d+)/i;
  const m0 = location.href.match(re);
  if (m0) return m0[1];
  for (const a of document.querySelectorAll('a[href]')) {
    const m = a.getAttribute('href').match(re);
    if (m) return m[1];
  }
  return null;
}
