// Skallet i Kontor (designpilot, desember 2026) – inspirert av SuperOffice.
//
// Øverst (header): orientering – avdelingsvelger, søk (Ctrl+K), «Snarveier for denne siden», + Ny, og profilmenyen.
// Til venstre (sidemeny): verktøy for hele huset. Hver knapp har en utrekksmeny med undersider.
// Én regel for snarveier, overalt i menyen:
//   klikk = åpne · Ctrl/Cmd+klikk = opprett ny · Shift+klikk = søk i området · langt trykk (mobil) = opprett ny
// Tastatur: Ctrl/Cmd+K søk i alt · N ny her · ? vis snarveiene · Esc lukker.
// Mobil: kompakt header og bunnmeny (Hjem, Kalender, Oppgaver, Søk, Meny).
import * as S from './meetstore.js';
import * as api from './api.js';
import { popup } from './modal.js';
import { $, $$, esc } from './ui.js';
import { deptIcon } from './depticons.js'; // avdelingsikoner (outline i menyen)
import * as DN from './deptnew.js'; // varsel når en avdeling er tagget i noe nytt

let o = null;   // { me, house, logo, isAdmin, meetOn, calMenu, deps, icon, go, logout, can }
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? '⌘' : 'Ctrl';

// ---------- hovedavdelingen (din avdeling) ----------
// Velges med pila ved avdelingsknappen i headeren. Standard: den første avdelingen du hører til.
const MKEY = () => `hb_main_dept_${(o && o.me && o.me.email) || ''}`;
let ownFirst = '';
export function mainDept() {
  const ds = (o && o.deps) || [];
  const id = localStorage.getItem(MKEY()) || ownFirst;
  return ds.find((d) => d.id === id) || null;
}
function setMainDept(id) {
  try { localStorage.setItem(MKEY(), id); } catch { /* */ }
  try { api.client().from('user_prefs').upsert({ house_id: o.house.id, key: 'main_dept', data: { id }, updated_at: new Date().toISOString() }, { onConflict: 'user_id,house_id,key' }).then(() => null, () => null); } catch { /* */ }
}
async function loadOwn() {
  try {
    const P = await import('./people.js');
    const me = (P.members() || []).find((m) => (m.email || '').toLowerCase() === (o.me.email || '').toLowerCase());
    const first = me && (me.department_ids || [])[0];
    if (first && first !== ownFirst) { ownFirst = first; if (!localStorage.getItem(MKEY())) render(o); }
  } catch { /* */ }
}

// ---------- verktøyene i sidemenyen (hele huset) ----------
function tools() {
  const h = o.house ? o.house.id : '';
  return [
    { key: 'hjem', label: 'Hjem', ic: 'home', href: '#/', match: /^#\/?$|^#\/dashbord|^#\/oversikt/, sub: [['Forsiden', '#/'], ['Rapportoversikt', '#/oversikt']] },
    (o.deps || []).length && (() => { const md = mainDept(); return { key: 'avdeling', label: md ? md.name : 'Din avdeling', ic: 'layers', icHtml: md ? deptIcon(md, 'o', { deps: o.deps, cls: 'ico', color: 'currentColor' }) : '', href: md ? `#/avd/${md.id}` : '#/', match: md ? new RegExp(`^#\\/avd\\/${md.id}`) : /^$/, ctrl: 'Avdelingskort', sub: (o.deps || []).map((d) => [d.name, `#/avd/${d.id}`, deptIcon(d, 'o', { deps: o.deps, size: 18, color: 'currentColor' })]) }; })(),
    o.calMenu() && { key: 'kalender', label: 'Kalender', ic: 'cal', href: '#/kalender', match: /^#\/kalender/, nw: { href: '#/kalender', click: '#cal-new', label: 'Ny avtale' },
      // UX 20.12: besøkslister og statistikk er for ansatte (RLS stenger dataene også)
      sub: [['Uke', '#/kalender'], ['Dagsplan', '#/kalender/dag'], ['Tavlevisning', '#/kalender/tavle'], ...(o.me.role === 'medlem' && !o.me.superadmin ? [] : [['Ikke møtt', '#/kalender/ikke-mott'], ['Besøkende og statistikk', '#/kalender/besokende'], ['Telefonbok', '#/kalender/telefonbok']])] },
    o.calMenu() && { key: 'tavla', label: 'Tavla', ic: 'board', href: '#/tavla', match: /^#\/tavla/, sub: [['I dag', '#/tavla'], ['Uke', '#/tavla/uke'], ['Sett på tavla …', '#/tavla/ny'], ['Vis på skjerm', '#/kalender/tavle']] },  // TAVLA
    o.meetOn() ? { key: 'moter', label: 'Møter', ic: 'meet', href: '#/moter', match: /^#\/moter|^#\/sak/, nw: { href: '#/moter/ny', label: 'Nytt møte' }, search: 'meeting',
      sub: [['Kommende møter', '#/moter'], ['Planlegg nytt møte', '#/moter/ny'], ['Møtearkiv', '#/moter/arkiv'], ['Meld inn sak', `#/sak/${h}`]] }
      : { key: 'moter', label: 'Meld inn sak', ic: 'meet', href: `#/sak/${h}`, match: /^#\/sak/ },
    // E-POST (tillegg): husets fellespostkasse. Ctrl/⌘+klikk = Backoffice-forhåndsvisningen (ligger også nederst i utrekket)
    (o.me.superadmin || o.me.role !== 'medlem') && { key: 'epost', label: 'E-post', ic: 'mail', href: '#/epost', match: /^#\/epost|^#\/backoffice/, ctrl: 'Backoffice (forhåndsvisning)', nw: { href: '#/epost/ny', label: 'Ny e-post' },
      sub: [['Innboks', '#/epost'], ['Sendt', '#/epost/sendt'], ['Arkiv', '#/epost/arkiv'], ['Ny e-post', '#/epost/ny'], ['Backoffice (forhåndsvisning)', '#/backoffice']] },
    { key: 'oppgaver', label: 'Oppgaver', ic: 'check', href: '#/oppgaver', match: /^#\/oppgaver/, badge: 'tasks', nw: { href: '#/oppgaver', click: '#tk-new', label: 'Ny oppgave' }, search: 'task' },
    { key: 'notater', label: 'Notater', ic: 'note', href: '#/notater', match: /^#\/notater/, nw: { href: '#/notater/n/ny', label: 'Nytt notat' }, search: 'note' },
    { key: 'arrangementer', label: 'Arrangementer', ic: 'ticket', href: '#/arrangementer', match: /^#\/arrangementer/, nw: { href: '#/arrangementer/ny', label: 'Nytt arrangement' } },  // ARRANGEMENTER (tillegg)
    { key: 'beskjeder', label: 'Beskjeder', ic: 'msg', href: '#/beskjeder', match: /^#\/beskjeder/, nw: { href: '#/beskjeder', label: 'Ny beskjed' } },
    { key: 'kontakter', label: 'Kontakter', ic: 'book2', href: '#/kontakter', match: /^#\/kontakter/, badge: 'contacts', nw: { href: '#/kontakter', click: '#ct-new', label: 'Ny kontakt' }, search: 'contact',
      sub: [['Kontakter', '#/kontakter'], ['Bedrifter', '#/kontakter/bedrifter'], ['Ansatte', '#/kontakter/ansatte'], ...(o.me.superadmin || o.me.role === 'admin' ? [['Følg opp', '#/kontakter/folg-opp'], ['Venter på behandling', '#/kontakter/venter']] : [])] },
    { key: 'prosjekter', label: 'Prosjekter', ic: 'folder', href: '#/prosjekter', match: /^#\/prosjekter/, nw: { href: '#/prosjekter', click: '#pj-new', label: 'Nytt prosjekt' }, search: 'project',
      sub: [['Aktive prosjekter', '#/prosjekter'], ['Drømmeprosjekter', '#/prosjekter/drom']] },
    { key: 'innkjop', label: 'Innkjøp', ic: 'cart', ctrl: 'Ny handleliste', href: '#/innkjop', match: /^#\/innkjop/, badge: 'wish', nw: { href: '#/innkjop', click: '#pu-add', label: 'Ny handleliste' },
      sub: [['Handlelister', '#/innkjop'], ['Ønskeliste', '#/innkjop/onsker'], ['Nye ønsker', '#/innkjop/nye'], ['Til nettsiden', '#/innkjop/onskeliste']] },
    { key: 'rapport', label: 'Månedsrapport', ic: 'layers', href: '#/rapport', match: /^#\/rapport/, ctrl: 'Skriv for din avdeling',
      sub: [['Månedsrapport', '#/rapport'], ['Statistikk', '#/rapport/statistikk'], ['Utvikling', '#/rapport/utvikling'], ['Arkiv', '#/rapport/arkiv']] },
    { key: 'nedlastinger', label: 'Nedlastinger', ic: 'download', ctrl: 'Nedlastinger i popup', href: '#/nedlastinger', match: /^#\/nedlastinger|^#\/dokumenter/,
      sub: [['Alle nedlastinger', '#/nedlastinger'], ...(o.meetOn() ? [['Standardheftet', '#/dokumenter/standardhefte']] : [])] },
  ].filter(Boolean);
}
function adminTools() {
  const a = [];
  if (o.isAdmin) a.push(['Folk og tilgang', '#/admin'], ['Tildel møter og besøk', '#/avd/tildel'], ['Meldingsmaler', '#/meldingsmaler'], ['Lagring og kostnad', '#/lagring']);
  if (o.can('avdelinger')) a.push(['Endre avdelinger', '#/avd/endre']);
  if (o.isAdmin && o.calMenu()) a.push(['Kalenderoppsett', '#/kalender/oppsett']);
  if (o.me.superadmin) a.push(['Alle hus', '#/super'], ['Tilbakemeldinger', '#/tilbakemeldinger']);
  return a;
}

// ---------- tegning ----------
export function render(opts) {
  o = opts;
  document.body.classList.add('v2');
  document.body.classList.toggle('sb-mini', localStorage.getItem('hb_sb_mini') === '1');
  const T = tools(), A = adminTools();
  const ic = o.icon;
  const item = (t) => `<div class="sb-it${t.sub ? ' has-sub' : ''}" data-key="${t.key}">
      <a class="sb-a" href="${t.href}" data-match="${t.match ? t.match.source : ''}" ${t.nw ? 'data-new="1"' : ''} ${t.search ? `data-search="${t.search}"` : ''} title="${esc(t.label)}">${t.icHtml || ic(t.ic)}<span class="sb-l">${esc(t.label)}</span>${t.badge ? `<em class="side-badge hidden" data-badge="${t.badge}"></em>` : ''}${t.key === 'avdeling' ? '<em class="side-badge sb-dnm hidden" title="Nytt i avdelingene"></em>' : ''}${t.sub ? '<i class="sb-chev"></i>' : ''}</a>
      ${t.sub ? `<div class="sb-fly"><div class="sb-fh">${esc(t.label)}</div>${t.sub.map(([l, hr, ih]) => `<a href="${hr}" tabindex="-1" class="sb-fa${ih ? ' has-ic' : ''}">${ih || ''}${esc(l)}${t.key === 'avdeling' ? `<em class="sb-dn hidden" data-dn="${esc(hr.split('/').pop())}"></em>` : ''}</a>`).join('')}
        ${t.ctrl && !t.nw ? `<div class="sb-ft"><small>${MOD}+klikk: ${esc(t.ctrl.toLowerCase())}</small></div>` : ''}
        ${t.nw || t.search ? `<div class="sb-ft">${t.nw ? `<button type="button" class="sb-fnew" data-newkey="${t.key}">+ ${esc(t.nw.label)}</button>` : ''}<small>${t.ctrl && t.nw ? `${MOD}+klikk: ${esc(t.ctrl.toLowerCase())}` : t.nw ? `${MOD}+klikk: ny` : ''}${t.nw && t.search ? ' · ' : ''}${t.search ? 'Shift+klikk: søk' : ''}</small></div>` : ''}</div>` : ''}
    </div>`;
  // UX runde 2: midlertidige medlemmer får en kort meny; resten under «Flere sider»
  const simpleNav = /^medlem/.test(o.me.role || '') && !o.me.superadmin;
  if (!window.__hbKeyNavInit) { window.__hbKeyNavInit = true; addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key === 'Enter') window.__hbKeyNav = true; }, true); addEventListener('pointerdown', () => { window.__hbKeyNav = false; }, true); }
const CORE = new Set(['hjem', 'avdeling', 'tavla', 'kalender', 'beskjeder', 'moter', 'innkjop', 'oppgaver']);
  const navHtml = simpleNav
    ? `${T.filter((t) => CORE.has(t.key)).map(item).join('')}<details class="sb-more"${T.some((t) => !CORE.has(t.key) && t.match && t.match.test(location.hash)) ? ' open' : ''}><summary class="sb-msum"><span class="sb-l">Flere sider</span></summary>${T.filter((t) => !CORE.has(t.key)).map(item).join('')}</details>`
    : T.map(item).join('');
  $('#side').innerHTML = `<nav class="sb" aria-label="Verktøy">${navHtml}</nav>
    <div class="sb-foot">
      ${A.length ? item({ key: 'admin', label: 'Administrasjon', ic: 'settings', href: A[0][1], match: /^#\/(admin|meldingsmaler|lagring|super|tilbakemeldinger|avd\/(endre|tildel)|kalender\/oppsett)/, sub: A }) : ''}
      ${item({ key: 'hjelp', label: 'Hjelp', ic: 'help', href: '#/hjelp', match: /^#\/hjelp/ })}
      <button type="button" class="sb-mini-btn" id="sb-mini" title="Smal meny">${ic('collapse')}<span class="sb-l">Smal meny</span></button>
    </div>`;
  setTimeout(deptBadges, 0);
  const inHub = /^#\/avd\/([0-9a-f-]{8,}|d\d)/i.exec(location.hash || '');
  $('#header').innerHTML = `
    <button type="button" class="hd-ic hd-menu" id="menu-btn" aria-label="Meny">${ic('menu')}</button>
    <a class="hd-brand" href="#/">${o.logo}</a>
    <div class="hd-dept"><button type="button" class="hd-btn hd-dcar" id="hd-dept-pick" aria-haspopup="menu" aria-label="Bytt avdeling" title="Bytt avdeling"><i class="hd-chev"></i></button>${(() => { const md = mainDept(); return `<a class="hd-btn hd-dmain" id="hd-dept" href="${md ? `#/avd/${md.id}` : '#/'}" title="${md ? 'Gå til avdelingen din' : 'Velg avdelingen din'}"><small class="hd-dpre">${md ? 'Din avdeling' : ''}</small><span id="hd-dept-l">${esc(md ? md.name : 'Velg avdeling')}</span></a>`; })()}</div>
    <label class="hd-search" id="hd-search">${ic('search')}<input id="hd-q" type="search" placeholder="Søk i Kontor …" autocomplete="off" aria-label="Søk i Kontor"><kbd>${MOD} K</kbd></label>
    <span class="spacer"></span>
    <button type="button" class="hd-btn hd-page" id="hd-page" aria-haspopup="menu" aria-label="Snarveier: snarveier og valg på denne siden">${ic('bolt')}<span id="hd-page-l">Snarveier</span><i class="hd-car"></i></button>
    <button type="button" class="hd-btn hd-new" id="hd-new" aria-haspopup="menu">${ic('plus')}<span>Ny</span></button>
    ${o.me.role === 'medlem' ? `<span class="chip tmp-chip" title="Midlertidig tilgang">Medlem${o.me.expires_at ? ' · til ' + esc(new Date(o.me.expires_at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })) : ''}</span>` : ''}
    <button type="button" class="hd-av" id="hd-me" aria-haspopup="menu" title="${esc(o.me.display_name || o.me.email)}">${esc(initials(o.me.display_name || o.me.email))}</button>
    <button type="button" class="hd-ic hd-msearch" id="hd-msearch" aria-label="Søk">${ic('search')}</button>`;
  // bunnmeny på mobil
  let bb = $('#bbar'); if (!bb) { bb = document.createElement('nav'); bb.id = 'bbar'; bb.setAttribute('aria-label', 'Hurtigmeny'); document.body.appendChild(bb); }
  const firstCal = o.calMenu() ? ['#/kalender', 'cal', 'Kalender'] : ['#/moter', 'meet', 'Møter'];
  const cs = customShortcut();
  const isMed = o.me.role === 'medlem' && !o.me.superadmin;
  // UX 20.12: midlertidige medlemmer får det de bruker: Hjem, Tavla, Beskjeder, Kalender og Meny
  bb.innerHTML = isMed
    ? [['#/', 'home', 'Hjem'], ...(o.calMenu() ? [['#/tavla', 'board', 'Tavla']] : []), ['#/beskjeder', 'msg', 'Beskjeder'], firstCal].map(([hr, i, l]) => `<a href="${hr}" class="bb-a">${ic(i)}<span>${l}</span></a>`).join('')
      + `<button type="button" class="bb-a" id="bb-menu">${ic('menu')}<span>Meny</span></button><span id="bb-search" hidden></span>`
    : [['#/', 'home', 'Hjem'], firstCal, ['#/oppgaver', 'check', 'Oppgaver']].map(([hr, i, l]) => `<a href="${hr}" class="bb-a">${ic(i)}<span>${l}</span></a>`).join('')
      + `<button type="button" class="bb-a" id="bb-search">${ic('search')}<span>Søk</span></button>`
      + `<button type="button" class="bb-a bb-cust${cs ? '' : ' empty'}" id="bb-cust" title="Din favoritt (hold inne for å bytte)">${ic(cs ? cs.ic : 'plus')}<span>${esc(cs ? cs.short : 'Favoritt')}</span><i class="bb-hold" aria-hidden="true"></i></button>`;
  if (!$('#crumbs')) { const n = document.createElement('nav'); n.id = 'crumbs'; n.setAttribute('aria-label', 'Du er her'); const m = $('#main'); m.parentNode.insertBefore(n, m); }
  bind(inHub);
  markActive();
  paintFb();
  setTimeout(crumbs, 50); setTimeout(crumbs, 900);
  if (!ownFirst) setTimeout(loadOwn, 600);
}
const initials = (n) => String(n || '?').replace(/@.*/, '').split(/[\s.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('') || '?';

/** Tegner menyen på nytt (f.eks. etter at en avdeling har fått ny farge eller nytt ikon) */
export function refresh() { if (o) render(o); }
/** Varselprikker: tall per avdeling i utrekket, summen på «Din avdeling» */
export function deptBadges() {
  if (!o) return;
  try {
    DN.init(o.me, o.deps, o.house); DN.setDeps(o.deps);
    const c = DN.counts(); let sum = 0;
    $$('#side [data-dn]').forEach((el) => { const n = c[el.dataset.dn] || 0; sum += n; el.textContent = n || ''; el.classList.toggle('hidden', !n); });
    const m = $('#side .sb-dnm'); if (m) { m.textContent = sum || ''; m.classList.toggle('hidden', !sum); }
  } catch (e) { /* lageret er ikke lastet ennå */ }
}
window.addEventListener('hb:dnew', () => deptBadges());
setInterval(() => { if (!document.hidden) deptBadges(); }, 60e3);
window.addEventListener('hashchange', () => setTimeout(deptBadges, 400));
export function markActive() {
  const h = location.hash || '#/';
  $$('#side .sb-a').forEach((a) => {
    const re = a.dataset.match ? new RegExp(a.dataset.match) : null;
    a.classList.toggle('active', re ? re.test(h) : a.getAttribute('href') === h);
    a.closest('.sb-it').classList.toggle('cur', a.classList.contains('active'));
  });
  $$('#side .sb-fa').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === h.split('?')[0]));
  $$('#bbar .bb-a[href]').forEach((a) => { const hr = a.getAttribute('href'); a.classList.toggle('active', hr === '#/' ? /^#\/?$|^#\/dashbord/.test(h) : h.startsWith(hr)); });
  // avdelingsvelgeren viser hvilken hub du står i
  const m = /^#\/avd\/([^/?]+)/.exec(h), md = o && mainDept();
  if ($('#hd-dept')) $('#hd-dept').classList.toggle('on', !!(m && md && m[1] === md.id));
  const pl = $('#hd-page-l'); if (pl) { const ps = pageShortcuts(); pl.textContent = ps.title && !isMob() ? `Snarveier: ${ps.title}` : 'Snarveier'; const hb = $('#hd-page'); if (hb) hb.setAttribute('aria-label', `${pl.textContent} – snarveier og valg på denne siden`); }
}

// ---------- handlinger ----------
const go = (h) => { if (location.hash === h) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = h; };
/** Åpne siden og trykk på «ny»-knappen når den har kommet */
// Oppgave, notat og kontakt lages i en popup der du står; resten åpner siden med «ny»
const refreshIf = (re) => { if (re.test(location.hash || '')) window.dispatchEvent(new HashChangeEvent('hashchange')); };
const INPLACE = {
  async oppgaver() {
    await S.load(o.house.id);
    const T = await import('./tasks.js');
    const draft = { id: Math.random().toString(36).slice(2, 10), title: '', html: '', doc: [{ id: Math.random().toString(36).slice(2, 10), t: 'tekst', html: '' }], who: [], due: '', steps: [], notes: [], done: false, isNew: true };
    T.openModal({ me: o.me, house: o.house, go }, draft, (changed) => { if (changed) refreshIf(/^#\/(oppgaver|dashbord)?\/?$|^#\/oppgaver/); });
  },
  async notater() {
    await S.load(o.house.id);
    const N = await import('./notes.js');
    const n = S.newNote('diverse', o.me.display_name || o.me.email);
    if (o.me.display_name) n.people = [o.me.display_name]; { const md = mainDept(); if (md) n.depts = [md.id]; } S.saveNote(n);  // notater: person og avdeling er påkrevd, så vi fyller inn deg og din avdeling
    N.openModal({ me: o.me, house: o.house, go }, n.id, (x) => {
      const empty = x && !(x.title || '').trim() && !(x.doc || []).some((e) => String(e.html || '').replace(/<[^>]+>/g, '').trim() || (e.items || []).length);
      if (empty) S.deleteNote(x.id);
      refreshIf(/^#\/notater/);
    });
  },
  async beskjeder() {
    await S.load(o.house.id);
    (await import('./deptmsg.js')).openNew({ me: o.me, house: o.house, deps: o.deps }, mainDept() ? mainDept().id : null, () => refreshIf(/^#\/beskjeder|^#\/avd\//));
  },
  async kontakter() {
    await S.load(o.house.id);
    (await import('./contacts.js')).openContact({ me: o.me, house: o.house, deps: o.deps, go }, null, () => refreshIf(/^#\/kontakter/));
  },
};
// ---------- egen snarvei i bunnmenyen (bare mobil) ----------
// Første trykk: velg fra en liste. Deretter åpner den det du valgte. Hold inne i 3 sekunder for å bytte.
const CKEY = () => `hb_bb_custom_${(o && o.me && o.me.email) || ''}`;
function customChoices() {
  const md = mainDept();
  const L = [];
  tools().forEach((t) => {
    if (t.key === 'hjem' || t.key === 'oppgaver' || t.key === 'kalender') { /* ligger allerede i bunnmenyen */ } else L.push({ id: 'go:' + t.key, label: t.label, short: t.key === 'avdeling' ? 'Avdeling' : t.label, ic: t.ic, href: t.href });
    if (t.nw) L.push({ id: 'new:' + t.key, label: t.nw.label, short: t.nw.label.replace(/^(Ny|Nytt|Nye) /, '+ ').replace(/^\+ (.)/, (m, c) => '+ ' + c.toUpperCase()), ic: 'plus', newkey: t.key });
  });
  if (o.calMenu()) L.push({ id: 'go:dagsplan', label: 'Dagsplan i dag', short: 'Dagsplan', ic: 'cal', href: '#/kalender/dag' }, { id: 'go:tavle', label: 'Tavlevisning', short: 'Tavla', ic: 'cal', href: '#/kalender/tavle' });
  if (md) L.push({ id: 'go:rapport-avd', label: `Månedsrapport for ${md.name}`, short: 'Min tekst', ic: 'layers', href: `#/rapport/avd/${md.id}` });
  return L;
}
function customShortcut() { let id = ''; try { id = localStorage.getItem(CKEY()) || ''; } catch { /* */ } return id ? customChoices().find((c) => c.id === id) || null : null; }
function chooseCustom() {
  const cur = customShortcut();
  const L = customChoices();
  const p = popup({ title: 'Din favoritt', sub: 'Velg hva knappen nederst til høyre skal åpne. Vil du bytte senere: hold knappen inne i 3 sekunder, eller velg «Bytt favoritt» i profilmenyen.', size: 's',
    body: `<div class="bbc-list">${L.map((c) => `<button type="button" class="bbc-it${cur && cur.id === c.id ? ' on' : ''}" data-id="${esc(c.id)}">${o.icon(c.ic)}<span>${esc(c.label)}</span></button>`).join('')}</div>` });
  p.body.addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (!b) return; try { localStorage.setItem(CKEY(), b.dataset.id); } catch { /* */ } p.forceClose(); render(o); });
}
function runCustom() {
  const c = customShortcut(); if (!c) { chooseCustom(); return; }
  if (c.newkey) doNew(c.newkey); else go(c.href);
}
function bindCustom() {
  const b = $('#bb-cust'); if (!b) return;
  let t = null, held = false;
  const stop = () => { clearTimeout(t); b.classList.remove('holding'); };
  b.addEventListener('touchstart', () => { held = false; b.classList.add('holding'); t = setTimeout(() => { held = true; stop(); if (navigator.vibrate) navigator.vibrate(30); chooseCustom(); }, 3000); }, { passive: true });
  ['touchend', 'touchcancel', 'touchmove'].forEach((ev) => b.addEventListener(ev, stop, { passive: true }));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  b.onclick = (e) => { if (held) { e.preventDefault(); held = false; return; } runCustom(); };
}

// Ctrl/⌘+klikk som ikke er «ny»: egne snarveier per menypunkt
const CTRL = {
  epost() { go('#/backoffice'); },  // E-POST: forhåndsvisningen av Backoffice
  async tavla() { (await import('./tavla.js')).openSetup({ me: o.me, house: o.house, go, deps: o.deps }, {}, () => { if (/^#\/tavla/.test(location.hash)) dispatchEvent(new HashChangeEvent('hashchange')); }); },  // TAVLA: sett på tavla fra hvor som helst
  avdeling() { const md = mainDept(); if (md) go(`#/avd/${md.id}/kort`); else menuAt($('.hd-dept'), deptMenu()); },
  async innkjop() {
    const md = mainDept();
    (await import('./purchase.js')).quickAdd({ me: o.me, house: o.house, go }, md ? md.name : '');
  },
  async nedlastinger() {
    if (/^#\/nedlastinger/.test(location.hash)) return;
    (await import('./downloads.js')).openPopup({ me: o.me, house: o.house, go, meetOn: o.meetOn() });
  },
  rapport() {
    const md = mainDept(); if (!md) { go('#/rapport'); return; }
    go(`#/rapport/avd/${md.id}`);
    let n = 0;
    const tick = () => { const ed = document.querySelector('#main [contenteditable="true"], #main textarea'); if (ed) { ed.focus(); ed.scrollIntoView({ block: 'center' }); return; } if (++n < 40) setTimeout(tick, 100); };
    setTimeout(tick, 200);
  },
};
export function doNew(key) {
  const t = tools().find((x) => x.key === key); if (!t || !t.nw) return;
  closeMenus();
  if (INPLACE[key]) { INPLACE[key](); return; }
  go(t.nw.href);
  if (!t.nw.click) return;
  let n = 0;
  const tick = () => { const b = $(t.nw.click); if (b && !b.disabled) { b.click(); return; } if (++n < 40) setTimeout(tick, 100); };
  setTimeout(tick, 150);
}
function closeMenus() { $$('.hd-pop').forEach((x) => x.remove()); document.body.classList.remove('menu-open'); }

function bind() {
  $('#menu-btn').onclick = () => document.body.classList.toggle('menu-open');
  bindCustom();
  const scrim = $('#scrim'); if (scrim) scrim.onclick = closeMenus;
  $('#sb-mini').onclick = () => { const on = !document.body.classList.contains('sb-mini'); document.body.classList.toggle('sb-mini', on); localStorage.setItem('hb_sb_mini', on ? '1' : '0'); };
  $('#hd-q').addEventListener('focus', () => palette());
  $('#hd-msearch').onclick = () => palette();
  $('#bb-search').onclick = () => palette();
  const bm = $('#bb-menu'); if (bm) bm.onclick = () => { const mb = $('#menu-btn'); if (mb) mb.click(); };
  $('#hd-dept-pick').onclick = () => menuAt($('.hd-dept'), deptMenu());
  $('#hd-dept').onclick = (e) => { if (!mainDept()) { e.preventDefault(); menuAt($('.hd-dept'), deptMenu()); } };
  $('#hd-page').onclick = (e) => menuAt(e.currentTarget, pageMenu());
  $('#hd-new').onclick = (e) => menuAt(e.currentTarget, newMenu());
  $('#hd-me').onclick = (e) => menuAt(e.currentTarget, meMenu(), 'right');
  // regelen for snarveier i sidemenyen
  $$('#side .sb-a').forEach((a) => {
    const key = a.closest('.sb-it').dataset.key;
    a.addEventListener('click', (e) => {
      if ((e.ctrlKey || e.metaKey) && CTRL[key]) { e.preventDefault(); closeMenus(); CTRL[key](); return; }
      if (key === 'avdeling' && !mainDept()) { e.preventDefault(); menuAt($('.hd-dept'), deptMenu()); return; }
      if ((e.ctrlKey || e.metaKey) && a.dataset.new) { e.preventDefault(); doNew(key); return; }
      if (e.shiftKey && a.dataset.search) { e.preventDefault(); palette(a.dataset.search); return; }
      closeMenus();
    });
    let lt = null;
    a.addEventListener('touchstart', () => { if (!a.dataset.new) return; lt = setTimeout(() => { a.dataset.lp = '1'; doNew(key); }, 600); }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach((ev) => a.addEventListener(ev, () => clearTimeout(lt), { passive: true }));
    a.addEventListener('click', (e) => { if (a.dataset.lp) { e.preventDefault(); delete a.dataset.lp; } }, true);
  });
  $$('#side [data-newkey]').forEach((b) => b.onclick = () => doNew(b.dataset.newkey));
  // utrekk: åpnes etter 90 ms, bytter med en gang til den knappen du er over, lukkes 160 ms etter at musa har forlatt både knapp og utrekk
  let openT = null, closeT = null;
  const flyOpen = (it) => { $$('#side .sb-it.fly-on').forEach((x) => { if (x !== it) x.classList.remove('fly-on'); }); if (it.classList.contains('has-sub')) it.classList.add('fly-on'); };
  $$('#side .sb-it').forEach((it) => {
    it.addEventListener('mouseenter', () => { clearTimeout(closeT); clearTimeout(openT); if (it.dataset.noFly) return; const any = $('#side .sb-it.fly-on'); if (any) flyOpen(it); else openT = setTimeout(() => flyOpen(it), 90); });
    it.addEventListener('mouseleave', () => { delete it.dataset.noFly; clearTimeout(openT); clearTimeout(closeT); closeT = setTimeout(() => it.classList.remove('fly-on'), 160); });
  });
  $('#side').addEventListener('mouseleave', () => { clearTimeout(openT); clearTimeout(closeT); closeT = setTimeout(() => $$('#side .sb-it.fly-on').forEach((x) => x.classList.remove('fly-on')), 120); });
  $$('#side .sb-fa, #side .sb-fnew').forEach((a) => a.addEventListener('click', () => $$('#side .sb-it.fly-on').forEach((x) => x.classList.remove('fly-on'))));
  // klikk på selve menypunktet: utrekket lukkes og kommer ikke igjen før musa har vært utenfor (UX 19.12: dekket innholdet)
  $$('#side .sb-it > .sb-a').forEach((a) => a.addEventListener('click', () => { const it = a.parentElement; clearTimeout(openT); it.dataset.noFly = '1'; it.classList.remove('fly-on'); setTimeout(() => a.blur(), 0); }));
  // UX 20.12: tastatur – pil høyre/Enter på et menypunkt med utrekk åpner det (lenkene i utrekket er ellers ikke tabulatorstopp)
  $$('#side .sb-it').forEach((it) => {
    const a = it.querySelector(':scope > .sb-a'), fl = it.querySelector('.sb-fly'); if (!a || !fl) return;
    a.setAttribute('aria-expanded', 'false');
    a.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight') return;
      e.preventDefault(); it.classList.add('fly-on'); a.setAttribute('aria-expanded', 'true');
      const ls = [...fl.querySelectorAll('a')]; ls.forEach((x) => { x.tabIndex = 0; }); if (ls[0]) ls[0].focus();
    });
    fl.addEventListener('keydown', (e) => {
      const ls = [...fl.querySelectorAll('a')], i = ls.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' && i < ls.length - 1) { e.preventDefault(); ls[i + 1].focus(); }
      else if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); ls[i - 1].focus(); }
      else if (e.key === 'ArrowLeft' || e.key === 'Escape') { e.preventDefault(); ls.forEach((x) => { x.tabIndex = -1; }); it.classList.remove('fly-on'); a.setAttribute('aria-expanded', 'false'); a.focus(); }
    });
    fl.addEventListener('focusout', (e) => { if (!fl.contains(e.relatedTarget)) { fl.querySelectorAll('a').forEach((x) => { x.tabIndex = -1; }); a.setAttribute('aria-expanded', 'false'); } });
  });
  $$('#side .sb-fa').forEach((a) => a.addEventListener('click', closeMenus));
}

// ---------- små menyer i headeren ----------
function menuAt(anchor, html, align = 'left') {
  const had = $('.hd-pop') && $('.hd-pop').dataset.for === anchor.id;
  closeMenus(); if (had) return;
  const p = document.createElement('div'); p.className = 'hd-pop'; p.dataset.for = anchor.id; p.setAttribute('role', 'menu');
  p.innerHTML = html; document.body.appendChild(p);
  const r = anchor.getBoundingClientRect();
  p.style.top = (r.bottom + 6) + 'px';
  const left = align === 'right' ? r.right - p.offsetWidth : r.left;
  p.style.left = Math.max(8, Math.min(left, window.innerWidth - p.offsetWidth - 8)) + 'px';
  p.addEventListener('click', (e) => {
    const n = e.target.closest('[data-newkey]'); if (n) { doNew(n.dataset.newkey); return; }
    const act = e.target.closest('[data-act]'); if (act) { closeMenus(); const k = act.dataset.act; if (k.startsWith('mob:')) { const el = document.querySelector(`#main [data-mob-ix="${k.slice(4)}"]`); if (el) el.click(); return; }
      if (k.startsWith('main:')) { setMainDept(k.slice(5)); render(o); go(`#/avd/${k.slice(5)}`); return; } ACTIONS[k] && ACTIONS[k](); return; }
    if (e.target.closest('a')) closeMenus();
  });
  setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!p.contains(e.target) && !anchor.contains(e.target)) { p.remove(); document.removeEventListener('pointerdown', off); } }), 0);
  const f = p.querySelector('a, button'); if (f) f.focus({ preventScroll: true });
}
const mi = (label, href, extra = '') => `<a class="hp-i" href="${href}" role="menuitem">${esc(label)}${extra}</a>`;
const mb = (label, act, extra = '') => `<button type="button" class="hp-i" data-act="${act}" role="menuitem">${esc(label)}${extra}</button>`;
const kb = (k) => `<kbd>${esc(k)}</kbd>`;
function deptMenu() {
  const ds = o.deps || [], md = mainDept();
  return `<div class="hp-h">Din avdeling</div>${ds.map((d) => `<button type="button" class="hp-i${md && md.id === d.id ? ' on' : ''}" data-act="main:${d.id}">${esc(d.name)}${md && md.id === d.id ? '<span class="hp-ok">✓</span>' : ''}</button>`).join('') || '<p class="hp-empty">Ingen avdelinger ennå.</p>'}
    <p class="hp-tip">Valget blir knappen til venstre og «${md ? esc(md.name) : 'Din avdeling'}» i menyen.</p>
    ${o.can('avdelinger') ? `<div class="hp-sep"></div>${mi('Endre avdelinger …', '#/avd/endre')}` : ''}`;
}
function newMenu() {
  const T = tools().filter((t) => t.nw);
  return `<div class="hp-h">Opprett ny</div>${T.map((t) => `<button type="button" class="hp-i" data-newkey="${t.key}">${esc(t.nw.label)}</button>`).join('')}
    <div class="hp-sep"></div><p class="hp-tip">Tips: ${MOD}+klikk på et verktøy i menyen lager noe nytt der.</p>`;
}
function meMenu() {
  return `<div class="hp-who"><b>${esc(o.me.display_name || o.me.email)}</b><small>${esc(o.me.email || '')}</small><small>${esc(o.house ? o.house.name : '')}</small></div><div class="hp-sep"></div>
    ${mb('Mitt personkort', 'mycard')}${mb('Mine tilganger', 'myaccess')}${mb('Varsler på denne enheten', 'push')}${isMob() && !(o.me.role === 'medlem' && !o.me.superadmin) ? mb('Bytt favoritt (knappen nederst)', 'fav') : ''}${mb('Snarveier og hurtigtaster', 'keys', kb('?'))}
    ${adminTools().length ? `<div class="hp-sep"></div><div class="hp-h">Innstillinger</div>${adminTools().filter(([l]) => l !== 'Tilbakemeldinger').map(([l, h]) => mi(l, h)).join('')}` : ''}
    ${o.me.superadmin ? `<div class="hp-sep"></div>${mi('Tilbakemeldinger', '#/tilbakemeldinger', fbUnseen ? `<span class="hp-badge">${fbUnseen} nye</span>` : '')}` : ''}
    <div class="hp-sep"></div>${mi('Hjelp', '#/hjelp')}${mb('Logg ut', 'logout')}`;
}
const ACTIONS = {
  logout: () => o.logout(),
  keys: () => keysHelp(),
  fav: () => chooseCustom(),
  mycard: async () => {
    const P = await import('./persons.js');
    const { list } = await P.loadPeople(o.house.id);
    const mine = (list || []).find((p) => (p.email || '').toLowerCase() === (o.me.email || '').toLowerCase());
    P.openPerson({ me: o.me, house: o.house }, mine || { full_name: o.me.display_name || '', email: (o.me.email || '').toLowerCase() }, o.deps || [], () => null);
  },
  push: async () => (await import('./push.js')).open({ me: o.me, house: o.house }),  // PUSHVARSLER
  myaccess: async () => (await import('./persons.js')).openAccess({ me: o.me, house: o.house }, o.me.email),
};

// ---------- snarveier for denne siden ----------
function pageShortcuts() {
  const h = (location.hash || '#/').split('?')[0];
  const nw = (k) => { const t = tools().find((x) => x.key === k); return t && t.nw ? { label: t.nw.label, newkey: k, key: 'N' } : null; };
  const L = (label, href) => ({ label, href });
  if (/^#\/?$|^#\/dashbord/.test(h)) return { title: 'Hjem', items: [{ label: 'Endre forsiden', click: '#wd-edit' }, L('Rapportoversikt', '#/oversikt'), o.calMenu() && L('Tavlevisning', '#/kalender/tavle')] };
  if (h.startsWith('#/kalender')) return { title: 'Kalender', items: [nw('kalender'), L('Dagsplan i dag', '#/kalender/dag'), L('Tavlevisning', '#/kalender/tavle'), ...(o.me.role === 'medlem' && !o.me.superadmin ? [] : [L('Ikke møtt', '#/kalender/ikke-mott'), L('Telefonbok', '#/kalender/telefonbok'), L('Besøkende og statistikk', '#/kalender/besokende')])] };
  if (h.startsWith('#/moter')) return { title: 'Møter', items: [nw('moter'), L('Møtearkiv', '#/moter/arkiv'), o.house && L('Meld inn sak', `#/sak/${o.house.id}`)] };
  if (h.startsWith('#/oppgaver')) return { title: 'Oppgaver', items: [nw('oppgaver'), { label: 'Søk i oppgavene', search: 'task' }] };
  if (h.startsWith('#/tavla')) return { title: 'Tavla', items: [L('Sett på tavla', '#/tavla/ny'), L('Uke', '#/tavla/uke'), L('Vis på skjerm', '#/kalender/tavle')] };
  if (h.startsWith('#/arrangementer')) return { title: 'Arrangementer', items: [nw('arrangementer')] };
  if (h.startsWith('#/beskjeder')) return { title: 'Beskjeder', items: [nw('beskjeder')] };
  if (h.startsWith('#/notater')) return { title: 'Notater', items: [nw('notater'), { label: 'Søk i notatene', search: 'note' }] };
  if (h.startsWith('#/kontakter')) return { title: 'Kontakter', items: [nw('kontakter'), L('Bedrifter', '#/kontakter/bedrifter'), L('Ansatte', '#/kontakter/ansatte'), (o.me.superadmin || o.me.role === 'admin') && L('Følg opp', '#/kontakter/folg-opp'), (o.me.superadmin || o.me.role === 'admin') && L('Venter på behandling', '#/kontakter/venter'), { label: 'Søk i kontakter og bedrifter', search: 'contact' }] };
  if (h.startsWith('#/prosjekter')) return { title: 'Prosjekter', items: [nw('prosjekter'), L('Drømmeprosjekter', '#/prosjekter/drom')] };
  if (h.startsWith('#/innkjop')) return { title: 'Innkjøp', items: [nw('innkjop'), L('Handlelister', '#/innkjop'), L('Ønskeliste', '#/innkjop/onsker'), L('Nye ønsker', '#/innkjop/nye'), L('Til nettsiden', '#/innkjop/onskeliste')] };
  if (h.startsWith('#/rapport')) return { title: 'Månedsrapport', items: [L('Hent tall', '#/rapport/statistikk'), L('Lag rapporten (PDF)', '#/rapport/utskrift'), L('Tekst til Canva', '#/rapport/eksport'), L('Arkiv', '#/rapport/arkiv')] };
  const m = /^#\/avd\/([^/]+)/.exec(h);
  if (m) { const d = (o.deps || []).find((x) => x.id === m[1]); if (d) return { title: d.name, items: [L('Om avdelingen', `#/avd/${d.id}/kort`), { label: 'Tilpass for meg', click: '#dd-cust' }, o.can('avdelinger') && L('Endre avdelingen', `#/avd/endre/${d.id}`)] }; }
  return { title: '', items: [] };
}
function pageMenu() {
  const ps = pageShortcuts(), items = ps.items.filter(Boolean);
  return `<div class="hp-h">${esc(ps.title ? `Snarveier: ${ps.title}` : 'Snarveier')}</div>
    ${items.map((x) => x.newkey ? `<button type="button" class="hp-i" data-newkey="${x.newkey}">${esc(x.label)}${kb('N')}</button>`
      : x.href ? mi(x.label, x.href) : x.search ? `<button type="button" class="hp-i" data-act="srch-${x.search}">${esc(x.label)}${kb('Shift+klikk')}</button>`
      : `<button type="button" class="hp-i" data-act="click:${esc(x.click)}">${esc(x.label)}</button>`).join('') || '<p class="hp-empty">Ingen egne snarveier her ennå.</p>'}
    ${mobileMore(items.map((x) => x.label))}
    <div class="hp-sep"></div>${mb('Søk i alt', 'search', kb(`${MOD} K`))}${isMob() ? '' : mb('Alle hurtigtaster', 'keys', kb('?'))}`;
}
const isMob = () => window.innerWidth <= 900;
// På mobil skjules mindre brukte knapper på siden (data-mob-more="Tekst"); de ligger i stedet her
function mobileMore(have = []) {
  if (!isMob()) return '';
  const lab = (el) => (el.dataset.mobMore || el.textContent.trim());
  const els = $$('#main [data-mob-more]:not(.primary)').filter((el) => !el.closest('[hidden]') && !have.includes(lab(el)));  // hovedknappen står alltid på siden
  els.forEach((el, i) => { el.dataset.mobIx = String(i); });
  const page = els.length ? `<div class="hp-sep"></div><div class="hp-h">På denne siden</div>${els.map((el, i) => `<button type="button" class="hp-i" data-act="mob:${i}">${esc(lab(el))}</button>`).join('')}` : '';
  const T = tools().filter((t) => t.nw);
  return page + `<div class="hp-sep"></div><div class="hp-h">Opprett ny</div>${T.map((t) => `<button type="button" class="hp-i" data-newkey="${t.key}">${esc(t.nw.label)}</button>`).join('')}`;
}
ACTIONS.search = () => palette();
['task', 'note', 'contact', 'meeting', 'project'].forEach((k) => { ACTIONS['srch-' + k] = () => palette(k); });
document.addEventListener('click', (e) => { const b = e.target.closest('.hd-pop [data-act^="click:"]'); if (!b) return; const sel = b.dataset.act.slice(6); closeMenus(); const t = $(sel); if (t) t.click(); }, true);

function keysHelp() {
  popup({ title: 'Snarveier og hurtigtaster', size: 's', body: `<div class="kh">
    <h3>I menyen til venstre</h3>
    <div class="kh-r"><span>Åpne</span><span>klikk</span></div>
    <div class="kh-r"><span>Opprett ny</span><span>${kb(`${MOD}+klikk`)} eller langt trykk på mobil</span></div>
    <div class="kh-r"><span>Søk i området</span><span>${kb('Shift+klikk')}</span></div>
    <h3>Tastatur</h3>
    <div class="kh-r"><span>Søk i alt</span><span>${kb(`${MOD} K`)} eller ${kb('/')}</span></div>
    <div class="kh-r"><span>Ny her (oppgave, kontakt, avtale …)</span><span>${kb('N')}</span></div>
    <div class="kh-r"><span>Vis denne oversikten</span><span>${kb('?')}</span></div>
    <div class="kh-r"><span>Lukk vindu eller meny</span><span>${kb('Esc')}</span></div>
    <h3>Overalt</h3>
    <div class="kh-r"><span>Sett på tavla</span><span>høyreklikk eller langt trykk</span></div>
  </div>` });
}

// ---------- tastatur ----------
const typing = (e) => { const t = e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };
document.addEventListener('keydown', (e) => {
  if (!o || document.body.classList.contains('anon')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); return; }
  if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.kp-bg, .pu-modal-bg, .cal-modal-bg')) return;
  if (e.key === '/') { e.preventDefault(); palette(); }
  else if (e.key === '?') { e.preventDefault(); keysHelp(); }
  else if (e.key === 'n' || e.key === 'N') { const it = pageShortcuts().items.find((x) => x && x.newkey); if (it) { e.preventDefault(); doNew(it.newkey); } }
  else if (e.key === 'Escape') closeMenus();
});

// ---------- søk i alt (Ctrl+K) ----------
const SCOPES = { task: 'Oppgaver', note: 'Notater', contact: 'Kontakter og bedrifter', meeting: 'Møter', project: 'Prosjekter' };
let palOpen = null;   // lukk-funksjonen til søket som er åpent
export async function palette(scope = '') {
  // PC: søkefeltet i headeren med nedtrekk under. Mobil: eget søkevindu.
  const hq = $('#hd-q'), drop = !!(hq && window.innerWidth > 900);
  if (palOpen) { if (!drop || palOpen.scope === scope) { if (drop) hq.focus(); return; } palOpen.close(); }
  if ($('.pal-bg')) return;
  const foot = `<div class="pal-f"><span>${kb('↑')}${kb('↓')} velg</span><span>${kb('Enter')} åpne</span>${scope ? `<span>${kb(`${MOD}+Enter`)} opprett ny</span>` : '<span>Shift+klikk i menyen søker i ett område</span>'}</div>`;
  const chip = scope ? `<span class="pal-scope">${esc(SCOPES[scope])} <button type="button" aria-label="Søk i alt">×</button></span>` : '';
  let bg, inp;
  if (drop) {
    bg = document.createElement('div'); bg.className = 'pal-drop'; bg.setAttribute('role', 'listbox');
    bg.innerHTML = `${chip ? `<div class="pal-dh">${chip}</div>` : ''}<div class="pal-r" id="pal-r"></div>${foot}`;
    document.body.appendChild(bg);
    const r0 = $('#hd-search').getBoundingClientRect();
    bg.style.top = (r0.bottom + 6) + 'px'; bg.style.left = r0.left + 'px'; bg.style.width = Math.max(r0.width, 460) + 'px';
    inp = hq; inp.placeholder = scope ? `Søk i ${SCOPES[scope].toLowerCase()} …` : 'Søk etter sider, oppgaver, kontakter, møter …';
    $('#hd-search').classList.add('open');
  } else {
    bg = document.createElement('div'); bg.className = 'pal-bg';
    bg.innerHTML = `<div class="pal" role="dialog" aria-label="Søk"><div class="pal-in">${o.icon('search')}${chip}<input id="pal-q" type="search" aria-label="Søk i Kontor" enterkeyhint="search" placeholder="${scope ? `Søk i ${esc(SCOPES[scope].toLowerCase())} …` : 'Søk etter sider, oppgaver, kontakter, møter …'}" autocomplete="off"><kbd>Esc</kbd><button type="button" class="pal-x" aria-label="Lukk søket">${o.icon('x')}</button></div><div class="pal-r" id="pal-r"></div>${foot}</div>`;
    document.body.appendChild(bg);
    inp = $('#pal-q', bg);
    inp.focus(); // med en gang, så tastaturet kommer opp på iPhone
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
    $('.pal-x', bg).onclick = () => close();
  }
  const out = $('#pal-r', bg);
  out.innerHTML = '<p class="pal-none">Laster …</p>';
  let sel = 0, rows = [];
  const offOut = (e) => { if (!bg.contains(e.target) && !(drop && $('#hd-search').contains(e.target))) close(); };
  const close = () => {
    bg.remove(); document.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', offOut, true); palOpen = null;
    if (drop) { inp.oninput = null; inp.value = ''; inp.placeholder = 'Søk i Kontor …'; $('#hd-search').classList.remove('open'); if (document.activeElement === inp) inp.blur(); }
  };
  palOpen = { close, scope };
  if (drop) document.addEventListener('pointerdown', offOut, true);
  const sc = $('.pal-scope button', bg); if (sc) sc.onclick = () => { close(); palette(); };
  try { await S.load(o.house.id); } catch { /* */ }
  const P = await import('./persons.js').catch(() => null);
  let staff = []; try { staff = P ? ((await P.loadPeople(o.house.id)).list || []) : []; } catch { /* */ }
  if (!bg.isConnected) return;
  const pages = [...tools().flatMap((t) => [[t.label, t.href, t.ic], ...(t.sub || []).filter(([l]) => l !== t.label).map(([l, h]) => [`${t.label} › ${l}`, h, t.ic])]), ...adminTools().map(([l, h]) => [l, h, 'settings']), ...(o.deps || []).map((d) => [`Avdeling: ${d.name}`, `#/avd/${d.id}`, 'layers'])];
  const all = () => {
    const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ');
    const L = [];
    if (!scope) pages.forEach(([l, h, i]) => L.push({ g: 'Sider', t: l, i, go: () => go(h) }));
    if (!scope || scope === 'task') S.listTasks().filter((t) => !t.done).forEach((t) => L.push({ g: 'Oppgaver', t: t.title || strip(t.html).slice(0, 80) || 'Oppgave', s: (t.who || []).join(', '), i: 'check', go: async () => (await import('./tasks.js')).openModal({ me: o.me, house: o.house }, t.id) }));
    if (!scope || scope === 'note') S.listNotes().forEach((n) => L.push({ g: 'Notater', t: n.title || 'Uten tittel', s: n.desc || '', i: 'note', go: () => go(`#/notater/n/${n.id}`) }));
    if (!scope || scope === 'meeting') S.listMeetings().slice(-200).forEach((m) => L.push({ g: 'Møter', t: m.title || ({ hus: 'Husmøte', standard: 'Standardmøte', avd: 'Avdelingsmøte', fri: 'Møte', teams: 'Teams-møte' }[m.type] || 'Møte'), s: m.date, i: 'meet', go: () => go(`#/moter/m/${m.id}`) }));
    if (!scope || scope === 'project') S.listProjects().forEach((p) => L.push({ g: 'Prosjekter', t: p.title || 'Prosjekt', s: p.status === 'drom' ? 'Drømmeprosjekt' : '', i: 'folder', go: () => go(`#/prosjekter/p/${p.id}`) }));
    if (!scope || scope === 'contact') {
      S.listItems('org').forEach((x) => L.push({ g: 'Bedrifter', t: x.name || 'Bedrift', s: [x.phone, x.email].filter(Boolean).join(' · '), i: 'house', go: async () => (await import('./orgs.js')).openOrg({ me: o.me, house: o.house, deps: o.deps }, x.id) }));
      S.listContacts().forEach((c) => L.push({ g: 'Kontakter', t: c.name || 'Kontakt', s: [c.org, c.phone, c.email].filter(Boolean).join(' · '), i: 'book2', go: async () => (await import('./contacts.js')).openContact({ me: o.me, house: o.house, deps: o.deps }, c.id, () => null) }));
      staff.forEach((p) => L.push({ g: 'Ansatte', t: p.full_name, s: [p.title, p.phone_work].filter(Boolean).join(' · '), i: 'users', go: () => P.openPerson({ me: o.me, house: o.house }, p, o.deps || [], () => null) }));
    }
    if (!scope) S.listItems('grant').forEach((g) => L.push({ g: 'Søknader', t: g.title || g.funder || 'Søknad', s: g.type === 'kilde' ? 'Hvor vi kan søke' : g.funder || '', i: 'doc', go: () => go(`#/avd/${g.dept}/soknad/${g.id}`) }));
    return L;
  };
  const ALL = all();
  const draw = () => {
    const q = inp.value.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
    const score = (r) => { const t = (r.t || '').toLowerCase(), s = (r.s || '').toLowerCase(); if (!words.length) return 1; if (!words.every((w) => t.includes(w) || s.includes(w))) return 0; return (t.startsWith(words[0]) ? 3 : 1) + (r.g === 'Sider' ? 1 : 0); };
    rows = ALL.map((r) => ({ r, sc: score(r) })).filter((x) => x.sc).sort((a, b) => b.sc - a.sc).slice(0, q ? 40 : scope ? 40 : 12).map((x) => x.r);
    const groups = []; rows.forEach((r) => { let g = groups.find((x) => x.g === r.g); if (!g) groups.push(g = { g: r.g, rs: [] }); g.rs.push(r); });
    rows = groups.flatMap((g) => g.rs);
    // det du skrev blir fet; hovedpunktet vanlig, resten tynt
    const hl = (txt) => { const t = String(txt || ''), lo = t.toLowerCase(); const mark = new Array(t.length).fill(false);
      words.forEach((w) => { let k = lo.indexOf(w); while (k >= 0) { for (let n = k; n < k + w.length; n++) mark[n] = true; k = lo.indexOf(w, k + w.length); } });
      let h = '', on = false; for (let n = 0; n < t.length; n++) { if (mark[n] !== on) { h += on ? '</b>' : '<b>'; on = mark[n]; } h += esc(t[n]); } return h + (on ? '</b>' : ''); };
    const title = (t) => { const k = String(t || '').indexOf(' › '); return k < 0 ? `<span class="pal-m">${hl(t)}</span>` : `<span class="pal-m">${hl(t.slice(0, k))}</span><span class="pal-rest"> › ${hl(t.slice(k + 3))}</span>`; };
    let i = 0;
    out.innerHTML = groups.map((g) => `<div class="pal-g">${esc(g.g)}</div>${g.rs.map((r) => `<button type="button" class="pal-it${i === sel ? ' on' : ''}" data-i="${i++}">${o.icon(r.i || 'doc')}<span><span class="pal-t">${title(r.t)}</span>${r.s ? `<small>${hl(r.s)}</small>` : ''}</span></button>`).join('')}`).join('')
      || `<p class="pal-none">Ingen treff på «${esc(inp.value)}».</p>`;
    $$('[data-i]', out).forEach((b) => { b.onclick = () => pick(+b.dataset.i); b.onmousemove = () => { if (sel !== +b.dataset.i) { sel = +b.dataset.i; $$('.pal-it', out).forEach((x) => x.classList.toggle('on', +x.dataset.i === sel)); } }; });
  };
  const pick = (i) => { const r = rows[i]; if (!r) return; close(); r.go(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(rows.length - 1, sel + 1); draw(); scrollSel(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); scrollSel(); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); const k = { task: 'oppgaver', note: 'notater', contact: 'kontakter', meeting: 'moter', project: 'prosjekter' }[scope]; close(); if (k) doNew(k); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
  };
  const scrollSel = () => { const el = $('.pal-it.on', out); if (el) el.scrollIntoView({ block: 'nearest' }); };
  document.addEventListener('keydown', onKey, true);
  inp.oninput = () => { sel = 0; draw(); };
  draw(); if (document.activeElement !== inp) inp.focus();
}
/** Gå til en liste og skriv inn i søkefeltet der */
function searchOn(href, sel, text) {
  go(href); let n = 0;
  const tick = () => { const i = $(sel); if (i) { i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); return; } if (++n < 30) setTimeout(tick, 100); };
  setTimeout(tick, 150);
}
export const deps = () => (o && o.deps) || [];
window.addEventListener('hashchange', () => closeMenus());
// usette tilbakemeldinger: merke på profilknappen og i profilmenyen
let fbUnseen = 0;
window.addEventListener('hb:fb', (e) => { fbUnseen = (e.detail && e.detail.unseen) || 0; paintFb(); });
function paintFb() { const b = $('#hd-me'); if (!b) return; let d = $('.hd-dot', b); if (!fbUnseen) { if (d) d.remove(); return; } if (!d) { d = document.createElement('span'); d.className = 'hd-dot'; b.appendChild(d); } d.textContent = fbUnseen > 9 ? '9+' : fbUnseen; b.title = `${fbUnseen} usette tilbakemeldinger`; }

// ---------- brødsmulesti under headeren ----------
const SUBS = { faste: 'Faste oppgaver', beskjeder: 'Beskjeder', kalender: 'Kalender', kontakter: 'Kontakter', regnskap: 'Regnskap', laring: 'Læreplaner og MinPlan', oversikt: 'Oversikt', kort: 'Om avdelingen', oppskrifter: 'Oppskrifter', oppskrift: 'Oppskrift', ukesmeny: 'Ukesmeny', soknader: 'Søknader', soknadsmaler: 'Søknadsmaler', feil: 'Avvik', rom: 'Rom og QR-kode', oppgaver: 'Oppgaver', moter: 'Møter', notater: 'Notater', folk: 'Folk og kontakter', innkjop: 'Innkjøp', prosjekter: 'Prosjekter', some: 'SoMe og idébank', besok: 'Besøk og no-show', podcast: 'Podcast' };
// ---------- filter som brettes sammen på mobil ----------
// Legg class="mf-fold" på en filterrad; det som skal synes hele tiden (f.eks. søkefeltet) får class="mf-keep".
function foldFilters() {
  $$('#main .mf-fold').forEach((box) => {
    let b = box.querySelector(':scope > .mf-btn');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'mf-btn mf-keep'; b.setAttribute('aria-label', 'Filter');
      b.onclick = () => { box.classList.toggle('mf-open'); FOLD_OPEN[location.hash] = box.classList.contains('mf-open'); };
      box.appendChild(b);
      if (FOLD_OPEN[location.hash]) box.classList.add('mf-open');
    }
    const n = $$('select', box).filter((x) => x.selectedIndex > 0 && !x.dataset.mfIgnore).length + (box.querySelector('.tk-vis-btn') && !/Alle/.test(box.querySelector('.tk-vis-btn').textContent) ? 1 : 0);
    const html = `${o.icon('filter')}<span>Filter</span>${n ? `<em>${n}</em>` : ''}`;
    if (b.dataset.h !== html) { b.dataset.h = html; b.innerHTML = html; }
  });
}
const FOLD_OPEN = {};
let foldT = 0;
new MutationObserver(() => { if (o && !foldT) foldT = requestAnimationFrame(() => { foldT = 0; foldFilters(); }); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('change', (e) => { if (e.target.closest && e.target.closest('.mf-fold')) foldFilters(); });

export function crumbs() {
  const nav = $('#crumbs'); if (!nav || !o) return;
  const h = (location.hash || '#/').split('?')[0], parts = h.split('/');
  const out = [['Hjem', '#/']];
  const name = (kind, id) => { try { const x = kind === 'meeting' ? S.listMeetings().find((m) => m.id === id) : kind === 'project' ? S.getProject(id) : kind === 'note' ? S.listNotes().find((n) => n.id === id) : S.getItem(kind, id); return x ? (x.title || x.name || x.funder || '') : ''; } catch { return ''; } };
  if (parts[1] === 'avd') {
    const d = (o.deps || []).find((x) => x.id === parts[2]);
    if (parts[2] === 'endre') out.push(['Administrasjon', '#/admin'], ['Endre avdelinger', '#/avd/endre']);
    else if (parts[2] === 'tildel') out.push(['Administrasjon', '#/admin'], ['Tildel møter og besøk', '#/avd/tildel']);
    else if (d) {
      out.push([d.name, `#/avd/${d.id}`]);
      const sub = parts[3];
      if (sub === 'soknad' || sub === 'soknadsmaler') out.push(['Søknader', `#/avd/${d.id}/soknader`]);
      if (sub === 'oppskrift') out.push(['Oppskrifter', `#/avd/${d.id}/oppskrifter`]);
      if (sub === 'rom') out.push(['Feil og mangler', `#/avd/${d.id}/feil`]);
      if (sub) out.push([sub === 'soknad' ? (name('grant', parts[4]) || 'Søknad') : sub === 'oppskrift' ? (name('recipe', parts[4]) || 'Oppskrift') : SUBS[sub] || sub, h]);
    }
  } else if (parts[1] === 'backoffice') {
    out.push(['E-post', '#/epost'], ['Backoffice (forhåndsvisning)', '#/backoffice']);
    const s = { sentralbord: 'Sentralbord', oppmote: 'Oppmøteregistrering', reachout: 'Reachout', epost: 'E-post', oppgaver: 'Oppgaver', beskjeder: 'Beskjeder' }[parts[2]];
    if (s) out.push([s, h]);
  } else {
    const t = tools().find((x) => x.key !== 'hjem' && x.match && x.match.test(h)) || adminTools().find(([, hr]) => h.startsWith(hr)) && { label: 'Administrasjon', href: '#/admin', sub: adminTools() };
    if (t) {
      if (t.key !== 'hjem') out.push([t.label, t.href]);
      const s = (t.sub || []).find(([, hr]) => hr === h && hr !== t.href);
      if (s) out.push([s[0], s[1]]);
      const id = parts[3];
      if (parts[1] === 'moter' && parts[2] === 'm' && id) { const mm = S.listMeetings().find((x) => x.id === id); const TY = { hus: 'Husmøte', standard: 'Standardmøte', avd: 'Avdelingsmøte', fri: 'Møte', teams: 'Teams-møte' }; out.push([mm ? (mm.title || TY[mm.type] || 'Møte') + (mm.date ? ` ${Number(mm.date.slice(8))}.${Number(mm.date.slice(5, 7))}` : '') : 'Møte', `#/moter/m/${id}`]); }
      if (parts[1] === 'prosjekter' && parts[2] === 'p' && id) out.push([name('project', id) || 'Prosjekt', `#/prosjekter/p/${id}`]);
      if (parts[1] === 'notater' && parts[2] === 'n' && id) out.push([id === 'ny' ? 'Nytt notat' : name('note', id) || 'Notat', h]);
      if (parts[1] === 'rapport' && parts[2] === 'avd') { const d = (o.deps || []).find((x) => x.id === id); out.push([d ? d.name : 'Avdeling', h]); }
    } else if (/^#\/?$|^#\/dashbord/.test(h)) out.length = 1;
    else if (parts[1] === 'oversikt') out.push(['Rapportoversikt', h]);
  }
  document.title = `${out[out.length - 1][0]} – Kontor`;
  // Tastaturbrukere havner på sideoverskriften etter sidebytte (ikke på body eller i menyen)
  if (window.__hbKeyNav) setTimeout(() => { const ae = document.activeElement; if (ae && ae !== document.body && !ae.closest('#side, .hd')) return; const h = document.querySelector('#main h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }, 120);  // UX 20.12: skjermlesere og faner sier hvilken side man er på
  nav.hidden = out.length < 2;
  nav.classList.toggle('cr-short', out.length < 3);
  nav.innerHTML = out.map(([l, hr], i) => (i === out.length - 1 ? `<span aria-current="page">${esc(l)}</span>` : `<a href="${hr}">${esc(l)}</a>`)).join('<i class="cr-sep" aria-hidden="true"></i>');
}
window.addEventListener('hashchange', () => { setTimeout(crumbs, 50); setTimeout(crumbs, 900); });
