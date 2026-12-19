// Kontakter som huset bruker: navn, telefon, e-post og kommentar.
// Bedrift eller privat styrer personvernreglene: private kontakter må ha samtykke (frist 30 dager),
// og massesendelser krever eget samtykke for alle.
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid, copyText, MND } from './ui.js';
import * as X from './xtabs.js'; // egne faner med fritekst («+»)
import * as people from './people.js';
import * as api from './api.js';
import { renderStaff } from './persons.js';
import { popup } from './modal.js';
import { can } from './perms.js';

const FRIST = 30;   // dager en privat kontakt kan ligge uten registrert samtykke
const HOW = ['Muntlig', 'Skriftlig / e-post', 'Skjema'];
const SVG = {
  biz: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3"/></svg>',
  person: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  phone: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
  mail: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
  search: '<svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  lock: '<svg class="ico" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
};

let ctx = null;
let editing = null;
let q = '';
let view = 'alle';

const today = () => S.ymd(new Date());
const fmt = (d) => { if (!d) return ''; const x = S.parseDay(d.slice(0, 10)); return `${x.getDate()}. ${MND[x.getMonth()].slice(0, 3)}${x.getFullYear() !== new Date().getFullYear() ? ' ' + x.getFullYear() : ''}`; };
const addDays = (d, n) => { const x = S.parseDay(d); x.setDate(x.getDate() + n); return S.ymd(x); };
const daysTo = (d) => Math.round((S.parseDay(d) - S.parseDay(today())) / 864e5);

/** Samtykkestatus for private kontakter: null (bedrift), { ok }, eller { due, left, late } */
export function consentState(c) {
  if (c.type !== 'privat') return null;
  if (c.consent && c.consent.given) return { ok: true };
  const due = addDays((c.created || S.now()).slice(0, 10), FRIST);
  const left = daysTo(due);
  return { ok: false, due, left, late: left < 0 };
}
// ---------- skjermede kontakter (019): telefon, e-post og notat ligger i contact_p, som bare ansatte kan lese ----------
const isStaffMe = () => !!(ctx && ctx.me && (ctx.me.superadmin || ctx.me.role !== 'medlem'));
export const full = (c) => (c && c.sensitive ? { ...c, ...(S.getItem('contact_p', c.id) || {}), id: c.id, sensitive: true } : c);
export function saveFull(c) {
  const x = { ...c }; delete x.isNew;
  if (x.sensitive) {
    S.saveItem('contact_p', { id: x.id, phone: x.phone || '', email: x.email || '', comment: x.comment || '', xtabs: x.xtabs || [] });
    S.saveContact({ ...x, phone: '', email: '', comment: '', xtabs: [] });
  } else {
    S.saveContact(x);
    if (S.getItem('contact_p', x.id)) S.deleteItem('contact_p', x.id);
  }
}
// ---------- PERSONVERN-E-POST til kontakten (js/gdprmail.js) ----------
/** Bedriftskontakt som ikke har fått personvern-e-posten (lagt inn etter at ordningen startet) */
export const gdprDue = (c) => c.type !== 'privat' && !(c.gdpr && c.gdpr.sent) && (c.created || '') >= ((S.settings() || {}).gdprSince || '9999');
function gdprBlock(c) {
  const g = c.gdpr || {};
  return `<div class="ct-consent ${g.sent ? 'ok' : 'warn'} ct-gdprmail"><div><b>E-post om personvern</b><small>${g.sent ? `Sendt ${esc(fmt(g.sent))}${g.by ? ' av ' + esc(people.name(g.by)) : ''}.` : c.email ? 'Ikke sendt ennå. Kontakten skal få vite hva vi har lagret, og hvordan de ber om endring eller sletting.' : 'Legg inn e-postadressen først.'}</small></div>
    <button type="button" class="btn sm" id="ctp-gdpr" ${c.email ? '' : 'disabled'}>${g.sent ? 'Send på nytt' : 'Skriv e-posten'}</button></div>`;
}
export const needsAction = () => S.listContacts().filter((c) => { const s = consentState(c); return s && !s.ok; });
export const contactName = (c) => c.name || 'Uten navn';
export function contactLine(c) {
  return [c.org, c.phone, c.email].filter(Boolean).join(' · ');
}

export const GDPR_HTML = `
  <b class="gd-h">Kort om personvern for kontakter</b>
  <p><b>Bedrift.</b> Navn, jobbtelefon og jobb-e-post til folk vi samarbeider med kan lagres uten samtykke, så lenge de bare brukes til samarbeidet (berettiget interesse). Det er likevel personopplysninger: lagre bare det som trengs, og slett når samarbeidet er over.</p>
  <p><b>Privat.</b> Lagre bare med samtykke. Har vi fått opplysningene fra noen andre, skal personen få vite det innen rimelig tid og senest innen én måned, eller ved første kontakt hvis det skjer før. Kontor gir derfor ${FRIST} dagers frist: registrer samtykke eller slett kontakten.</p>
  <p><b>Massesendelser</b> (nyhetsbrev, e-post eller SMS til mange): regn med at det krever samtykke på forhånd fra hver mottaker, også bedriftskontakter med eget navn i adressen. Huk bare av «Samtykke til massesendelser» når dere har det.</p>
  <p><b>Aldri i kommentarfeltet:</b> helseopplysninger, diagnoser eller at noen er medlem i Fontenehuset. Det regnes som særlig sensitive opplysninger.</p>
  <p>Alle i huset ser kontaktene. Ber noen om innsyn eller sletting, gjør det med en gang.</p>
  <small class="muted">Forenklet oppsummering av personvernforordningen og markedsføringsloven § 15, ikke juridisk rådgivning.</small>`;

export async function show(c) {
  ctx = c; editing = null;
  ctx.root.innerHTML = '<div class="loading">Laster …</div>';
  await S.load(ctx.house.id);
  ctx.deps = await api.listDepartments(ctx.house.id).catch(() => []);
  // DIALOG (020): tall på fanene Følg opp og Venter på behandling
  if (isAdminMe()) { try { const D = await import('./dialog.js'); pendN = D.pendingConvos().length; dueN = D.dueList().late; } catch { /* */ } }
  if ((location.hash.split('/')[2] || '').startsWith('ansatte')) return renderStaffTab();
  if ((location.hash.split('/')[2] || '').startsWith('bedrifter')) return renderOrgTab();
  if ((location.hash.split('/')[2] || '').startsWith('folg-opp') && isAdminMe()) return renderFollowTab();
  if ((location.hash.split('/')[2] || '').startsWith('venter') && isAdminMe()) return renderPendingTab();
  render();
  // lenke fra Outlook-tillegget: #/kontakter/k/<id>/<fane>
  const [, , k, cid, ctab] = location.hash.split('/');
  if (k === 'k' && cid && S.getContact(cid)) openContact(ctx, cid, () => { history.replaceState(null, '', '#/kontakter'); render(); }, ctab || 'info');
}
const isAdminMe = () => !!(ctx && ctx.me && (ctx.me.superadmin || (ctx.me.role === 'admin' && ctx.me.house_id === ctx.house.id)));
let dueN = 0;
const tabs = (on) => `<div class="seg ct-tabs"><a href="#/kontakter" class="${on === 'k' ? 'on' : ''}">Kontakter</a><a href="#/kontakter/bedrifter" class="${on === 'b' ? 'on' : ''}">Bedrifter</a><a href="#/kontakter/ansatte" class="${on === 'a' ? 'on' : ''}">Ansatte</a>${isAdminMe() ? `<a href="#/kontakter/folg-opp" class="${on === 'f' ? 'on' : ''}">Følg opp${dueN ? ` <i class="ctp-warn">${dueN}</i>` : ''}</a><a href="#/kontakter/venter" class="${on === 'v' ? 'on' : ''}">Venter på behandling${pendN ? ` <i class="ctp-warn">${pendN}</i>` : ''}</a>` : ''}</div>`;
let pendN = 0;
// DIALOG (020): e-poster sendt inn med «Legg i Kontor» der ingen kort hadde adressene (bare admin)
async function renderPendingTab() {
  const D = await import('./dialog.js');
  const draw = () => {
    pendN = D.pendingConvos().length;
    ctx.root.innerHTML = `<div class="mt ct"><div class="row" style="align-items:flex-end"><div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Kontakter</h1></div><span class="spacer"></span></div>${tabs('v')}<p class="sub">E-poster som er sendt inn med «Legg i Kontor», men der ingen person- eller bedriftskort har adressene. Trykk på et navn for å lage kontakt; da flyttes e-posten dit. Navn som ikke får kort, blir bare stående som lapper i tråden.</p><div id="ct-pend"></div></div>`;
    D.renderPending($('#ct-pend'), ctx, draw);
  };
  draw();
}
// DIALOG (020): bedrifter og personer med regel for kontakt som bør kontaktes nå (bare admin)
async function renderFollowTab() {
  const D = await import('./dialog.js');
  const draw = () => {
    dueN = D.dueList().late;
    ctx.root.innerHTML = `<div class="mt ct"><div class="row" style="align-items:flex-end"><div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Kontakter</h1></div><span class="spacer"></span></div>${tabs('f')}<p class="sub">Bedrifter og personer der dere har satt «Hold kontakt» under Dialog, og som bør kontaktes innen to uker. For en bedrift teller kontakt med hvem som helst der.</p><div class="card dg-follow">${D.dueHtml(100)}</div></div>`;
    D.bindDue(ctx.root, ctx, draw);
  };
  draw();
}
async function renderOrgTab() {
  ctx.root.innerHTML = `<div class="mt ct"><div class="row" style="align-items:flex-end"><div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Kontakter</h1></div><span class="spacer"></span></div>${tabs('b')}<div id="ct-orgs"></div></div>`;
  (await import('./orgs.js')).renderOrgs(ctx, $('#ct-orgs'));
}
async function renderStaffTab() {
  ctx.root.innerHTML = `<div class="mt ct"><div class="row" style="align-items:flex-end"><div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Kontakter</h1></div><span class="spacer"></span></div>${tabs('a')}<div id="ct-staff"><div class="loading">Laster …</div></div></div>`;
  await renderStaff(ctx, $('#ct-staff'), ctx.deps || []);
}

function stateBadge(c) {
  const s = consentState(c);
  const mass = c.mass && c.mass.given ? '<span class="ct-b ok">Massesendelser: ja</span>' : '';
  if (!s) return mass;
  if (s.ok) return `<span class="ct-b ok">Samtykke ${esc(fmt(c.consent.date))}</span>${mass}`;
  return `<span class="ct-b ${s.late ? 'late' : 'warn'}">${s.late ? `Mangler samtykke – fristen gikk ut ${esc(fmt(s.due))}` : `Mangler samtykke – ${s.left} dag${s.left === 1 ? '' : 'er'} igjen`}</span>${mass}`;
}
function row(c0) {
  const c = full(c0), hidden = c0.sensitive && !isStaffMe();
  const used = S.listProjects().filter((p) => (p.contacts || []).includes(c.id));
  return `<div class="ct-row ${c.type === 'privat' ? 'priv' : ''}" data-id="${c.id}">
    <span class="ct-ic" title="${c.type === 'privat' ? 'Privat' : 'Bedrift'}">${c.type === 'privat' ? SVG.person : SVG.biz}</span>
    <button type="button" class="ct-main">
      <b>${esc(contactName(c))}</b>${c.org ? (c.orgId ? `<span class="ct-org ct-orgl" data-openorg="${c.orgId}" title="Åpne bedriftskortet">${esc(c.org)}</span>` : `<span class="ct-org">${esc(c.org)}</span>`) : ''}
      ${c.comment ? `<span class="ct-com">${esc(c.comment)}</span>` : ''}
      <span class="ct-badges">${stateBadge(c)}${used.map((p) => `<a class="ct-b prj" href="#/prosjekter/p/${p.id}">${esc(p.title || 'Prosjekt')}</a>`).join('')}</span>
    </button>
    ${c0.sensitive ? `<span class="ct-sens" title="${hidden ? 'Bare ansatte ser kontaktinformasjonen' : 'Skjermet: medlemmer ser bare navn og bedrift'}">${SVG.lock}Skjermet</span>` : ''}
    <span class="ct-links">${hidden ? '' : c.phone ? `<a href="tel:${esc(c.phone.replace(/\s+/g, ''))}" title="Ring">${SVG.phone}<span>${esc(c.phone)}</span></a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}" title="Send e-post">${SVG.mail}<span>${esc(c.email)}</span></a>` : ''}</span>
  </div>`;
}

function render() {
  const all = S.listContacts();
  const act = needsAction();
  const late = act.filter((c) => consentState(c).late);
  const mass = all.filter((c) => c.mass && c.mass.given && c.email);
  const t = q.trim().toLowerCase();
  let list = all;
  if (view === 'bedrift') list = list.filter((c) => c.type !== 'privat');
  if (view === 'privat') list = list.filter((c) => c.type === 'privat');
  if (view === 'mangler') list = act;
  if (t) list = list.filter((c0) => { const c = full(c0); return [c.name, c.org, c.phone, c.email, c.comment].join(' ').toLowerCase().includes(t); });
  const isNew = editing && editing.isNew;
  ctx.root.innerHTML = `<div class="mt ct">
    <div class="row" style="align-items:flex-end">
      <div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Kontakter</h1>
      <p class="sub" style="margin:0">${all.length} kontakt${all.length === 1 ? '' : 'er'} · ${all.filter((c) => c.type === 'privat').length} private</p></div>
      <span class="spacer"></span>
      <span class="gd-wrap"><button type="button" class="gd-q" id="gd-q" aria-label="Personvern (GDPR)" title="Personvern (GDPR)">?</button><div class="gd-pop" hidden>${GDPR_HTML}</div></span>
      <button class="primary or" id="ct-new">+ Ny kontakt</button>
    </div>
    ${tabs('k')}
    ${act.length ? `<div class="ct-alert ${late.length ? 'late' : ''}"><b>${act.length} privat${act.length === 1 ? '' : 'e'} kontakt${act.length === 1 ? '' : 'er'} mangler samtykke</b>${late.length ? ` – ${late.length} har passert fristen og må slettes eller få registrert samtykke` : ''}. <button type="button" class="link-add" id="ct-show-act">Vis</button></div>` : ''}
    <div class="tk-filter ct-filter">
      <label class="tk-search">${SVG.search}<input type="search" id="ct-q" placeholder="Søk i navn, firma, telefon, e-post" value="${esc(q)}" autocomplete="off"></label>
      <div class="seg" role="tablist">${[['alle', 'Alle'], ['bedrift', 'Bedrift'], ['privat', 'Privat'], ['mangler', 'Mangler samtykke']].map(([k, l]) => `<button type="button" data-view="${k}" class="${view === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${mass.length ? `<button type="button" class="btn ct-mass" id="ct-mass" title="Kopierer e-postadressene til dem som har samtykket – lim inn som Blindkopi">${SVG.mail} Kopier ${mass.length} e-post${mass.length === 1 ? '' : 'er'} til massesendelse</button>` : ''}
    </div>
    ${isNew ? '<div class="ct-slot" data-slot="new"></div>' : ''}
    <section class="ct-list">${list.map(row).join('') || `<div class="card empty">${all.length ? 'Ingen kontakter passer.' : 'Ingen kontakter ennå. Trykk «+ Ny kontakt».'}</div>`}</section>
  </div>`;
  $('#ct-new').onclick = () => openContact(ctx, null, render);
  const qb = $('#gd-q'), qp = $('.gd-pop');
  qb.onclick = (e) => { e.stopPropagation(); qp.hidden = !qp.hidden; if (!qp.hidden) document.addEventListener('click', function off(ev) { if (!qp.contains(ev.target)) { qp.hidden = true; document.removeEventListener('click', off); } }); };
  const sa = $('#ct-show-act'); if (sa) sa.onclick = () => { view = 'mangler'; render(); };
  $$('[data-view]').forEach((b) => b.onclick = () => { view = b.dataset.view; render(); });
  const mb = $('#ct-mass'); if (mb) mb.onclick = () => copyText(mass.map((c) => c.email).join(', '), `${mass.length} e-postadresser kopiert – lim dem inn som Blindkopi (Bcc)`);
  const inp = $('#ct-q');
  inp.oninput = () => { q = inp.value; const pos = inp.selectionStart; render(); const i2 = $('#ct-q'); i2.focus(); i2.setSelectionRange(pos, pos); };
  $$('.ct-row').forEach((el) => { $('.ct-main', el).onclick = (e) => { if (e.target.closest('a')) return; const oo = e.target.closest('[data-openorg]'); if (oo) { import('./orgs.js').then((m) => m.openOrg(ctx, oo.dataset.openorg, render)); return; } openContact(ctx, el.dataset.id, render); }; });
  if (editing) drawForm();
}

/** Skjema for kontakt. Brukes både på siden og i vindu fra et prosjekt (onDone). */
export function formHtml(c) {
  const priv = c.type === 'privat';
  const cs = c.consent || {}, ms = c.mass || {};
  const due = addDays((c.created || S.now()).slice(0, 10), FRIST);
  return `
    <div class="ct-top">
      <div class="seg ct-type">${[['bedrift', 'Bedrift', SVG.biz], ['privat', 'Privat', SVG.person]].map(([k, l, ic]) => `<button type="button" data-type="${k}" class="${(c.type || 'bedrift') === k ? 'on' : ''}">${ic}${l}</button>`).join('')}</div>
      <span class="muted ct-type-h">${priv ? 'Privatperson: krever samtykke til lagring.' : 'Kontaktperson i bedrift, kommune eller organisasjon.'}</span>
    </div>
    <div class="ct-grid">
      <label>Navn<input type="text" data-f="name" value="${esc(c.name || '')}" placeholder="Fornavn Etternavn" autocomplete="off"></label>
      <label>${priv ? 'Tilknytning' : 'Bedrift / organisasjon'}<input type="text" data-f="org" value="${esc(c.org || '')}" placeholder="${priv ? 'F.eks. frivillig, fotograf, foredragsholder' : 'F.eks. NAV Sarpsborg – veileder'}" autocomplete="off"></label>
      <label>Telefon<input type="tel" data-f="phone" value="${esc(c.phone || '')}" placeholder="900 00 000" autocomplete="off"></label>
      <label>E-post<input type="email" data-f="email" value="${esc(c.email || '')}" placeholder="navn@eksempel.no" autocomplete="off"></label>
      <div class="wide ct-deps"><span class="ct-dl">Avdeling</span>${((ctx && ctx.deps) || []).map((d) => `<label class="pc-chip"><input type="checkbox" data-dep="${d.id}" ${(c.depts || []).includes(d.id) ? 'checked' : ''}><span>${esc(d.name)}</span></label>`).join('') || '<span class="muted">Ingen avdelinger</span>'}</div>
      <label class="wide">Kommentar<textarea data-f="comment" rows="2" placeholder="Hva hjelper de oss med? Ikke skriv helseopplysninger eller medlemskap.">${esc(c.comment || '')}</textarea></label>
    </div>
    ${priv ? `<div class="ct-consent ${cs.given ? 'ok' : 'warn'}">
      <label class="ct-chk"><input type="checkbox" data-c="given" ${cs.given ? 'checked' : ''}><span><b>Personen har samtykket til at vi lagrer kontaktinfoen</b><small>${cs.given ? '' : `Uten samtykke må kontakten slettes innen ${esc(fmt(due))} (${FRIST} dager).`}</small></span></label>
      ${cs.given ? `<div class="ct-cfields"><label>Dato<input type="date" data-c="date" value="${esc(cs.date || today())}"></label><label>Hvordan<select data-c="how">${HOW.map((h) => `<option ${cs.how === h ? 'selected' : ''}>${h}</option>`).join('')}</select></label></div>` : ''}
    </div>` : ''}
    <div class="ct-consent mass ${ms.given ? 'ok' : ''}">
      <label class="ct-chk"><input type="checkbox" data-m="given" ${ms.given ? 'checked' : ''}><span><b>Samtykke til massesendelser</b><small>Nyhetsbrev, invitasjoner og andre utsendelser til mange.${ms.given && ms.date ? ' Registrert ' + esc(fmt(ms.date)) + '.' : ''}</small></span></label>
    </div>`;
}
export function bindForm(box, c, rerender) {
  $$('[data-f]', box).forEach((i) => i.oninput = () => { c[i.dataset.f] = i.value; });
  $$('[data-dep]', box).forEach((i) => i.onchange = () => { c.depts = $$('[data-dep]', box).filter((x) => x.checked).map((x) => x.dataset.dep); });
  $$('[data-type]', box).forEach((b) => b.onclick = () => { if (c.type === b.dataset.type) return; c.type = b.dataset.type; rerender(); });
  const cg = $('[data-c="given"]', box);
  if (cg) cg.onchange = () => { c.consent = cg.checked ? { given: true, date: today(), how: HOW[0], by: ctx && ctx.me ? ctx.me.display_name || ctx.me.email : '' } : { given: false }; rerender(); };
  $$('[data-c="date"],[data-c="how"]', box).forEach((i) => i.onchange = () => { c.consent[i.dataset.c] = i.value; });
  const mg = $('[data-m="given"]', box);
  mg.onchange = () => { c.mass = mg.checked ? { given: true, date: today() } : { given: false }; rerender(); };
}
export function validate(c) {
  c.name = (c.name || '').trim();
  if (!c.name) return 'Skriv navnet';
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) return 'E-postadressen ser ikke riktig ut';
  if (/diagnose|psykisk|psykiatri|medlem (i|på) fontene|innlagt|medisiner|sykdom|\brus\b/i.test(c.comment || '')
    && !confirm('Kommentaren ser ut til å kunne inneholde helseopplysninger eller medlemskap. Det skal ikke lagres her.\n\nLagre likevel?')) return 'Rett kommentaren og lagre igjen';
  return '';
}

function drawForm() {
  const c = editing;
  const slot = c.isNew ? $('[data-slot="new"]') : $(`.ct-row[data-id="${c.id}"]`);
  if (!slot) { editing = null; return; }
  const box = document.createElement('div');
  box.className = 'card ct-form';
  box.innerHTML = `${formHtml(c)}
    <div class="ct-bottom">${c.isNew ? '' : `<span class="muted ct-by">Lagt inn ${esc(fmt(c.created))}${c.by ? ' av ' + esc(people.name(c.by)) : ''}</span>`}<span class="spacer"></span>${c.isNew ? '' : '<button class="danger" id="ct-del">Slett</button>'}<button id="ct-cancel">Avbryt</button><button class="primary or" id="ct-save">Lagre</button></div>`;
  slot.replaceWith(box);
  const re = () => { const nb = document.createElement('div'); if (c.isNew) { nb.className = 'ct-slot'; nb.dataset.slot = 'new'; } else { nb.className = 'ct-row'; nb.dataset.id = c.id; } box.replaceWith(nb); drawForm(); };
  bindForm(box, c, re);
  $('#ct-cancel', box).onclick = () => { editing = null; render(); };
  $('#ct-save', box).onclick = () => {
    const err = validate(c); if (err) { toast(err); return; }
    if (c.isNew) { c.by = ctx.me.email; c.created = S.now(); }
    delete c.isNew; S.saveContact(c); editing = null; toast('Kontakten er lagret'); render();
  };
  const del = $('#ct-del', box);
  if (del) del.onclick = () => { if (!confirm(`Slette ${c.name || 'kontakten'}? Den fjernes også fra prosjektene den er koblet til.`)) return; S.deleteContact(c.id); editing = null; toast('Kontakten er slettet'); render(); };
  if (c.isNew) $('[data-f="name"]', box).focus();
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// ---------- kontaktkortet som popup med faner ----------
const TABS = (c, withDialog) => [['info', 'Kontaktinformasjon'], ...(c.type === 'privat' ? [['samtykke', 'Samtykker']] : [['bedrift', 'Bedrift'], ['samtykke', 'Samtykker']]), ...(withDialog ? [['dialog', 'Dialog']] : []), ['notater', 'Notater']];
export function openContact(c0, id, after, startTab = 'info', draft = null) {
  ctx = { ...(ctx || {}), ...c0 };
  const orig = id ? S.getContact(id) : null;
  const hidden = orig && orig.sensitive && !isStaffMe();
  // ny kontakt: ikke bedriftskontakt før det krysses av (da kommer fanen Bedrift). draft fylles inn fra f.eks. en e-postlapp.
  const c = orig ? JSON.parse(JSON.stringify(full(orig))) : { id: uid(), type: draft && draft.type ? draft.type : 'privat', name: '', org: '', phone: '', email: '', comment: '', depts: [], isNew: true, ...(draft || {}) };
  delete c.biz;
  const snap = () => JSON.stringify({ ...c, isNew: undefined });
  let start = snap();
  let tab = startTab;
  const m = popup({ title: orig ? contactName(c) : 'Ny kontakt', sub: c.type === 'privat' ? 'Privatperson' : 'Kontaktperson i bedrift', size: 'm', cls: 'ctp', onClose: () => after && after(),
    dirty: () => !hidden && snap() !== start, onSave: async () => { if (!save()) throw new Error('ikke lagret'); },
    foot: `${orig && can(ctx.me, 'slette') && !hidden ? '<button type="button" class="btn danger-txt" data-del>Slett</button>' : ''}${orig ? `<span class="muted ctp-by">Lagt inn ${esc(fmt(c.created))}${c.by ? ' av ' + esc(people.name(c.by)) : ''}</span>` : ''}<span class="spacer"></span><button type="button" class="btn" data-cancel>${hidden ? 'Lukk' : 'Avbryt'}</button>${hidden ? '' : '<button type="button" class="btn primary or" data-save>Lagre</button>'}` });
  const save = () => {
    const err = validate(c); if (err) { toast(err); return false; }
    if (c.isNew) { c.by = ctx.me.email; c.created = S.now(); }
    saveFull(c); toast('Kontakten er lagret');
    import('./dialog.js').then((D) => D.relinkAll()).catch(() => null); // DIALOG (020): e-poster med adressen legges på kortet
    return true;
  };
  const orgs = () => S.listItems('org').sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
  const draw = () => {
    const priv = c.type === 'privat', cs = c.consent || {}, ms = c.mass || {};
    const due = addDays((c.created || S.now()).slice(0, 10), FRIST);
    const tabs = TABS(c, !!orig && isStaffMe() && !hidden);
    if (!tabs.some(([k]) => k === tab) && !(X.isX(tab) && (c.xtabs || []).some((x) => 'x:' + x.id === tab))) tab = 'info';
    const org = c.orgId && S.getItem('org', c.orgId);
    m.body.innerHTML = `<div class="pc-tabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}${k === 'samtykke' && priv && !cs.given && !c.isNew ? ' <i class="ctp-warn" title="Mangler samtykke">!</i>' : ''}${k === 'samtykke' && !priv && gdprDue(c) ? ' <i class="ctp-warn">!</i>' : ''}</button>`).join('')}${hidden ? '' : X.tabsHtml(c, tab)}</div>
      ${hidden ? '' : X.panelHtml(c, tab)}
      ${hidden ? `<p class="ctp-hidden">${SVG.lock}<span><b>Skjermet kontakt.</b> Bare ansatte ser telefon, e-post og notater.</span></p>` : ''}
      ${tab === 'info' ? `<div class="ctp-toggles">
          <label class="ctp-sens ctp-biz"><span class="pa-sw"><input type="checkbox" id="ctp-biz" ${priv ? '' : 'checked'} ${hidden ? 'disabled' : ''}><i></i></span><span><b>Bedriftskontakt</b><small>${priv ? 'Av: privatperson, krever samtykke. Kryss av for kontaktperson i bedrift, kommune eller organisasjon.' : 'Kontaktperson i bedrift, kommune eller organisasjon. Velg bedrift i fanen «Bedrift».'}</small></span></label>
          ${isStaffMe() ? `<label class="ctp-sens"><span class="pa-sw"><input type="checkbox" id="ctp-sens" ${c.sensitive ? 'checked' : ''}><i></i></span><span><b>Skjermet</b><small>Bare ansatte ser telefon, e-post og notater. For f.eks. politikere og helsearbeidere.</small></span></label>` : ''}
        </div>
        <div class="pc-form">
          <label class="wide">Navn<input data-f="name" value="${esc(c.name || '')}" placeholder="Fornavn Etternavn" autocomplete="off" ${hidden ? 'readonly' : ''}></label>
          ${priv ? `<label class="wide">Tilknytning<input data-f="org" value="${esc(c.org || '')}" placeholder="F.eks. frivillig, fotograf, foredragsholder" autocomplete="off"></label>` : ''}
          ${hidden ? '' : `<label>Telefon<input type="tel" data-f="phone" value="${esc(c.phone || '')}" placeholder="900 00 000" autocomplete="off"></label>
          <label>E-post<input type="email" data-f="email" value="${esc(c.email || '')}" placeholder="navn@eksempel.no" autocomplete="off"></label>`}
          ${!priv ? `<p class="wide muted ctp-orgline">${org ? `Bedrift: <b>${esc(org.name)}</b>${c.role ? ` · ${esc(c.role)}` : ''}` : c.org ? `Bedrift: <b>${esc(c.org)}</b>` : 'Velg bedrift under fanen «Bedrift».'}</p>` : ''}
        </div>` : ''}
      ${tab === 'bedrift' ? `<div class="pc-form">
          <label class="wide">Bedrift<span class="ctp-orgpick"><select id="ctp-org"><option value="">Ingen valgt</option>${orgs().map((o) => `<option value="${o.id}" ${o.id === c.orgId ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select><button type="button" class="btn" id="ctp-neworg">+ Ny bedrift</button></span></label>
          <div class="wide ctp-neworg" hidden><input id="ctp-neworg-n" placeholder="Navnet på bedriften" autocomplete="off"><button type="button" class="btn primary or" id="ctp-neworg-ok">Lag bedriftskort</button></div>
          ${org ? '' : `<label class="wide">Bedrift / organisasjon<input data-f="org" value="${esc(c.org || '')}" placeholder="F.eks. NAV Sarpsborg" autocomplete="off"></label>`}
          <label class="wide">Rolle<input data-f="role" value="${esc(c.role || '')}" placeholder="F.eks. veileder, leder, kontaktperson" autocomplete="off"></label>
        </div>
        ${org ? `<div class="ctp-org"><b>${esc(org.name)}</b><small class="muted">${esc([org.phone, org.email, org.web].filter(Boolean).join(' · '))}</small><button type="button" class="btn sm" id="ctp-openorg">Åpne bedriftskortet</button></div>`
          : c.org ? `<p><button type="button" class="btn sm" id="ctp-mkorg">Lag bedriftskort for «${esc(c.org.split(/\s[–-]\s/)[0])}»</button></p>` : ''}` : ''}
      ${tab === 'samtykke' ? `${priv ? `<div class="ct-consent ${cs.given ? 'ok' : 'warn'}">
          <label class="ct-chk"><input type="checkbox" data-c="given" ${cs.given ? 'checked' : ''}><span><b>Personen har samtykket til at vi lagrer kontaktinfoen</b><small>${cs.given ? '' : `Uten samtykke må kontakten slettes innen ${esc(fmt(due))} (${FRIST} dager).`}</small></span></label>
          ${cs.given ? `<div class="ct-cfields"><label>Dato<input type="date" data-c="date" value="${esc(cs.date || today())}"></label><label>Hvordan<select data-c="how">${HOW.map((h) => `<option ${cs.how === h ? 'selected' : ''}>${h}</option>`).join('')}</select></label></div>` : ''}
        </div>` : '<p class="muted">Kontaktpersoner i bedrifter kan lagres uten samtykke så lenge de bare brukes til samarbeidet.</p>'}
        <div class="ct-consent mass ${ms.given ? 'ok' : ''}"><label class="ct-chk"><input type="checkbox" data-m="given" ${ms.given ? 'checked' : ''}><span><b>Samtykke til massesendelser</b><small>Nyhetsbrev, invitasjoner og andre utsendelser til mange.${ms.given && ms.date ? ' Registrert ' + esc(fmt(ms.date)) + '.' : ''}</small></span></label></div>
        ${orig && !hidden ? gdprBlock(c) : ''}
        <details class="ctp-gdpr"><summary>Kort om personvern</summary>${GDPR_HTML}</details>` : ''}
      ${tab === 'notater' ? `${hidden ? '' : `<label class="ctp-l">Notat<textarea data-f="comment" rows="5" placeholder="Hva hjelper de oss med? Ikke skriv helseopplysninger eller medlemskap.">${esc(c.comment || '')}</textarea></label>`}
        <div class="ct-deps"><span class="ct-dl">Avdeling</span>${((ctx && ctx.deps) || []).map((d) => `<label class="pc-chip"><input type="checkbox" data-dep="${d.id}" ${(c.depts || []).includes(d.id) ? 'checked' : ''}><span>${esc(d.name)}</span></label>`).join('') || '<span class="muted">Ingen avdelinger</span>'}</div>
        ${orig ? `<p class="muted">${S.listProjects().filter((p) => (p.contacts || []).includes(c.id)).map((p) => `Prosjekt: <a href="#/prosjekter/p/${p.id}">${esc(p.title || 'Prosjekt')}</a>`).join(' · ')}</p>` : ''}` : ''}`;
    // DIALOG (020): samtaler og regel for kontakt med akkurat denne personen
    if (tab === 'dialog') { const host = document.createElement('div'); m.body.appendChild(host); import('./dialog.js').then((D) => D.renderDialog(host, { kind: 'contact', item: c }, ctx, (every, everySince) => { const cur = S.getContact(c.id); if (cur) S.saveContact({ ...cur, every, everySince }); start = snap(); })); }
    $$('[data-tab]', m.body).forEach((b) => b.onclick = () => { tab = b.dataset.tab; draw(); });
    if (!hidden) X.bind(m.body, c, tab, (t) => { tab = t || 'info'; draw(); });
    // PERSONVERN-E-POST: status og knapp i fanen Samtykker
    const gb = $('#ctp-gdpr', m.body); if (gb) gb.onclick = () => { if (snap() !== start) { if (!save()) return; start = snap(); } import('./gdprmail.js').then((G) => G.compose(ctx, c, () => { const cur = S.getContact(c.id); if (cur) { c.gdpr = cur.gdpr; start = snap(); } draw(); })); };
    $$('[data-f]', m.body).forEach((i) => i.oninput = () => { c[i.dataset.f] = i.value; if (i.dataset.f === 'name') $('.kp-h h2', m.el).textContent = i.value || 'Ny kontakt'; });
    $$('[data-dep]', m.body).forEach((i) => i.onchange = () => { c.depts = $$('[data-dep]', m.body).filter((x) => x.checked).map((x) => x.dataset.dep); });
    const bz = $('#ctp-biz', m.body); if (bz) bz.onchange = () => { c.type = bz.checked ? 'bedrift' : 'privat'; $('.kp-sub', m.el).textContent = c.type === 'privat' ? 'Privatperson' : 'Kontaktperson i bedrift'; draw(); };
    const sens = $('#ctp-sens', m.body); if (sens) sens.onchange = () => { c.sensitive = sens.checked; };
    const os = $('#ctp-org', m.body); if (os) os.onchange = () => { const o = S.getItem('org', os.value); c.orgId = o ? o.id : null; if (o) c.org = o.name + (c.role ? ` – ${c.role}` : ''); draw(); };
    // + Ny bedrift: bare navnet, resten fylles ut på bedriftskortet senere (e-postdomenet foreslås)
    const no = $('#ctp-neworg', m.body); if (no) no.onclick = () => { const w = $('.ctp-neworg', m.body); w.hidden = !w.hidden; const i = $('#ctp-neworg-n', m.body); if (!w.hidden) { if (!i.value) i.value = c.org ? c.org.split(/\s[–-]\s/)[0] : ''; i.focus(); } };
    const nok = $('#ctp-neworg-ok', m.body); if (nok) { const mk2 = () => { const n = $('#ctp-neworg-n', m.body).value.trim(); if (!n) { toast('Skriv navnet på bedriften'); return; } const o = S.saveItem('org', { id: uid(), name: n, orgnr: '', phone: '', email: '', web: (c.email || '').split('@')[1] && !/gmail|hotmail|outlook|live|icloud|yahoo|online\.no/i.test(c.email.split('@')[1]) ? c.email.split('@')[1] : '', address: '', note: '', depts: c.depts || [], created: S.now(), by: ctx.me.email }); c.orgId = o.id; c.org = o.name + (c.role ? ` – ${c.role}` : ''); toast('Bedriftskortet er laget'); draw(); }; nok.onclick = mk2; $('#ctp-neworg-n', m.body).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); mk2(); } }; }
    const oo = $('#ctp-openorg', m.body); if (oo) oo.onclick = () => import('./orgs.js').then((x) => x.openOrg(ctx, c.orgId, draw));
    const mk = $('#ctp-mkorg', m.body); if (mk) mk.onclick = () => { const o = S.saveItem('org', { id: uid(), name: c.org.split(/\s[–-]\s/)[0].trim(), orgnr: '', phone: '', email: '', web: '', address: '', note: '', depts: c.depts || [], created: S.now(), by: ctx.me.email }); c.orgId = o.id; draw(); toast('Bedriftskortet er laget'); };
    const cg = $('[data-c="given"]', m.body); if (cg) cg.onchange = () => { c.consent = cg.checked ? { given: true, date: today(), how: HOW[0], by: ctx.me.display_name || ctx.me.email } : { given: false }; draw(); };
    $$('[data-c="date"],[data-c="how"]', m.body).forEach((i) => i.onchange = () => { c.consent[i.dataset.c] = i.value; });
    const mg = $('[data-m="given"]', m.body); if (mg) mg.onchange = () => { c.mass = mg.checked ? { given: true, date: today() } : { given: false }; draw(); };
    if (tab === 'info' && !orig) { const n = $('[data-f="name"]', m.body); if (n && !c.name) n.focus(); }
  };
  draw();
  $('[data-cancel]', m.el).onclick = () => m.close();
  const sv = $('[data-save]', m.el); if (sv) sv.onclick = () => { if (save()) m.forceClose(); };
  const dl = $('[data-del]', m.el); if (dl) dl.onclick = () => { if (!confirm(`Slette ${c.name || 'kontakten'}? Den fjernes også fra prosjektene den er koblet til.`)) return; S.deleteContact(c.id); if (S.getItem('contact_p', c.id)) S.deleteItem('contact_p', c.id); m.forceClose(); toast('Kontakten er slettet'); };
}
