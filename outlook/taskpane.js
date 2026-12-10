// Panelet som åpnes fra «Legg i Kontor» i Outlook.
// Leser invitasjonen (tittel, tid, Teams-lenke, beskrivelse) og lager et Teams-møte i Kontor.
// Ingenting sendes andre steder enn til Kontor sin egen database.
import * as api from '../js/api.js';
import * as S from '../js/meetstore.js';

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
  if (!start) return { notMeeting: true, subject };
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

async function start(inv) {
  if (!inv) { show('<h1>Ingen invitasjon</h1><p class="muted">Åpne en møteinvitasjon eller et møte i kalenderen, og trykk «Legg i Kontor» igjen.</p>'); return; }
  if (inv.notMeeting) { show(`<h1>Ikke en møteinvitasjon</h1><p class="muted">«${esc(inv.subject || 'Denne e-posten')}» er ikke en møteinvitasjon. Åpne invitasjonen (eller møtet i kalenderen) og trykk «Legg i Kontor» der.</p>`); return; }
  const s = await api.session();
  if (!s) return loginView(inv);
  try {
    const a = await api.claimAccess();
    if (!a || !a.house_id) { show('<h1>Ingen tilgang</h1><p class="muted">Du er ikke medlem av et hus i Kontor ennå. Be en administrator invitere deg.</p><a href="#" id="out">Logg ut</a>'); $('#out').onclick = async (e) => { e.preventDefault(); await api.signOut(); start(inv); }; return; }
    await mainView(inv, { ...a, email: s.user.email });
  } catch (e) { show('<p id="msg" class="msg"></p>'); err(e); }
}

// I Outlook: vent på Office. Utenfor Outlook (test i nettleseren): vis et eksempel.
if (window.Office && Office.onReady) {
  Office.onReady(async (info) => {
    if (info.host === Office.HostType.Outlook) { try { start(await readItem()); } catch (e) { show('<p id="msg" class="msg"></p>'); err(e); } }
    else start(window.__testInvite || null);
  });
} else start(window.__testInvite || null);
