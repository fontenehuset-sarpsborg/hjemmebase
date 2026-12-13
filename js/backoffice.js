// BACKOFFICE – FORHÅNDSVISNING (#/backoffice)
// Viser hvordan resepsjonen kan jobbe: sentralbord (med den ekte kalenderen), oppmøteregistrering som skrives
// av fra papir med bare tastaturet, reachout, fellespostkasse, egne daglige oppgaver og beskjeder,
// pluss «Registrer nytt medlem». INGENTING her er koblet til noe:
//   - medlemmer, e-poster og notater er oppdiktet (navnene under er laget, og alle adresser slutter på eksempel.no)
//   - reachout, oppgaver, beskjeder og e-post lagres bare i denne nettleseren (localStorage); oppmøteregistreringer
//     og skjemaet for nytt medlem lagres ingen steder (bare i minnet til siden lastes på nytt)
//   - det eneste ekte er kalenderen og listen over ansatte og roller (husets innstillinger, backofficeStaff)
// Tillegget kan fjernes ved å slette denne filen, css/backoffice.css og linjene merket BACKOFFICE i app.js og shell.js.
import * as S from './meetstore.js';
import * as people from './people.js';
import { $, $$, esc, toast, uid } from './ui.js';
import { popup } from './modal.js';
import * as api from './api.js';

let ctx, tab = 'sentralbord';
const LS = () => `hb_backoffice_${ctx.house.id}`;
const load = () => { try { return JSON.parse(localStorage.getItem(LS()) || '{}'); } catch { return {}; } };
const save = (st) => { try { localStorage.setItem(LS(), JSON.stringify(st)); } catch { /* */ } };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DAGER = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const longD = (iso) => { const d = new Date(iso + 'T12:00'); return `${DAGER[d.getDay()]} ${d.getDate()}. ${MND[d.getMonth()]}`; };
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return ymd(d); };

// ---------- oppdiktede medlemmer (fast liste, så det ser likt ut hver gang) ----------
const FIRST = ['Ingrid', 'Jonas', 'Sofie', 'Henrik', 'Mari', 'Eirik', 'Thea', 'Sander', 'Nora', 'Mats', 'Ida', 'Kristian', 'Emma', 'Tobias', 'Hanna', 'Martin', 'Linnea', 'Vegard', 'Silje', 'Ole', 'Marte', 'Anders', 'Kaja', 'Petter'];
const LAST = ['Fjellstad', 'Brekke', 'Lunde', 'Myhre', 'Solberg', 'Haugen', 'Dahl', 'Moen', 'Eide', 'Strand', 'Bakken', 'Sætre', 'Nygård', 'Vik', 'Holm', 'Aas', 'Rønning', 'Lie', 'Berg', 'Tangen', 'Foss', 'Engen', 'Hagen', 'Kvam'];
const DEMO_MEMBERS = FIRST.map((f, i) => ({ id: 'm' + i, name: `${f} ${LAST[(i * 7) % LAST.length]}`, kind: 'medlem', since: 2016 + (i % 9) }));
let extraMembers = []; // nye medlemmer fra skjemaet: bare i minnet

// ---------- ansatte og roller (det eneste ekte) ----------
export const ROLES = [['leder', 'Daglig leder', '#ee7134'], ['ansatt', 'Ansatt', '#33754e'], ['student', 'Student / praktikant', '#4f86a3'], ['frivillig', 'Frivillig', '#8a5cc2'], ['styret', 'Styret', '#c79a1c']];
const roleOf = (k) => ROLES.find((r) => r[0] === k) || ROLES[1];
const staff = () => (S.settings().backofficeStaff || []);
const saveStaff = (list) => { S.settings().backofficeStaff = list; S.saveSettings(); };
const allPeople = () => [...staff().map((s) => ({ ...s, kind: 'ansatt' })), ...DEMO_MEMBERS, ...extraMembers];

// ---------- oppdiktede e-poster i fellespostkassen ----------
const BOX = 'post@eksempel-fontenehus.no';
const FROM = [BOX, 'resepsjon@eksempel-fontenehus.no', 'daglig.leder@eksempel-fontenehus.no'];
const FOLDERS = ['Omvisning og besøk', 'Nye medlemmer', 'Kommune og NAV', 'Samarbeid og bedrifter', 'Faktura og innkjøp', 'Arrangementer', 'Arkiv 2026'];
const demoMail = () => [
  { id: 'e1', from: 'Kari Eksempel', email: 'kari@eksempel.no', subject: 'Kan jeg komme på omvisning?', at: '08:12', text: 'Hei!\n\nJeg har hørt om fontenehuset fra fastlegen min og lurer på om jeg kan komme på en omvisning en dag neste uke?\n\nHilsen Kari' },
  { id: 'e2', from: 'NAV Eksempelby', email: 'veileder@nav.eksempel.no', subject: 'Samarbeidsmøte i januar', at: '07:55', text: 'Hei,\n\nVi ønsker et møte om samarbeidet i januar. Passer det i uke 3?\n\nMvh veileder, NAV Eksempelby' },
  { id: 'e3', from: 'Bakeriet Eksempel AS', email: 'post@bakeri.eksempel.no', subject: 'Faktura desember', at: 'i går', text: 'Vedlagt faktura for brødleveranser i desember.\n\nMed vennlig hilsen\nBakeriet Eksempel' },
  { id: 'e4', from: 'Per Prøve', email: 'per.prove@eksempel.no', subject: 'Spørsmål om julebordet', at: 'i går', text: 'Hei, er det plass til én til på julebordet? Jeg glemte å melde meg på.\n\nPer' },
  { id: 'e5', from: 'Lise Lærevillig', email: 'lise@hogskolen.eksempel.no', subject: 'Praksisplass for sykepleierstudenter', at: 'fre.', text: 'Hei!\n\nVi har to studenter som ønsker praksis hos dere i vår. Kan vi ta en prat?\n\nVennlig hilsen Lise, Høgskolen Eksempel' },
  { id: 'e6', from: 'Eksempelby kommune', email: 'kultur@kommune.eksempel.no', subject: 'Invitasjon til frivillighetsmessa', at: 'fre.', text: 'Fontenehuset er invitert til å ha stand på frivillighetsmessa 20. februar.\n\nSvar innen 15. januar.' },
];

// ---------- faste daglige oppgaver ----------
const DEFAULT_TASKS = [
  { id: 't1', title: 'Tøm fellespostkassen og sorter e-post' },
  { id: 't2', title: 'Registrer gårsdagens oppmøte' },
  { id: 't3', title: 'Sjekk telefonsvareren' },
  { id: 't4', title: 'Oppdater tavla i resepsjonen' },
  { id: 't5', title: 'Ta imot dagens besøkende og omvisninger' },
];
/** Hvilken «dag» oppgavene gjelder for: før klokkeslettet (f.eks. 07:00) er det fortsatt gårsdagens runde */
function cycle(st) { const [h, m] = (st.resetAt || '07:00').split(':').map(Number); const d = new Date(); if (d.getHours() * 60 + d.getMinutes() < h * 60 + m) d.setDate(d.getDate() - 1); return ymd(d); }
const openTasks = (st) => (st.tasks || DEFAULT_TASKS).filter((t) => (st.done || {})[t.id] !== cycle(st));

const TABS = [['sentralbord', 'Sentralbord'], ['oppmote', 'Oppmøteregistrering'], ['reachout', 'Reachout'], ['epost', 'E-post'], ['oppgaver', 'Oppgaver'], ['beskjeder', 'Beskjeder']];
export async function show(c) {
  ctx = c;
  await S.load(ctx.house.id);
  await people.load(ctx.house.id).catch(() => null);
  ctx.deps = await api.listDepartments(ctx.house.id).catch(() => []);
  const p = location.hash.split('/')[2]; tab = TABS.some(([k]) => k === p) ? p : 'sentralbord';
  draw();
}

function draw() {
  const st = load();
  const n = { epost: (st.mail || demoMail()).filter((m) => !m.done).length, oppgaver: openTasks(st).length, reachout: dueReach(st).length, beskjeder: (st.msgs || DEMO_MSGS).filter((m) => !m.solved).length };
  ctx.root.innerHTML = `<div class="mt bo">
    <div class="dp-head"><div><div class="eyebrow">Resepsjonen</div><h1 class="mt-h1">Backoffice</h1></div><span class="spacer"></span>
      <button type="button" class="btn" id="bo-staff" data-mob-more="Ansatte og roller">Ansatte og roller</button><button type="button" class="btn primary or" id="bo-new" data-mob-more="Registrer nytt medlem">+ Registrer nytt medlem</button></div>
    <details class="bo-demo" role="note"><summary><b>Forhåndsvisning – ikke i bruk ennå.</b> <span>Alt her er oppdiktet. Les mer</span></summary>Slik kan Backoffice bli. Ingenting er koblet til WinOrg, Phonero, e-post eller rapportene. Medlemmer, samtaler og e-poster er oppdiktet. Det du skriver inn lagres bare i denne nettleseren, så bruk oppdiktede navn når du prøver. Bare kalenderen og listen over ansatte og roller er ekte.</details>
    <div class="seg bo-tabs" role="tablist">${TABS.map(([k, l]) => `<a href="#/backoffice/${k}" class="${tab === k ? 'on' : ''}" data-bt="${k}">${l}${n[k] ? ` <i class="bo-badge">${n[k]}</i>` : ''}</a>`).join('')}</div>
    <div id="bo-body"></div></div>`;
  $$('[data-bt]').forEach((a) => a.onclick = (e) => { e.preventDefault(); tab = a.dataset.bt; history.replaceState(null, '', `#/backoffice/${tab}`); draw(); });
  $('#bo-staff').onclick = staffDialog;
  $('#bo-new').onclick = newMember;
  ({ sentralbord: renderSwitch, oppmote: renderReg, reachout: renderReach, epost: renderMail, oppgaver: renderTasks, beskjeder: renderMsgs })[tab]($('#bo-body'), st);
}

// =========================== 1. Sentralbord (kalender + sentralbord) ===========================
// Kalenderen er ekte (kalenderkortet fra dashbordet). Sentralbordet er oppdiktet: Phonero er ikke koblet.
const CALLERS = [
  { name: 'Ukjent nummer', num: '+47 400 00 101' }, { name: 'NAV Eksempelby', num: '+47 550 00 202' },
  { name: 'Ingrid Fjellstad', num: '+47 900 00 303', member: true }, { name: 'Bakeriet Eksempel AS', num: '+47 690 00 404' },
];
let call = null, callT = 0, queue = null;
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function renderSwitch(body, st) {
  queue = queue || CALLERS.slice(0, 2).map((c, i) => ({ ...c, id: 'q' + i, wait: 14 + i * 37 }));
  const log = st.calls || [];
  const links = [['Telefonbok', '#/kalender/telefonbok'], ['Dagsplan', '#/kalender/dag'], ['Tavlevisning', '#/kalender/tavle'], ['Ikke møtt', '#/kalender/ikke-mott'], ['Besøkende', '#/kalender/besokende']];
  body.innerHTML = `<div class="bo-swtop">
      <button type="button" class="bo-calbtn" id="bo-calopen"><span class="bo-calic" aria-hidden="true">${new Date().getDate()}</span><span><b>Kalender</b><small>Se uka for hele huset</small></span></button>
      <div class="bo-addwrap"><button type="button" class="btn primary or bo-addbtn" id="bo-add" aria-haspopup="menu">+ Legg til ny <span aria-hidden="true">▾</span></button><div class="bo-addm" id="bo-addm" role="menu" hidden></div></div>
    </div>
    <section class="mt-card bo-pbx">
      <div class="bo-pbh"><h3>Sentralbord</h3><span class="bo-pbs ${st.pbx === 'pause' ? 'p' : ''}">${st.pbx === 'pause' ? 'Pause' : 'Ledig'}</span><span class="spacer"></span><button type="button" class="btn sm" id="bo-pbxs">${st.pbx === 'pause' ? 'Bli ledig' : 'Ta pause'}</button></div>
      <div class="bo-ph">Phonero er ikke koblet. Samtalene under er oppdiktet.</div>
      ${call ? `<div class="bo-call"><div class="bo-cn"><b>${esc(call.name)}</b><small>${esc(call.num)}${call.member ? ' · medlem' : ''}${call.parked ? ' · parkert' : ''}</small></div><span class="bo-ct" id="bo-ct">${mmss(callT)}</span>
          <div class="bo-cb"><button type="button" class="btn primary or" data-c="fwd">Overfør</button><button type="button" class="btn" data-c="park">${call.parked ? 'Hent tilbake' : 'Parker'}</button><button type="button" class="btn" data-c="msg">Ta beskjed</button><button type="button" class="btn danger-txt" data-c="end">Legg på</button></div></div>` : ''}
      <div class="bo-sh">I kø (${queue.length})</div>
      ${queue.length ? queue.map((q) => `<div class="bo-q"><span class="bo-qi" aria-hidden="true">☎</span><span class="bo-cn"><b>${esc(q.name)}</b><small>${esc(q.num)} · venter ${mmss(q.wait)}</small></span><button type="button" class="btn sm primary or" data-ans="${q.id}" ${call ? 'disabled' : ''}>Svar</button></div>`).join('') : '<p class="muted">Ingen i kø.</p>'}
      <div class="bo-dial"><input id="bo-num" placeholder="Ring ut: nummer eller navn" autocomplete="off" inputmode="tel"><button type="button" class="btn" id="bo-dialb">Ring</button></div>
      ${log.length ? `<div class="bo-sh">Siste samtaler</div><ul class="bo-ul bo-cl2">${log.slice(0, 5).map((l) => `<li><b>${esc(l.name)}</b> <small>${esc(l.what)} · ${esc(l.at)}</small></li>`).join('')}</ul>` : ''}
    </section>
    <div class="bo-links">${links.map(([l, h]) => `<a class="bo-link" href="${h}">${l}</a>`).join('')}</div>`;
  // kalender i popup (den ekte)
  $('#bo-calopen').onclick = () => {
    const p = popup({ title: 'Kalender', sub: 'Hele huset denne uka', size: 'l', cls: 'bo-calpop', body: '<section class="wg"><div class="wg-h"><div class="wg-act"></div></div><div class="wg-b"><div class="loading">Laster …</div></div></section>',
      foot: '<a class="btn" href="#/kalender" data-go>Åpne hele kalenderen</a><span class="spacer"></span><button type="button" class="btn primary or" data-ok>Lukk</button>' });
    $('[data-ok]', p.el).onclick = () => p.forceClose(); $('[data-go]', p.el).onclick = () => p.forceClose();
    import('./widgets.js').then((W) => W.WIDGETS['kalender-uke'].render({ me: ctx.me, house: ctx.house, deps: ctx.deps, go: ctx.go }, $('.wg-b', p.body), $('.wg-act', p.body))).catch(() => { $('.wg-b', p.body).innerHTML = '<p class="muted">Kalenderen er ikke satt opp.</p>'; });
  };
  // «Legg til ny»: typene fra kalenderen (omvisning, besøksdag …) – åpner kalenderens eget skjema
  const menu = $('#bo-addm');
  $('#bo-add').onclick = async (e) => {
    e.stopPropagation();
    if (!menu.hidden) { menu.hidden = true; return; }
    let kinds = []; try { const C = await import('./calendar.js'); kinds = C.newKinds(); } catch { /* */ }
    menu.innerHTML = kinds.length ? kinds.map((k) => `<button type="button" role="menuitem" data-kind="${esc(k.key)}"><i style="background:${k.c}"></i>${esc(k.name)}</button>`).join('') : '<p class="muted">Kalenderen er ikke satt opp.</p>';
    menu.hidden = false;
    const close = (ev) => { if (!menu.contains(ev.target)) { menu.hidden = true; document.removeEventListener('pointerdown', close, true); } };
    setTimeout(() => document.addEventListener('pointerdown', close, true), 0);
    $$('[data-kind]', menu).forEach((b) => b.onclick = async () => { menu.hidden = true; const C = await import('./calendar.js'); C.quickNew({ me: ctx.me, house: ctx.house, root: document.createElement('div'), go: ctx.go }, b.dataset.kind, () => toast('Lagt i kalenderen')); });
  };
  $('#bo-pbxs').onclick = () => { st.pbx = st.pbx === 'pause' ? '' : 'pause'; save(st); draw(); };
  $$('[data-ans]', body).forEach((b) => b.onclick = () => { const q = queue.find((x) => x.id === b.dataset.ans); queue = queue.filter((x) => x !== q); startCall(q); });
  $('#bo-dialb').onclick = () => { const v = $('#bo-num').value.trim(); if (!v) { $('#bo-num').focus(); return; } const s2 = staff().find((x) => x.name.toLowerCase().includes(v.toLowerCase())); startCall({ name: s2 ? s2.name : v, num: s2 ? 'internnummer' : v, out: true }); };
  $('#bo-num').onkeydown = (e) => { if (e.key === 'Enter') $('#bo-dialb').click(); };
  $$('[data-c]', body).forEach((b) => b.onclick = () => ({ fwd: transferDialog, park: () => { call.parked = !call.parked; draw(); }, msg: () => { const c2 = call; endCall('Beskjed tatt'); tab = 'beskjeder'; draw(); newMsg({ from: c2.name, phone: c2.num }); }, end: () => endCall(call.out ? 'Ringt ut' : 'Besvart') })[b.dataset.c]());
}
function startCall(c) { call = { ...c }; callT = 0; clearInterval(startCall.t); startCall.t = setInterval(() => { callT++; const el = document.getElementById('bo-ct'); if (el) el.textContent = mmss(callT); else clearInterval(startCall.t); }, 1000); draw(); }
function endCall(what) { const st = load(); st.calls = [{ name: call.name, what: `${what} (${mmss(callT)})`, at: new Date().toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }) }, ...(st.calls || [])].slice(0, 20); save(st); clearInterval(startCall.t); call = null; draw(); }
function transferDialog() {
  const list = staff();
  const p = popup({ title: `Overfør ${call.name}`, sub: 'Velg hvem samtalen skal til', size: 's',
    body: list.length ? `<div class="bo-tr">${list.map((s, i) => `<label class="bo-tri" style="--rc:${roleOf(s.role)[2]}"><input type="radio" name="bo-to" value="${esc(s.name)}" ${i === 0 ? 'checked' : ''}><span><b>${esc(s.name)}</b><small>${esc(roleOf(s.role)[1])} · ${i % 3 === 2 ? 'i samtale' : 'ledig'}</small></span></label>`).join('')}</div>
      <div class="seg bo-trm"><button type="button" class="on" data-m="direkte">Sett over direkte</button><button type="button" data-m="varsel">Med forvarsel</button></div>
      <p class="muted small">Med forvarsel snakker du med den ansatte først, og innringer venter.</p>` : '<p class="muted">Legg inn ansatte under «Ansatte og roller» først.</p>',
    foot: `<span class="spacer"></span>${list.length ? '<button type="button" class="btn primary or" data-ok>Overfør</button>' : ''}` });
  let mode = 'direkte';
  $$('[data-m]', p.body).forEach((b) => b.onclick = () => { mode = b.dataset.m; $$('[data-m]', p.body).forEach((x) => x.classList.toggle('on', x === b)); });
  const ok = $('[data-ok]', p.el); if (ok) ok.onclick = () => { const to = (p.body.querySelector('[name="bo-to"]:checked') || {}).value; p.forceClose(); toast(`Forhåndsvisning: samtalen ville blitt satt over til ${to} (${mode === 'direkte' ? 'direkte' : 'med forvarsel'})`); endCall(`Overført til ${to}`); };
}

// =========================== 2. Oppmøteregistrering ===========================
// Laget for å skrive av papirlista med bare tastaturet:
//   Tab går bare mellom tekstfeltene. Tab fra siste felt på siste linje lager en ny linje.
//   Tab fra et tomt navnefelt hopper til Omvisninger, Besøkende, Lunsj og Praksis/vikar. Ctrl+Enter lagrer.
const ACTS = ['Arbeidsrettet dag', 'Åpen dag', 'Omvisning', 'Kurs', 'Møte', 'Tur og aktivitet'];
const SUMS = [['omv', 'Omvisninger'], ['besok', 'Besøkende'], ['lunsj', 'Lunsjdeltakere'], ['praksis', 'Praksis/vikar']];
let regs = null; // lagrede registreringer: bare i minnet (oppdiktede eksempler + det du lagrer)
const DEMO_REGS = () => {
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return ymd(x); };
  const M = DEMO_MEMBERS;
  return [
    { id: 'r1', date: d(4), act: 'Arbeidsrettet dag', rows: [[M[0].name, '09:00', '14:30', 'Kjøkken og drift'], [M[3].name, '10:00', '14:40', 'Kontor og kommunikasjon']], omv: 2, besok: 12, lunsj: 16, praksis: 1 },
    { id: 'r2', date: d(7), act: 'Omvisning', rows: [[M[5].name, '11:00', '16:00', 'Jobb og utdanning']], omv: 3, besok: 25, lunsj: 9, praksis: 0 },
    { id: 'r3', date: d(10), act: 'Kurs', rows: [[M[8].name, '09:00', '13:00', 'Kontor og kommunikasjon'], [M[9].name, '09:00', '13:00', 'Kjøkken og drift']], omv: 0, besok: 0, lunsj: 4, praksis: 2 },
    { id: 'r4', date: d(14), act: 'Åpen dag', rows: [[M[1].name, '10:00', '16:00', 'Admin og ledelse'], [M[2].name, '10:00', '17:00', 'Jobb og utdanning'], [M[4].name, '10:00', '16:00', 'Kjøkken og drift']], omv: 6, besok: 64, lunsj: 22, praksis: 1 },
    { id: 'r5', date: d(29), act: 'Møte', rows: [[M[6].name, '12:00', '13:30', 'Kjøkken og drift']], omv: 0, besok: 0, lunsj: 0, praksis: 0 },
    { id: 'r6', date: d(40), act: 'Arbeidsrettet dag', rows: [[M[7].name, '09:00', '15:00', 'Kjøkken og drift']], omv: 1, besok: 8, lunsj: 5, praksis: 0 },
  ];
};
const toMin = (t) => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; };
const dur = (a, b) => { const x = toMin(a), y = toMin(b); return x != null && y != null && y > x ? y - x : 0; };
const hm = (min) => `${Math.floor(min / 60)}t ${min % 60}m`;
/** «1220» → «12:20», «9» → «09:00», «930» → «09:30», «12.20» → «12:20» */
function normTime(v) {
  const t = String(v || '').trim().replace(/[.,]/g, ':'); if (!t) return '';
  let h, m; const a = t.match(/^(\d{1,2}):(\d{1,2})$/); const b = t.match(/^(\d{1,4})$/);
  if (a) { h = +a[1]; m = +a[2]; } else if (b) { const d = b[1]; if (d.length <= 2) { h = +d; m = 0; } else { h = +d.slice(0, d.length - 2); m = +d.slice(-2); } } else return t;
  return h < 24 && m < 60 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : t;
}
const isStaff = (name) => staff().find((s) => s.name.toLowerCase() === String(name || '').trim().toLowerCase());
const dmy = (iso) => iso ? iso.split('-').reverse().join('.') : '';
const fromDmy = (s) => { const m = String(s || '').trim().match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/); if (!m) return ''; const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(new Date().getFullYear()); return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; };
function renderReg(body, st) {
  regs = regs || DEMO_REGS();
  const deps = ctx.deps.length ? ctx.deps.map((d) => d.name) : ['Admin og ledelse', 'Kjøkken og drift', 'Kontor og kommunikasjon', 'Jobb og utdanning'];
  body.innerHTML = `<div class="bo-reg">
    <section class="mt-card bo-rf" id="bo-rf">
      <div class="bo-rh2"><h3>Ny oppmøteregistrering</h3><span class="bo-keys"><kbd>Tab</kbd> neste felt · tomt navn + <kbd>Tab</kbd> = tall nederst · <kbd>Ctrl</kbd>+<kbd>Enter</kbd> lagrer</span><span class="spacer"></span><button type="button" class="btn primary or" id="bo-rsave" tabindex="-1">Lagre</button></div>
      <div class="bo-rtop"><label>Dato<input id="bo-rdate" class="bo-tf" value="${dmy(yesterday())}" placeholder="dd.mm.åååå" autocomplete="off"></label>
        <label>Aktivitet<input id="bo-ract" class="bo-tf" value="Arbeidsrettet dag" list="bo-acts" autocomplete="off"></label></div>
      <datalist id="bo-acts">${ACTS.map((a) => `<option value="${esc(a)}">`).join('')}</datalist>
      <datalist id="bo-names">${allPeople().map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>
      <datalist id="bo-deps">${deps.map((d) => `<option value="${esc(d)}">`).join('')}</datalist>
      <table class="bo-rt"><thead><tr><th>Navn</th><th>Tid inn</th><th>Tid ut</th><th>Varighet</th><th>Avdeling</th><th></th></tr></thead><tbody id="bo-rows"></tbody></table>
      <button type="button" class="bo-addrow" id="bo-addrow" tabindex="-1">+ Legg til linje</button>
      <table class="bo-sums">${SUMS.map(([k, l]) => `<tr><th>${l}</th><td><input class="bo-tf bo-sum-i" data-sum="${k}" inputmode="numeric" autocomplete="off"></td></tr>`).join('')}</table>
    </section>
    <section class="mt-card bo-rep" id="bo-rep"></section></div>`;
  const rows = $('#bo-rows');
  const addRow = (focus) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input class="bo-tf r-name" list="bo-names" placeholder="Søk navn …" autocomplete="off"><small class="bo-stf"></small></td>
      <td><input class="bo-tf r-in" inputmode="numeric" placeholder="tt:mm" autocomplete="off"></td><td><input class="bo-tf r-out" inputmode="numeric" placeholder="tt:mm" autocomplete="off"></td>
      <td class="r-dur">–</td><td><input class="bo-tf r-dep" list="bo-deps" placeholder="Velg avdeling …" autocomplete="off"></td><td><button type="button" class="bo-x" tabindex="-1" aria-label="Fjern linjen">×</button></td>`;
    rows.appendChild(tr);
    $('.bo-x', tr).onclick = () => { if (rows.children.length > 1) tr.remove(); else tr.querySelectorAll('input').forEach((i) => { i.value = ''; }); upd(tr); };
    tr.querySelectorAll('input').forEach((i) => i.addEventListener('input', () => upd(tr)));
    [$('.r-in', tr), $('.r-out', tr)].forEach((i) => i.addEventListener('blur', () => { i.value = normTime(i.value); upd(tr); }));
    if (focus) $('.r-name', tr).focus();
    return tr;
  };
  const upd = (tr) => {
    const name = $('.r-name', tr).value, s2 = isStaff(name);
    tr.classList.toggle('staff', !!s2); tr.style.setProperty('--rc', s2 ? roleOf(s2.role)[2] : 'transparent');
    $('.bo-stf', tr).textContent = s2 ? `${roleOf(s2.role)[1]} · telles ikke` : '';
    const m = dur(normTime($('.r-in', tr).value), normTime($('.r-out', tr).value)); $('.r-dur', tr).textContent = m ? hm(m).replace(' 0m', '') : '–';
  };
  addRow(false); addRow(false);
  $('#bo-addrow').onclick = () => addRow(true);
  // tastaturet
  $('#bo-rf').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveReg(); return; }
    if (e.key !== 'Tab' || e.shiftKey) return;
    const el = e.target;
    if (el.classList.contains('r-name') && !el.value.trim()) { e.preventDefault(); $('.bo-sum-i').focus(); return; }
    if (el.classList.contains('r-dep') && el.closest('tr') === rows.lastElementChild) { e.preventDefault(); addRow(true); return; }
    if (el.dataset.sum === SUMS[SUMS.length - 1][0]) { e.preventDefault(); $('#bo-rsave').focus(); }
  });
  $('#bo-rdate').addEventListener('blur', (e) => { const v = fromDmy(e.target.value); if (v) e.target.value = dmy(v); });
  $('#bo-rsave').onclick = saveReg;
  function saveReg() {
    const date = fromDmy($('#bo-rdate').value); if (!date) { toast('Skriv datoen som dd.mm.åååå'); $('#bo-rdate').focus(); return; }
    const rr = [...rows.children].map((tr) => [$('.r-name', tr).value.trim(), normTime($('.r-in', tr).value), normTime($('.r-out', tr).value), $('.r-dep', tr).value.trim()]).filter((r) => r[0]);
    const sums = Object.fromEntries(SUMS.map(([k]) => [k, Number($(`[data-sum="${k}"]`).value) || 0]));
    if (!rr.length && !Object.values(sums).some(Boolean)) { toast('Ingenting å lagre ennå'); return; }
    regs.unshift({ id: uid(), date, act: $('#bo-ract').value.trim() || 'Annet', rows: rr, ...sums });
    toast(`Forhåndsvisning: registreringen for ${dmy(date)} er lagret (bare i minnet)`);
    renderReg(body, st); if (window.innerWidth > 900) $('#bo-rdate').focus();
  }
  if (window.innerWidth > 900) $('#bo-rdate').focus(); // på mobil: ikke dra opp tastaturet av seg selv
  renderReport($('#bo-rep'));
}
let rf = { per: 'alle', dep: '', act: '', date: '' };
function renderReport(host) {
  const inPer = (d) => { if (rf.date) return d === rf.date; if (rf.per === 'alle') return true; const x = new Date(d + 'T12:00'), n = new Date();
    if (rf.per === 'uke') { const m = new Date(n); m.setDate(n.getDate() - ((n.getDay() + 6) % 7)); m.setHours(0, 0, 0, 0); return x >= m; }
    if (rf.per === 'mnd') return x.getMonth() === n.getMonth() && x.getFullYear() === n.getFullYear();
    if (rf.per === 'forrige') { const p = new Date(n.getFullYear(), n.getMonth() - 1, 1); return x.getMonth() === p.getMonth() && x.getFullYear() === p.getFullYear(); } return true; };
  const list = regs.filter((r) => inPer(r.date) && (!rf.act || r.act === rf.act) && (!rf.dep || r.rows.some((x) => x[3] === rf.dep))).sort((a, b) => b.date.localeCompare(a.date));
  const mem = (r) => r.rows.filter((x) => !isStaff(x[0]));
  const tot = { reg: list.length, del: new Set(list.flatMap((r) => mem(r).map((x) => x[0].toLowerCase()))).size, tid: list.reduce((s, r) => s + mem(r).reduce((a, x) => a + dur(x[1], x[2]), 0), 0) };
  SUMS.forEach(([k]) => { tot[k] = list.reduce((s, r) => s + (r[k] || 0), 0); });
  const deps = [...new Set(regs.flatMap((r) => r.rows.map((x) => x[3])).filter(Boolean))].sort();
  host.innerHTML = `<div class="bo-rh2"><h3>Oppmøterapport</h3><span class="spacer"></span><small class="muted">${list.length} registreringer</small></div>
    <div class="bo-rflt"><label>Dato<input type="date" id="rf-d" value="${rf.date}"></label>
      <label>Periode<select id="rf-p">${[['alle', 'Alle'], ['uke', 'Denne uka'], ['mnd', 'Denne måneden'], ['forrige', 'Forrige måned']].map(([k, l]) => `<option value="${k}" ${rf.per === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Avdeling<select id="rf-dep"><option value="">Alle avdelinger</option>${deps.map((d) => `<option ${rf.dep === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></label>
      <label>Aktivitet<select id="rf-a"><option value="">Alle aktiviteter</option>${ACTS.map((a) => `<option ${rf.act === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
      <button type="button" class="btn" id="rf-x">Nullstill</button></div>
    <div class="bo-kpi">${[['Registreringer', tot.reg], ['Deltakere', tot.del], ['Arbeidstid', hm(tot.tid)], ['Besøkende', tot.besok], ['Omvisninger', tot.omv], ['Praksis/vikar', tot.praksis], ['Lunsjdeltakere', tot.lunsj]].map(([l, v]) => `<div><small>${l}</small><b>${v}</b></div>`).join('')}</div>
    <div class="bo-tw"><table class="bo-rtab"><thead><tr><th>Dato</th><th>Aktivitet</th><th>Deltakere</th><th>Avdelinger</th><th class="n">Arbeidstid</th><th class="n">Besøkende</th><th class="n">Omvisninger</th><th class="n">Praksis/vikar</th><th class="n">Lunsj</th></tr></thead>
      <tbody>${list.map((r) => `<tr><td>${dmy(r.date)}</td><td>${esc(r.act)}</td><td>${mem(r).length}${r.rows.length > mem(r).length ? ` <small class="muted">+${r.rows.length - mem(r).length} ansatt</small>` : ''}</td><td>${esc([...new Set(r.rows.map((x) => x[3]).filter(Boolean))].join(', '))}</td><td class="n">${hm(mem(r).reduce((a, x) => a + dur(x[1], x[2]), 0))}</td><td class="n">${r.besok || 0}</td><td class="n">${r.omv || 0}</td><td class="n">${r.praksis || 0}</td><td class="n">${r.lunsj || 0}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Ingen registreringer i utvalget.</td></tr>'}</tbody></table></div>
    <small class="muted">Ansatte er ikke med i deltakere og arbeidstid.</small>`;
  const re = () => renderReport(host);
  $('#rf-d').onchange = (e) => { rf.date = e.target.value; re(); };
  $('#rf-p').onchange = (e) => { rf.per = e.target.value; rf.date = ''; re(); };
  $('#rf-dep').onchange = (e) => { rf.dep = e.target.value; re(); };
  $('#rf-a').onchange = (e) => { rf.act = e.target.value; re(); };
  $('#rf-x').onclick = () => { rf = { per: 'alle', dep: '', act: '', date: '' }; re(); };
}

// =========================== 3. Reachout ===========================
// Hvert medlem velger 7–30 dager. Har de ikke vært på huset så lenge, kommer de på lista.
const HOW_R = [['sms', 'SMS'], ['tlf', 'Telefon'], ['epost', 'E-post']];
const REACH = DEMO_MEMBERS.slice(10, 19).map((m, i) => ({ ...m, limit: [7, 14, 14, 21, 30, 10, 14, 7, 21][i], seen: [12, 19, 31, 26, 44, 15, 16, 9, 23][i], how: ['sms', 'tlf', 'epost', 'sms', 'tlf', 'sms', 'epost', 'tlf', 'sms'][i], tel: `+47 9${i}0 00 ${String(100 + i)}`, mail: `${m.name.split(' ')[0].toLowerCase()}@eksempel.no` }));
const dueReach = (st) => REACH.filter((r) => r.seen > r.limit && !(st.reachDone || {})[r.id]);
function renderReach(body, st) {
  const list = dueReach(st).sort((a, b) => (b.seen - b.limit) - (a.seen - a.limit));
  const log = st.reachLog || [];
  body.innerHTML = `<section class="mt-card bo-reach">
    <div class="bo-rh2"><h3>Bør kontaktes</h3><span class="muted">Medlemmer som har valgt å bli kontaktet når de har vært borte lenger enn de selv har bestemt (7–30 dager).</span></div>
    <div class="bo-tw"><table class="bo-rtab bo-rct"><thead><tr><th>Navn</th><th class="n">Dager siden oppmøte</th><th class="n">Dager over grensen</th><th>Ønsker kontakt via</th><th></th></tr></thead>
      <tbody>${list.map((r) => `<tr><td class="rc-n"><b>${esc(r.name)}</b><small class="muted"> · grense ${r.limit} dager</small></td><td class="n rc-s" data-l="Siden oppmøte">${r.seen}</td><td class="n rc-o" data-l="Over grensen"><span class="bo-over ${r.seen - r.limit > 10 ? 'hi' : ''}">${r.seen - r.limit}</span></td>
        <td><button type="button" class="bo-how" data-how="${r.id}" title="Trykk for å kontakte. Høyreklikk for å velge en annen måte.">${esc((HOW_R.find((h) => h[0] === r.how) || HOW_R[0])[1])}</button></td>
        <td class="n"><button type="button" class="btn sm" data-rdone="${r.id}">Gjennomført</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Ingen trenger kontakt nå.</td></tr>'}</tbody></table></div>
    <small class="muted">Trykk på måten for å kontakte. Høyreklikk (langt trykk på mobil) for å velge en annen måte.</small></section>
    ${log.length ? `<section class="mt-card bo-reach"><div class="bo-rh2"><h3>Logg</h3><span class="spacer"></span><button type="button" class="btn sm" id="bo-rreset">Nullstill eksempelet</button></div>
      <div class="bo-tw"><table class="bo-rtab"><thead><tr><th>Når</th><th>Hvem</th><th>Måte</th><th>Resultat</th><th>Notat</th><th>Av</th></tr></thead><tbody>${log.map((l) => `<tr><td>${esc(l.at)}</td><td>${esc(l.name)}</td><td>${esc(l.how)}</td><td>${esc(l.res)}</td><td>${esc(l.note || '')}</td><td>${esc(l.by || '')}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
  const R = (id) => REACH.find((x) => x.id === id);
  $$('[data-how]', body).forEach((b) => {
    const r = R(b.dataset.how);
    b.onclick = () => contactDialog(r, r.how);
    const menu = (e) => { e.preventDefault(); howMenu(b, r); };
    b.oncontextmenu = menu;
    let t = null; b.addEventListener('touchstart', () => { t = setTimeout(() => howMenu(b, r), 550); }, { passive: true }); ['touchend', 'touchmove'].forEach((ev) => b.addEventListener(ev, () => clearTimeout(t), { passive: true }));
  });
  $$('[data-rdone]', body).forEach((b) => b.onclick = () => doneDialog(R(b.dataset.rdone)));
  const rr = $('#bo-rreset', body); if (rr) rr.onclick = () => { st.reachDone = {}; st.reachLog = []; save(st); draw(); };
}
function howMenu(el, r) {
  document.querySelectorAll('.bo-hm').forEach((x) => x.remove());
  const m = document.createElement('div'); m.className = 'bo-hm';
  m.innerHTML = `<small>Kontakt ${esc(r.name.split(' ')[0])} på en annen måte</small>${[...HOW_R, ['brev', 'Brev'], ['huset', 'Snakket på huset']].map(([k, l]) => `<button type="button" data-k="${k}">${l}${k === r.how ? ' <i>(ønsket)</i>' : ''}</button>`).join('')}`;
  document.body.appendChild(m); const b = el.getBoundingClientRect(); m.style.left = Math.min(b.left, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = (b.bottom + 4) + 'px';
  const close = (e) => { if (!e || !m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', close, true); } };
  setTimeout(() => document.addEventListener('pointerdown', close, true), 0);
  m.onclick = (e) => { const x = e.target.closest('[data-k]'); if (!x) return; close(); if (['sms', 'tlf', 'epost'].includes(x.dataset.k)) contactDialog(r, x.dataset.k); else doneDialog(r, x.dataset.k); };
}
function contactDialog(r, how) {
  const first = r.name.split(' ')[0];
  const txt = `Hei ${first}! Vi har savnet deg på fontenehuset. Det er hyggelig om du stikker innom når det passer – vi har lunsj hver dag kl. 11.30. Ta gjerne kontakt om det er noe. Hilsen oss på huset`;
  const body = how === 'sms' ? `<label>Til<input value="${esc(r.tel)}" readonly></label><label>Melding<textarea id="bo-ct" rows="5" maxlength="480">${esc(txt)}</textarea></label><small class="muted" id="bo-cc"></small>`
    : how === 'tlf' ? `<div class="bo-call"><div class="bo-cn"><b>${esc(r.name)}</b><small>${esc(r.tel)}</small></div><button type="button" class="btn primary or" id="bo-ring">Ring via sentralbordet</button></div><label>Notat fra samtalen (valgfritt)<textarea id="bo-ct" rows="3" placeholder="Kort, og uten helseopplysninger"></textarea></label>`
      : `<label>Til<input value="${esc(r.mail)}" readonly></label><label>Emne<input value="Vi savner deg på huset"></label><label>Melding<textarea id="bo-ct" rows="6">${esc(txt.replace('Hilsen oss på huset', '\n\nHilsen oss på huset'))}</textarea></label>`;
  const p = popup({ title: `${(HOW_R.find((h) => h[0] === how) || [0, ''])[1]} til ${r.name}`, sub: 'Forhåndsvisning: ingenting sendes eller ringes', size: 's', body,
    foot: `<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>${how === 'tlf' ? 'Ferdig med samtalen' : 'Send'}</button>` });
  const cc = $('#bo-cc', p.body); const ta = $('#bo-ct', p.body); if (cc) { const u = () => { cc.textContent = `${ta.value.length} tegn · ${Math.ceil(ta.value.length / 160) || 1} SMS`; }; ta.oninput = u; u(); }
  const ring = $('#bo-ring', p.body); if (ring) ring.onclick = () => { ring.textContent = 'Ringer … (forhåndsvisning)'; ring.disabled = true; };
  $('[data-x]', p.el).onclick = () => p.forceClose();
  $('[data-ok]', p.el).onclick = () => { const note = how === 'tlf' ? ta.value.trim() : ''; p.forceClose(); toast(how === 'tlf' ? 'Samtalen er ferdig' : `Forhåndsvisning: ${how === 'sms' ? 'SMS-en' : 'e-posten'} ville blitt sendt`); doneDialog(r, how, note); };
}
function doneDialog(r, how = r.how, note = '') {
  const label = { sms: 'SMS', tlf: 'Telefon', epost: 'E-post', brev: 'Brev', huset: 'Snakket på huset' };
  const now = new Date();
  const p = popup({ title: `Lagre registrert reachout på ${r.name}?`, size: 's',
    body: `<div class="bo-dsum"><div><small>Måte</small><select id="rd-how">${Object.entries(label).map(([k, l]) => `<option value="${k}" ${k === how ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div><small>Når</small><b>${now.toLocaleDateString('nb-NO', { day: 'numeric', month: 'long' })} kl. ${now.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}</b></div>
      <div><small>Utført av</small><select id="rd-by">${staff().map((s) => `<option>${esc(s.name)}</option>`).join('') || `<option>${esc(ctx.me.display_name || ctx.me.email)}</option>`}</select></div></div>
      <span class="bo-lbl">Resultat</span><div class="seg bo-res">${['Nådd', 'Ikke svar', 'Lagt igjen beskjed', 'Kommer innom'].map((x, i) => `<button type="button" class="${i === 0 ? 'on' : ''}" data-res="${x}">${x}</button>`).join('')}</div>
      <label>Notat (valgfritt)<textarea id="rd-note" rows="2" placeholder="Kort, og uten helseopplysninger">${esc(note)}</textarea></label>`,
    foot: '<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Lagre</button>' });
  let res = 'Nådd';
  $$('[data-res]', p.body).forEach((b) => b.onclick = () => { res = b.dataset.res; $$('[data-res]', p.body).forEach((x) => x.classList.toggle('on', x === b)); });
  $('[data-x]', p.el).onclick = () => p.forceClose();
  $('[data-ok]', p.el).onclick = () => {
    const st = load(); st.reachDone = { ...(st.reachDone || {}), [r.id]: true };
    st.reachLog = [{ at: `${dmy(ymd(now))} ${now.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}`, name: r.name, how: label[$('#rd-how', p.body).value], res, note: $('#rd-note', p.body).value.trim(), by: $('#rd-by', p.body).value }, ...(st.reachLog || [])];
    save(st); p.forceClose(); toast('Reachout er registrert'); draw();
  };
}

// =========================== 6. Beskjeder ===========================
const DEMO_MSGS = [
  { id: 'b1', to: '', from: 'Leverandøren', phone: '+47 690 00 404', text: 'Levering av kaffe kommer torsdag i stedet for onsdag.', via: 'lagret', at: 'i dag 09:14' },
  { id: 'b2', to: '', from: 'Eksempelby kommune', phone: '+47 550 00 505', text: 'Ber om at daglig leder ringer tilbake om søknaden.', via: 'lagret', at: 'i går 14:40' },
];
function renderMsgs(body, st) {
  st.msgs = st.msgs || DEMO_MSGS;
  const open = st.msgs.filter((m) => !m.solved), done = st.msgs.filter((m) => m.solved);
  const card = (m) => `<div class="bo-msg${m.solved ? ' solved' : ''}"><div class="bo-mt"><b>${esc(m.from || 'Ukjent')}</b>${m.phone ? `<small>${esc(m.phone)}</small>` : ''}<span class="spacer"></span><small class="muted">${esc(m.at)}</small></div>
    <p>${esc(m.text).replace(/\n/g, '<br>')}</p>
    <div class="bo-mt"><span class="chip ${m.via === 'lagret' ? '' : 'done'}">${m.to ? `Til ${esc(m.to)} · ` : ''}${m.via === 'sms' ? 'sendt på SMS' : m.via === 'epost' ? 'sendt på e-post' : 'ligger her'}</span><span class="spacer"></span>${m.solved ? `<small class="muted">Løst ${esc(m.solved)}</small>` : `<button type="button" class="btn sm" data-solve="${m.id}">Merk som løst</button>`}</div></div>`;
  body.innerHTML = `<div class="bo-msgs"><div class="bo-rh2"><h3>Beskjeder</h3><span class="muted">Beskjeder til ansatte sendes på SMS eller e-post. Andre beskjeder blir liggende her til de er løst.</span><span class="spacer"></span><button type="button" class="btn primary or" id="bo-nmsg">+ Ny beskjed</button></div>
    ${open.map(card).join('') || '<p class="muted">Ingen åpne beskjeder.</p>'}
    ${done.length ? `<details class="bo-done"><summary>Løst (${done.length})</summary>${done.map(card).join('')}</details>` : ''}</div>`;
  $('#bo-nmsg').onclick = () => newMsg({});
  $$('[data-solve]', body).forEach((b) => b.onclick = () => { const m = st.msgs.find((x) => x.id === b.dataset.solve); m.solved = new Date().toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); save(st); draw(); });
}
function newMsg(pre) {
  const list = staff();
  const p = popup({ title: 'Ny beskjed', size: 's',
    body: `<label>Til<select id="nm-to"><option value="">Ingen bestemt (blir liggende her)</option>${list.map((s) => `<option>${esc(s.name)}</option>`).join('')}</select></label>
      <div class="bo-g2"><label>Fra<input id="nm-from" value="${esc(pre.from || '')}" placeholder="Hvem ringte eller kom innom"></label><label>Telefon<input id="nm-ph" value="${esc(pre.phone || '')}" inputmode="tel"></label></div>
      <label>Beskjed<textarea id="nm-t" rows="4" placeholder="Hva gjelder det? Ikke skriv helseopplysninger."></textarea></label>
      <div id="nm-viaw" hidden><span class="bo-lbl">Send som</span><div class="seg" id="nm-via"><button type="button" class="on" data-v="sms">SMS</button><button type="button" data-v="epost">E-post</button><button type="button" data-v="lagret">Bare lagre</button></div></div>`,
    foot: '<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Lagre</button>' });
  let via = 'sms';
  const to = $('#nm-to', p.body); to.onchange = () => { $('#nm-viaw', p.body).hidden = !to.value; $('[data-ok]', p.el).textContent = to.value ? 'Send' : 'Lagre'; };
  $$('[data-v]', p.body).forEach((b) => b.onclick = () => { via = b.dataset.v; $$('[data-v]', p.body).forEach((x) => x.classList.toggle('on', x === b)); });
  $('[data-x]', p.el).onclick = () => p.forceClose();
  setTimeout(() => $('#nm-t', p.body).focus(), 50);
  $('[data-ok]', p.el).onclick = () => {
    const text = $('#nm-t', p.body).value.trim(); if (!text) { toast('Skriv beskjeden'); return; }
    const st = load(); st.msgs = st.msgs || DEMO_MSGS;
    const v = to.value ? via : 'lagret';
    st.msgs.unshift({ id: uid(), to: to.value, from: $('#nm-from', p.body).value.trim(), phone: $('#nm-ph', p.body).value.trim(), text, via: v, at: 'i dag ' + new Date().toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }) });
    save(st); p.forceClose(); toast(v === 'lagret' ? 'Beskjeden er lagret' : `Forhåndsvisning: beskjeden ville blitt sendt til ${to.value} på ${v === 'sms' ? 'SMS' : 'e-post'}`); tab = 'beskjeder'; draw();
  };
}

// =========================== 2. E-post ===========================
function renderMail(body, st) {
  st.mail = st.mail || demoMail();
  const list = st.mail.filter((m) => !m.done);
  const cur = list.find((m) => m.id === st.mailSel) || list[0];
  body.innerHTML = `<div class="bo-mail">
    <div class="bo-mlist mt-card"><div class="bo-mh"><b>${esc(BOX)}</b><small>${list.length} ubehandlet</small></div>
      ${list.map((m) => `<button type="button" class="bo-mi${cur && m.id === cur.id ? ' on' : ''}" data-mid="${m.id}"><span><b>${esc(m.from)}</b><time>${esc(m.at)}</time></span><span>${esc(m.subject)}</span><small>${esc(m.text.replace(/\s+/g, ' ').slice(0, 70))}</small></button>`).join('') || '<p class="muted bo-empty">Innboksen er tom. Godt jobbet!</p>'}
      ${st.mail.some((m) => m.done) ? '<button type="button" class="btn sm bo-reset" id="bo-mreset">Hent eksempel-e-postene igjen</button>' : ''}
    </div>
    ${cur ? `<div class="bo-read mt-card">
      <div class="bo-rh"><h3>${esc(cur.subject)}</h3><small>Fra <b>${esc(cur.from)}</b> &lt;${esc(cur.email)}&gt; · ${esc(cur.at)}</small></div>
      <div class="bo-quick"><button type="button" class="btn sm" data-q="omv">Planlegg omvisning</button><button type="button" class="btn sm" data-q="mote">Opprett møte</button><button type="button" class="btn sm" data-q="fwd">Videresend</button></div>
      <div class="bo-txt">${esc(cur.text).replace(/\n/g, '<br>')}</div>
      <div class="bo-reply">
        <div class="bo-rrow"><label>Svar fra<select id="bo-from">${FROM.map((f) => `<option ${f === (st.from || BOX) ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label><span class="muted">Til: ${esc(cur.email)}</span></div>
        <textarea id="bo-rt" rows="7" placeholder="Skriv svaret …">${esc(cur.draft || '')}</textarea>
        <div class="bo-rrow"><button type="button" class="btn" id="bo-done">Ferdig uten svar</button><span class="spacer"></span><button type="button" class="btn primary or" id="bo-send">Send svar</button></div>
      </div></div>` : '<div class="bo-read mt-card"><p class="muted">Ingen e-post valgt.</p></div>'}
  </div>`;
  $$('[data-mid]', body).forEach((b) => b.onclick = () => { st.mailSel = b.dataset.mid; save(st); draw(); });
  const r = $('#bo-mreset', body); if (r) r.onclick = () => { st.mail = demoMail(); save(st); draw(); };
  if (!cur) return;
  const rt = $('#bo-rt'); rt.oninput = () => { cur.draft = rt.value; save(st); };
  $('#bo-from').onchange = (e) => { st.from = e.target.value; save(st); };
  const finish = (sent) => archiveDialog(cur, (folder) => { cur.done = true; cur.folder = folder; save(st); toast(`${sent ? 'Forhåndsvisning: svaret ville blitt sendt fra ' + (st.from || BOX) + '. ' : ''}Arkivert i «${folder}».`); draw(); });
  $('#bo-send').onclick = () => { if (!rt.value.trim()) { toast('Skriv et svar først'); rt.focus(); return; } finish(true); };
  $('#bo-done').onclick = () => finish(false);
  $$('[data-q]', body).forEach((b) => b.onclick = () => ({ omv: () => tourDialog(cur, st), mote: () => meetDialog(cur), fwd: () => forwardDialog(cur) })[b.dataset.q]());
}
function archiveDialog(m, done) {
  const p = popup({ title: 'Hvor skal e-posten arkiveres?', sub: `Mapper i ${BOX}`, size: 's',
    body: `<div class="bo-folders">${FOLDERS.map((f) => `<button type="button" class="bo-fo" data-f="${esc(f)}"><span aria-hidden="true">▸</span>${esc(f)}</button>`).join('')}</div>` });
  p.body.addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (!b) return; p.forceClose(); done(b.dataset.f); });
}
function nextWeekdays(n) { const out = []; const d = new Date(); while (out.length < n) { d.setDate(d.getDate() + 1); if (d.getDay() > 0 && d.getDay() < 6) out.push(ymd(d)); } return out; }
function tourDialog(m, st) {
  const days = nextWeekdays(8), times = ['10:00', '11:00', '13:00', '14:00'];
  const p = popup({ title: 'Planlegg omvisning', sub: `For ${m.from}`, size: 's',
    body: `<label>Dag<select id="bo-td">${days.map((d) => `<option value="${d}">${esc(longD(d))}</option>`).join('')}</select></label>
      <div class="bo-times">${times.map((t, i) => `<label><input type="radio" name="bo-tt" value="${t}" ${i === 0 ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
      <p class="muted small">I ferdig versjon legges omvisningen også i kalenderen.</p>`,
    foot: '<span class="spacer"></span><button type="button" class="btn primary or" data-ok>Lag svar</button>' });
  $('[data-ok]', p.el).onclick = () => {
    const d = $('#bo-td', p.body).value, t = (p.body.querySelector('[name="bo-tt"]:checked') || {}).value || '10:00';
    const first = m.from.split(' ')[0];
    m.draft = `Hei ${first}!\n\nSå hyggelig at du vil se fontenehuset. Velkommen på omvisning ${longD(d)} kl. ${t}.\n\nVi holder til i [adresse]. Spør etter resepsjonen når du kommer, så tar en av oss imot deg. Omvisningen tar omtrent en time, og du er velkommen til å bli med på lunsj etterpå.\n\nGi gjerne beskjed hvis tidspunktet ikke passer.\n\nVennlig hilsen\nFontenehuset`;
    save(st); p.forceClose(); toast('Svaret er klart: se over og send'); draw();
  };
}
function meetDialog(m) {
  const p = popup({ title: 'Opprett møte', sub: `Fra e-posten «${m.subject}»`, size: 's',
    body: `<label>Tittel<input id="bo-mt" value="${esc(m.subject)}"></label><label>Dag<select>${nextWeekdays(10).map((d) => `<option>${esc(longD(d))}</option>`).join('')}</select></label><label>Klokken<input type="time" value="10:00"></label>`,
    foot: '<span class="spacer"></span><button type="button" class="btn primary or" data-ok>Opprett</button>' });
  $('[data-ok]', p.el).onclick = () => { p.forceClose(); toast('Forhåndsvisning: møtet ville blitt lagt i Møter og kalenderen'); };
}
function forwardDialog(m) {
  const list = staff();
  const p = popup({ title: 'Videresend', sub: m.subject, size: 's',
    body: list.length ? `<label>Til<select id="bo-fw">${list.map((s) => `<option>${esc(s.name)} (${esc(roleOf(s.role)[1])})</option>`).join('')}</select></label><label>Melding (valgfritt)<textarea rows="3"></textarea></label>` : '<p class="muted">Legg inn ansatte under «Ansatte og roller» først.</p>',
    foot: `<span class="spacer"></span>${list.length ? '<button type="button" class="btn primary or" data-ok>Videresend</button>' : ''}` });
  const ok = $('[data-ok]', p.el); if (ok) ok.onclick = () => { const to = $('#bo-fw', p.body).value; p.forceClose(); toast(`Forhåndsvisning: e-posten ville blitt videresendt til ${to}`); };
}

// =========================== 3. Oppgaver ===========================
function renderTasks(body, st) {
  const tasks = st.tasks || DEFAULT_TASKS;
  const open = openTasks(st);
  const cyc = cycle(st);
  body.innerHTML = `<div class="bo-tasks">
    <div class="mt-card bo-tl">
      <div class="bo-bar"><h3>Dagens oppgaver</h3><span class="muted">${esc(longD(cyc))} · nye oppgaver hver dag kl. ${esc(st.resetAt || '07:00')}</span><span class="spacer"></span><button type="button" class="btn sm" id="bo-tcfg">${st.cfgOpen ? 'Lukk oppsett' : 'Sett opp faste oppgaver'}</button></div>
      ${open.length ? `<ul class="bo-todo">${open.map((t) => `<li data-tid="${t.id}"><label><input type="checkbox"><span>${esc(t.title)}</span></label></li>`).join('')}</ul>` : `<p class="bo-alldone">Alt er gjort for i dag. Nye oppgaver kommer kl. ${esc(st.resetAt || '07:00')}.</p>`}
      <small class="muted">Disse oppgavene vises bare her i Back Office, ikke i Oppgaver.</small>
    </div>
    ${st.cfgOpen ? `<div class="mt-card bo-cfg"><h3>Faste daglige oppgaver</h3>
      <label class="bo-reset">Nye oppgaver hver dag kl.<input type="time" id="bo-rt" value="${esc(st.resetAt || '07:00')}"></label>
      <ul class="bo-cl">${tasks.map((t) => `<li><input value="${esc(t.title)}" data-tt="${t.id}" maxlength="120"><button type="button" class="btn sm danger-txt" data-tdel="${t.id}" aria-label="Fjern">Fjern</button></li>`).join('')}</ul>
      <div class="bo-add"><input id="bo-tnew" placeholder="Ny fast oppgave …" maxlength="120"><button type="button" class="btn sm primary or" id="bo-tadd">Legg til</button></div>
      <button type="button" class="btn sm" id="bo-tre">Tilbakestill dagens liste</button></div>` : ''}
  </div>`;
  $('#bo-tcfg').onclick = () => { st.cfgOpen = !st.cfgOpen; save(st); draw(); };
  $$('[data-tid] input', body).forEach((cb) => cb.onchange = () => {
    const li = cb.closest('li'); li.classList.add('gone');
    setTimeout(() => { st.done = st.done || {}; st.done[li.dataset.tid] = cyc; save(st); draw(); }, 350);
  });
  if (!st.cfgOpen) return;
  $('#bo-rt').onchange = (e) => { st.resetAt = e.target.value || '07:00'; save(st); draw(); };
  $$('[data-tt]', body).forEach((i) => i.onchange = () => { st.tasks = tasks.map((t) => (t.id === i.dataset.tt ? { ...t, title: i.value.trim() || t.title } : t)); save(st); });
  $$('[data-tdel]', body).forEach((b) => b.onclick = () => { st.tasks = tasks.filter((t) => t.id !== b.dataset.tdel); save(st); draw(); });
  const add = () => { const v = $('#bo-tnew').value.trim(); if (!v) return; st.tasks = [...tasks, { id: uid(), title: v }]; save(st); draw(); $('#bo-tnew').focus(); };
  $('#bo-tadd').onclick = add; $('#bo-tnew').onkeydown = (e) => { if (e.key === 'Enter') add(); };
  $('#bo-tre').onclick = () => { st.done = {}; save(st); draw(); };
}

// =========================== Ansatte og roller (ekte) ===========================
function staffDialog() {
  const p = popup({ title: 'Ansatte og roller', sub: 'Dette er det eneste ekte i Back Office: listen lagres for hele huset. Ansatte vises med farget ramme i søket og telles ikke i oppmøterapportene.', size: 'm', body: '<div id="bo-sd"></div>',
    foot: '<button type="button" class="btn" id="bo-simp">Hent brukerne i Kontor</button><span class="spacer"></span><button type="button" class="btn primary or" data-ok>Ferdig</button>' });
  const host = $('#bo-sd', p.body);
  const drawS = () => {
    const list = staff();
    host.innerHTML = `${list.length ? `<ul class="bo-sl">${list.map((s) => `<li style="--rc:${roleOf(s.role)[2]}"><input value="${esc(s.name)}" data-sn="${s.id}" maxlength="80"><select data-sr="${s.id}">${ROLES.map((r) => `<option value="${r[0]}" ${s.role === r[0] ? 'selected' : ''}>${esc(r[1])}</option>`).join('')}</select><button type="button" class="btn sm danger-txt" data-sx="${s.id}">Fjern</button></li>`).join('')}</ul>` : '<p class="muted">Ingen ansatte lagt inn ennå.</p>'}
      <div class="bo-add"><input id="bo-sname" placeholder="Navn på ansatt" maxlength="80"><select id="bo-srole">${ROLES.map((r) => `<option value="${r[0]}" ${r[0] === 'ansatt' ? 'selected' : ''}>${esc(r[1])}</option>`).join('')}</select><button type="button" class="btn primary or" id="bo-sadd">Legg til</button></div>`;
    $$('[data-sn]', host).forEach((i) => i.onchange = () => saveStaff(staff().map((s) => (s.id === i.dataset.sn ? { ...s, name: i.value.trim() || s.name } : s))));
    $$('[data-sr]', host).forEach((i) => i.onchange = () => { saveStaff(staff().map((s) => (s.id === i.dataset.sr ? { ...s, role: i.value } : s))); drawS(); });
    $$('[data-sx]', host).forEach((b) => b.onclick = () => { saveStaff(staff().filter((s) => s.id !== b.dataset.sx)); drawS(); });
    const add = () => { const n = $('#bo-sname', host).value.trim(); if (!n) return; saveStaff([...staff(), { id: uid(), name: n, role: $('#bo-srole', host).value }]); drawS(); $('#bo-sname', host).focus(); };
    $('#bo-sadd', host).onclick = add; $('#bo-sname', host).onkeydown = (e) => { if (e.key === 'Enter') add(); };
  };
  drawS();
  $('#bo-simp', p.el).onclick = () => {
    const have = new Set(staff().map((s) => s.name.toLowerCase()));
    const add = people.members().filter((m) => !have.has(m.display_name.toLowerCase())).map((m) => ({ id: uid(), name: m.display_name, role: m.role === 'admin' ? 'leder' : 'ansatt' }));
    saveStaff([...staff(), ...add]); toast(add.length ? `${add.length} lagt til – sjekk rollene` : 'Alle brukerne er allerede med'); drawS();
  };
  $('[data-ok]', p.el).onclick = () => { p.forceClose(); draw(); };
}

// =========================== Registrer nytt medlem ===========================
// Etter papirskjemaet «Nytt medlem» og «Taushetserklæring». Lagres ingen steder.
function newMember() {
  const ch = (n, l) => `<label class="bo-ch"><input type="checkbox" name="${n}"><span>${esc(l)}</span></label>`;
  const deps = (ctx.deps && ctx.deps.length ? ctx.deps.map((d) => d.name) : ['Admin', 'Nørds', 'Kjøkken', 'Studie']);
  const body = `<div class="bo-form">
    <div class="bo-demo">Forhåndsvisning: skjemaet lagres ingen steder. Bruk gjerne oppdiktede opplysninger når du prøver det.</div>
    <section><h3>Kontaktinformasjon</h3><div class="bo-g3">
      <label>Fornavn<input name="fn" autocomplete="off"></label><label>Mellomnavn<input name="mn" autocomplete="off"></label><label>Etternavn<input name="ln" autocomplete="off"></label>
      <label>Telefon<input name="tel" inputmode="tel" autocomplete="off"></label><label class="s2">E-post<input name="mail" type="email" autocomplete="off"></label>
      <label class="s2">Adresse<input name="adr" autocomplete="off"></label><label>Postnummer<input name="pnr" inputmode="numeric" maxlength="4" autocomplete="off"></label>
      <label>Fødselsdato<input name="fd" placeholder="DD.MM.ÅÅÅÅ" autocomplete="off"></label>
      <div class="s2"><span class="bo-lbl">Kjønn</span><div class="bo-opts">${['Kvinne', 'Mann', 'Transperson', 'Ikke-binær', 'Ikke oppgitt'].map((k) => `<label class="bo-ch"><input type="radio" name="kj" value="${k}"><span>${k}</span></label>`).join('')}</div></div>
    </div></section>
    <section><h3>Reachout</h3>
      ${ch('reach', 'Jeg ønsker å bli kontaktet av fontenehuset dersom jeg blir borte fra huset')}
      <div class="bo-g3"><div class="s2"><span class="bo-lbl">Jeg foretrekker å bli kontaktet på</span><div class="bo-opts">${['Telefon', 'SMS', 'E-post'].map((k) => ch('rv', k)).join('')}<label class="bo-ch"><span>Annet:</span><input name="rvx" class="bo-inl"></label></div></div>
      <label>Antall dager (7–30)<input name="days" type="number" min="7" max="30" value="14"></label></div>
      <span class="bo-lbl">Hvis jeg blir dårlig på huset, kan dere kontakte</span>
      <div class="bo-g3"><label>Navn<input name="pn" autocomplete="off"></label><label>Telefon<input name="pt" inputmode="tel" autocomplete="off"></label><label>Relasjon<input name="pr" autocomplete="off"></label></div>
    </section>
    <div class="bo-two"><section><h3>Samtykker og reservasjoner</h3>
      ${ch('nb', 'Jeg ønsker å motta nyhetsbrev på e-post')}${ch('bd', 'Jeg ønsker å bli gratulert med dagen på bursdagen min')}${ch('bk', 'Jeg ønsker å motta et bursdagskort på dagen min')}${ch('foto', 'Jeg samtykker til at bilder som tas av meg kan brukes til markedsføring')}</section>
      <section><h3>SMS</h3>${ch('si', 'Jeg ønsker viktig info for medlemmer')}${ch('se', 'Jeg ønsker å få invitasjon til arrangementer')}
      <span class="bo-lbl">Jeg ønsker info fra avdelingene</span><div class="bo-opts">${deps.map((d) => ch('sd', d)).join('')}</div></section></div>
    <section><h3>Taushetserklæring</h3>
      <details class="bo-tau"><summary>Les taushetserklæringen</summary>
        <p><b>Hvem den gjelder for:</b> medlemmer, medarbeidere og andre tillitsvalgte (for eksempel studenter og styremedlemmer) som i sin rolle er veiledere eller på annen måte involvert i andres personlige opplysninger, på nett eller papir.</p>
        <p><b>Omfang:</b> helse- og sykdomsforhold, følelsesliv, livssyn og religion, familieforhold og slektskap, utdanning, holdninger, arbeid og økonomi, fødested, personnummer, statsborgerskap, yrke, bosted og arbeidssted, og annet der videreformidling kan skade den det gjelder.</p>
        <p><b>Erklæring:</b> Jeg forplikter meg til ikke å bruke, åpenbare, utlevere eller på annen måte gjøre tilgjengelig for uvedkommende personlige opplysninger jeg blir kjent med som medlem, frivillig eller ansatt ved Fontenehuset Sarpsborg. Jeg vil vise aktsomhet i omtale av andre forhold jeg blir kjent med. Jeg er klar over straffelovens kapittel 21, at brudd kan gi straffeansvar og få konsekvenser for medlemskapet eller engasjementet, og at taushetsplikten gjelder også etter at engasjementet er avsluttet.</p>
      </details>
      ${ch('taus', 'Jeg har lest og forstått taushetserklæringen')}</section>
    <section><h3>Medlemskap</h3>
      ${ch('ok', 'Jeg bekrefter at jeg har hatt en omvisning og minst to besøksdager på huset, og samtykker til at Fontenehuset Sarpsborg lagrer informasjonen i skjemaet fysisk og elektronisk.')}
      <div class="bo-g3"><label>Dato<input type="date" name="dt" value="${ymd(new Date())}"></label><label class="s2">Medarbeider / medlem som tok imot<select name="by"><option value="">Velg …</option>${staff().map((s) => `<option>${esc(s.name)}</option>`).join('')}</select></label></div>
      <span class="bo-lbl">Signatur</span><div class="bo-sig"><canvas width="600" height="140"></canvas><button type="button" class="btn sm" id="bo-sigx">Tøm</button></div>
    </section></div>`;
  const p = popup({ title: 'Registrer nytt medlem', sub: 'Etter papirskjemaet «Nytt medlem» og taushetserklæringen', size: 'l', cls: 'bo-pop', body,
    foot: '<small class="muted">Ingenting lagres. Personen vises i oppmøtelista til du laster siden på nytt.</small><span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Registrer (forhåndsvisning)</button>' });
  // signaturfelt
  const cv = $('canvas', p.body), g = cv.getContext('2d'); let drawing = false;
  g.lineWidth = 2.2; g.lineCap = 'round'; g.strokeStyle = '#1d2b36';
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  cv.addEventListener('pointerdown', (e) => { drawing = true; cv.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...pos(e)); });
  cv.addEventListener('pointermove', (e) => { if (!drawing) return; g.lineTo(...pos(e)); g.stroke(); });
  cv.addEventListener('pointerup', () => { drawing = false; });
  $('#bo-sigx', p.body).onclick = () => g.clearRect(0, 0, cv.width, cv.height);
  $('[data-x]', p.el).onclick = () => p.forceClose();
  $('[data-ok]', p.el).onclick = () => {
    const f = (n) => (p.body.querySelector(`[name="${n}"]`) || {});
    const name = [f('fn').value, f('ln').value].map((x) => (x || '').trim()).filter(Boolean).join(' ');
    if (!name) { toast('Skriv fornavn og etternavn'); f('fn').focus && f('fn').focus(); return; }
    if (!f('taus').checked || !f('ok').checked) { toast('Kryss av for taushetserklæringen og medlemskapet'); return; }
    extraMembers.push({ id: 'x' + uid(), name, kind: 'medlem', since: new Date().getFullYear(), isNew: true });
    p.forceClose(); toast(`Forhåndsvisning: ${name} er registrert (lagres ikke)`); tab = 'oppmote'; draw();
  };
}
