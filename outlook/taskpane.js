// Panelet som åpnes fra «Legg i Kontor» i Outlook.
// Møteinvitasjon: leser tittel, tid, Teams-lenke og beskrivelse og lager et Teams-møte i Kontor.
// E-post: deler tråden opp i meldinger (js/mailthread.js) og lagrer den som en samtale på en kontaktperson,
// og som standard også på bedriften (DIALOG, 020).
// «Legg til kontakt» (?mode=kontakt): lager et kontaktkort fra avsenderen (navn, e-post, telefon fra signaturen, bedrift).
// «Opprett arrangement» (?mode=arr): lager et arrangement (js/events.js) fra avtalen eller e-posten du står i.
// Ingenting sendes andre steder enn til Kontor sin egen database.
import * as api from '../js/api.js';
import * as S from '../js/meetstore.js';
import { splitThread, mergeMsgs } from '../js/mailthread.js';
import { matchCards, cidsOf } from '../js/dialog.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const APP = 'https://kontor.fontenehusetsarpsborg.no/';
const uid = () => Math.random().toString(36).slice(2, 10);
const MODE = new URLSearchParams(location.search).get('mode') || '';
const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const DAG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];

// ---------- lese invitasjonen ----------
const TEAMS = /https:\/\/teams\.(?:microsoft|live)\.com\/(?:l\/meetup-join|meet|l\/meet)\/[^\s<>"')\]]+/i;
/** Fra rå felt til det Kontor trenger. Eksportert for testing. */
export function parseInvite({ subject, start, end, body, organizer }) {
  const text = (body || '').replace(/\r/g, '');
  const m = text.match(TEAMS);
  // beskrivelsen er teksten før Teams-blokken (streker, «Microsoft Teams», «Bli med»)
  let desc = text.split(/\n_{5,}|\n-{8,}|\nMicrosoft Teams(?: meeting| møte|-møte)?\s*\n|\n(?:Join|Bli med)[^\n]*(?:meeting|møtet)/i)[0];
  desc = desc.replace(TEAMS, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 3000);
  const s = start ? new Date(start) : null, e = end ? new Date(end) : null;
  const pad = (n) => String(n).padStart(2, '0');
  return {
    title: (subject || '').replace(/^(?:SV|RE|VS|FW|FWD|Invitasjon|Invitation|Oppdatert invitasjon|Updated invitation):\s*/i, '').trim() || 'Teams-møte',
    date: s ? `${s.getFullYear()}-${pad(s.getMonth() + 1)}-${pad(s.getDate())}` : '',
    time: s ? `${pad(s.getHours())}:${pad(s.getMinutes())}` : '',
    duration: s && e ? Math.max(5, Math.round((e - s) / 60000)) : 60,
    url: m ? m[0] : '',
    desc,
    organizer: organizer || '',
  };
}
const asyncGet = (f) => new Promise((res) => { try { f.getAsync((r) => res(r.status === 'succeeded' ? r.value : null)); } catch { res(null); } });
/** Leser fra Outlook – både lesevisning (invitasjon du har fått) og redigering (møte du selv har laget) */
async function readItem() {
  const it = Office.context.mailbox.item;
  if (!it) return null;
  const val = async (x) => (x && typeof x === 'object' && typeof x.getAsync === 'function' ? asyncGet(x) : x);
  const subject = await val(it.subject);
  const start = await val(it.start), end = await val(it.end);
  const body = await new Promise((res) => it.body.getAsync(Office.CoercionType.Text, (r) => res(r.status === 'succeeded' ? r.value : '')));
  const org = await val(it.organizer);
  if (MODE === 'arr') {
    const loc = await val(it.location);
    if (!start) return { arr: true, fromMail: true, subject: subject || '', title: '', date: '', time: '', location: '', desc: '', end: null };   // e-post: tomme felt, fylles inn for hånd
    const inv = parseInvite({ subject, start, end, body, organizer: '' });
    return { arr: true, ...inv, location: typeof loc === 'string' ? loc : '', end: end ? new Date(end) : null };
  }
  if (!start) {
    // vanlig e-post: lagres som samtale (DIALOG, 020)
    const from = await val(it.from);
    const ad = (x) => ({ name: x.displayName || '', email: (x.emailAddress || '').toLowerCase() });
    const to = ((await val(it.to)) || []).map(ad), cc = ((await val(it.cc)) || []).map(ad);
    if (!from) return { notMeeting: true, subject };
    // vedlegg: bare navn og størrelse (filen ligger i Outlook); bilder i selve teksten tas ikke med
    const att = (it.attachments || []).filter((a) => !a.isInline).map((a) => ({ name: a.name, size: a.size || 0 }));
    // lenke som åpner e-posten i Outlook på nett – virker for den som lagret (det er den personens postkasse)
    const link = it.itemId ? `https://outlook.office.com/owa/?ItemID=${encodeURIComponent(it.itemId)}&exvsurl=1&viewmodel=ReadMessageItem` : '';
    return { mail: true, subject: subject || '', body, from: ad(from), to, cc, att, link, mid: it.internetMessageId || '',
      at: it.dateTimeCreated ? new Date(it.dateTimeCreated).toISOString() : new Date().toISOString(), threadKey: it.conversationId || '' };
  }
  return parseInvite({ subject, start, end, body, organizer: org && (org.displayName || org.emailAddress) });
}

// ---------- visning ----------
const fmtDate = (d) => { if (!d) return ''; const [y, m, dd] = d.split('-').map(Number); const x = new Date(y, m - 1, dd); return `${DAG[x.getDay()]} ${dd}. ${MND[m - 1]}${y !== new Date().getFullYear() ? ' ' + y : ''}`; };
function show(html) { $('#app').innerHTML = html; }
function err(e) { const el = $('#msg'); if (el) { el.textContent = e.message || String(e); el.className = 'msg err'; } }

function loginView(inv) {
  show(`<h1>Logg inn i Kontor</h1><p class="muted">Første gang må du logge inn her i Outlook. Etterpå husker den deg.</p>
    <label>E-post<input type="email" id="em" placeholder="navn@fontenehusetsarpsborg.no" autocomplete="email"></label>
    <button class="primary" id="send">Send kode</button>
    <div id="codebox" hidden><label>Koden fra e-posten<input type="text" id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10"></label><button class="primary" id="ok">Logg inn</button></div>
    <p id="msg" class="msg"></p>`);
  $('#send').onclick = async () => {
    const em = $('#em').value.trim(); if (!em) return;
    try { $('#send').disabled = true; await api.sendCode(em); $('#codebox').hidden = false; $('#code').focus(); $('#msg').textContent = 'Sjekk e-posten din for koden.'; $('#msg').className = 'msg'; } catch (e) { err(e); } finally { $('#send').disabled = false; }
  };
  $('#ok').onclick = async () => {
    try { api.setRemember(true); await api.verifyCode($('#em').value.trim(), $('#code').value.trim()); start(inv); } catch (e) { err(e); }
  };
}

async function mainView(inv, me) {
  await S.load(me.house_id);
  const key = `${inv.title}|${inv.date}|${inv.time}`;
  const dup = S.listMeetings().find((x) => x.outlookKey === key || (x.type === 'teams' && x.date === inv.date && (x.title || '') === inv.title));
  show(`<div class="who">${esc(me.house_name || '')} · <a href="#" id="out">logg ut</a></div>
    <div class="card">
      <div class="k">Teams-møte</div>
      <h1>${esc(inv.title)}</h1>
      <p class="when">${esc(fmtDate(inv.date))}${inv.time ? ` kl. ${esc(inv.time)}` : ''} · ${inv.duration} min</p>
      ${inv.organizer ? `<p class="muted">Invitert av ${esc(inv.organizer)}</p>` : ''}
      <p class="${inv.url ? 'ok' : 'muted'}">${inv.url ? '✓ Teams-lenke funnet' : 'Fant ingen Teams-lenke i invitasjonen'}</p>
      ${inv.desc ? `<details><summary>Beskrivelse (${inv.desc.length > 300 ? 'vis' : 'tas med'})</summary><pre>${esc(inv.desc)}</pre></details>` : ''}
    </div>
    ${dup ? `<p class="msg">Dette møtet finnes allerede i Kontor.</p><a class="btn primary" target="_blank" rel="noopener" href="${APP}#/moter/m/${dup.id}">Åpne i Kontor</a>`
      : '<button class="primary big" id="add">Legg i Kontor</button>'}
    <p id="msg" class="msg"></p>`);
  $('#out').onclick = async (e) => { e.preventDefault(); await api.signOut(); start(inv); };
  const add = $('#add');
  if (add) add.onclick = async () => {
    add.disabled = true; add.textContent = 'Lager møtet …';
    try {
      const paras = inv.desc ? inv.desc.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') : '';
      const blocks = [];
      if (paras || inv.organizer) blocks.push({ id: uid(), kind: 'notat', title: 'Fra invitasjonen', doc: [{ id: uid(), t: 'tekst', html: (inv.organizer ? `<p>Invitert av ${esc(inv.organizer)}</p>` : '') + paras }] });
      blocks.push({ id: uid(), kind: 'notat', title: 'Egne notater' });
      const mm = S.newMeeting('teams', inv.date || S.ymd(new Date()), { title: inv.title, time: inv.time || '10:00', duration: inv.duration, teamsUrl: inv.url, blocks, images: [], planBegun: true, outlookKey: key, preparedBy: me.display_name || me.email });
      S.saveMeeting(mm);
      await S.flushSaves();
      show(`<div class="done"><div class="check">✓</div><h1>Lagt i Kontor</h1><p>${esc(inv.title)}<br><span class="muted">${esc(fmtDate(inv.date))} kl. ${esc(inv.time)}</span></p>
        <a class="btn primary big" target="_blank" rel="noopener" href="${APP}#/moter/m/${mm.id}/plan">Åpne i Kontor</a>
        <p class="muted small">Møtet ligger under Møter. På møtedagen trykker du Start og har Teams-lenken, skjermbilder og notater samlet.</p></div>`);
    } catch (e) { add.disabled = false; add.textContent = 'Legg i Kontor'; err(e); }
  };
}

// ---------- e-post → samtale i Kontor (DIALOG, 020) ----------
const OURS = /@fontenehuset/i;
const cleanSubj = (s) => String(s || '').replace(/^(?:(?:SV|RE|VS|FW|FWD|Aw|Antw)\s*:\s*)+/i, '').trim() || 'E-post';
async function mailView(mail, me) {
  if (me.role === 'medlem') { show('<h1>Bare for ansatte</h1><p class="muted">Samtaler kan bare lagres av ansatte.</p>'); return; }
  await S.load(me.house_id);
  // Tråden deles opp; den øverste meldingen er den nye. Bare den får Outlook-lenke, vedlegg og id.
  const parts = splitThread(mail.body, { ...mail.from, at: mail.at, to: mail.to, cc: mail.cc });
  const newest = { ...parts[parts.length - 1], mid: mail.mid, att: mail.att, link: mail.link ? { [String(me.email).toLowerCase()]: mail.link } : {} };
  const history = parts.slice(0, -1).filter((m) => m.at); // sitater uten dato tas ikke med (kan ikke sorteres)
  const prev = mail.threadKey ? S.listItems('convo').find((v) => v.threadKey === mail.threadKey) : null;
  const all = mergeMsgs(prev ? prev.msgs || [] : [], [...history, newest]);
  const added = all.length - (prev ? (prev.msgs || []).length : 0);
  const addrs = []; all.forEach((m) => [{ name: m.name, email: m.email }, ...(m.to || []), ...(m.cc || [])].forEach((a) => { if (a.email && !addrs.some((x) => x.email === a.email)) addrs.push(a); }));
  const hit = matchCards(addrs);
  const cids = [...new Set([...(prev ? cidsOf(prev) : []), ...hit.contactIds])];
  const people = cids.map((id) => S.getContact(id)).filter(Boolean);
  const viaOrgs = [...new Set(people.map((c) => c.orgId).filter(Boolean))].map((id) => S.getItem('org', id)).filter(Boolean);
  const direct = hit.orgIds.map((id) => S.getItem('org', id)).filter(Boolean);
  const pending = !people.length && !direct.length;
  const ext = addrs.filter((a) => !OURS.test(a.email));
  show(`<div class="who">${esc(me.house_name || '')} · <a href="#" id="out">logg ut</a></div>
    <div class="card"><div class="k">E-post</div><h1>${esc(cleanSubj(mail.subject))}</h1>
      <p class="ok">${prev ? (added ? `✓ ${added} ${added === 1 ? 'ny melding' : 'nye meldinger'} legges til (${all.length} i alt)` : '✓ Denne meldingen er lagret fra før') : `✓ ${all.length} ${all.length === 1 ? 'melding' : 'meldinger'} i tråden`}${mail.att.length ? ` · ${mail.att.length} vedlegg` : ''}</p>
      <p class="tags">${ext.slice(0, 12).map((a) => `<span class="tag${people.some((c) => (c.email || '').toLowerCase() === a.email) ? ' on' : ''}" title="${esc(a.email)}">${esc(a.name || a.email)}</span>`).join('')}${ext.length > 12 ? `<span class="tag">+${ext.length - 12}</span>` : ''}</p></div>
    ${pending ? `<div class="card warn"><b>Ingen kort har disse adressene.</b>
        <button class="big" id="mkc" type="button">Opprett kontakt</button>
        <p class="muted small">Lag kontaktkortet først (navn, e-post, telefon, bedrift), så legges tråden på det. Eller la den gå til Kontakter › «Venter på behandling».</p>
        <label>Eller legg den på en kontakt nå<select id="who"><option value="">Venter på behandling</option>${S.listContacts().slice().sort((x, y) => (x.name || '').localeCompare(y.name || '', 'nb')).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label></div>`
      : `<div class="card"><div class="k">Legges på</div><p class="tags">${people.map((c) => `<span class="tag on">${esc(c.name)}</span>`).join('')}${direct.map((o) => `<span class="tag on">${esc(o.name)}</span>`).join('')}</p>
        ${viaOrgs.length ? `<label class="chk"><input type="checkbox" id="toorg" ${!prev || prev.share !== 'person' ? 'checked' : ''}><span>Vis også på ${viaOrgs.map((o) => `<b>${esc(o.name)}</b>`).join(' og ')}</span></label>` : ''}</div>`}
    <button class="primary big" id="save" ${prev && !added ? 'disabled' : ''}>${prev ? 'Legg til i samtalen' : 'Lagre samtalen i Kontor'}</button>
    <p class="muted small">Bare meldingen du står i (og eldre svar som er sitert i den) lagres. Ikke lagre e-poster med helseopplysninger eller som handler om enkeltmedlemmer.</p>
    <p id="msg" class="msg"></p>`);
  $('#out').onclick = async (e) => { e.preventDefault(); await api.signOut(); start(mail); };
  const mk = $('#mkc'); if (mk) mk.onclick = () => contactView(mail, me, { after: () => mailView(mail, me) }).catch(err);
  $('#save').onclick = async () => {
    const b = $('#save'); b.disabled = true; b.textContent = 'Lagrer …';
    try {
      const pick = $('#who') && $('#who').value;
      const ids = pick ? [pick] : cids;
      const toorg = $('#toorg');
      const convo = { ...(prev || { id: uid(), type: 'mail', created: S.now(), by: me.email, byName: me.display_name || me.email }),
        subject: cleanSubj(mail.subject), contactIds: ids, contactId: ids[0] || null, orgIds: [...new Set([...((prev && prev.orgIds) || []), ...hit.orgIds])], orgId: null,
        share: toorg && !toorg.checked ? 'person' : 'org', pending: !ids.length && !direct.length, msgs: all,
        threadKey: mail.threadKey || (prev && prev.threadKey) || '', last: (all[all.length - 1] || {}).at || mail.at };
      S.saveItem('convo', convo);
      await S.flushSaves();
      const where = convo.pending ? 'Venter på behandling' : [...ids.map((id) => (S.getContact(id) || {}).name), ...direct.map((o) => o.name)].filter(Boolean).join(', ');
      show(`<div class="done"><div class="check">✓</div><h1>${prev ? 'Lagt til i Kontor' : 'Lagret i Kontor'}</h1><p>${esc(convo.subject)}<br><span class="muted">${all.length} meldinger · ${esc(where)}</span></p>
        <a class="btn primary big" target="_blank" rel="noopener" href="${APP}#/kontakter/${convo.pending ? 'venter' : ids[0] ? `k/${ids[0]}/dialog` : ''}">Åpne i Kontor</a>
        <p class="muted small">Kommer det flere svar, trykker du «Legg i Kontor» på det nyeste, så legges det til i samme samtale.</p></div>`);
    } catch (e) { b.disabled = false; b.textContent = prev ? 'Legg til i samtalen' : 'Lagre samtalen i Kontor'; err(e); }
  };
}

// ---------- meny når Kontor-knappen trykkes på en e-post ----------
function menuView(mail, me) {
  show(`<div class="who">${esc(me.house_name || '')} · <a href="#" id="out">logg ut</a></div>
    <div class="card"><div class="k">E-post</div><h1>${esc(cleanSubj(mail.subject) || '(uten emne)')}</h1><p class="muted small">Fra ${esc(mail.from.name || mail.from.email)}</p></div>
    <button class="primary big" id="go-mail">Send tråd til Kontor</button>
    <p class="muted small">Lagres som samtale på kontakten. Finnes ikke avsenderen, kan du opprette kontakten først.</p>
    <button class="big" id="go-arr">Opprett arrangement</button>
    <p class="muted small">Skjemaet åpnes her i sidepanelet, så du kan fylle det inn fra e-posten.</p>
    <p class="small"><a href="#" id="go-kontakt">Bare legg til en kontakt</a></p>
    <p id="msg" class="msg"></p>`);
  $('#out').onclick = async (e) => { e.preventDefault(); await api.signOut(); start(mail); };
  $('#go-mail').onclick = () => mailView(mail, me).catch(err);
  $('#go-arr').onclick = () => arrView({ arr: true, fromMail: true, mail, subject: mail.subject, title: '', date: '', time: '', location: '', desc: '', end: null }, me).catch(err);
  $('#go-kontakt').onclick = (e) => { e.preventDefault(); contactView(mail, me).catch(err); };
}

// ---------- e-post → nytt kontaktkort ----------
const FREEMAIL = /^(gmail|hotmail|outlook|live|icloud|me|yahoo|online|msn|altibox|frisurf|getmail|start|broadpark)\./i;
/** Telefonnummer fra signaturen (norske 8 siffer, med eller uten +47) */
export function phoneFrom(body) {
  const sig = String(body || '').split(/\n(?:Fra|From|Sendt|Sent):/)[0].slice(-1500);
  const m = sig.match(/(?:\+47[\s.]?)?(?<!\d)(?:[2-9]\d{2}[\s.]?\d{2}[\s.]?\d{3}|[2-9]\d[\s.]?\d{2}[\s.]?\d{2}[\s.]?\d{2})(?!\d)/);
  return m ? m[0].replace(/[.\s]+/g, ' ').trim() : '';
}
/** Rolle fra signaturen: linja rett under navnet, hvis den ser ut som en tittel */
export function roleFrom(body, name) {
  if (!name) return '';
  const lines = String(body || '').split(/\n(?:Fra|From|Sendt|Sent):/)[0].split('\n').map((l) => l.trim()).filter(Boolean);
  const i = lines.map((l) => l.toLowerCase()).lastIndexOf(name.toLowerCase());
  const r = i >= 0 ? lines[i + 1] || '' : '';
  return r && r.length < 60 && !/[@\d]|www\.|http/i.test(r) ? r : '';
}
/** Bedriften fra signaturen: en av de første linjene under navnet som ser ut som et firmanavn */
export function orgFromSig(body, name) {
  if (!name) return '';
  const lines = String(body || '').split(/\n(?:Fra|From|Sendt|Sent):/)[0].split('\n').map((l) => l.trim()).filter(Boolean);
  const i = lines.map((l) => l.toLowerCase()).lastIndexOf(name.toLowerCase());
  if (i < 0) return '';
  return lines.slice(i + 1, i + 4).find((l) => l.length < 70 && /\b(AS|ASA|SA|BA|ANS|kommune|fylkeskommune|NAV|stiftelse|forening|lag|senter|sykehus|skole)\b/i.test(l) && !/[@]|www\.|http/i.test(l)) || '';
}
const titleCase = (s) => s.replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
async function contactView(mail, me, opts = {}) {
  if (me.role === 'medlem') { show('<h1>Bare for ansatte</h1><p class="muted">Kontaktkort lages av ansatte.</p>'); return; }
  await S.load(me.house_id);
  const all = [mail.from, ...mail.to, ...mail.cc].filter((a) => a && a.email && !OURS.test(a.email));
  const uniq = []; all.forEach((a) => { if (!uniq.some((x) => x.email === a.email)) uniq.push(a); });
  if (!uniq.length) { show('<h1>Ingen å legge til</h1><p class="muted">Alle i e-posten har en adresse hos oss.</p>'); return; }
  let pick = uniq[0];
  const draw = () => {
    const ex = S.listContacts().find((c) => (c.email || '').toLowerCase() === pick.email);
    const dom = pick.email.split('@')[1] || '';
    const hit = matchCards([pick]);
    const org = hit.orgIds.map((id) => S.getItem('org', id)).find(Boolean);
    const biz = !FREEMAIL.test(dom);
    const guessOrg = org ? org.name : biz ? (orgFromSig(mail.body, pick.name || '') || titleCase(dom.split('.').slice(-2, -1)[0] || '')) : '';
    const name = pick.name && !pick.name.includes('@') ? pick.name.replace(/\s*\(.*\)\s*$/, '') : '';
    const fromSender = pick.email === (mail.from.email || '');
    show(`<div class="who">${esc(me.house_name || '')} · <a href="#" id="out">logg ut</a></div>
      ${uniq.length > 1 ? `<div class="card"><div class="k">Hvem vil du legge til?</div><p class="tags">${uniq.map((a, i) => `<button type="button" class="tag${a.email === pick.email ? ' on' : ''}" data-i="${i}" title="${esc(a.email)}">${esc(a.name || a.email)}</button>`).join('')}</p></div>` : ''}
      ${ex ? `<div class="card"><div class="k">Finnes allerede</div><h1>${esc(ex.name || ex.email)}</h1><p class="muted">${esc([ex.org, ex.phone, ex.email].filter(Boolean).join(' · '))}</p></div>
        <a class="btn primary big" target="_blank" rel="noopener" href="${APP}#/kontakter/k/${ex.id}">Åpne kontakten i Kontor</a>
        <p class="muted small">Vil du lagre e-posten på kontakten, bruk «Legg i Kontor».</p>`
      : `<div class="card"><div class="k">Nytt kontaktkort</div>
        <label>Navn<input id="cn" value="${esc(name)}" placeholder="Fornavn Etternavn"></label>
        <label>E-post<input id="ce" value="${esc(pick.email)}"></label>
        <label>Telefon<input id="cp" value="${esc(fromSender ? phoneFrom(mail.body) : '')}" placeholder="Fra signaturen, hvis den finnes"></label>
        <label class="chk"><input type="checkbox" id="cb" ${biz ? 'checked' : ''}><span>Bedriftskontakt</span></label>
        <div id="bizf" ${biz ? '' : 'hidden'}>
          <label>Bedrift${org ? ' (finnes i Kontor)' : ''}<input id="co" value="${esc(guessOrg)}"></label>
          <label>Rolle<input id="cr" value="${esc(fromSender ? roleFrom(mail.body, name) : '')}" placeholder="F.eks. veileder"></label>
          ${org ? '' : '<label class="chk"><input type="checkbox" id="cmk" checked><span>Lag bedriftskort også</span></label>'}
        </div>
        <p class="muted small" id="privnote" ${biz ? 'hidden' : ''}>Privatpersoner må samtykke til at vi lagrer kontaktinfoen. Det registreres på kortet i Kontor.</p>
      </div>
      <button class="primary big" id="save">Lagre kontakten i Kontor</button>
      <p class="muted small">Ikke skriv helseopplysninger eller hvem som er medlem.</p>`}
      <p id="msg" class="msg"></p>`);
    $('#out').onclick = async (e) => { e.preventDefault(); await api.signOut(); start(mail); };
    document.querySelectorAll('[data-i]').forEach((b) => b.onclick = () => { pick = uniq[+b.dataset.i]; draw(); });
    const cb = $('#cb'); if (cb) cb.onchange = () => { $('#bizf').hidden = !cb.checked; $('#privnote').hidden = cb.checked; };
    const sv = $('#save'); if (!sv) return;
    sv.onclick = async () => {
      const nm = $('#cn').value.trim(), em = $('#ce').value.trim().toLowerCase();
      if (!nm) { $('#cn').focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { err(new Error('E-postadressen ser ikke riktig ut')); return; }
      sv.disabled = true; sv.textContent = 'Lagrer …';
      try {
        const isBiz = $('#cb').checked, role = isBiz ? $('#cr').value.trim() : '', oname = isBiz ? $('#co').value.trim() : '';
        let orgId = org ? org.id : null;
        if (isBiz && !org && oname && $('#cmk') && $('#cmk').checked) {
          const o = S.saveItem('org', { id: uid(), name: oname, orgnr: '', phone: '', email: '', web: FREEMAIL.test(dom) ? '' : dom, address: '', note: '', depts: [], created: S.now(), by: me.email });
          orgId = o.id;
        }
        const c = { id: uid(), type: isBiz ? 'bedrift' : 'privat', name: nm, email: em, phone: $('#cp').value.trim(), org: isBiz ? oname + (role ? ` – ${role}` : '') : '', orgId, role, comment: '', depts: [], created: S.now(), by: me.email };
        S.saveContact(c);
        await S.flushSaves();
        if (opts.after) { await opts.after(c); return; }   // fra «Send tråd»: tilbake dit, nå med kortet
        show(`<div class="done"><div class="check">✓</div><h1>Kontakten er lagret</h1><p>${esc(nm)}<br><span class="muted">${esc([oname, em].filter(Boolean).join(' · '))}</span></p>
          <a class="btn primary big" target="_blank" rel="noopener" href="${APP}#/kontakter/k/${c.id}/${isBiz ? 'samtykke' : 'samtykke'}">Åpne i Kontor</a>
          <p class="muted small">${isBiz ? 'Husk å sende e-posten om personvern fra fanen Samtykker innen 7 dager.' : 'Husk å registrere samtykke på kortet.'} Vil du lagre selve e-posten på kontakten, trykk «Legg i Kontor».</p></div>`);
      } catch (e) { sv.disabled = false; sv.textContent = 'Lagre kontakten i Kontor'; err(e); }
    };
  };
  draw();
}

// ---------- avtale → arrangement (js/events.js) ----------
const TPLS = [['fest', 'Fest'], ['tur', 'Tur og friluft'], ['kultur', 'Kultur og kino'], ['kurs', 'Kurs og foredrag'], ['jul', 'Jul'], ['enkel', 'Enkel']];
async function arrView(inv, me) {
  await S.load(me.house_id);
  const key = `${inv.title}|${inv.date}|${inv.time}`;
  const dup = S.listItems('arr').find((x) => x.outlookKey === key);
  const pad = (n) => String(n).padStart(2, '0');
  const endT = inv.end ? `${pad(inv.end.getHours())}:${pad(inv.end.getMinutes())}` : '';
  const dl = inv.date ? (() => { const [y, m, d] = inv.date.split('-').map(Number); const x = new Date(y, m - 1, d - 2); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; })() : '';
  if (dup) { show(`<div class="who">${esc(me.house_name || '')}</div><div class="card"><div class="k">Finnes allerede</div><h1>${esc(dup.title)}</h1><p class="when">${esc(fmtDate(dup.date))}</p></div><a class="btn primary big" target="_blank" rel="noopener" href="${APP}#/arrangementer/a/${dup.id}">Åpne i Kontor</a>`); return; }
  show(`<div class="who">${esc(me.house_name || '')} · <a href="#" id="out">logg ut</a></div>
    ${inv.fromMail ? '<p><a href="#" id="back">‹ Tilbake</a></p>' : ''}
    <div class="card"><div class="k">Nytt arrangement</div>${inv.fromMail ? '<p class="muted small">Fyll inn fra e-posten. Ingenting lagres før du trykker knappen nederst.</p>' : ''}
      <label>Tittel<input id="at" value="${esc(inv.title)}" ${inv.fromMail && inv.subject ? `placeholder="${esc(cleanSubj(inv.subject))}"` : ''}></label>
      ${inv.fromMail && inv.subject ? '<p class="small"><a href="#" id="usesubj">Bruk emnet som tittel</a></p>' : ''}
      <label>Dato<input type="date" id="ad" value="${esc(inv.date)}"></label>
      <div class="row2"><label>Starter<input type="time" id="as" value="${esc(inv.time)}"></label><label>Slutter<input type="time" id="ae" value="${esc(endT)}"></label></div>
      <label>Sted<input id="al" value="${esc(inv.location || '')}"></label>
      <label>Påmeldingsfrist<input type="date" id="af" value="${esc(dl)}"></label>
      <div class="row2"><label>Plasser<input type="number" id="ap" value="20" min="0" max="200"></label><label>Egenandel (kr)<input type="number" id="ak" value="0" min="0"></label></div>
      <label>Stemning (mal)<select id="am">${TPLS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      <label>Informasjon<textarea id="ai" rows="5">${esc(inv.desc || '')}</textarea></label>
      <label>Lenke (valgfritt, gir QR-kode)<input type="url" id="au" placeholder="https://…"></label>
    </div>
    <button class="primary big" id="save">Opprett arrangementet i Kontor</button>
    <p class="muted small">Påmeldingslista skriver du ut fra arrangementet i Kontor. Der kan du også slå på Vipps.</p>
    <p id="msg" class="msg"></p>`);
  $('#out').onclick = async (e) => { e.preventDefault(); await api.signOut(); start(inv); };
  const bk = $('#back'); if (bk) bk.onclick = (e) => { e.preventDefault(); start(inv.mail || null); };
  const us = $('#usesubj'); if (us) us.onclick = (e) => { e.preventDefault(); $('#at').value = cleanSubj(inv.subject); };
  // frist: to dager før datoen, hvis den ikke er satt
  $('#ad').addEventListener('change', () => { const d = $('#ad').value, f = $('#af'); if (d && !f.value) { const [y, m, dd] = d.split('-').map(Number); const x = new Date(y, m - 1, dd - 2); f.value = `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; } });
  $('#save').onclick = async () => {
    const title = $('#at').value.trim(), date = $('#ad').value;
    if (!title || !date) { err(new Error('Fyll inn tittel og dato')); return; }
    const link = $('#au').value.trim(); if (link && !/^https?:\/\//.test(link)) { err(new Error('Lenken må starte med https://')); return; }
    const b = $('#save'); b.disabled = true; b.textContent = 'Lager arrangementet …';
    try {
      const price = Math.max(0, parseInt($('#ak').value, 10) || 0);
      const ev = { id: uid(), title, tpl: $('#am').value, date, time: $('#as').value, end: $('#ae').value, deadline: $('#af').value, seats: Math.max(0, parseInt($('#ap').value, 10) || 0), reserve: 4,
        contact: me.display_name || me.email, location: $('#al').value.trim(), info: $('#ai').value.trim().slice(0, 800), link, price, vipps: price > 0, by: me.email, created: S.now(), outlookKey: key };
      S.saveItem('arr', ev);
      await S.flushSaves();
      show(`<div class="done"><div class="check">✓</div><h1>Arrangementet er laget</h1><p>${esc(title)}<br><span class="muted">${esc(fmtDate(date))}${ev.time ? ` kl. ${esc(ev.time)}` : ''}</span></p>
        <a class="btn primary big" target="_blank" rel="noopener" href="${APP}#/arrangementer/a/${ev.id}">Åpne og skriv ut påmeldingslista</a>
        <p class="muted small">Arrangementet ligger under Arrangementer og i kalenderen i Kontor.</p></div>`);
    } catch (e) { b.disabled = false; b.textContent = 'Opprett arrangementet i Kontor'; err(e); }
  };
}

async function start(inv) {
  if (!inv && MODE === 'arr') { show('<h1>Åpne en avtale eller e-post</h1><p class="muted">Åpne en avtale i kalenderen eller en e-post (f.eks. «Ønsker dere billetter?») og trykk «Opprett arrangement».</p>'); return; }
  if (!inv) { show('<h1>Ingenting valgt</h1><p class="muted">Åpne en e-post (lagres som samtale) eller en møteinvitasjon (blir et møte), og trykk «Legg i Kontor» igjen.</p>'); return; }
  if (inv.notMeeting) { show(`<h1>Kan ikke lese denne</h1><p class="muted">Åpne en e-post eller en møteinvitasjon og trykk «Legg i Kontor» igjen.</p>`); return; }
  const s = await api.session();
  if (!s) return loginView(inv);
  try {
    const a = await api.claimAccess();
    if (!a || !a.house_id) { show('<h1>Ingen tilgang</h1><p class="muted">Du er ikke medlem av et hus i Kontor ennå. Be en administrator invitere deg.</p><a href="#" id="out">Logg ut</a>'); $('#out').onclick = async (e) => { e.preventDefault(); await api.signOut(); start(inv); }; return; }
    const me = { ...a, email: s.user.email };
    if (inv.arr) await arrView(inv, me);
    else if (inv.mail && !MODE) menuView(inv, me);
    else if (MODE === 'kontakt') { if (inv.mail) await contactView(inv, me); else show('<h1>Åpne en e-post</h1><p class="muted">«Legg til kontakt» lager et kontaktkort fra avsenderen av en e-post.</p>'); }
    else if (inv.mail) await mailView(inv, me); else await mainView(inv, me);
  } catch (e) { show('<p id="msg" class="msg"></p>'); err(e); }
}

// I Outlook: vent på Office. Utenfor Outlook (test i nettleseren): vis et eksempel.
if (window.Office && Office.onReady) {
  Office.onReady(async (info) => {
    if (info.host === Office.HostType.Outlook) { try { start(await readItem()); } catch (e) { show('<p id="msg" class="msg"></p>'); err(e); } }
    else start(window.__testInvite || null);
  });
} else start(window.__testInvite || null);
