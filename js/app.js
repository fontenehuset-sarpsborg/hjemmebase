// Kontor – innlogging, navigasjon, hjem, husadmin og superadmin.
import * as api from './api.js';
import * as shell from './shell.js';
import { can } from './perms.js';
import * as report from './report.js';
import * as meetings from './meetings.js';
import * as tasks from './tasks.js';
import * as documents from './documents.js';
import * as feedback from './feedback.js';
import * as submitForm from './submit.js';
import * as purchase from './purchase.js';
import * as notes from './notes.js';
import * as contacts from './contacts.js';
import * as projects from './projects.js';
import * as usage from './usage.js';
import * as notices from './notices.js';
import * as people from './people.js';
import * as tasksMod from './tasks.js';
import * as MS from './meetstore.js';
import { $, $$, esc, store, toast, copyText, safe, MND, ymLabel, addMonth, thisMonth } from './ui.js';
import { APP_URL } from './config.js';
import { FIELDS, finalValues, emptyData } from './stats.js';
import { extVersion, fetchFromWinorg, isBusy } from './winorg-client.js';

const root = $('#main');
let me = null;     // svar fra claim_access + e-post
let house = null;  // { id, name } – huset man jobber i nå
let houseRow = null; // full rad (logoer m.m.)
let navDeps = [];    // avdelingene i menyen  // AVDELINGER

const LOGO_SLOTS = [
  ['primar', 'Hovedlogo (liggende)', 'Øverst i Kontor og på sakslister'],
  ['tertiar', 'Rapportlogo (to linjer)', 'Øverst på hver side i månedsrapporten'],
  ['ikon', 'Ikon', 'Små flater, f.eks. fanen i nettleseren'],
  ['primar_hvit', 'Hovedlogo – hvit', 'Til mørke og fargede bakgrunner'],
];
async function loadHouseRow() {
  const hs = await safe(() => api.listHouses()) || [];
  houseRow = house ? hs.find((h) => h.id === house.id) || null : null;
  const ikon = houseRow && houseRow.logos && houseRow.logos.ikon;
  let link = document.querySelector('link[rel=icon]');
  if (ikon && link) link.href = ikon;
}

const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
// Møter, oppgaver, notater og «Meld inn sak» er åpne for alle i huset. Innstillinger og papirkurv bare for admin.
const meetOn = () => !!(me && house);
const meetCtx = () => ({ me, house, root, go, houseName: house ? house.name : '',
  logo: (houseRow && houseRow.logos && houseRow.logos.primar) || (house && /sarpsborg/i.test(house.name) ? 'assets/logos/sarpsborg/primar.svg' : null),
  logoWhite: (houseRow && houseRow.logos && houseRow.logos.primar_hvit) || (house && /sarpsborg/i.test(house.name) ? 'assets/logos/sarpsborg/primar-hvit.svg' : null) });
async function refreshBadge() {
  if (!house) return;
  const set = (k, n) => { const el = document.querySelector(`#side [data-badge="${k}"]`); if (el) { el.textContent = n || ''; el.classList.toggle('hidden', !n); } };
  const w = purchase.newCount(house.id).then((n) => {
    set('wish', n);
    const lab = document.querySelector('#side a[href="#/innkjop/nye"] span'); if (lab) lab.textContent = n ? `${n} ${n === 1 ? 'nytt ønske' : 'nye ønsker'}` : 'Nye ønsker';
  });
  try { await MS.init(house.id); set('tasks', MS.overdueCount()); set('contacts', contacts.needsAction().filter((c) => contacts.consentState(c).left <= 7).length); } catch (_) { /* */ }
  await w;
}

// ---------- oppstart ----------
// «Meld inn sak» (QR) virker uten innlogging
// Sider uten innlogging: meld inn sak, foreslå innkjøp, ønskelisten
const publicSak = () => { const m = (location.hash || '').match(/^#\/(sak|onske|onskeliste|feil)\/([0-9a-f-]{36})/i); return m ? m[2] : null; };
const publicKind = () => (location.hash.match(/^#\/(sak|onske|onskeliste|feil)\//) || [])[1];
const showPublic = (r, h, opts) => (publicKind() === 'feil' ? import('./faults.js').then((f) => f.showPublic(r, h)) : publicKind() === 'onske' ? purchase.showForm(r, h) : publicKind() === 'onskeliste' ? purchase.showWishlist(r, h) : submitForm.show(r, h, opts));  // AVDELINGER: feil-skjema
async function boot() {
  const pub = publicSak();
  if (pub && api.configured) {
    const s0 = await api.session().catch(() => null);
    if (!s0) { document.body.classList.add('anon'); return showPublic(root, pub); }
  }
  if (!api.configured) {
    root.innerHTML = `<div class="card narrow"><h2>Nesten klar</h2><p>Appen er ikke koblet til databasen ennå. Fyll inn <code>js/config.js</code> (se OPPSETT.md).</p></div>`;
    return;
  }
  const s = await safe(() => api.session(), 'Klarte ikke å kontakte serveren');
  if (!s) return renderLogin();
  await enter(s);
}

async function enter(s) {
  root.innerHTML = '<div class="loading">Laster…</div>';
  const a = await safe(() => api.claimAccess(), 'Innlogging feilet');
  if (!a) return renderLogin();
  me = { ...a, email: s.user.email };
  if (!me.house_id && !me.superadmin) return renderNoAccess();
  const pick = me.superadmin ? store.get('hb_house') : null;
  if (pick) {
    const hs = await safe(() => api.listHouses());
    const h = hs && hs.find((x) => x.id === pick);
    house = h ? { id: h.id, name: h.name } : null;
  }
  if (!house && me.house_id) house = { id: me.house_id, name: me.house_name };
  await loadHouseRow();
  navDeps = house ? ((await api.listDepartments(house.id).catch(() => [])) || []).filter((d) => !d.archived) : [];  // AVDELINGER
  renderShell();
  // AVDELINGER: menyen oppdateres når avdelinger endres (017)
  if (!window.__hbDepsHook) { window.__hbDepsHook = 1; window.addEventListener('hb:deps-changed', async () => { if (!house) return; navDeps = ((await api.listDepartments(house.id).catch(() => [])) || []).filter((d) => !d.archived); renderShell(); }); }
  if (/[?&]some=/.test(location.hash)) await import('./somestats.js').then((m) => m.returnMessage()).catch(() => null);  // SOME-STATISTIKK: tilbake fra TikTok/LinkedIn
  route();
  if (house) import('./board.js').then((b) => b.init({ me, house })).catch(() => null);  // TAVLE: «Sett på tavla» ved høyreklikk
  import('./install.js').then((m) => m.maybeAsk()).catch(() => null);  // hjemskjerm-popup på mobil
  import('./datefield.js').then((m) => m.start()).catch(() => null);  // norsk dato (dd.mm.åååå) i alle datofelt
  // KALENDER: menyvalget når admin har slått det på, og møter som lagres legges i kalenderen og Outlook
  MS.setMe(me && me.email);  // NYTT I AVDELINGEN: egne oppgaver gir ikke varsel
  if (house) { const had = calMenu(); MS.init(house.id).then(() => { renderShell(); markActive(); import('./push.js').then((P) => P.init({ me, house })).catch(() => null);  // PUSHVARSLER
 if (me && (me.superadmin || !/^medlem/.test(me.role || ''))) import('./gdprmail.js').then((G) => G.check({ me, house })).catch(() => null);  // PERSONVERN-E-POST: oppgave etter 7 dager
 /* avdelingsikonene får riktig farge når innstillingene er lastet */ if (!calMenu()) return; import('./calendar.js').then((c) => c.linkMeetings({ me, house })).catch(() => null); }).catch(() => null); }
}

window.addEventListener('hashchange', () => { if (!me && publicSak()) { showPublic(root, publicSak()); return; } if (me) { closeMenu(); markActive(); refreshBadge(); route(); } });

async function route() {
  await report.flushSave();
  meetings.flush();
  notes.flush();
  projects.flush();
  if (house) await people.load(house.id).catch(() => null);
  const [, page, sub, param] = (location.hash || '#/').split('/');
  window.scrollTo(0, 0);
  if (!house && page !== 'super') return go('#/super');
  if (page === 'rapport') return safe(() => report.show({ me, house, root, go }, sub, param));
  if (page === 'moter' && meetOn()) return safe(() => meetings.show(meetCtx()));
  document.body.classList.remove('public-form', 'public-wish');
  document.querySelectorAll('.pu-modal-bg').forEach((x) => x.remove());
  if ((page === 'onske' || page === 'onskeliste') && sub) return safe(() => showPublic(root, sub));
  if (page === 'innkjop') return safe(() => purchase.show({ me, house, root, go, onChange: refreshBadge }, sub));
  if (page === 'sak' && sub) return safe(() => submitForm.show(root, sub, { back: meetOn() ? '#/moter' : '#/' }));
  if (page === 'dokumenter' && meetOn()) return safe(() => documents.show(meetCtx()));
  if (page === 'notater') return safe(() => notes.show({ me, house, root, go }, sub, param));
  if (page === 'tavla') return safe(async () => (await import('./tavla.js')).show({ me, house, root, go, deps: navDeps }, sub, param));  // TAVLA
  if (page === 'arrangementer') return safe(async () => (await import('./events.js')).show({ me, house, root, go }, sub, param));  // ARRANGEMENTER (tillegg)
  if (page === 'beskjeder') return safe(async () => (await import('./deptmsg.js')).showPage({ me, house, root, go, deps: navDeps }, sub));  // BESKJEDER
  if (page === 'kontakter') return safe(() => contacts.show({ me, house, root, go }));
  if (page === 'dashbord') return safe(async () => (await import('./mydash.js')).show({ me, house, root, go }));  // WIDGETS: personlig dashbord
  if (page === 'avd') return safe(async () => (await import('./dept.js')).show({ me, house, root, go }));  // AVDELINGER
  if (page === 'kalender') return safe(async () => (await import('./calendar.js')).show({ me, house, root, go, onChange: () => { renderShell(); } })); // KALENDER
  if (page === 'prosjekter') return safe(() => projects.show({ me, house, root, go, onChange: refreshBadge }));
  if (page === 'oppgaver') return safe(() => tasks.show({ me, house, root, go, onChange: refreshBadge }));
  if (page === 'tilbakemeldinger' && me.superadmin) return safe(() => feedback.showPage({ root }));
  if (page === 'admin') return renderAdmin();
  if (page === 'meldingsmaler') return safe(async () => { await MS.init(house.id); (await import('./msgtemplates.js')).show({ me, house, root, go }); });  // MELDINGSMALER
  if (page === 'lagring') { if (!(me.superadmin || (me.role === 'admin' && me.house_id === house.id))) return go('#/'); return safe(() => usage.show({ me, house, root, go })); }
  if (page === 'hjelp') return renderHelp();
  if (page === 'oversikt') return renderHome();  // den gamle oversikten (rapport, nøkkeltall)
  if (page === 'epost') return safe(async () => (await import('./mail.js')).show({ me, house, root, go }));  // E-POST (tillegg, se EPOST.md)
  if (page === 'backoffice') return safe(async () => (await import('./backoffice.js')).show({ me, house, root, go }));  // BACKOFFICE: forhåndsvisning
  if (page === 'nedlastinger') return safe(async () => (await import('./downloads.js')).show({ me, house, root, go, meetOn: meetOn() }));
  if (page === 'super' && me.superadmin) return renderSuper();
  // DESIGN 2026: hjemskjermen er dashbordet
  return safe(async () => (await import('./mydash.js')).show({ me, house, root, go }));
}

// ---------- innlogging ----------
function renderLogin() {
  feedback.unmount();
  me = null; $('#header').innerHTML = ''; $('#side').innerHTML = ''; document.body.classList.add('anon');
  const saved = store.get('hb_email') || '';
  root.innerHTML = `
    <div class="login">
      <div class="brand big"><i></i>FONTENEHUS<span>KONTOR</span></div>
      <div class="card">
        <div id="s1">
          <label for="email"><b>Din e-postadresse</b></label>
          <input type="email" id="email" autocomplete="email" placeholder="din@epost.no" value="${esc(saved)}">
          <p class="muted login-help">Vi sender deg en kode på e-post. Den skriver du inn på neste side. Du trenger ikke passord.</p>
          <button class="primary wide" id="send">Send meg en kode</button>
        </div>
        <div id="s2" class="hidden">
          <p>Vi har sendt en kode til <b id="sent-to"></b>.<br><span class="muted">Sjekk søppelpost hvis den ikke kommer.</span></p>
          <input type="text" id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="Kode">
          <label class="check"><input type="checkbox" id="remember" ${api.rememberChoice() ? 'checked' : ''}> Husk meg på denne PC-en i 30 dager</label>
          <button class="primary wide" id="verify">Logg inn</button>
          <p class="muted"><a href="#" id="other">Bruk en annen e-post</a></p>
        </div>
        <div class="err" id="err"></div>
      </div>
    </div>`;
  const err = (m) => { $('#err').textContent = m || ''; };
  const step2 = (email) => { $('#s1').classList.add('hidden'); $('#s2').classList.remove('hidden'); $('#sent-to').textContent = email; $('#code').focus(); };
  $('#send').onclick = async () => {
    const email = $('#email').value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return err('Skriv inn en gyldig e-postadresse.');
    err(''); $('#send').disabled = true;
    try { await api.sendCode(email); store.set('hb_email', email); step2(email); }
    catch (e) { err(e.message); }
    $('#send').disabled = false;
  };
  $('#email').onkeydown = (e) => { if (e.key === 'Enter') $('#send').click(); };
  $('#code').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, ''); };
  $('#code').onkeydown = (e) => { if (e.key === 'Enter') $('#verify').click(); };
  $('#verify').onclick = async () => {
    err(''); $('#verify').disabled = true;
    api.setRemember($('#remember').checked);
    try { const r = await api.verifyCode($('#sent-to').textContent, $('#code').value); await enter(r.session); }
    catch (e) { console.error(e); err(e.message); }
    const v = $('#verify'); if (v) v.disabled = false;
  };
  $('#other').onclick = (e) => { e.preventDefault(); $('#s2').classList.add('hidden'); $('#s1').classList.remove('hidden'); };
}

function renderNoAccess() {
  $('#header').innerHTML = ''; $('#side').innerHTML = ''; document.body.classList.add('anon');
  root.innerHTML = `<div class="card narrow">
    ${me.expired ? `<h2>Tilgangen din er utløpt</h2><p>Du var logget inn som <b>${esc(me.email)}</b> med midlertidig tilgang, som gikk ut ${esc(new Date(me.expires_at).toLocaleDateString('nb-NO'))}. Be kontoret om å forlenge den.</p>` : `<h2>Du har ikke tilgang ennå</h2>
    <p>Du er logget inn som <b>${esc(me.email)}</b>, men denne adressen er ikke knyttet til et fontenehus.</p>`}
    <p>Be kontoret på huset ditt om å invitere deg, eller logg inn med jobbadressen din.</p>
    <button id="out">Logg ut</button></div>`;
  $('#out').onclick = logout;
}

async function logout() { await api.signOut(); store.del('hb_house'); me = null; house = null; renderLogin(); }

// ---------- meny (sidepanel) ----------
const I = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  note: '<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/>',
  board: '<rect x="3.5" y="4.5" width="17" height="12" rx="1.5"/><path d="M8 20l2-3.5M16 20l-2-3.5M7 8.5h5M7 11.5h8"/>',
  ticket: '<path d="M3.5 7.5a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1V10a2 2 0 0 0 0 4v2.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V14a2 2 0 0 0 0-4z"/><path d="M14.5 6.5v11" stroke-dasharray="1.6 1.8"/>',
  msg: '<path d="M20 3.5c-7.5 0-12.5 4.5-13.5 12 7.5-1 12-6 13.5-12z"/><path d="M4 20l6.5-6.5M10 10.5h4.5M8.5 13.5h3"/>',
  cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M3 4h2l2.4 11h11.2L21 8H6.2"/>',
  inbox: '<path d="M4 13l2.5-8h11L20 13v6H4z"/><path d="M4 13h4.5l1 2h5l1-2H20"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  filter: '<path d="M4 5h16l-6 8v5l-4 2v-7z"/>',
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  doc: '<path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  bars: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  print: '<path d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v7H7z"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.4 0 4 1.5 4.6 4"/>',
  house: '<path d="M4 21V9l8-5 8 5v12"/><path d="M9 21v-6h6v6"/>',
  book2: '<rect x="4" y="3" width="15" height="18" rx="2"/><circle cx="11.5" cy="10" r="2.6"/><path d="M7.5 17c.7-2 2.2-3 4-3s3.3 1 4 3M19 7h2M19 12h2M19 17h2"/>',
  db: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17.5v.01"/>',
  out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1v.1h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3z"/>',
  book: '<path d="M3 5c3-1.5 6-1.5 9 0v15c-3-1.5-6-1.5-9 0zM21 5c-3-1.5-6-1.5-9 0v15c3-1.5 6-1.5 9 0z"/>',
  check: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 12l3 3 5-6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  bolt: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>',
  collapse: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 10l-2 2 2 2"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  meet: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2.5 19c.7-3 2.8-4.5 5.5-4.5s4.8 1.5 5.5 4.5M13 15.2c.9-.5 1.9-.7 3-.7 2.7 0 4.8 1.5 5.5 4.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const icon = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
// KALENDER (tillegg): vises for admin, og for alle når admin har slått den på. Fjernes ved å slette disse linjene merket KALENDER.
const calMenu = () => { const adm = me && (me.superadmin || (me.role === 'admin' && house && me.house_id === house.id)); try { return !!(adm || (MS.settings() && MS.settings().calendar && MS.settings().calendar.on)); } catch { return !!adm; } };
function renderShell() {
  document.body.classList.remove('anon');
  document.body.classList.toggle('simple-ui', !!(me && /^medlem/.test(me.role || '') && !me.superadmin));  // UX 19.12: færre hint for midlertidige medlemmer
  const logo = houseRow && houseRow.logos && houseRow.logos.primar
    ? `<img class="brand-logo" src="${esc(houseRow.logos.primar)}" alt="${esc(house ? house.name : '')}">`
    : `<span class="brand-text"><i></i>${esc(house ? house.name.toUpperCase() : 'KONTOR')}</span>`;
  // DESIGN 2026: nytt skall (header + verktøymeny), se js/shell.js
  shell.render({ me, house, logo, deps: navDeps, icon, go, logout, can: (k) => can(me, k),
    isAdmin: !!(me.superadmin || (me.role === 'admin' && house && me.house_id === house.id)), meetOn, calMenu });
  refreshBadge();
  if (me.superadmin) feedback.mount({ me, house }); else feedback.unmount();
}
function closeMenu() { document.body.classList.remove('menu-open'); }
function markActive() { shell.markActive(); }
// ---------- oversikt (dashbord) ----------
const UKEDAG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
function nextWeekday(wd, hour) {
  const d = new Date(); const add = (wd - d.getDay() + 7) % 7;
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + add, hour);
  if (t < d) t.setDate(t.getDate() + 7);
  return t;
}
const fmtDay = (d) => `${UKEDAG[d.getDay()]} ${d.getDate()}. ${MND[d.getMonth()]}`;

async function renderHome() {
  root.innerHTML = '<div class="loading">Laster …</div>';
  // Rapporten gjelder forrige måned. Når den er helt ferdig, går dashbordet videre til neste (inneværende måned).
  const lastYm = addMonth(thisMonth(), -1);
  // Nøkkeltall følger Utvikling: siste hele måned
  const kym = lastYm;
  const hasText = (b) => (b || []).some((x) => !x.skip && (x.text || '').trim());
  const loadRows = async (ym) => {
    const [secs, cur] = await Promise.all([api.getMonth(house.id, ym).catch(() => ({})), api.getNumbers(house.id, ym).catch(() => null)]);
    const nd = cur && cur.data;
    return [
      { name: 'Statistikk', href: '#/rapport/statistikk', done: !!(nd && nd.done), wip: !!(nd && nd.values && Object.keys(nd.values).length), by: nd && nd.updated_by_name, at: cur && cur.updated_at },
      ...deps.map((d) => { const m = secs[d.id]; return { name: d.name, href: `#/rapport/avd/${d.id}`, done: !!(m && m.done), wip: !!(m && hasText(m.blocks)), by: m && m.updated_by_name, at: m && m.updated_at }; }),
    ];
  };
  const [deps, kcur, kprev] = await Promise.all([
    api.listDepartments(house.id).catch(() => []),
    api.getNumbers(house.id, kym).catch(() => null), api.getNumbers(house.id, addMonth(kym, -1)).catch(() => null),
  ]);
  let ym = lastYm, rowsR = await loadRows(ym), prevDone = '';
  if (rowsR.length && rowsR.every((r) => r.done)) { prevDone = ymLabel(ym); ym = thisMonth(); rowsR = await loadRows(ym); }
  const isAdmin = me.superadmin || (me.role === 'admin' && me.house_id === house.id);
  const doneN = rowsR.filter((r) => r.done).length;
  const pct = rowsR.length ? Math.round((doneN / rowsR.length) * 100) : 0;

  // nøkkeltall
  const pv = kprev && kprev.data ? (kprev.data.final || finalValues(kprev.data, null)) : null;
  const kv = kcur && kcur.data ? (kcur.data.final || finalValues({ ...emptyData(), ...kcur.data }, pv)) : {};
  const F = Object.fromEntries(FIELDS.map((f) => [f.k, f]));
  const kpi = (k, label) => {
    const v = kv[k] ?? null, p = pv ? pv[k] : null, dec = F[k].dec;
    const fmt = (x) => (x == null ? '–' : Number(x).toLocaleString('nb-NO', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
    let diff = '';
    if (v != null && p != null) { const d = Math.round((v - p) * 10 ** dec) / 10 ** dec; diff = `<span class="${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}">${d > 0 ? '▲ +' : d < 0 ? '▼ ' : ''}${fmt(d)}</span>`; }
    return `<div class="kpi"><span class="muted">${label}</span><b>${fmt(v)}</b>${diff}</div>`;
  };
  const husmote = nextWeekday(1, 14), standard = nextWeekday(3, 14);
  const ext = extVersion();

  const head = `
    <div class="dash-head">
      <div><h1>Rapportoversikt</h1>
      <p class="sub">${esc(UKEDAG[new Date().getDay()][0].toUpperCase() + fmtDay(new Date()).slice(1))} · ${esc(house.name)}</p></div>
    </div>`;
  const reportCard = `<section class="card dash-report">
        <div class="row"><h2 style="margin:0">Månedsrapport · ${esc(ymLabel(ym))}</h2><span class="spacer"></span><span class="muted">${doneN} av ${rowsR.length} ferdig</span></div>
        <div class="progress-bar"><i style="width:${pct}%"></i></div>
        <div class="dash-list">${rowsR.map((r) => `<a href="${r.href}" class="dash-row"><span class="dot-st ${r.done ? 'done' : r.wip ? 'wip' : ''}"></span><span class="nm">${esc(r.name)}</span>
          <span class="muted st">${r.done ? 'Ferdig' : r.wip ? 'Påbegynt' : 'Ikke startet'}${r.by ? ' · ' + esc(shortWho(r.by)) : ''}</span><span class="muted">›</span></a>`).join('')}</div>
        <div class="row" style="margin-top:12px"><a class="btn" href="#/rapport/statistikk">${icon('bars')} Hent tall</a><a class="btn primary" href="#/rapport/utskrift">${icon('print')} Lag rapporten</a></div>
      </section>`;
  // Sist oppdatert: bare det som er endret de siste 30 dagene
  const since = Date.now() - 30 * 864e5;
  const ago = (iso) => { const d = Math.floor((Date.now() - new Date(iso)) / 864e5); return d <= 0 ? 'i dag' : d === 1 ? 'i går' : `for ${d} dager siden`; };
  // alle avdelingene vises: sist endret først, så de som ikke er påbegynt
  const recent = [...rowsR.filter((r) => r.at && new Date(r.at) > since).sort((a, b) => b.at.localeCompare(a.at)), ...rowsR.filter((r) => !(r.at && new Date(r.at) > since))];
  // frister: tekster innen den 4. i måneden etter, rapporten ferdigstilt innen den 6.
  const today0 = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  const dTxt = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 4), dRep = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 6);
  const daysTo = (d) => Math.round((d - today0) / 864e5);
  const dstr = (d) => `${d.getDate()}. ${MND_SHORT[d.getMonth()]}`;
  const until = (n, what) => (n > 1 ? `${n} dager til ${what}` : n === 1 ? `${what} i morgen` : `${what} i dag`);
  let dlDays = daysTo(dTxt), dlTxt = '';
  if (doneN < rowsR.length) {
    if (dlDays >= 0) dlTxt = `${until(dlDays, 'tekstfrist')} (${dstr(dTxt)}) · ferdigstilles innen ${dstr(dRep)}`;
    else { dlDays = daysTo(dRep); dlTxt = dlDays >= 0 ? `tekstfristen er passert · ${until(dlDays, 'ferdigstilling')} (${dstr(dRep)})` : `${-dlDays} ${-dlDays === 1 ? 'dag' : 'dager'} over fristen (${dstr(dRep)})`; }
  }
  const recentCard = `<section class="card">
        <div class="row"><h2 style="margin:0">Sist oppdatert</h2><span class="spacer"></span>${isAdmin && doneN < rowsR.length ? `<button type="button" class="link-btn" id="nv-dash" title="Send påminnelse på e-post til dem som ikke er ferdige">${icon('bell')}<span>Send varsel</span></button>` : ''}<span class="muted">siste 30 dager</span></div>
        ${prevDone ? `<p class="dash-prevdone">${icon('check')} Månedsrapport ${esc(prevDone.toLowerCase())} er ferdig</p>` : ''}
        <p class="muted" style="margin:2px 0 6px">Månedsrapport ${esc(ymLabel(ym).toLowerCase())} · ${doneN} av ${rowsR.length} ferdig${dlTxt ? ` · <span class="dl-txt ${dlDays < 0 ? 'late' : dlDays <= 3 ? 'near' : ''}">${dlTxt}</span>` : ''}</p>
        <div class="progress-bar" style="margin-top:4px"><i style="width:${pct}%"></i></div>
        <div class="dash-list">${recent.map((r) => { const fresh = r.at && new Date(r.at) > since; return `<a href="${r.href}" class="dash-row"><span class="dot-st ${r.done ? 'done' : fresh ? 'wip' : ''}"></span><span class="nm">${esc(r.name)}</span>
          <span class="muted st">${fresh ? `Sist endret ${ago(r.at)}${r.by ? '<br>' + esc(shortWho(r.by)) : ''}` : r.done ? 'Ferdig' : r.wip ? 'Påbegynt' : 'Ikke påbegynt'}</span></a>`; }).join('')}</div>
        <div class="row" style="margin-top:10px"><a class="muted" href="#/rapport">Åpne månedsrapporten ›</a></div>
      </section>`;
  const kpiCard = `<section class="card">
        <div class="row"><h2 style="margin:0">Nøkkeltall</h2><span class="spacer"></span>
          <button type="button" class="link-btn" id="kpi-refresh" ${ext ? '' : 'disabled title="Krever Fontenehus-utvidelsen"'}>${icon('refresh')}<span>Oppdater</span></button>
          <a class="muted" href="#/rapport/utvikling">Utvikling ›</a></div>
        <p class="muted" style="margin:2px 0 10px" id="kpi-info">${esc(ymLabel(kym))}, sammenlignet med måneden før${kcur && kcur.updated_at ? ` · oppdatert ${esc(new Date(kcur.updated_at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }))}` : ''}</p>
        <div class="kpis">${kpi('medlemmer', 'Medlemmer')}${kpi('snitt_total', 'Oppmøtesnitt')}${kpi('omvisninger', 'Omvisninger')}${kpi('lunsj', 'Lunsj')}</div>
      </section>`;
  const meetOld = `<section class="card">
        <h2>Møter</h2>
        <div class="meet"><span class="cal"><b>${husmote.getDate()}</b>${MND[husmote.getMonth()].slice(0, 3)}</span><div><b>Husmøte</b><span class="muted">${fmtDay(husmote)} kl. 14:00</span></div></div>
        <div class="meet"><span class="cal"><b>${standard.getDate()}</b>${MND[standard.getMonth()].slice(0, 3)}</span><div><b>Standardmøte</b><span class="muted">${fmtDay(standard)} kl. 14:00</span></div></div>
        <p style="margin:10px 0 0"><a class="btn" href="#/sak/${house.id}">+ Meld inn sak</a></p>
      </section>`;
  const shortcuts = `<section class="card">
        <h2>Snarveier</h2>
        <div class="shortcuts">
          ${meetOn() ? `<button type="button" data-newmeet>${icon('plus')}<span>Nytt møte</span></button>
          <button type="button" data-blanklist>${icon('print')}<span>Skriv ut saksliste ▾</span></button>` : ''}
          <a href="#/innkjop">${icon('cart')}<span>Innkjøp</span></a>
          <a href="#/notater">${icon('note')}<span>Notater</span></a>
          <a href="#/kontakter">${icon('book2')}<span>Kontakter</span></a>
          <a href="#/hjelp">${icon('help')}<span>${ext ? 'Hjelp' : 'Installer utvidelsen'}</span></a>
        </div>
        ${ext ? '' : '<p class="muted" style="margin:10px 0 0">Fontenehus-utvidelsen er ikke installert i denne nettleseren.</p>'}
      </section>`;
  if (meetOn()) {
    const left = await meetings.dashHtml(meetCtx());
    const tasksCard = await meetings.dashTasksHtml(meetCtx(), true);
    root.innerHTML = `${head}<div class="dash2"><div>${left}${recentCard}</div><div>${kpiCard}${tasksCard}${shortcuts}</div></div>`;
  } else {
    const tasksCard = await meetings.dashTasksHtml(meetCtx()).catch(() => '');
    root.innerHTML = `${head}<div class="dash">${reportCard}${kpiCard}${meetOld}${tasksCard}${shortcuts}</div>`;
  }
  if (meetOn()) meetings.bindMeetCards(root, meetCtx());
  tasksMod.bindDash(root, refreshBadge, { me, house });
  const nvb = $('#nv-dash'); if (nvb) nvb.onclick = () => notices.sendDialog(house.id, 'report', ym);
  // lenker fra dashbordet åpner samme måned som dashbordet viser
  $$('.dash-row[href^="#/rapport"], .card a[href="#/rapport"], .card a[href="#/rapport/utskrift"]').forEach((a) => a.addEventListener('click', () => store.set('hb_ym', ym)));
  const rb = $('#kpi-refresh');
  if (rb) rb.onclick = () => refreshKpis(kym, kcur, rb);
}
/** E-post blir «hakon@font…» så den ikke tar så mye plass */
const shortWho = (s) => people.name(s);
const MND_SHORT = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
/** Oppdater nøkkeltallene for siste hele måned fra WinOrg (via utvidelsen) */
async function refreshKpis(kym, kcur, btn) {
  if (isBusy()) return toast('En henting pågår allerede');
  if (kcur && kcur.data && kcur.data.done && !confirm(`Statistikken for ${ymLabel(kym).toLowerCase()} er merket ferdig. Hente tallene på nytt og erstatte dem?`)) return;
  const info = $('#kpi-info'); const lab = btn.querySelector('span');
  btn.disabled = true; btn.classList.add('busy');
  try {
    const hs = await api.listHouses().catch(() => []);
    const h = (hs || []).find((x) => x.id === house.id);
    const r = await fetchFromWinorg({ ym: kym, aktorId: h && h.winorg_aktor_id, skipDemografi: true }, (t) => { if (info) info.textContent = '⏳ ' + t; });
    const [now, before] = await Promise.all([api.getNumbers(house.id, kym), api.getNumbers(house.id, addMonth(kym, -1))]);
    const d = { ...emptyData(), ...(now ? now.data : {}) };
    d.values = { ...(d.values || {}) };
    Object.entries(r.values || {}).forEach(([k, v]) => { if (v != null) d.values[k] = v; });
    if (r.chart && r.chart.length) d.chart = r.chart;
    if (r.heat) d.heat = r.heat;
    if (r.hoyest) d.hoyest = r.hoyest;
    if (r.lavest) d.lavest = r.lavest;
    d.fetched = { at: r.fetchedAt || new Date().toISOString(), warnings: r.warnings || [] };
    const pv = before && before.data ? (before.data.final || finalValues(before.data, null)) : null;
    d.final = finalValues(d, pv);
    d.updated_by_name = me.display_name || me.email;
    await api.saveNumbers(house.id, kym, d);
    toast('Nøkkeltallene er oppdatert');
    renderHome();
  } catch (e) {
    console.error(e); if (info) info.textContent = '⚠ ' + e.message;
    btn.disabled = false; btn.classList.remove('busy'); if (lab) lab.textContent = 'Prøv igjen';
  }
}

// ---------- invitasjonstekst ----------
function inviteText(email, houseName) {
  return `Hei!\n\nDu er invitert til Kontor for ${houseName}.\n\n1. Gå til ${APP_URL}\n2. Skriv inn ${email} og trykk «Send meg en kode»\n3. Skriv inn koden du får på e-post\n\nVelkommen!`;
}
function inviteButtons(email, houseName) {
  const subject = encodeURIComponent('Invitasjon til Kontor');
  const body = encodeURIComponent(inviteText(email, houseName));
  return `<a class="btn" href="mailto:${esc(email)}?subject=${subject}&body=${body}">Åpne e-post</a>
          <button data-copyinv="${esc(email)}">Kopier tekst</button>`;
}
function bindInviteCopy(houseName) {
  $$('[data-copyinv]').forEach((b) => b.onclick = () => copyText(inviteText(b.dataset.copyinv, houseName), 'Invitasjon kopiert'));
}

// ---------- husadmin ----------
async function renderAdmin() {
  const isAdmin = me.superadmin || (me.role === 'admin' && me.house_id === house.id);
  if (!isAdmin) return go('#/');
  root.innerHTML = '<div class="loading">Laster…</div>';
  const [md, invites, houses, deps, log, mst] = await Promise.all([api.listMembersWithDepts(house.id), api.listInvites(house.id), api.listHouses(),
    api.listDepartments(house.id).catch(() => []), api.noticeLog(house.id).catch(() => null), api.msSettings(house.id).catch(() => null)]);
  const members = md.members;
  const nst = (mst && mst.notices) || {};
  const lastOf = (k) => (log || []).find((l) => l.kind === k);
  const h = houses.find((x) => x.id === house.id) || {};
  root.innerHTML = `
    <a class="back" href="#/">‹ Hjem</a>
    <h1>Folk og tilgang</h1>
    <p class="sub">${esc(house.name)}</p>
    <div class="card">
      <h2>Husprofil</h2>
      <p class="muted">Logoene brukes i Kontor, i månedsrapporten og på sakslister. SVG gir skarpest resultat, PNG går også.</p>
      <div class="logos">${LOGO_SLOTS.map(([k, label, hint]) => {
        const url = h.logos && h.logos[k];
        return `<div class="logo-slot ${k.endsWith('hvit') ? 'dark' : ''}">
          <div class="logo-prev">${url ? `<img src="${esc(url)}" alt="">` : '<span class="muted">Ingen logo</span>'}</div>
          <b>${label}</b><span class="muted">${hint}</span>
          <label class="btn small">${url ? 'Bytt' : 'Last opp'}<input type="file" accept=".svg,.png,image/svg+xml,image/png" data-slot="${k}" hidden></label>
        </div>`;
      }).join('')}</div>
      <label style="margin-top:12px">«Presentert av» i rapporten <input type="text" id="presented-by" value="${esc(h.report_presented_by || '')}" placeholder="Presentert av Nørds-gruppa"></label>
    </div>
    <div class="card">
      <h2>Inviter</h2>
      <p class="muted">${h.domains && h.domains.length ? `Alle med e-post på <b>${h.domains.map(esc).join(', ')}</b> kommer inn automatisk. Andre (f.eks. Gmail) må inviteres.` : 'Huset har ikke eget domene – alle må inviteres.'}</p>
      <div class="inv-row">
        <input type="email" id="inv-email" placeholder="E-post (f.eks. navn@gmail.com)">
        <input type="text" id="inv-name" placeholder="Fullt navn">
        <select id="inv-dept" title="Hovedgruppe – brukes til påminnelser på e-post"><option value="">Hovedgruppe …</option>${deps.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select>
        <select id="inv-role" title="Admin kan invitere og endre innstillinger. Medlem har midlertidig tilgang uten sletting og uten private opplysninger.">
          <option value="member">Bruker</option><option value="admin">Admin</option><option value="medlem">Medlem (midlertidig)</option></select>
        <label class="inv-exp" hidden>Til og med<input type="date" id="inv-exp"></label>
        <button class="primary" id="inv-send">Inviter</button>
      </div>
      <div id="inv-new"></div>
    </div>
    ${invites.length ? `<div class="card"><h2>Venter på innlogging</h2>
      ${invites.map((i) => `<div class="row line"><span style="flex:1">${i.display_name ? `<b>${esc(i.display_name)}</b> · ` : ''}${esc(i.email)} <span class="chip">${i.role === 'admin' ? 'Admin' : i.role === 'medlem' ? `Medlem til ${i.expires_at ? esc(new Date(i.expires_at).toLocaleDateString('nb-NO')) : '?'}` : 'Bruker'}</span>${i.department_id && deps.find((d) => d.id === i.department_id) ? ` <span class="chip">${esc(deps.find((d) => d.id === i.department_id).name)}</span>` : ''}</span>
        ${inviteButtons(i.email, house.name)}<button class="icon" data-delinv="${i.id}" title="Trekk tilbake">✕</button></div>`).join('')}</div>` : ''}
    <div class="card"><h2>Brukere (${members.length})</h2>
      ${members.map((m) => `<div class="row line">
        <span class="mem-who"><input type="text" class="mem-name" data-mname="${m.user_id}" value="${esc(m.display_name || '')}" placeholder="Skriv navn …" title="Navnet vises i Kontor og i e-poster"><span class="muted">${esc(m.email)}</span></span>
        ${md.hasDepts && deps.length ? `<select class="mem-dept" data-mdept="${m.user_id}" title="Hovedgruppe – brukes til påminnelser på e-post"><option value="">Hovedgruppe …</option>${deps.map((d) => `<option value="${d.id}" ${(m.department_ids || [])[0] === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>` : ''}
        <select data-role="${m.user_id}" ${m.email === me.email ? 'disabled' : ''}>
          <option value="member" ${m.role === 'member' ? 'selected' : ''}>Bruker</option>
          <option value="admin" ${m.role === 'admin' ? 'selected' : ''}>Admin</option>
          <option value="medlem" ${m.role === 'medlem' ? 'selected' : ''}>Medlem (midlertidig)</option></select>
        ${m.role === 'medlem' ? `<label class="mem-exp" title="Tilgangen slutter etter denne dagen">til <input type="date" data-mexp="${m.user_id}" value="${m.expires_at ? esc(m.expires_at.slice(0, 10)) : ''}"></label>` : ''}
        <button type="button" class="btn small" data-acc="${esc(m.email)}" title="Hva brukeren har lov til">Tilganger</button>
        ${m.email === me.email ? '<span class="icon muted">deg</span>' : `<button class="icon" data-rm="${m.user_id}" title="Fjern tilgang">✕</button>`}
      </div>`).join('')}
      ${md.hasDepts ? '<p class="muted" style="margin:10px 0 0">Hovedgruppen bestemmer hvem som får påminnelse om månedsrapporten for avdelingen.</p>' : ''}</div>
    <div class="card nv-card"><h2>Varsler på e-post</h2>
      ${log === null || !md.hasDepts ? '<p class="warn-local">Varsler er ikke satt opp ennå. Følg stegene i <code>supabase/functions/varsler/OPPSETT.md</code>.</p>' : ''}
      <div class="nv-opt"><label class="check"><input type="checkbox" id="nv-report" ${nst.reportAuto ? 'checked' : ''}> <span><b>Månedsrapporten</b> – siste torsdag i måneden kl. 09</span></label>
        <span class="muted">Går til dem som hører til avdelinger som ikke er ferdige (og admin, hvis statistikken mangler).${lastOf('report') ? ' Sist: ' + esc(notices.fmtLog(lastOf('report'))) : ''}</span>
        <button type="button" class="btn small" data-nvsend="report">Send nå …</button></div>
      <div class="nv-opt"><label class="check"><input type="checkbox" id="nv-tasks" ${nst.tasksAuto ? 'checked' : ''}> <span><b>Oppgaver</b> – mandager kl. 07:30</span></label>
        <span class="muted">«Husk disse oppgavene du står på»: frist gått ut, eller innen 14 dager. Oppgaver må være tildelt et navn som finnes her, eller en avdeling.${lastOf('tasks') ? ' Sist: ' + esc(notices.fmtLog(lastOf('tasks'))) : ''}</span>
        <button type="button" class="btn small" data-nvsend="tasks">Send nå …</button></div>
    </div>`;
  bindInviteCopy(house.name);
  $$('[data-mdept]').forEach((sel) => sel.onchange = () => safe(async () => {
    await api.setMemberDepts(house.id, sel.dataset.mdept, sel.value ? [sel.value] : []); toast('Hovedgruppe lagret');
  }));
  $$('[data-mname]').forEach((inp) => inp.onchange = () => safe(async () => {
    await api.setMemberName(house.id, inp.dataset.mname, inp.value); people.forget(); toast('Navnet er lagret');
    if ((members.find((x) => x.user_id === inp.dataset.mname) || {}).email === me.email) me.display_name = inp.value.trim() || null;
  }));
  const saveNst = (k, v) => safe(async () => {
    const cur = (await api.msSettings(house.id).catch(() => null)) || {};
    await api.msSaveSettings(house.id, { ...cur, notices: { ...(cur.notices || {}), [k]: v } });
    toast(v ? 'Automatisk varsel er slått på' : 'Automatisk varsel er slått av');
  });
  $('#nv-report').onchange = (e) => saveNst('reportAuto', e.target.checked);
  $('#nv-tasks').onchange = (e) => saveNst('tasksAuto', e.target.checked);
  $$('[data-nvsend]').forEach((b) => b.onclick = () => notices.sendDialog(house.id, b.dataset.nvsend, store.get('hb_ym') || addMonth(thisMonth(), -1)));
  $$('input[data-slot]').forEach((inp) => inp.onchange = () => safe(async () => {
    const f = inp.files[0]; if (!f) return;
    if (f.size > 2 * 1024 * 1024) return toast('Filen er for stor (maks 2 MB)');
    toast('Laster opp …');
    const url = await api.uploadLogo(house.id, inp.dataset.slot, f);
    const logos = { ...(h.logos || {}), [inp.dataset.slot]: url };
    await api.setHouseProfile(house.id, logos, h.report_presented_by || '');
    await loadHouseRow(); renderShell(); renderAdmin(); toast('Logoen er lagret ✓');
  }, 'Kunne ikke laste opp'));
  $('#presented-by').onchange = (e) => safe(async () => {
    await api.setHouseProfile(house.id, null, e.target.value); h.report_presented_by = e.target.value; toast('Lagret ✓');
  });
  $('#inv-send').onclick = () => safe(async () => {
    const email = $('#inv-email').value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Skriv inn en gyldig e-post');
    const role = $('#inv-role').value;
    const exp = role === 'medlem' ? ($('#inv-exp').value ? new Date($('#inv-exp').value + 'T23:59:59').toISOString() : null) : null;
    if (role === 'medlem' && !exp) return toast('Velg hvor lenge den midlertidige tilgangen skal vare');
    const withName = await api.invite(house.id, email, role, $('#inv-name').value.trim(), $('#inv-dept').value, exp);
    if (!withName && ($('#inv-name').value.trim() || $('#inv-dept').value)) toast('Invitert – men navn og hovedgruppe ble ikke lagret før 008_invitasjon_navn.sql er kjørt i Supabase');
    await renderAdmin();
    $('#inv-new').innerHTML = `<p class="ok">✓ ${esc(email)} er invitert. Send beskjed:</p><div class="row">${inviteButtons(email, house.name)}</div>`;
    bindInviteCopy(house.name);
  });
  $$('[data-delinv]').forEach((b) => b.onclick = () => safe(async () => { await api.deleteInvite(b.dataset.delinv); renderAdmin(); }));
  $$('[data-acc]').forEach((b) => b.onclick = () => import('./persons.js').then((p) => p.openAccess({ me, house }, b.dataset.acc)));  // tilganger (017)
  $$('[data-role]').forEach((s) => s.onchange = () => safe(async () => {
    if (s.value === 'medlem') { const d = new Date(Date.now() + 30 * 864e5); d.setHours(23, 59, 59); await api.setExpiry(house.id, s.dataset.role, d.toISOString()); }
    else await api.setExpiry(house.id, s.dataset.role, null).catch(() => null);
    await api.setRole(house.id, s.dataset.role, s.value); toast(s.value === 'medlem' ? 'Endret til midlertidig medlem i 30 dager' : 'Rolle endret'); renderAdmin();
  }));
  $$('[data-mexp]').forEach((inp) => inp.onchange = () => safe(async () => { await api.setExpiry(house.id, inp.dataset.mexp, inp.value ? new Date(inp.value + 'T23:59:59').toISOString() : null); toast('Sluttdato lagret'); }));
  const ir = $('#inv-role'); if (ir) ir.onchange = () => { const on = ir.value === 'medlem'; $('.inv-exp').hidden = !on; if (on && !$('#inv-exp').value) $('#inv-exp').value = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10); };
  $$('[data-rm]').forEach((b) => b.onclick = () => safe(async () => {
    if (!confirm('Fjerne tilgangen til denne personen?')) return;
    await api.removeMember(house.id, b.dataset.rm); renderAdmin();
  }));
}


// ---------- hjelp ----------
function renderHelp() {
  const ver = document.documentElement.dataset.hbExt;
  // UX 19.12: «Kom i gang» først (det de fleste trenger), utvidelsen for WinOrg nederst og bare for ansatte
  const staff = me && (me.superadmin || !/^medlem/.test(me.role || ''));
  const H = [
    ['Se hva som skjer i dag', 'Trykk <b>Tavla</b> i menyen. Der står påminnelser, møter, omvisninger, bursdager og beskjedene til avdelingene for i dag.', '#/tavla', 'Åpne tavla'],
    ['Legge igjen en beskjed', 'Trykk <b>Beskjeder</b> og så <b>+ Legg igjen en beskjed</b>. Velg hvem den er til, skriv, og trykk <b>Legg igjen</b>.', '#/beskjeder', 'Til beskjeder'],
    ['Sette noe på tavla', 'Trykk <b>+</b> i en boks på tavla, eller <b>+ Sett på tavla</b> øverst. Skriv en tittel og trykk <b>Sett på tavla</b>.', '#/tavla', 'Til tavla'],
    ['Melde inn en sak til husmøtet', 'Trykk <b>Møter</b> og så <b>Meld inn sak</b>. Velg møtet og skriv hva saken gjelder. Navnet ditt er valgfritt.', `#/sak/${house ? house.id : ''}`, 'Meld inn en sak'],
    ['Lage en handleliste', 'Trykk <b>Innkjøp</b> og så <b>+ Ny handleliste</b>. Gi lista et navn, og skriv varene i tabellen. Den lagres av seg selv.', '#/innkjop', 'Til innkjøp'],
    ...(staff ? [
      ['Se og lage oppgaver', 'Trykk <b>Oppgaver</b>. «Mine» viser det du skal gjøre. <b>+ Ny oppgave</b>: skriv hva som skal gjøres, velg frist og hvem som skal gjøre det.', '#/oppgaver', 'Til oppgaver'],
      ['Legge inn en avtale', 'Trykk <b>Kalender</b> og så <b>+ Ny avtale</b>. Velg type, skriv tittel, dato og tid.', '#/kalender', 'Til kalenderen'],
      ['Skrive avdelingens tekst i månedsrapporten', 'Trykk <b>Månedsrapport</b> og velg avdelingen din. Teksten lagres mens du skriver. Fristen er den 4. i måneden.', '#/rapport', 'Til rapporten'],
      ['Finne eller legge inn en kontakt', 'Trykk <b>Kontakter</b>. Søk etter navn, eller trykk <b>+ Ny kontakt</b>.', '#/kontakter', 'Til kontakter'],
      ['Få varsel på telefonen', 'Trykk på initialene dine oppe til høyre og velg <b>Varsler på denne enheten</b>. På iPhone må Kontor først legges på Hjem-skjermen.', null, null],
    ] : []),
  ];
  root.innerHTML = `
    <h1>Hjelp</h1>
    <p class="sub">Slik gjør du det vanligste i Kontor. Står du fast, spør gjerne en ansatt – det er helt vanlig.</p>
    <div class="help-grid">${H.map(([t, d, href, l]) => `<div class="card help-c"><h2>${esc(t)}</h2><p>${d}</p>${href ? `<a class="btn" href="${href}">${esc(l)} ›</a>` : ''}</div>`).join('')}</div>
    <p class="muted help-tip">Tips: Øverst på hver side står <b>${window.innerWidth <= 900 ? 'Mer' : 'Snarveier'}</b> med det du kan gjøre der.</p>
    ${staff ? `<details class="card help help-ext"><summary><b>For ansatte på PC: Fontenehus-utvidelsen (statistikk fra WinOrg)</b></summary>
      <h2>Fontenehus-utvidelsen</h2>
      <p>Utvidelsen henter tall fra WinOrg til <b>Statistikk</b> i månedsrapporten: medlemmer, oppmøte, besøk, omvisninger, lunsj, graf, aktivitet gjennom dagen og demografi. Mangler tallene for forrige måned, hentes de samtidig.
      Navn på medlemmer forlater aldri WinOrg – bare summer sendes til Kontor.</p>
      <p>${ver ? `<span class="chip done">✓ Installert (versjon ${esc(ver)})</span>` : '<span class="chip wip">Ikke installert i denne nettleseren</span>'}</p>
      <h3>Installere (én gang per PC, Chrome eller Edge)</h3>
      <ol>
        <li><a class="btn primary" href="download/fontenehus-utvidelse.zip" download>Last ned utvidelsen</a></li>
        <li>Pakk ut zip-filen til en mappe du lar ligge, f.eks. <b>Dokumenter\\Fontenehus-utvidelse</b> (høyreklikk → «Pakk ut alle»). Har dere en felles OneDrive-mappe, kan den ligge der.</li>
        <li>Skriv <code>chrome://extensions</code> i adressefeltet (Edge: <code>edge://extensions</code>).</li>
        <li>Slå på <b>Utviklermodus</b> (oppe til høyre, i Edge nede til venstre).</li>
        <li>Trykk <b>Last inn upakket</b> og velg mappen du pakket ut.</li>
        <li>Last denne siden på nytt. Her skal det nå stå «Installert».</li>
      </ol>
      <h3>Oppdatere</h3>
      <p>Last ned på nytt, pakk ut oppå den gamle mappen, og trykk ↻ på utvidelsen i <code>chrome://extensions</code>.</p>
      <h3>Bruke</h3>
      <ol>
        <li>Gå til <b>Månedsrapport → Statistikk</b> og trykk <b>Hent fra WinOrg</b>.</li>
        <li>Er du ikke logget inn i WinOrg, åpnes en fane der du logger inn. Hentingen fortsetter av seg selv.</li>
        <li>Etter et halvt til to minutter er tallene fylt inn. Sjekk dem, fyll inn det som ikke finnes i WinOrg (rehabilitering, sykefravær), og huk av «Ferdig».</li>
      </ol>
      <h3>Innsjekkliste</h3>
      <p>Utvidelsen lager også innsjekklisten: Åpne <b>Medlemmer</b> i WinOrg og trykk den oransje knappen <b>«Skriv ut innsjekkliste»</b> nede til høyre. Listen følger filteret du har satt i WinOrg.</p>
      <p class="muted">Hadde du den gamle «Winorg Innsjekkliste»-utvidelsen? Fjern den i <code>chrome://extensions</code>, ellers får du to knapper.</p>
      <h3>Hvis noe går galt</h3>
      <ul>
        <li><b>«Merknader fra hentingen»</b> forteller hva som ikke ble hentet. Resten er fylt inn – manglende tall kan skrives inn for hånd.</li>
        <li>Sjekk at du ikke har et aktivt søkefilter («Mine søkefiltre») på oppmøtelistene i WinOrg, og at listene er sortert med nyeste dato øverst.</li>
        <li>Er WinOrg tregt, vent til siden svarer før du prøver igjen. Utvidelsen venter opptil ett minutt per liste.</li>
        <li>Fortsatt trøbbel? Ta et skjermbilde av merknadene og send til den som drifter Kontor.</li>
      </ul>
    </details>` : ''}`;
}

// ---------- superadmin ----------
async function renderSuper() {
  root.innerHTML = '<div class="loading">Laster…</div>';
  const houses = await api.listHouses();
  root.innerHTML = `
    ${house ? '<a class="back" href="#/">‹ Hjem</a>' : ''}
    <h1>Alle hus</h1>
    <p class="sub">Som superadmin kan du opprette hus og jobbe i alle.</p>
    <div class="card">
      <h2>Opprett nytt hus</h2>
      <label>Navn<input type="text" id="h-name" placeholder="Fontenehuset Fredrikstad"></label>
      <label>E-postdomene <span class="muted">(valgfritt – alle med dette domenet kommer inn automatisk)</span><input type="text" id="h-dom" placeholder="fontenehusetfredrikstad.no"></label>
      <label>Kontorpersonens e-post <span class="muted">(blir admin for huset)</span><input type="email" id="h-admin" placeholder="kontor@…"></label>
      <div class="row" style="margin:8px 0 12px">
        <label class="filepick">Hovedlogo (liggende) <input type="file" id="h-logo-primar" accept=".svg,.png,image/svg+xml,image/png"></label>
        <label class="filepick">Rapportlogo (to linjer) <input type="file" id="h-logo-tertiar" accept=".svg,.png,image/svg+xml,image/png"></label>
        <label class="filepick">Ikon <input type="file" id="h-logo-ikon" accept=".svg,.png,image/svg+xml,image/png"></label>
      </div>
      <p class="muted" style="margin-top:-4px">Logoer er valgfrie og kan legges til eller byttes senere under «Folk og tilgang».</p>
      <button class="primary" id="h-create">Opprett hus</button>
      <div id="h-new"></div>
    </div>
    <div class="card"><h2>Hus (${houses.length})</h2>
      ${houses.map((h) => `<div class="row line">
        <span style="flex:1"><b>${esc(h.name)}</b><br><span class="muted">${h.domains.length ? h.domains.map(esc).join(', ') : 'ingen domene'}</span></span>
        ${house && house.id === h.id ? '<span class="chip done">Du jobber her</span>' : `<button data-use="${h.id}">Jobb i dette huset</button>`}
      </div>`).join('') || '<p class="muted">Ingen hus ennå.</p>'}</div>`;
  $('#h-create').onclick = () => safe(async () => {
    const name = $('#h-name').value.trim();
    const domains = $('#h-dom').value.split(/[,\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    const admin = $('#h-admin').value.trim().toLowerCase();
    if (name.length < 2) return toast('Skriv inn navnet på huset');
    if (admin && !/^\S+@\S+\.\S+$/.test(admin)) return toast('Skriv hele e-postadressen til kontorpersonen, f.eks. navn@huset.no');
    const newId = await api.createHouse(name, domains, admin || null);
    const logos = {};
    for (const k of ['primar', 'tertiar', 'ikon']) {
      const f = $('#h-logo-' + k).files[0];
      if (f) logos[k] = await api.uploadLogo(newId, k, f);
    }
    if (Object.keys(logos).length) await api.setHouseProfile(newId, logos, '');
    await renderSuper();
    if (admin) { $('#h-new').innerHTML = `<p class="ok">✓ ${esc(name)} er opprettet, og ${esc(admin)} er invitert som admin. Send beskjed:</p><div class="row">${inviteButtons(admin, name)}</div>`; bindInviteCopy(name); }
    else toast('Huset er opprettet');
  }, 'Kunne ikke opprette hus');
  $$('[data-use]').forEach((b) => b.onclick = () => {
    const h = houses.find((x) => x.id === b.dataset.use);
    house = { id: h.id, name: h.name }; store.set('hb_house', h.id);
    loadHouseRow().then(() => { renderShell(); go('#/'); }); toast('Du jobber nå i ' + h.name);
  });
}

api.onAuth((s) => { if (!s && me) renderLogin(); });
boot();
