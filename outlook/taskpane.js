// Panelet som åpnes fra «Legg i Kontor» i Outlook.
// Møteinvitasjon: leser tittel, tid, Teams-lenke og beskrivelse og lager et Teams-møte i Kontor.
// E-post: deler tråden opp i meldinger (js/mailthread.js) og lagrer den som en samtale på en kontaktperson,
// og som standard også på bedriften (DIALOG, 020).
// Ingenting sendes andre steder enn til Kontor sin egen database.
import * as api from '../js/api.js';
import * as S from '../js/meetstore.js';
import { splitThread, mergeMsgs } from '../js/mailthread.js';
import { matchCards, cidsOf } from '../js/dialog.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const APP = 'https://kontor.fontenehusetsarpsborg.no/';
const uid = () => Math.random().toString(36).slice(2, 10);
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
    ${pending ? `<div class="card warn"><b>Ingen kort har disse adressene.</b><p class="muted small">E-posten legges i Kontakter › «Venter på behandling». Der kan daglig leder eller admin lage kort, så flyttes den dit.</p>
        <label>Eller legg den på en kontakt nå<select id="who"><option value="">Venter på behandling</option>${S.listContacts().slice().sort((x, y) => (x.name || '').localeCompare(y.name || '', 'nb')).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label></div>`
      : `<div class="card"><div class="k">Legges på</div><p class="tags">${people.map((c) => `<span class="tag on">${esc(c.name)}</span>`).join('')}${direct.map((o) => `<span class="tag on">${esc(o.name)}</span>`).join('')}</p>
        ${viaOrgs.length ? `<label class="chk"><input type="checkbox" id="toorg" ${!prev || prev.share !== 'person' ? 'checked' : ''}><span>Vis også på ${viaOrgs.map((o) => `<b>${esc(o.name)}</b>`).join(' og ')}</span></label>` : ''}</div>`}
    <button class="primary big" id="save" ${prev && !added ? 'disabled' : ''}>${prev ? 'Legg til i samtalen' : 'Lagre samtalen i Kontor'}</button>
    <p class="muted small">Bare meldingen du står i (og eldre svar som er sitert i den) lagres. Ikke lagre e-poster med helseopplysninger eller som handler om enkeltmedlemmer.</p>
    <p id="msg" class="msg"></p>`);
  $('#out').onclick = async (e) => { e.preventDefault(); await api.signOut(); start(mail); };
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

async function start(inv) {
  if (!inv) { show('<h1>Ingenting valgt</h1><p class="muted">Åpne en e-post (lagres som samtale) eller en møteinvitasjon (blir et møte), og trykk «Legg i Kontor» igjen.</p>'); return; }
  if (inv.notMeeting) { show(`<h1>Kan ikke lese denne</h1><p class="muted">Åpne en e-post eller en møteinvitasjon og trykk «Legg i Kontor» igjen.</p>`); return; }
  const s = await api.session();
  if (!s) return loginView(inv);
  try {
    const a = await api.claimAccess();
    if (!a || !a.house_id) { show('<h1>Ingen tilgang</h1><p class="muted">Du er ikke medlem av et hus i Kontor ennå. Be en administrator invitere deg.</p><a href="#" id="out">Logg ut</a>'); $('#out').onclick = async (e) => { e.preventDefault(); await api.signOut(); start(inv); }; return; }
    if (inv.mail) await mailView(inv, { ...a, email: s.user.email }); else await mainView(inv, { ...a, email: s.user.email });
  } catch (e) { show('<p id="msg" class="msg"></p>'); err(e); }
}

// I Outlook: vent på Office. Utenfor Outlook (test i nettleseren): vis et eksempel.
if (window.Office && Office.onReady) {
  Office.onReady(async (info) => {
    if (info.host === Office.HostType.Outlook) { try { start(await readItem()); } catch (e) { show('<p id="msg" class="msg"></p>'); err(e); } }
    else start(window.__testInvite || null);
  });
} else start(window.__testInvite || null);
