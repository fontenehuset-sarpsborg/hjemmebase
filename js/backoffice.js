// BACK OFFICE – FORHÅNDSVISNING (#/backoffice)
// Viser hvordan resepsjonens bakrom kan bli: oppmøte, fellespostkasse, faste daglige oppgaver og notater,
// pluss «Registrer nytt medlem». INGENTING her er koblet til noe:
//   - medlemmer, e-poster og notater er oppdiktet (navnene under er laget, og alle adresser slutter på eksempel.no)
//   - oppmøte, oppgaver og notater lagres bare i denne nettleseren (localStorage), og skjemaet for nytt medlem
//     lagres ingen steder (bare i minnet til siden lastes på nytt), så ekte opplysninger aldri blir liggende
//   - det eneste ekte er listen over ansatte og roller, som lagres i husets innstillinger (backofficeStaff)
// Tillegget kan fjernes ved å slette denne filen, css/backoffice.css og linjene merket BACKOFFICE i app.js og shell.js.
import * as S from './meetstore.js';
import * as people from './people.js';
import { $, $$, esc, toast, uid } from './ui.js';
import { popup } from './modal.js';
import * as api from './api.js';

let ctx, tab = 'oppmote';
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

export async function show(c) {
  ctx = c;
  await S.load(ctx.house.id);
  await people.load(ctx.house.id).catch(() => null);
  ctx.deps = await api.listDepartments(ctx.house.id).catch(() => []);
  const p = location.hash.split('/')[2]; if (['oppmote', 'epost', 'oppgaver', 'notater'].includes(p)) tab = p;
  draw();
}

function draw() {
  const st = load();
  const mails = (st.mail || demoMail()).filter((m) => !m.done);
  const left = openTasks(st).length;
  ctx.root.innerHTML = `<div class="mt bo">
    <div class="dp-head"><div><div class="eyebrow">Resepsjon</div><h1 class="mt-h1">Back Office</h1></div><span class="spacer"></span>
      <button type="button" class="btn" id="bo-staff" data-mob-more="Ansatte og roller">Ansatte og roller</button><button type="button" class="btn primary or" id="bo-new">+ Registrer nytt medlem</button></div>
    <div class="bo-demo" role="note"><b>Forhåndsvisning – ikke i bruk ennå.</b> Slik kan Back Office bli. Ingenting er koblet til WinOrg, e-post eller rapportene. Medlemmer, e-poster og notater er oppdiktet og lagres bare i denne nettleseren. Bare listen over ansatte og roller er ekte.</div>
    <div class="seg bo-tabs" role="tablist">
      ${[['oppmote', 'Oppmøte', 0], ['epost', 'E-post', mails.length], ['oppgaver', 'Oppgaver', left], ['notater', 'Notater', 0]].map(([k, l, n]) => `<a href="#/backoffice/${k}" class="${tab === k ? 'on' : ''}" data-bt="${k}">${l}${n ? ` <i class="bo-badge">${n}</i>` : ''}</a>`).join('')}
    </div>
    <div id="bo-body"></div></div>`;
  $$('[data-bt]').forEach((a) => a.onclick = (e) => { e.preventDefault(); tab = a.dataset.bt; history.replaceState(null, '', `#/backoffice/${tab}`); draw(); });
  $('#bo-staff').onclick = staffDialog;
  $('#bo-new').onclick = newMember;
  const body = $('#bo-body');
  ({ oppmote: renderAttendance, epost: renderMail, oppgaver: renderTasks, notater: renderNotes })[tab](body, st);
}

// =========================== 1. Oppmøte ===========================
function personCard(p, on) {
  const r = p.kind === 'ansatt' ? roleOf(p.role) : null;
  return `<button type="button" class="bo-p${r ? ' staff' : ''}${on ? ' on' : ''}" data-pid="${esc(p.id)}" ${r ? `style="--rc:${r[2]}"` : ''}>
    <span class="bo-av" aria-hidden="true">${esc(p.name.split(' ').map((x) => x[0]).slice(0, 2).join(''))}</span>
    <span class="bo-pn"><b>${esc(p.name)}</b><small>${r ? esc(r[1]) : p.isNew ? 'Nytt medlem (i dag)' : `Medlem siden ${p.since}`}</small></span>
    <span class="bo-ck" aria-hidden="true">${on ? '✓' : ''}</span></button>`;
}
function renderAttendance(body, st) {
  const date = st.attDate || yesterday();
  const reg = new Set(((st.att || {})[date]) || []);
  const q = (st.attQ || '').toLowerCase();
  const list = allPeople().filter((p) => !q || p.name.toLowerCase().includes(q));
  const regP = allPeople().filter((p) => reg.has(p.id));
  const nm = regP.filter((p) => p.kind !== 'ansatt'), ns = regP.filter((p) => p.kind === 'ansatt');
  body.innerHTML = `<div class="bo-att">
    <div class="bo-col">
      <div class="bo-bar"><label class="bo-date">Oppmøte for<input type="date" id="bo-d" value="${date}" max="${ymd(new Date())}"></label><span class="muted">${esc(longD(date))}</span></div>
      <label class="bo-search"><input type="search" id="bo-q" placeholder="Søk etter navn …" value="${esc(st.attQ || '')}" autocomplete="off"></label>
      <div class="bo-legend">${ROLES.map((r) => `<span><i style="border-color:${r[2]}"></i>${esc(r[1])}</span>`).join('')}<span><i class="m"></i>Medlem</span></div>
      <div class="bo-grid">${list.map((p) => personCard(p, reg.has(p.id))).join('') || '<p class="muted">Ingen treff.</p>'}</div>
    </div>
    <aside class="bo-side mt-card">
      <h3>Registrert ${esc(longD(date))}</h3>
      <div class="bo-sum"><div><b>${nm.length}</b><small>medlemmer<br>telles i rapporten</small></div><div class="s"><b>${ns.length}</b><small>ansatte<br>telles ikke</small></div></div>
      ${nm.length ? `<ul class="bo-ul">${nm.map((p) => `<li>${esc(p.name)}</li>`).join('')}</ul>` : '<p class="muted">Trykk på et personkort for å registrere oppmøte.</p>'}
      ${ns.length ? `<div class="bo-sh">Ansatte</div><ul class="bo-ul s">${ns.map((p) => `<li style="--rc:${roleOf(p.role)[2]}">${esc(p.name)}</li>`).join('')}</ul>` : ''}
      <button type="button" class="btn primary or wide" id="bo-sendatt" ${nm.length ? '' : 'disabled'}>Send til rapporten</button>
      <small class="muted">Forhåndsvisning: knappen sender ingenting.</small>
    </aside></div>`;
  $('#bo-d').onchange = (e) => { st.attDate = e.target.value; save(st); draw(); };
  const qi = $('#bo-q'); qi.oninput = () => { st.attQ = qi.value; save(st); const pos = qi.selectionStart; draw(); const n = $('#bo-q'); n.focus(); n.setSelectionRange(pos, pos); };
  $$('[data-pid]', body).forEach((b) => b.onclick = () => {
    st.att = st.att || {}; const s = new Set(st.att[date] || []);
    if (s.has(b.dataset.pid)) s.delete(b.dataset.pid); else s.add(b.dataset.pid);
    st.att[date] = [...s]; save(st); draw();
  });
  $('#bo-sendatt').onclick = () => toast(`Forhåndsvisning: ${nm.length} medlemmer ville blitt sendt til månedsrapporten. Ansatte telles ikke.`);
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

// =========================== 4. Notater ===========================
const DEMO_NOTES = [
  { id: 'n1', title: 'Rutine for telefonsvarer', text: 'Sjekk telefonsvareren hver morgen og etter lunsj. Skriv beskjeder i boka ved telefonen og gi dem videre samme dag.', at: '2026-12-01' },
  { id: 'n2', title: 'Nøkler og alarm', text: 'Reservenøkkel til møterommet ligger i skuffen i resepsjonen. Alarmkoden får du av daglig leder.', at: '2026-11-20' },
  { id: 'n3', title: 'Omvisning – huskeliste', text: '1. Ta imot i resepsjonen\n2. Vis enhetene\n3. Fortell om arbeidsdagen\n4. Tilby lunsj\n5. Avtal ny dag', at: '2026-11-02' },
];
function renderNotes(body, st) {
  st.notes = st.notes || DEMO_NOTES;
  const cur = st.notes.find((n) => n.id === st.noteSel) || st.notes[0];
  body.innerHTML = `<div class="bo-notes">
    <div class="mt-card bo-nl"><button type="button" class="btn primary or wide" id="bo-nnew">+ Nytt notat</button>
      ${st.notes.slice().sort((a, b) => (b.at || '').localeCompare(a.at || '')).map((n) => `<button type="button" class="bo-ni${cur && n.id === cur.id ? ' on' : ''}" data-nid="${n.id}"><b>${esc(n.title || 'Uten tittel')}</b><small>${esc((n.text || '').replace(/\s+/g, ' ').slice(0, 60))}</small></button>`).join('')}</div>
    ${cur ? `<div class="mt-card bo-ne"><input id="bo-nt" value="${esc(cur.title)}" placeholder="Tittel" maxlength="120"><textarea id="bo-nx" rows="14" placeholder="Skriv notatet …">${esc(cur.text || '')}</textarea>
      <div class="bo-rrow"><small class="muted">Lagres i denne nettleseren mens du skriver (forhåndsvisning).</small><span class="spacer"></span><button type="button" class="btn sm danger-txt" id="bo-ndel">Slett</button></div></div>` : ''}
  </div>`;
  $('#bo-nnew').onclick = () => { const n = { id: uid(), title: '', text: '', at: ymd(new Date()) }; st.notes.push(n); st.noteSel = n.id; save(st); draw(); $('#bo-nt').focus(); };
  $$('[data-nid]', body).forEach((b) => b.onclick = () => { st.noteSel = b.dataset.nid; save(st); draw(); });
  if (!cur) return;
  const upd = () => { cur.title = $('#bo-nt').value; cur.text = $('#bo-nx').value; cur.at = ymd(new Date()); save(st); const it = $(`[data-nid="${cur.id}"]`); if (it) it.innerHTML = `<b>${esc(cur.title || 'Uten tittel')}</b><small>${esc(cur.text.replace(/\s+/g, ' ').slice(0, 60))}</small>`; };
  $('#bo-nt').oninput = upd; $('#bo-nx').oninput = upd;
  $('#bo-ndel').onclick = () => { if (!confirm('Slette notatet?')) return; st.notes = st.notes.filter((n) => n.id !== cur.id); st.noteSel = null; save(st); draw(); };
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
