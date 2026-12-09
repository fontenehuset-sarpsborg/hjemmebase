// Kontor – innlogging, navigasjon, hjem, husadmin og superadmin.
import * as api from './api.js';
import * as report from './report.js';
import { $, $$, esc, store, toast, copyText, safe } from './ui.js';
import { APP_URL } from './config.js';

const root = $('#main');
let me = null;     // svar fra claim_access + e-post
let house = null;  // { id, name } – huset man jobber i nå
let houseRow = null; // full rad (logoer m.m.)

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

// ---------- oppstart ----------
async function boot() {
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
  renderHeader();
  route();
}

window.addEventListener('hashchange', () => { if (me) route(); });

async function route() {
  await report.flushSave();
  const [, page, sub, param] = (location.hash || '#/').split('/');
  window.scrollTo(0, 0);
  if (!house && page !== 'super') return go('#/super');
  if (page === 'rapport') return safe(() => report.show({ me, house, root, go }, sub, param));
  if (page === 'admin') return renderAdmin();
  if (page === 'hjelp') return renderHelp();
  if (page === 'super' && me.superadmin) return renderSuper();
  renderHome();
}

// ---------- innlogging ----------
function renderLogin() {
  me = null; $('#header').innerHTML = '';
  const saved = store.get('hb_email') || '';
  root.innerHTML = `
    <div class="login">
      <div class="brand big"><i></i>FONTENEHUS<span>KONTOR</span></div>
      <div class="card">
        <div id="s1">
          <label for="email"><b>Din e-postadresse</b></label>
          <input type="email" id="email" autocomplete="email" placeholder="navn@fontenehuset….no" value="${esc(saved)}">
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
    catch (e) { err(e.message); }
    const v = $('#verify'); if (v) v.disabled = false;
  };
  $('#other').onclick = (e) => { e.preventDefault(); $('#s2').classList.add('hidden'); $('#s1').classList.remove('hidden'); };
}

function renderNoAccess() {
  $('#header').innerHTML = '';
  root.innerHTML = `<div class="card narrow">
    <h2>Du har ikke tilgang ennå</h2>
    <p>Du er logget inn som <b>${esc(me.email)}</b>, men denne adressen er ikke knyttet til et fontenehus.</p>
    <p>Be kontoret på huset ditt om å invitere deg, eller logg inn med jobbadressen din.</p>
    <button id="out">Logg ut</button></div>`;
  $('#out').onclick = logout;
}

async function logout() { await api.signOut(); store.del('hb_house'); me = null; house = null; renderLogin(); }

// ---------- topplinje ----------
function renderHeader() {
  $('#header').innerHTML = `
    ${houseRow && houseRow.logos && houseRow.logos.primar
      ? `<a class="brand" href="#/"><img class="brand-logo" src="${esc(houseRow.logos.primar)}" alt="${esc(house.name)}"><span>Kontor</span></a>`
      : `<a class="brand" href="#/"><i></i>${esc(house ? house.name.toUpperCase() : 'KONTOR')}<span>Kontor</span></a>`}
    <span class="spacer"></span>
    <span class="who muted">${esc(me.display_name || me.email)}</span>
    <button class="icon" id="logout" title="Logg ut">Logg ut</button>`;
  $('#logout').onclick = logout;
}

// ---------- hjem ----------
function renderHome() {
  const isAdmin = me.superadmin || (me.role === 'admin' && me.house_id === house.id);
  root.innerHTML = `
    <h1>Hei${me.display_name ? ', ' + esc(me.display_name.split(' ')[0]) : ''}!</h1>
    <p class="sub">${esc(house.name)}</p>
    ${me.display_name ? '' : `<div class="card row namecard"><span>Hva heter du? Navnet vises når du har skrevet noe.</span>
      <input type="text" id="myname" placeholder="Fornavn Etternavn" style="flex:1;min-width:160px"><button class="primary" id="savename">Lagre</button></div>`}
    <div class="tiles">
      <a class="tile" href="#/rapport"><span class="ti">📝</span><b>Månedsrapport</b><span class="muted">Skriv for avdelingen din og hent tekst til Canva</span></a>
      <a class="tile" href="#/rapport/utvikling"><span class="ti">📈</span><b>Utvikling</b><span class="muted">Tall og aktivitet over hele året</span></a>
      <div class="tile soon"><span class="ti">🗓️</span><b>Møter</b><span class="muted">Kommer</span></div>
      <div class="tile soon"><span class="ti">✅</span><b>Innsjekk</b><span class="muted">Kommer</span></div>
      <a class="tile" href="#/hjelp"><span class="ti">💡</span><b>Hjelp</b><span class="muted">Installer utvidelsen og kom i gang</span></a>
      ${isAdmin ? `<a class="tile" href="#/admin"><span class="ti">👥</span><b>Folk og tilgang</b><span class="muted">Inviter og administrer</span></a>` : ''}
      ${me.superadmin ? `<a class="tile" href="#/super"><span class="ti">🏠</span><b>Alle hus</b><span class="muted">Superadmin</span></a>` : ''}
    </div>`;
  const btn = $('#savename');
  if (btn) btn.onclick = () => safe(async () => {
    const n = $('#myname').value.trim(); if (!n) return;
    await api.setMyName(n); me.display_name = n; renderHeader(); renderHome(); toast('Takk!');
  });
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
  const [members, invites, houses] = await Promise.all([api.listMembers(house.id), api.listInvites(house.id), api.listHouses()]);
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
      <div class="row">
        <input type="email" id="inv-email" placeholder="navn@eksempel.no" style="flex:1;min-width:200px">
        <select id="inv-role"><option value="member">Bruker</option><option value="admin">Admin</option></select>
        <button class="primary" id="inv-send">Inviter</button>
      </div>
      <div id="inv-new"></div>
    </div>
    ${invites.length ? `<div class="card"><h2>Venter på innlogging</h2>
      ${invites.map((i) => `<div class="row line"><span style="flex:1">${esc(i.email)} <span class="chip">${i.role === 'admin' ? 'Admin' : 'Bruker'}</span></span>
        ${inviteButtons(i.email, house.name)}<button class="icon" data-delinv="${i.id}" title="Trekk tilbake">✕</button></div>`).join('')}</div>` : ''}
    <div class="card"><h2>Brukere (${members.length})</h2>
      ${members.map((m) => `<div class="row line">
        <span style="flex:1"><b>${esc(m.display_name || '–')}</b><br><span class="muted">${esc(m.email)}</span></span>
        <select data-role="${m.user_id}" ${m.email === me.email ? 'disabled' : ''}>
          <option value="member" ${m.role === 'member' ? 'selected' : ''}>Bruker</option>
          <option value="admin" ${m.role === 'admin' ? 'selected' : ''}>Admin</option></select>
        ${m.email === me.email ? '<span class="icon muted">deg</span>' : `<button class="icon" data-rm="${m.user_id}" title="Fjern tilgang">✕</button>`}
      </div>`).join('')}</div>`;
  bindInviteCopy(house.name);
  $$('input[data-slot]').forEach((inp) => inp.onchange = () => safe(async () => {
    const f = inp.files[0]; if (!f) return;
    if (f.size > 2 * 1024 * 1024) return toast('Filen er for stor (maks 2 MB)');
    toast('Laster opp …');
    const url = await api.uploadLogo(house.id, inp.dataset.slot, f);
    const logos = { ...(h.logos || {}), [inp.dataset.slot]: url };
    await api.setHouseProfile(house.id, logos, h.report_presented_by || '');
    await loadHouseRow(); renderHeader(); renderAdmin(); toast('Logoen er lagret ✓');
  }, 'Kunne ikke laste opp'));
  $('#presented-by').onchange = (e) => safe(async () => {
    await api.setHouseProfile(house.id, null, e.target.value); h.report_presented_by = e.target.value; toast('Lagret ✓');
  });
  $('#inv-send').onclick = () => safe(async () => {
    const email = $('#inv-email').value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Skriv inn en gyldig e-post');
    await api.invite(house.id, email, $('#inv-role').value);
    await renderAdmin();
    $('#inv-new').innerHTML = `<p class="ok">✓ ${esc(email)} er invitert. Send beskjed:</p><div class="row">${inviteButtons(email, house.name)}</div>`;
    bindInviteCopy(house.name);
  });
  $$('[data-delinv]').forEach((b) => b.onclick = () => safe(async () => { await api.deleteInvite(b.dataset.delinv); renderAdmin(); }));
  $$('[data-role]').forEach((s) => s.onchange = () => safe(async () => { await api.setRole(house.id, s.dataset.role, s.value); toast('Rolle endret'); }));
  $$('[data-rm]').forEach((b) => b.onclick = () => safe(async () => {
    if (!confirm('Fjerne tilgangen til denne personen?')) return;
    await api.removeMember(house.id, b.dataset.rm); renderAdmin();
  }));
}


// ---------- hjelp ----------
function renderHelp() {
  const ver = document.documentElement.dataset.hbExt;
  root.innerHTML = `
    <a class="back" href="#/">‹ Hjem</a>
    <h1>Hjelp</h1>
    <div class="card help">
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
    </div>`;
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
    loadHouseRow().then(() => { renderHeader(); go('#/'); }); toast('Du jobber nå i ' + h.name);
  });
}

api.onAuth((s) => { if (!s && me) renderLogin(); });
boot();
