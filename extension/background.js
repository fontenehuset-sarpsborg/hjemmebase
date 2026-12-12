// Fontenehus – Kontor: henter tall fra WinOrg når Kontor ber om det.
// Navn hashes inne i WinOrg-fanen og forlater den aldri. Bare summer sendes tilbake.
importScripts('calc.js', 'scraper.js', 'winorg.js');

const BASE = 'https://fontenehuset.winorg.no';
const KONTOR = 'https://kontor.fontenehusetsarpsborg.no/';
const ACTIVITIES = ['Arbeidsrettet dag', 'Fritidsprogram (hverdag)'];
const REPORTS = [
  { key: 'alder', id: 'WDA_MEDLEM_ALDER', name: 'Aldersfordeling' },
  { key: 'kjonn', id: 'WDA_MEDLEM_KJONN', name: 'Kjønnsfordeling' },
  { key: 'kommune', id: 'WDA_MEDLEM_KOMMUNE', name: 'Kommunefordeling' },
];
const LOGIN_TIMEOUT = 10 * 60 * 1000;

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: KONTOR }));

// «Skriv ut innsjekkliste» fra Kontor: åpne Medlemmer i WinOrg (siste kjente adresse) og la siden lage lista selv
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'CHECKIN') return;
  (async () => {
    await chrome.storage.local.set({ hb_checkin_at: Date.now() });
    const { hb_members_url: url } = await chrome.storage.local.get('hb_members_url');
    const tabs = await chrome.tabs.query({ url: BASE + '/*' });
    if (tabs.length) {
      await chrome.tabs.update(tabs[0].id, { active: true, ...(url ? { url } : {}) });
      await chrome.windows.update(tabs[0].windowId, { focused: true });
    } else {
      await chrome.tabs.create({ url: url || BASE + '/', index: sender && sender.tab ? sender.tab.index + 1 : undefined });
    }
  })();
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'hb-fetch') return;
  let started = false;
  port.onMessage.addListener((msg) => {
    if (msg.type !== 'FETCH' || started) return;
    started = true;
    run(port, msg).catch((e) => post(port, { type: 'ERROR', message: e.message || String(e) }));
  });
});

function post(port, m) { try { port.postMessage(m); } catch (_) { /* siden er lukket */ } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function exec(tabId, func, args = []) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func, args });
  return r ? r.result : null;
}

// Naviger og vent til siden kan leses (DOM klar). Venter ikke på at absolutt alt er lastet,
// siden noen sider aldri blir helt «complete» (sporing, lange forespørsler).
async function navigate(tabId, url) {
  let sawLoading = !url;
  const l = (id, info) => { if (id === tabId && info.status === 'loading') sawLoading = true; };
  chrome.tabs.onUpdated.addListener(l);
  try {
    if (url) await chrome.tabs.update(tabId, { url });
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      await sleep(400);
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (!tab) throw new Error('WinOrg-fanen ble lukket.');
      if (tab.status === 'unloaded') { await chrome.tabs.update(tabId, { active: true }).catch(() => {}); continue; }
      if (!sawLoading && tab.status !== 'complete') sawLoading = true;
      if (!sawLoading) continue;
      if (!(tab.url || '').startsWith('http')) continue;
      if (!(tab.url || '').startsWith(BASE)) return; // innlogging hos en annen tjeneste – ensureLoggedIn tar over
      const rs = await exec(tabId, () => document.readyState).catch(() => null);
      if (rs === 'interactive' || rs === 'complete') { await sleep(600); return; }
    }
    throw new Error('WinOrg svarte ikke (tidsavbrudd).');
  } finally {
    chrome.tabs.onUpdated.removeListener(l);
  }
}

// Liten beskjed øverst i WinOrg-fanen mens hentingen pågår
async function banner(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, func: () => {
    if (document.getElementById('hb-banner') || document.querySelector('input[type=password]')) return;
    const b = document.createElement('div');
    b.id = 'hb-banner';
    b.textContent = '⏳ Kontor henter tall fra WinOrg – ikke lukk denne fanen. Du sendes tilbake automatisk.';
    b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#e8702a;color:#fff;font:600 14px system-ui,sans-serif;padding:10px 16px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.2)';
    document.documentElement.appendChild(b);
  } }).catch(() => {});
}

async function onWinorg(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) throw new Error('WinOrg-fanen ble lukket.');
  return (tab.url || '').startsWith(BASE);
}

// Vent til brukeren er logget inn i WinOrg (kan ta flere minutter – SMS-kode, BankID osv.).
// Vi navigerer ALDRI bort mens innlogging pågår, og krever to like svar på rad før vi går videre.
async function ensureLoggedIn(port, tabId) {
  const t0 = Date.now();
  let told = false, okCount = 0;
  while (Date.now() - t0 < LOGIN_TIMEOUT) {
    let page = 'login';
    if (await onWinorg(tabId)) {
      const p = await exec(tabId, detectPage).catch(() => null);
      page = p ? p.page : 'login';
    }
    if (page !== 'login') { if (++okCount >= 2) { await banner(tabId); return; } await sleep(1200); continue; }
    okCount = 0;
    if (!told) {
      told = true;
      post(port, { type: 'PROGRESS', step: 'login', text: 'Logg inn i WinOrg i fanen som åpnet seg (også SMS-kode). Vi venter, og fortsetter av oss selv når du er inne.' });
      const tab = await chrome.tabs.get(tabId);
      await chrome.tabs.update(tabId, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    }
    await sleep(2000);
  }
  throw new Error('Tiden for innlogging gikk ut (10 minutter). Prøv igjen.');
}

async function findAktor(port, tabId, given) {
  if (given) return given;
  let id = await exec(tabId, findAktorId).catch(() => null);
  if (!id) {
    await navigate(tabId, BASE + '/');
    await ensureLoggedIn(port, tabId);
    id = await exec(tabId, findAktorId).catch(() => null);
  }
  if (!id) id = (await chrome.storage.local.get('aktorId')).aktorId || null;
  if (!id) throw new Error('Fant ikke husets WinOrg-ID. Be superadmin legge den inn i Kontor.');
  await chrome.storage.local.set({ aktorId: id });
  return id;
}

function mapReport(key, rows) {
  const num = (s) => parseInt(String(s || '0').replace(/\s/g, ''), 10) || 0;
  if (key === 'alder') return rows.map((r) => ({ label: r.Alder === 'Resten' ? 'Avvik*' : r.Alder, antall: num(r.Antall) }));
  if (key === 'kjonn') {
    const m = {};
    for (const r of rows) { const l = r['Kjønn'] === 'Ikke angitt' ? 'Ikke oppgitt' : r['Kjønn']; m[l] = (m[l] || 0) + num(r.Antall); }
    return Object.entries(m).map(([label, antall]) => ({ label, antall })).sort((a, b) => b.antall - a.antall);
  }
  return rows.map((r) => ({ label: r.Navn || 'Uten kommune', antall: num(r.Antall) })).sort((a, b) => b.antall - a.antall);
}

const round = (v, d) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const cap = (s) => s.replace(/ (\p{L})/u, (m, a) => ' ' + a.toUpperCase());

async function run(port, { ym, aktorId, needPrev, months: extraMonths, skipDemografi }) {
  if (!/^\d{4}-\d{2}$/.test(ym || '')) throw new Error('Ugyldig måned.');
  const origin = port.sender && port.sender.tab;
  const warnings = [];
  const progress = (step, text) => post(port, { type: 'PROGRESS', step, text });
  const result = { ym, values: {}, prevValues: null, demografi: {}, chart: [], heat: null, hoyest: '', lavest: '', info: [], warnings, diag: [], fetchedAt: new Date().toISOString() };
  const prevYm = Calc.prevMonth(ym);
  // Alle måneder som skal regnes ut (valgt måned + evt. forrige / hele året)
  const months = [...new Set([...(extraMonths || []), ...(needPrev ? [prevYm] : []), ym])].filter((m) => /^\d{4}-\d{2}$/.test(m) && m <= ym).sort();
  const from = `${months[0]}-01`;
  result.months = {};

  progress('open', 'Åpner WinOrg …');
  const startUrl = aktorId ? `${BASE}/Tillitsvalgtsverktoy/Tillitsvalgtsverktoy/Index/${aktorId}` : BASE + '/';
  const tab = await chrome.tabs.create({ url: startUrl, active: true, index: origin ? origin.index + 1 : undefined });
  try {
    await navigate(tab.id, null);
    await ensureLoggedIn(port, tab.id);
    const id = await findAktor(port, tab.id, aktorId);
    result.aktorId = id;
    const indexUrl = `${BASE}/Tillitsvalgtsverktoy/Tillitsvalgtsverktoy/Index/${id}`;
    if (!(await chrome.tabs.get(tab.id)).url.includes(`/Index/${id}`)) { await navigate(tab.id, indexUrl); await ensureLoggedIn(port, tab.id); }

    // 1) Dashbord
    progress('dashboard', 'Henter medlemstall fra dashbordet …');
    const d = await exec(tab.id, readDashboard);
    if (!d || d.error) warnings.push('Dashbord: ' + (d ? d.error : 'ukjent feil'));
    else {
      const g = (q) => (d.dashboard[q] ? d.dashboard[q].value : null);
      result.values.medlemmer = g('FONTENE_LIST_MEDLEMMER_ANTALL');
      result.values.aktive90 = g('FONTENE_OPPMOETE_MEDLEMMER_ANTALL');
      result.values.jobb = g('XPS_ANSETTELSE_MEDLEM_ANTALL');
    }

    // 2) Demografi
    for (const r of (skipDemografi ? [] : REPORTS)) {
      progress('demografi', `Henter ${r.name.toLowerCase()} …`);
      const res = await exec(tab.id, readReport, [r.id, r.name, true]).catch((e) => ({ error: e.message }));
      if (!res || res.error) { warnings.push(`${r.name}: ${res ? res.error : 'ukjent feil'}`); continue; }
      result.demografi[r.key] = mapReport(r.key, res.rows);
      if (res.warning) warnings.push(res.warning);
    }

    // 3) Oppmøte og besøk
    const opts = { stopBeforeAtt: from, stopBeforeVisit: from, monthEnd: Calc.monthEnd(ym), maxPages: 400 };
    const raw = {};
    await navigate(tab.id, `${BASE}/Home/Velg`);
    await ensureLoggedIn(port, tab.id);
    for (const kind of ['oppmote', 'besok']) {
      const name = kind === 'oppmote' ? 'oppmøte' : 'besøk, omvisninger og lunsj';
      progress(kind, `Henter ${name} (blar gjennom listen) …`);
      const o = await exec(tab.id, openList, [kind]).catch((e) => ({ error: e.message }));
      if (!o || o.error) { warnings.push(`${name}: ${o ? o.error : 'ukjent feil'}`); continue; }
      const res = await exec(tab.id, scrapeGrid, [opts]).catch((e) => ({ error: e.message }));
      if (!res || res.error) { warnings.push(`${name}: ${res ? res.error : 'ukjent feil'}`); continue; }
      raw[res.kind] = res.rows;
      if (res.diag) result.diag.push(res.diag);
      (res.warnings || []).forEach((w) => warnings.push(w));
      if (!res.rows.some((x) => x.date.startsWith(ym))) warnings.push(`Fant ingen registreringer for ${name} i valgt måned (${res.diag || ''}).`);
    }

    // 4) Regn ut (bare summer forlater utvidelsen)
    progress('calc', months.length > 1 ? `Regner ut ${months.length} måneder …` : 'Regner ut …');
    if (raw.oppmote || raw.besok) {
      const c = Calc.compute({ ym, attendance: raw.oppmote, visits: raw.besok, activities: ACTIVITIES, skipHolidays: true });
      const a = c.auto;
      if (a.snitt_medlem != null) result.values.snitt_medlem = round(a.snitt_medlem, 2);
      if (a.snitt_besok != null) result.values.snitt_besok = round(a.snitt_besok, 2);
      if (a.timesnitt != null) result.values.timesnitt = round(a.timesnitt, 2);
      if (a.omvisninger != null) result.values.omvisninger = a.omvisninger;
      if (a.lunsj != null) result.values.lunsj = a.lunsj;
      if (raw.oppmote) result.chart = c.chart.map(({ date, medlemmer, besok, total, open }) => ({ date, medlemmer, besok, total, open }));
      if (c.hoyest) result.hoyest = `${cap(Calc.fmtShort(c.hoyest.date))} = ${c.hoyest.total}`;
      if (c.lavest) result.lavest = `${cap(Calc.fmtShort(c.lavest.date))} = ${c.lavest.total}`;
      result.info = c.info || [];
      if (raw.oppmote) result.heat = Calc.heatmap({ attendance: raw.oppmote, from: `${ym}-01`, to: Calc.monthEnd(ym), activities: ACTIVITIES, skipHolidays: true });
    }
    // Andre måneder (forrige måned / hele året) – bare summer
    for (const m of months) {
      if (m === ym || !(raw.oppmote || raw.besok)) continue;
      const c = Calc.compute({ ym: m, attendance: raw.oppmote, visits: raw.besok, activities: ACTIVITIES, skipHolidays: true });
      const a = c.auto, v = {};
      if (a.snitt_medlem != null) v.snitt_medlem = round(a.snitt_medlem, 2);
      if (a.snitt_besok != null) v.snitt_besok = round(a.snitt_besok, 2);
      if (a.timesnitt != null) v.timesnitt = round(a.timesnitt, 2);
      if (a.omvisninger != null) v.omvisninger = a.omvisninger;
      if (a.lunsj != null) v.lunsj = a.lunsj;
      const hasData = c.openDays > 0 || (a.lunsj || 0) > 0;
      if (!hasData) continue;
      result.months[m] = {
        values: v,
        chart: raw.oppmote ? c.chart.map(({ date, medlemmer, besok, total, open }) => ({ date, medlemmer, besok, total, open })) : [],
        hoyest: c.hoyest ? `${cap(Calc.fmtShort(c.hoyest.date))} = ${c.hoyest.total}` : '',
        lavest: c.lavest ? `${cap(Calc.fmtShort(c.lavest.date))} = ${c.lavest.total}` : '',
        heat: raw.oppmote ? Calc.heatmap({ attendance: raw.oppmote, from: `${m}-01`, to: Calc.monthEnd(m), activities: ACTIVITIES, skipHolidays: true }) : null,
      };
    }

    // Forrige måned (når Kontor ikke har tall fra før)
    if (needPrev && (raw.oppmote || raw.besok)) {
      const p = Calc.compute({ ym: prevYm, attendance: raw.oppmote, visits: raw.besok, activities: ACTIVITIES, skipHolidays: true }).auto;
      const pv = {};
      if (p.snitt_medlem != null) pv.snitt_medlem = round(p.snitt_medlem, 2);
      if (p.snitt_besok != null) pv.snitt_besok = round(p.snitt_besok, 2);
      if (pv.snitt_medlem != null || pv.snitt_besok != null) pv.snitt_total = round((pv.snitt_medlem || 0) + (pv.snitt_besok || 0), 2);
      if (p.timesnitt != null) pv.timesnitt = round(p.timesnitt, 2);
      if (p.omvisninger != null) pv.omvisninger = p.omvisninger;
      if (p.lunsj != null) pv.lunsj = p.lunsj;
      if (Object.keys(pv).length) result.prevValues = pv;
    }
    Object.keys(result.values).forEach((k) => { if (result.values[k] == null) delete result.values[k]; });
    post(port, { type: 'RESULT', result });
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
    if (origin) {
      chrome.tabs.update(origin.id, { active: true }).catch(() => {});
      chrome.windows.update(origin.windowId, { focused: true }).catch(() => {});
    }
  }
}
