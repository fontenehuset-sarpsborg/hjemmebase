// Kontakter som huset bruker: navn, telefon, e-post og kommentar.
// Bedrift eller privat styrer personvernreglene: private kontakter må ha samtykke (frist 30 dager),
// og massesendelser krever eget samtykke for alle.
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid, copyText, MND } from './ui.js';
import * as people from './people.js';
import * as api from './api.js';
import { renderStaff } from './persons.js';

const FRIST = 30;   // dager en privat kontakt kan ligge uten registrert samtykke
const HOW = ['Muntlig', 'Skriftlig / e-post', 'Skjema'];
const SVG = {
  biz: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3"/></svg>',
  person: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  phone: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
  mail: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
  search: '<svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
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
  if ((location.hash.split('/')[2] || '').startsWith('ansatte')) return renderStaffTab();
  if ((location.hash.split('/')[2] || '').startsWith('bedrifter')) return renderOrgTab();
  render();
}
const tabs = (on) => `<div class="seg ct-tabs"><a href="#/kontakter" class="${on === 'k' ? 'on' : ''}">Kontakter</a><a href="#/kontakter/bedrifter" class="${on === 'b' ? 'on' : ''}">Bedrifter</a><a href="#/kontakter/ansatte" class="${on === 'a' ? 'on' : ''}">Ansatte</a></div>`;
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
function row(c) {
  const used = S.listProjects().filter((p) => (p.contacts || []).includes(c.id));
  return `<div class="ct-row ${c.type === 'privat' ? 'priv' : ''}" data-id="${c.id}">
    <span class="ct-ic" title="${c.type === 'privat' ? 'Privat' : 'Bedrift'}">${c.type === 'privat' ? SVG.person : SVG.biz}</span>
    <button type="button" class="ct-main">
      <b>${esc(contactName(c))}</b>${c.org ? (c.orgId ? `<span class="ct-org ct-orgl" data-openorg="${c.orgId}" title="Åpne bedriftskortet">${esc(c.org)}</span>` : `<span class="ct-org">${esc(c.org)}</span>`) : ''}
      ${c.comment ? `<span class="ct-com">${esc(c.comment)}</span>` : ''}
      <span class="ct-badges">${stateBadge(c)}${used.map((p) => `<a class="ct-b prj" href="#/prosjekter/p/${p.id}">${esc(p.title || 'Prosjekt')}</a>`).join('')}</span>
    </button>
    <span class="ct-links">${c.phone ? `<a href="tel:${esc(c.phone.replace(/\s+/g, ''))}" title="Ring">${SVG.phone}<span>${esc(c.phone)}</span></a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}" title="Send e-post">${SVG.mail}<span>${esc(c.email)}</span></a>` : ''}</span>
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
  if (t) list = list.filter((c) => [c.name, c.org, c.phone, c.email, c.comment].join(' ').toLowerCase().includes(t));
  const isNew = editing && editing.isNew;
  ctx.root.innerHTML = `<div class="mt ct">
    <div class="row" style="align-items:flex-end">
      <div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Kontakter</h1>
      <p class="sub" style="margin:0">${all.length} kontakt${all.length === 1 ? '' : 'er'} · ${all.filter((c) => c.type === 'privat').length} private</p></div>
      <span class="spacer"></span>
      <span class="gd-wrap"><button type="button" class="gd-q" id="gd-q" aria-label="Personvern (GDPR)" title="Personvern (GDPR)">?</button><div class="gd-pop" hidden>${GDPR_HTML}</div></span>
      <button class="primary or" id="ct-new">+ Opprett kontakt</button>
    </div>
    ${tabs('k')}
    ${act.length ? `<div class="ct-alert ${late.length ? 'late' : ''}"><b>${act.length} privat${act.length === 1 ? '' : 'e'} kontakt${act.length === 1 ? '' : 'er'} mangler samtykke</b>${late.length ? ` – ${late.length} har passert fristen og må slettes eller få registrert samtykke` : ''}. <button type="button" class="link-add" id="ct-show-act">Vis</button></div>` : ''}
    <div class="tk-filter ct-filter">
      <label class="tk-search">${SVG.search}<input type="search" id="ct-q" placeholder="Søk i navn, firma, telefon, e-post" value="${esc(q)}" autocomplete="off"></label>
      <div class="seg" role="tablist">${[['alle', 'Alle'], ['bedrift', 'Bedrift'], ['privat', 'Privat'], ['mangler', 'Mangler samtykke']].map(([k, l]) => `<button type="button" data-view="${k}" class="${view === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${mass.length ? `<button type="button" class="btn ct-mass" id="ct-mass" title="Kopierer e-postadressene til dem som har samtykket – lim inn som Blindkopi">${SVG.mail} Kopier ${mass.length} e-post${mass.length === 1 ? '' : 'er'} til massesendelse</button>` : ''}
    </div>
    ${isNew ? '<div class="ct-slot" data-slot="new"></div>' : ''}
    <section class="ct-list">${list.map(row).join('') || `<div class="card empty">${all.length ? 'Ingen kontakter passer.' : 'Ingen kontakter ennå. Trykk «+ Opprett kontakt».'}</div>`}</section>
  </div>`;
  $('#ct-new').onclick = () => { editing = { id: uid(), type: 'bedrift', name: '', org: '', phone: '', email: '', comment: '', isNew: true }; render(); };
  const qb = $('#gd-q'), qp = $('.gd-pop');
  qb.onclick = (e) => { e.stopPropagation(); qp.hidden = !qp.hidden; if (!qp.hidden) document.addEventListener('click', function off(ev) { if (!qp.contains(ev.target)) { qp.hidden = true; document.removeEventListener('click', off); } }); };
  const sa = $('#ct-show-act'); if (sa) sa.onclick = () => { view = 'mangler'; render(); };
  $$('[data-view]').forEach((b) => b.onclick = () => { view = b.dataset.view; render(); });
  const mb = $('#ct-mass'); if (mb) mb.onclick = () => copyText(mass.map((c) => c.email).join(', '), `${mass.length} e-postadresser kopiert – lim dem inn som Blindkopi (Bcc)`);
  const inp = $('#ct-q');
  inp.oninput = () => { q = inp.value; const pos = inp.selectionStart; render(); const i2 = $('#ct-q'); i2.focus(); i2.setSelectionRange(pos, pos); };
  $$('.ct-row').forEach((el) => { $('.ct-main', el).onclick = (e) => { if (e.target.closest('a')) return; const oo = e.target.closest('[data-openorg]'); if (oo) { import('./orgs.js').then((m) => m.openOrg(ctx, oo.dataset.openorg, render)); return; } const c = S.getContact(el.dataset.id); if (editing && editing.id === c.id) { editing = null; render(); return; } editing = JSON.parse(JSON.stringify(c)); render(); }; });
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
