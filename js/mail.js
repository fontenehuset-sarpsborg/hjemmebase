// E-POST (tillegg, kan fjernes: se EPOST.md). Husets fellespostkasse (post@) i Kontor.
// Les, svar, svar alle, videresend, arkiver og flytt. Signaturen bygges av husets mal og et «Med vennlig hilsen»-navn
// som den som svarer fyller inn (på fellesbrukere er feltet tomt og påkrevd).
// Personvern: ingenting fra e-postene lagres – ikke i databasen, ikke i nettleseren. Alt hentes direkte fra Microsoft
// gjennom serverfunksjonen «Epost», som bare ansatte kan bruke. Ulagrede svar finnes bare i minnet til fanen lukkes.
import * as api from './api.js';
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid } from './ui.js';
import { popup } from './modal.js';
import { isShared } from './deptmsg.js';

let ctx = null;
const st = { folder: 'inbox', items: [], sel: null, cur: null, q: '', skip: 0, more: false, folders: null, box: '', showImg: false, err: '' };
const drafts = new Map();   // id → { mode, text, to, cc } – bare i minnet
const ROUTE = { '': 'inbox', sendt: 'sentitems', arkiv: 'archive', papirkurv: 'deleteditems', utkast: 'drafts' };
const NAME = { inbox: 'Innboks', sentitems: 'Sendt', archive: 'Arkiv', deleteditems: 'Slettede elementer', drafts: 'Utkast', junkemail: 'Søppelpost' };
// Husets signatur (som Word-malen): {navn} og {tittel} fylles inn av den som svarer, [logo] og [følg] blir bilder.
const OLD_SIG = 'Med vennlig hilsen\n{navn}\nFontenehuset Sarpsborg';
const DEFAULT_SIG = 'Med vennlig hilsen\n{navn}\n{tittel}Fontenehuset Sarpsborg\n[logo]\nSt. Marie gate 96/98, 1706 Sarpsborg\nKontor: 905 64 929\n[følg]';
const SOCIAL = [['Facebook', 'facebook', 'https://www.facebook.com/profile.php?id=61587222090229'], ['Instagram', 'instagram', 'https://www.instagram.com/fontenehusetsarpsborg'],
  ['LinkedIn', 'linkedin', 'https://www.linkedin.com/company/fontenehuset-sarpsborg'], ['TikTok', 'tiktok', 'https://www.tiktok.com/@fontenehuset.sarpsborg']];
const APP = 'https://kontor.fontenehusetsarpsborg.no/';   // bildene i signaturen må ligge på en offentlig adresse
const TITLES = ['Medlem', 'Medarbeider', 'Daglig leder'];
const sigTpl = () => { const t = cfg().sig; return !t || t.trim() === OLD_SIG ? DEFAULT_SIG : t; };
const mobile = () => matchMedia('(max-width: 760px)').matches;

function ensureCss() {
  if (document.getElementById('mail-css')) return;
  const v = new URL(import.meta.url).searchParams.get('v');
  const l = document.createElement('link'); l.id = 'mail-css'; l.rel = 'stylesheet'; l.href = `css/mail.css${v ? '?v=' + v : ''}`;
  document.head.appendChild(l);
}
const cfg = () => S.settings().mail || {};
const isAdmin = () => !!(ctx.me.superadmin || (ctx.me.role === 'admin' && ctx.me.house_id === ctx.house.id));

async function call(action, body = {}) {
  const { data, error } = await api.client().functions.invoke('Epost', { body: { house_id: ctx.house.id, action, ...body } });
  if (error) {
    let msg = error.message || String(error);
    try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch { /* ingen detaljer */ }
    if (/Failed to send a request|not found|404/i.test(msg) && !/e-posten/i.test(msg)) msg = 'Funksjonen «Epost» finnes ikke i Supabase ennå (se EPOST.md).';
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}

// ---------- tid og navn ----------
const pad = (n) => String(n).padStart(2, '0');
function when(iso, long) {
  if (!iso) return '';
  const d = new Date(iso), now = new Date(), same = d.toDateString() === now.toDateString();
  const y = new Date(now); y.setDate(y.getDate() - 1);
  const t = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (same) return long ? `i dag kl. ${t}` : t;
  if (d.toDateString() === y.toDateString()) return long ? `i går kl. ${t}` : 'i går';
  const ds = d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
  return long ? `${d.toLocaleDateString('nb-NO', { weekday: 'long' })} ${ds} kl. ${t}` : ds;
}
const person = (p) => (p && (p.name || p.email)) || '(ukjent)';
const shortName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toUpperCase()}.` : p[0] || ''; };
const NKEY = () => `hb_mailname_${ctx.me.email || ''}`;
function defaultName() {
  if (isShared(ctx.me)) return '';               // fellesbruker: den som svarer skriver navnet sitt hver gang
  try { const n = localStorage.getItem(NKEY()); if (n) return n; } catch { /* */ }
  return ctx.me.display_name || '';
}
const TKEY = () => `hb_mailtitle_${ctx.me.email || ''}`;
function defaultTitle() { if (isShared(ctx.me)) return ''; try { return localStorage.getItem(TKEY()) || ''; } catch { return ''; } }
/** Signaturen som HTML (e-postvennlig: tabellfri, inline-stil). from = linjen der den skal starte (for forhåndsvisningen under navnefeltet). */
function sigHtml(name, title, { base = APP, from = 0, tpl = '' } = {}) {
  const lines = (tpl || sigTpl()).split('\n'), ni = lines.findIndex((l) => l.includes('{navn}'));
  const grey = 'color:#808080;font-size:10pt';
  return lines.map((l, i) => {
    if (i < from) return null;
    const t = l.trim();
    if (t === '[logo]') return `<img src="${base}assets/mail/logo.png" width="276" height="32" alt="Fontenehuset Sarpsborg" style="border:0;margin:8px 0 2px;vertical-align:middle">`;
    if (t === '[følg]') return `<b>Følg oss:</b><br>${SOCIAL.map(([n, f, u]) => `<a href="${u}" style="text-decoration:none"><img src="${base}assets/mail/${f}.png" width="24" height="24" alt="${n}" style="border:0;vertical-align:middle"></a>`).join('&nbsp;&nbsp;')}`;
    const txt = esc(l.replace(/\{tittel\}/g, title ? `${title}, ` : '').replace(/\{navn\}/g, name || '…'));
    if (!t) return '';
    if (i === ni) return `<b>${txt}</b>`;
    return i > ni && ni >= 0 ? `<span style="${grey}">${txt}</span>` : txt;
  }).filter((x) => x !== null).join('<br>');
}
const textHtml = (t) => String(t || '').trim().split(/\n{2,}/).map((p) => `<p style="margin:0 0 10px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const bodyHtml = (text, name, title) => `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#1d1d1b">${textHtml(text)}<p style="margin:14px 0 0">${sigHtml(name, title)}</p></div><br>`;

// ---------- side ----------
export async function show(c) {
  ctx = c; ensureCss();
  await S.load(ctx.house.id);
  const [, , sub, id] = (location.hash || '').split('/');
  if (sub === 'ny') { st.folder = st.folder || 'inbox'; await page(); compose('new'); return; }
  const f = sub === 'm' && id ? decodeURIComponent(id) : ROUTE[sub || ''] || 'inbox';
  if (f !== st.folder) { st.folder = f; st.sel = null; st.cur = null; st.q = ''; }
  await page();
}

async function page() {
  ctx.root.innerHTML = `<div class="mt ml${st.cur && mobile() ? ' ml-reading' : ''}">
    <div class="row ml-top" style="align-items:flex-end">
      <div><h1 class="mt-h1">E-post</h1><p class="sub" style="margin:0">${esc(st.box || cfg().box || 'post@fontenehusetsarpsborg.no')} · fellespostkassen</p></div>
      <span class="spacer"></span>
      ${isAdmin() ? '<button class="btn" id="ml-setup" data-mob-more="Oppsett">Oppsett</button>' : ''}
      <button class="btn primary or" id="ml-new">+ Ny e-post</button>
    </div>
    <div class="ml-bar" id="ml-bar"></div>
    <div class="ml-panes">
      <section class="ml-list mt-card" id="ml-list"><p class="muted ml-pad">Henter …</p></section>
      <section class="ml-read mt-card" id="ml-read">${st.cur ? '' : '<p class="muted ml-pad">Velg en e-post.</p>'}</section>
    </div>
  </div>`;
  $('#ml-new').onclick = () => compose('new');
  const su = $('#ml-setup'); if (su) su.onclick = setup;
  drawBar();
  if (!st.folders) loadFolders();
  await loadList(true);
  if (st.cur) drawReader();
}
function drawBar() {
  const host = $('#ml-bar'); if (!host) return;
  const inboxUnread = ((st.folders || []).find((f) => f.wk === 'inbox') || {}).unread;
  const hadFocus = document.activeElement && document.activeElement.id === 'ml-q';
  host.innerHTML = `      <div class="seg ml-folders">${['inbox', 'sentitems', 'archive'].map((k) => `<button type="button" data-f="${k}" class="${st.folder === k ? 'on' : ''}">${NAME[k]}${k === 'inbox' && inboxUnread ? ` <b class="ml-n">${inboxUnread}</b>` : ''}</button>`).join('')}</div>
      <select id="ml-more" aria-label="Flere mapper"><option value="">Flere mapper …</option>${(st.folders || []).filter((f) => !['inbox', 'sentitems', 'archive'].includes(f.wk)).map((f) => `<option value="${esc(f.wk || f.id)}" ${st.folder === (f.wk || f.id) ? 'selected' : ''}>${f.parent ? '  › ' : ''}${esc(NAME[f.wk] || f.name)}${f.unread ? ` (${f.unread})` : ''}</option>`).join('')}</select>
      <label class="tk-search ml-q"><svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" id="ml-q" placeholder="Søk i ${esc((NAME[st.folder] || 'mappen').toLowerCase())}" value="${esc(st.q)}" autocomplete="off"></label>
      <button class="btn icon-btn" id="ml-ref" title="Hent på nytt" aria-label="Hent på nytt"><svg class="ico" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button>`;
  $$('[data-f]').forEach((b) => b.onclick = () => ctx.go(b.dataset.f === 'inbox' ? '#/epost' : `#/epost/${{ sentitems: 'sendt', archive: 'arkiv' }[b.dataset.f]}`));
  $('#ml-more').onchange = (e) => { const v = e.target.value; if (!v) return; const r = Object.entries(ROUTE).find(([, x]) => x === v); ctx.go(r ? `#/epost/${r[0]}` : `#/epost/m/${encodeURIComponent(v)}`); };
  let qt = null;
  $('#ml-q').oninput = (e) => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value.trim(); st.skip = 0; loadList(); }, 450); };
  $('#ml-ref').onclick = () => { st.skip = 0; loadFolders(); loadList(); };
  if (hadFocus) { const q = $('#ml-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
}

async function loadFolders() {
  try { const r = await call('folders'); st.folders = r.folders; st.box = r.box; drawBar(); const sb = $('.ml .sub'); if (sb) sb.textContent = `${st.box} · fellespostkassen`; }
  catch (e) { st.err = e.message; }
}

async function loadList(keep) {
  const host = $('#ml-list'); if (!host) return;
  if (!keep || !st.items.length) host.innerHTML = '<p class="muted ml-pad">Henter …</p>';
  try {
    const r = await call('list', { folder: st.folder, q: st.q, skip: st.skip });
    st.items = st.skip ? [...st.items, ...r.items] : r.items; st.more = r.more; st.err = '';
  } catch (e) { st.err = e.message; st.items = []; }
  drawList();
}

function drawList() {
  const host = $('#ml-list'); if (!host) return;
  const sent = st.folder === 'sentitems' || st.folder === 'drafts';
  host.innerHTML = st.err ? `<div class="ml-pad ml-err"><b>Får ikke hentet e-posten</b><p>${esc(st.err)}</p>${isAdmin() ? '<p class="muted">Se EPOST.md for oppsettet, eller trykk Oppsett › Test tilgangen.</p>' : '<p class="muted">Si fra til admin.</p>'}</div>`
    : (st.items.map((m) => `<button type="button" class="ml-i${m.read || sent ? '' : ' unread'}${st.sel === m.id ? ' on' : ''}" data-id="${esc(m.id)}"${st.sel === m.id ? ' aria-current="true"' : ''}>
        <span class="ml-ir"><b>${m.read || sent ? '' : '<span class="sr-only">Ulest: </span>'}${esc(sent ? 'Til ' + (m.to.map(person).join(', ') || '–') : person(m.from))}</b><time>${esc(when(m.at))}</time></span>
        <span class="ml-is">${m.att ? '<i class="ml-clip" title="Vedlegg">📎</i>' : ''}${m.flag ? '<i class="ml-flag" title="Flagget">⚑</i>' : ''}${esc(subj(m.subject))}</span>
        <small>${esc(m.preview)}</small></button>`).join('') || `<p class="muted ml-pad">${st.q ? `Ingen treff på «${esc(st.q)}».` : 'Ingen e-poster her.'}</p>`)
      + (st.more ? '<button type="button" class="btn sm ml-moreb" id="ml-moreb">Vis flere</button>' : '');
  $$('[data-id]', host).forEach((b) => b.onclick = () => open(b.dataset.id));
  if (st.sel) { const cur = $(`[data-id="${CSS.escape(st.sel)}"]`, host); if (cur && document.activeElement === document.body) cur.focus({ preventScroll: true }); }
  const mb = $('#ml-moreb', host); if (mb) mb.onclick = () => { st.skip = st.items.length; loadList(true); };
}

async function open(id) {
  st.sel = id; st.showImg = false;
  $$('.ml-i').forEach((x) => x.classList.toggle('on', x.dataset.id === id));
  const rd = $('#ml-read'); rd.innerHTML = '<p class="muted ml-pad">Henter …</p>';
  if (mobile()) $('.ml').classList.add('ml-reading');
  try {
    st.cur = await call('get', { id });
    const it = st.items.find((x) => x.id === id); if (it && !it.read) { it.read = true; drawList(); const f = (st.folders || []).find((x) => x.wk === st.folder || x.id === st.folder); if (f && f.unread) f.unread--; }
    drawReader();
  } catch (e) { rd.innerHTML = `<p class="ml-pad ml-err">${esc(e.message)}</p>`; }
}

// ---------- lese ----------
function frameDoc(m) {
  let body = m.html || `<pre style="white-space:pre-wrap;font:inherit">${esc(m.text || '')}</pre>`;
  body = body.replace(/(["'(])cid:([^"')\s>]+)/gi, (all, q, cid) => (m.inline[cid] ? q + m.inline[cid] : all));
  const remote = /<img[^>]+src=["']?https?:/i.test(body) || /url\(\s*['"]?https?:/i.test(body);
  const img = st.showImg ? 'data: https: http:' : 'data:';
  // skjulte bilder: fjern adressen helt (ingen sporing og ingen ødelagte bilde-ikoner); CSP-en stopper resten (bakgrunnsbilder)
  if (!st.showImg) body = body.replace(/(<img\b[^>]*?)\ssrc\s*=\s*(["']?)https?:[^"'\s>]*\2/gi, '$1 data-hidden-src=""');
  return { remote, doc: `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${img}; style-src 'unsafe-inline'; font-src data:"><base target="_blank"><style>
    body{margin:0;padding:2px 2px 12px;font:15px/1.55 -apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1d1d1b;overflow-wrap:anywhere}
    img{max-width:100%;height:auto} table{max-width:100%!important} pre{white-space:pre-wrap}
    blockquote{margin:6px 0 6px 4px;padding-left:10px;border-left:3px solid #ddd;color:#555} a{color:#2c4f9e}</style></head><body>${body}</body></html>` };
}
function drawReader() {
  const m = st.cur, rd = $('#ml-read'); if (!m || !rd) return;
  const sent = st.folder === 'sentitems';
  const { remote, doc } = frameDoc(m);
  const d = drafts.get(m.id);
  // Skjema fra nettsiden: avsender er nettsiden, så «Svar» ville gått dit og ikke til personen
  const pf = sent ? {} : parseForm(mailText(m)), isForm = !!(pf.form && (pf.name || pf.phone)), noRe = isForm && !(m.replyTo || []).length;
  rd.innerHTML = `
    <button type="button" class="link-add ml-back mob-only" id="ml-back">‹ Tilbake til ${esc((NAME[st.folder] || 'mappen').toLowerCase())}</button>
    <div class="ml-rh"><h2>${esc(subj(m.subject))}</h2>
      <div class="ml-meta"><b>${esc(person(m.from))}</b> <span class="muted">&lt;${esc(m.from.email)}&gt;</span><time>${esc(when(m.at, true))}</time></div>
      <div class="ml-meta muted">Til ${esc(m.to.map(person).join(', ') || '–')}${m.cc.length ? ` · Kopi ${esc(m.cc.map(person).join(', '))}` : ''}</div></div>
    ${noRe ? `<p class="ml-formnote" role="note"><b>Skjema fra nettsiden.</b> Svar på denne e-posten går til nettsiden, ikke til ${esc(pf.name || 'personen')}. ${pf.phone ? `Ring ${esc(pf.phone)}${pf.email ? ' eller skriv til ' + esc(pf.email) : ''}` : pf.email ? 'Skriv til ' + esc(pf.email) : 'Skjemaet har ingen e-postadresse'}, eller trykk «Book omvisning».</p>` : ''}
    <div class="ml-acts">
      ${isForm ? '<button class="btn sm primary" id="ml-tour" title="Åpner kalenderen med navn og telefon fra skjemaet">Book omvisning</button>' : ''}
      ${noRe ? (pf.email ? `<button class="btn sm" id="ml-toform">Skriv til ${esc(shortName(pf.name || pf.email))}</button>` : '') : `<button class="btn sm" data-r="reply">Svar</button>${m.to.length + m.cc.length > 1 ? '<button class="btn sm" data-r="replyAll">Svar alle</button>' : ''}`}<button class="btn sm" data-r="forward">Videresend</button>
      <span class="ml-sep"></span>
      ${st.folder !== 'archive' ? '<button class="btn sm" data-mv="archive">Arkiver</button>' : '<button class="btn sm" data-mv="inbox">Til innboksen</button>'}
      <span class="spacer"></span>
      <details class="ml-dd"><summary class="btn sm">Gjør om til ▾</summary><div class="ml-ddp">
        ${sent || isForm ? '' : '<button type="button" id="ml-tour">Book omvisning</button>'}<button type="button" id="ml-arr" title="F.eks. «Ønsker dere billetter?» – skjemaet vises under e-posten">Lag arrangement</button><button type="button" id="ml-task">Lag oppgave</button></div></details>
      <details class="ml-dd"><summary class="btn sm" aria-label="Mer: flytt, merk som ulest, slett">Mer ▾</summary><div class="ml-ddp ml-ddr">
        <button type="button" id="ml-mv">Flytt til mappe …</button><button type="button" id="ml-unread">Merk som ulest</button>${st.folder === 'deleteditems' ? '' : '<button type="button" class="danger-txt" data-mv="deleteditems">Slett</button>'}</div></details>
    </div>
    ${remote && !st.showImg ? '<p class="ml-imgnote">Bilder fra internett er skjult for å hindre sporing. <button type="button" class="link-add" id="ml-img">Vis bilder</button></p>' : ''}
    <iframe class="ml-frame" id="ml-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" title="Innholdet i e-posten"></iframe>
    ${m.atts.length ? `<div class="ml-atts">${m.atts.map((a) => `<button type="button" class="ml-att" data-aid="${esc(a.id)}">📎 ${esc(a.name)} <small>${Math.max(1, Math.round(a.size / 1024))} kB</small></button>`).join('')}</div>` : ''}
    <div id="ml-comp"></div>`;
  const fr = $('#ml-frame');
  fr.srcdoc = doc;
  fr.onload = () => { try { fr.style.height = Math.min(4000, fr.contentDocument.documentElement.scrollHeight + 8) + 'px'; } catch { fr.style.height = '600px'; } };
  const bk = $('#ml-back'); if (bk) bk.onclick = () => { st.cur = null; st.sel = null; $('.ml').classList.remove('ml-reading'); $('#ml-read').innerHTML = ''; drawList(); };
  const tf = $('#ml-toform'); if (tf) tf.onclick = () => { drafts.set('new', { mode: 'new', to: pf.email, subject: 'Omvisning på Fontenehuset' }); compose('new', null); };
  const im = $('#ml-img'); if (im) im.onclick = () => { st.showImg = true; drawReader(); };
  $$('[data-r]', rd).forEach((b) => b.onclick = () => (b.dataset.r === 'forward' ? compose('forward', m) : inlineReply(b.dataset.r)));
  $$('[data-mv]', rd).forEach((b) => b.onclick = () => moveCur(b.dataset.mv));
  const dds = $$('.ml-dd', rd);
  dds.forEach((d) => d.addEventListener('toggle', () => { if (d.open) dds.forEach((o) => { if (o !== d) o.open = false; }); }));
  $$('.ml-ddp button', rd).forEach((b) => b.addEventListener('click', () => { const d = b.closest('details'); if (d) d.open = false; }));
  if (!moveCur.outside) { moveCur.outside = true; document.addEventListener('click', (e) => { if (!e.target.closest('.ml-dd')) document.querySelectorAll('.ml-dd[open]').forEach((d) => { d.open = false; }); }); }
  $('#ml-mv').onclick = () => movePick();
  $('#ml-unread').onclick = async () => { try { await call('read', { id: m.id, read: false }); const it = st.items.find((x) => x.id === m.id); if (it) it.read = false; st.cur = null; st.sel = null; $('#ml-read').innerHTML = '<p class="muted ml-pad">Merket som ulest.</p>'; drawList(); } catch (e) { toast(e.message); } };
  $$('[data-aid]', rd).forEach((b) => b.onclick = () => download(m, b.dataset.aid));
  const tr = $('#ml-tour'); if (tr) tr.onclick = () => bookTour(m);
  $('#ml-task').onclick = () => makeTask(m);
  $('#ml-arr').onclick = () => makeEvent(m);
  if (d) inlineReply(d.mode, true);
}

async function download(m, aid) {
  try {
    toast('Henter vedlegget …');
    const a = await call('att', { id: m.id, aid });
    const bin = atob(a.data), arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([arr], { type: a.type || 'application/octet-stream' }));
    const l = document.createElement('a'); l.href = url; l.download = a.name || 'vedlegg'; document.body.appendChild(l); l.click(); l.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30e3);
  } catch (e) { toast(e.message); }
}

async function moveCur(dest, label) {
  const m = st.cur; if (!m) return;
  try {
    const r = await call('move', { id: m.id, dest }), from = st.folder;
    // Angre flytter e-posten tilbake (den får ny id i den nye mappen)
    const undo = r && r.id ? { label: 'Angre', run: async () => { try { await call('move', { id: r.id, dest: from }); toast('Lagt tilbake'); await page(); } catch (e) { toast(e.message); } } } : null;
    toast(dest === 'deleteditems' ? 'Slettet (ligger i Slettede elementer)' : `Flyttet til ${label || NAME[dest] || 'mappen'}`, undo);
    const i = st.items.findIndex((x) => x.id === m.id); st.items.splice(i, 1);
    drafts.delete(m.id);
    const next = st.items[i] || st.items[i - 1];
    st.cur = null; st.sel = null; drawList();
    if (next && !mobile()) open(next.id); else { const rd = $('#ml-read'); if (rd) rd.innerHTML = '<p class="muted ml-pad">Velg en e-post.</p>'; $('.ml').classList.remove('ml-reading'); }
  } catch (e) { toast(e.message); }
}
function movePick() {
  const fs = (st.folders || []).filter((f) => f.wk !== st.folder && f.id !== st.folder && f.wk !== 'drafts' && f.wk !== 'sentitems');
  const p = popup({ title: 'Flytt til mappe', sub: st.box, size: 's',
    body: fs.length ? `<div class="ml-fl">${fs.map((f) => `<button type="button" class="ml-fo${f.parent ? ' sub' : ''}" data-d="${esc(f.wk || f.id)}" data-l="${esc(NAME[f.wk] || f.name)}"><span aria-hidden="true">▸</span>${esc(NAME[f.wk] || f.name)}</button>`).join('')}</div>` : '<p class="muted">Fant ingen mapper.</p>' });
  p.body.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (!b) return; p.forceClose(); moveCur(b.dataset.d, b.dataset.l); });
}

// ---------- skrive ----------
function compFields(mode, m, d) {
  const to = mode === 'forward' || mode === 'new';
  const shared = isShared(ctx.me);
  return `${to ? `<label class="ml-f">Til<input id="mc-to" value="${esc(d.to || '')}" placeholder="navn@eksempel.no, flere med komma" autocomplete="off"></label>` : `<div class="ml-f ml-tol"><span>Til</span><b>${esc((mode === 'replyAll' ? [...((m.replyTo || []).length ? m.replyTo : [m.from]), ...m.to, ...m.cc].filter((x) => x.email && x.email !== (st.box || '').toLowerCase()) : (m.replyTo.length ? m.replyTo : [m.from])).map(person).filter((v, i, a) => a.indexOf(v) === i).join(', '))}</b></div>`}
    ${mode === 'new' ? `<label class="ml-f">Kopi<input id="mc-cc" value="${esc(d.cc || '')}" autocomplete="off"></label><label class="ml-f">Emne<input id="mc-subj" value="${esc(d.subject || '')}" maxlength="250"></label>` : ''}
    <textarea id="mc-text" rows="8" aria-label="${mode === 'forward' ? 'Melding' : mode === 'new' ? 'Tekst' : 'Svar'}" placeholder="${mode === 'forward' ? 'Skriv en kort melding (valgfritt) …' : 'Skriv svaret …'}">${esc(d.text || '')}</textarea>
    <div class="ml-sig"><div class="ml-signame"><span>${esc((sigTpl().split('\n')[0] || '').includes('{navn}') ? '' : sigTpl().split('\n')[0])}</span>
      <div class="ml-signrow"><input id="mc-name" value="${esc(d.name !== undefined ? d.name : defaultName())}" placeholder="${shared ? 'Skriv navnet ditt' : 'Navnet ditt'}" maxlength="60" aria-label="Navn" ${shared ? 'required' : ''}>
        <input id="mc-title" list="ml-titles" value="${esc(d.title !== undefined ? d.title : defaultTitle())}" placeholder="Tittel (valgfritt)" maxlength="60" aria-label="Tittel (valgfritt)"></div>
      <datalist id="ml-titles">${TITLES.map((t) => `<option value="${t}">`).join('')}</datalist></div>
      <div class="ml-sigprev" id="mc-sig"></div></div>`;
}
function wireComp(host, mode, m, onSent) {
  const d = drafts.get(m ? m.id : 'new') || { mode };
  const sync = () => {
    d.text = $('#mc-text', host).value; d.name = $('#mc-name', host).value; d.title = $('#mc-title', host).value;
    const to = $('#mc-to', host); if (to) d.to = to.value; const cc = $('#mc-cc', host); if (cc) d.cc = cc.value; const sj = $('#mc-subj', host); if (sj) d.subject = sj.value;
    drafts.set(m ? m.id : 'new', d);
    // resten av signaturen (linjene etter navnet) vises under feltet
    // resten av signaturen (etter navnet) vises under feltene, slik den blir
    const ni = sigTpl().split('\n').findIndex((l) => l.includes('{navn}'));
    $('#mc-sig', host).innerHTML = sigHtml(d.name, (d.title || '').trim(), { base: new URL('./', location.href).href, from: ni + 1 });
  };
  $$('input, textarea', host).forEach((x) => x.addEventListener('input', sync)); sync();
  return async (btn) => {
    sync();
    const name = (d.name || '').trim();
    if (!name) { $('#mc-name', host).focus(); toast('Skriv navnet ditt under «Med vennlig hilsen»'); return false; }
    if (mode !== 'forward' && !(d.text || '').trim()) { $('#mc-text', host).focus(); toast('Skriv noe først'); return false; }
    if ((mode === 'forward' || mode === 'new') && !(d.to || '').trim()) { $('#mc-to', host).focus(); toast('Skriv hvem e-posten skal til'); return false; }
    if (mode === 'new' && !(d.subject || '').trim()) { $('#mc-subj', host).focus(); toast('Skriv et emne'); return false; }
    const title = (d.title || '').trim();
    if (!isShared(ctx.me)) { try { localStorage.setItem(NKEY(), name); localStorage.setItem(TKEY(), title); } catch { /* */ } }
    btn.disabled = true; const t0 = btn.textContent; btn.textContent = 'Sender …';
    try {
      const html = bodyHtml(d.text, name, title);
      if (mode === 'new') await call('send', { to: d.to, cc: d.cc || '', subject: d.subject, html });
      else await call('reply', { id: m.id, mode, html, ...(mode === 'forward' ? { to: d.to } : {}) });
      drafts.delete(m ? m.id : 'new');
      const til = mode === 'reply' ? person(m.from) : mode === 'replyAll' ? person(m.from) + ' og flere' : String(d.to || '').split(',')[0].trim() + (String(d.to || '').includes(',') ? ' og flere' : '');
      toast(`${mode === 'forward' ? 'Videresendt' : 'Sendt'} til ${til} fra ${st.box || 'fellespostkassen'}`);
      onSent && onSent();
      return true;
    } catch (e) { toast('Ble ikke sendt: ' + e.message); btn.disabled = false; btn.textContent = t0; return false; }
  };
}
function inlineReply(mode, restore) {
  const m = st.cur, host = $('#ml-comp'); if (!m || !host) return;
  if (!restore) { const old = drafts.get(m.id); if (!old || old.mode !== mode) drafts.set(m.id, { ...(old || {}), mode }); }
  const d = drafts.get(m.id);
  host.innerHTML = `<div class="ml-comp"><div class="ml-ch"><b>${mode === 'replyAll' ? 'Svar alle' : 'Svar'}</b><span class="muted">sendes fra ${esc(st.box || 'post@')}</span><span class="spacer"></span><button type="button" class="icon" id="mc-x" aria-label="Forkast svaret" title="Forkast">×</button></div>
    ${compFields(mode, m, d)}
    <div class="ml-cf"><span class="muted small">Den opprinnelige e-posten blir sitert under svaret.</span><span class="spacer"></span><button type="button" class="btn" id="mc-arch">Send og arkiver</button><button type="button" class="btn primary or" id="mc-send">Send</button></div></div>`;
  const go = wireComp(host, mode, m, null);
  $('#mc-x', host).onclick = () => { if ((d.text || '').trim() && !confirm('Forkaste svaret?')) return; drafts.delete(m.id); host.innerHTML = ''; };
  $('#mc-send', host).onclick = async (e) => { if (await go(e.currentTarget)) { host.innerHTML = '<p class="ml-sent" role="status" tabindex="-1">✓ Svaret er sendt.</p>'; $('.ml-sent', host).focus(); } };
  $('#mc-arch', host).onclick = async (e) => { if (await go(e.currentTarget)) moveCur('archive'); };
  if (!restore) { $('#mc-text', host).focus(); host.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}
function compose(mode, m) {
  const key = m ? m.id : 'new';
  if (!drafts.get(key) || drafts.get(key).mode !== mode) drafts.set(key, { mode, ...(mode === 'forward' ? {} : {}) });
  const d = drafts.get(key);
  const p = popup({ title: mode === 'forward' ? 'Videresend' : 'Ny e-post', sub: mode === 'forward' ? m.subject : `Fra ${st.box || 'post@'}`, size: 'm', cls: 'kp-form ml-pop',
    dirty: () => !!((d.text || '').trim() || (d.to || '').trim()),
    body: `<div class="ml-comp">${compFields(mode, m, d)}</div>${mode === 'forward' ? '<p class="muted small">Den opprinnelige e-posten og vedleggene blir med.</p>' : ''}`,
    foot: '<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Send</button>' });
  const go = wireComp(p.body, mode, m, () => { p.forceClose(); if (st.folder === 'sentitems') loadList(); });
  $('[data-x]', p.el).onclick = () => p.close();
  $('[data-ok]', p.el).onclick = (e) => go(e.currentTarget);
  setTimeout(() => ($('#mc-to', p.body) || $('#mc-text', p.body)).focus(), 40);
}

// ---------- snarveier fra en e-post ----------
/** Ren tekst fra e-posten, med linjeskift der HTML-en har avsnitt, rader og <br> */
function mailText(m) {
  if (!m.html) return m.text || '';
  const h = m.html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d|table)>/gi, '\n').replace(/<\/t[dh]>/gi, ' ');
  const doc = new DOMParser().parseFromString(h, 'text/html');
  doc.querySelectorAll('style,script,head').forEach((x) => x.remove());
  return (doc.body ? doc.body.textContent : '').replace(/\u00a0/g, ' ');
}
/** Skjema fra nettsiden («Sent via form submission …»): navn, telefon, e-post, alder, interesser, kommentar.
 *  Tåler at verdien står på samme linje («Ditt navn: Kari») eller på linja under. */
/** Emnet fra nettsideskjemaet er på engelsk («Form submission from: …») */
const subj = (s) => String(s || '').replace(/^form submission from:\s*/i, 'Skjema fra nettsiden: ');
export function parseForm(text) {
  const lines = String(text || '').split(/\n/).map((l) => l.trim()).filter(Boolean);
  const out = { form: /form submission|skjema på nettsiden|ditt telefonnummer|telefonnummer:/i.test(text || '') };
  const KEYS = [['name', /^(ditt\s+)?(fulle\s+)?navn\b/i], ['phone', /telefon|mobil/i], ['email', /^(din\s+)?e-?post\b/i], ['age', /^alder/i], ['interests', /interess/i], ['comment', /^kommentar|^melding|^beskjed/i]];
  lines.forEach((l, i) => {
    const mm = l.match(/^([^:]{2,80}?):+\s*(.*)$/); if (!mm) return;
    const [, label, v0] = mm; const k = (KEYS.find(([, re]) => re.test(label.trim())) || [])[0]; if (!k || out[k]) return;
    const v = v0 || (lines[i + 1] && !/:\s*$/.test(lines[i + 1]) && !/^[^:]{2,60}:/.test(lines[i + 1]) ? lines[i + 1] : '');
    if (v) out[k] = v.slice(0, 300);
  });
  out.forOther = /for noen andre/i.test(text || '');
  return out;
}
async function bookTour(m) {
  const C = await import('./calendar.js');
  const f = parseForm(mailText(m));
  const isForm = f.form && (f.name || f.phone);
  // Skjema fra nettsiden: de har allerede sagt ja til at vi lagrer opplysningene, så «kan kontaktes» krysses av
  const name = shortName(isForm ? f.name : m.from.name);
  const phone = isForm ? String(f.phone || '').trim() : '';
  const note = isForm ? [
    `Bestilt via skjemaet på nettsiden${f.forOther ? ` av ${name} for noen andre` : ''}.`,
    f.age ? `Alder: ${f.age}` : '', f.interests ? `Interesser: ${f.interests}` : '', f.comment ? `Kommentar: ${f.comment}` : '',
  ].filter(Boolean).join('\n') : '';
  if (phone && phone.replace(/\D/g, '').length !== 8) toast(`Sjekk telefonnummeret: «${phone}» ser ikke ut som et norsk mobilnummer`);
  C.quickNew({ ...ctx }, 'omvisning', () => toast(isForm ? `Omvisningen er lagt inn.${phone ? ' Ring gjerne ' + phone + ' og bekreft.' : ''}` : 'Omvisningen er lagt inn. Husk å svare på e-posten.', { label: 'Arkiver e-posten', run: () => { if (st.cur && st.cur.id === m.id) moveCur('archive'); } }), { visitor: { name, phone, consent: !!isForm }, body: note });
}
/** Arrangement fra en e-post (billetter, invitasjoner): skjemaet vises under e-posten, med tomme felt som fylles inn for hånd */
async function makeEvent(m) {
  const host = $('#ml-comp'); if (!host) return;
  const E = await import('./events.js');
  const subj = String(m.subject || '').replace(/^\s*((sv|vs|re|fw|fwd)\s*:\s*)+/i, '').trim();
  const f = (id, label, type = 'text', extra = '') => `<label class="ml-f">${label}<input id="ma-${id}" type="${type}" ${extra}></label>`;
  host.innerHTML = `<div class="ml-comp ml-arr"><div class="ml-ch"><b>Nytt arrangement</b><span class="muted">fyll inn fra e-posten</span><span class="spacer"></span><button type="button" class="icon" id="ma-x" aria-label="Lukk" title="Lukk">×</button></div>
    <label class="ml-f">Tittel<input id="ma-title" maxlength="80" placeholder="${esc(subj)}"></label>${subj ? '<button type="button" class="link-add ml-usesubj" id="ma-subj">Bruk emnet som tittel</button>' : ''}
    <div class="ml-g3">${f('date', 'Dato', 'date')}${f('time', 'Starter', 'time')}${f('end', 'Slutter', 'time')}</div>
    <div class="ml-g3">${f('deadline', 'Påmeldingsfrist', 'date')}${f('seats', 'Plasser', 'number', 'value="20" min="0" max="200"')}${f('price', 'Egenandel (kr)', 'number', 'value="0" min="0"')}</div>
    ${f('location', 'Sted', 'text', 'maxlength="100"')}
    <label class="ml-f">Stemning (mal)<select id="ma-tpl">${Object.entries(E.TEMPLATES).map(([k, t]) => `<option value="${k}">${esc(t.name)}</option>`).join('')}</select></label>
    <label class="ml-f">Informasjon<textarea id="ma-info" rows="4" maxlength="800" placeholder="Hva skjer, hva koster det, hva bør man ta med?"></textarea></label>
    ${f('link', 'Lenke (valgfritt – gir QR-kode på lista)', 'url', 'placeholder="https://…"')}
    <div class="ml-cf"><span class="muted small">Påmeldingslista skriver du ut fra arrangementet.</span><span class="spacer"></span><button type="button" class="btn primary or" id="ma-save">Opprett arrangement</button></div></div>`;
  const v = (id) => $(`#ma-${id}`, host).value.trim();
  $('#ma-x', host).onclick = () => { host.innerHTML = ''; };
  const us = $('#ma-subj', host); if (us) us.onclick = () => { $('#ma-title', host).value = subj; };
  $('#ma-date', host).addEventListener('change', () => { const d = v('date'); if (d && !v('deadline')) { const x = S.parseDay(d); x.setDate(x.getDate() - 2); $('#ma-deadline', host).value = S.ymd(x); } });
  $('#ma-save', host).onclick = async () => {
    const title = v('title'), date = v('date');
    if (!title) { $('#ma-title', host).focus(); toast('Skriv en tittel'); return; }
    if (!date) { $('#ma-date', host).focus(); toast('Velg dato'); return; }
    const link = v('link'); if (link && !/^https?:\/\//.test(link)) { toast('Lenken må starte med https://'); return; }
    const price = Math.max(0, parseInt(v('price'), 10) || 0);
    const ev = { id: uid(), title, tpl: $('#ma-tpl', host).value, date, time: v('time'), end: v('end'), deadline: v('deadline'), seats: Math.max(0, parseInt(v('seats'), 10) || 0), reserve: 4,
      contact: ctx.me.display_name || '', location: v('location'), info: v('info'), link, price, vipps: price > 0, by: ctx.me.email, created: S.now() };
    S.saveItem('arr', ev);
    host.innerHTML = `<p class="ml-sent">✓ Arrangementet «${esc(title)}» er laget. <a href="#/arrangementer/a/${esc(ev.id)}">Åpne og skriv ut påmeldingslista</a></p>`;
  };
  $('#ma-title', host).focus(); host.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
async function makeTask(m) {
  const T = await import('./tasks.js');
  const draft = { id: uid(), title: `E-post: ${subj(m.subject)}`.slice(0, 140), html: '', doc: [{ id: uid(), t: 'tekst', html: `<p>Fra ${esc(person(m.from))} i ${esc(st.box || 'post@')} (${esc(when(m.at, true))}). <a href="#/epost">Åpne E-post</a></p>` }], who: [ctx.me.display_name].filter(Boolean), due: S.ymd(new Date()), steps: [], notes: [], done: false, isNew: true };
  T.openModal(ctx, draft, () => null);
}

// ---------- oppsett (admin) ----------
function setup() {
  const c = cfg();
  const p = popup({ title: 'E-post – oppsett', sub: st.box || 'post@', size: 'm', cls: 'kp-form',
    body: `<label>Signatur<textarea id="ms-sig" rows="8">${esc(sigTpl())}</textarea><small class="muted">{navn} og {tittel} fylles inn av den som svarer (tittel er valgfri og får komma etter seg). [logo] gir husets logo og [følg] gir «Følg oss» med Facebook, Instagram, LinkedIn og TikTok. Linjene etter navnet blir grå og litt mindre, som i Word-malen.</small></label>
      <div class="ml-sigdemo" id="ms-demo"></div>
      <div class="row"><button type="button" class="btn" id="ms-test">Test tilgangen</button><span class="muted small" id="ms-res"></span></div>
      <p class="muted small">Oppsettet i Microsoft og Supabase står i EPOST.md. Ingenting fra e-postene lagres i Kontor.</p>`,
    foot: '<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Lagre</button>' });
  const demo = () => { $('#ms-demo', p.body).innerHTML = `<small class="muted">Slik blir det:</small><div>${sigHtml('Kari Nordmann', 'Medarbeider', { base: new URL('./', location.href).href, tpl: $('#ms-sig', p.body).value || DEFAULT_SIG })}</div>`; };
  $('#ms-sig', p.body).oninput = demo; demo();
  $('#ms-test', p.body).onclick = async () => { const r = $('#ms-res', p.body); r.textContent = 'Tester …'; try { r.textContent = (await call('test')).note; } catch (e) { r.textContent = e.message; } };
  $('[data-x]', p.el).onclick = () => p.forceClose();
  $('[data-ok]', p.el).onclick = () => { const s = S.settings(); s.mail = { ...(s.mail || {}), sig: $('#ms-sig', p.body).value.trim() || DEFAULT_SIG }; S.saveSettings(); p.forceClose(); toast('Lagret'); };
}
