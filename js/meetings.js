// Møter (testversjon): husmøte, avdelingsmøte og standardmøte – planlegging, holde møtet, referat og arkiv.
// Skriving skjer i det felles dokument-systemet (blockdoc.js), så endringer der gjelder alle møtetyper.
import * as S from './meetstore.js';
import * as api from './api.js';
import * as P from './meetprint.js';
import * as tasks from './tasks.js';
import { MEETING_TYPES, SETTINGS } from './meetconfig.js';
import { SECTIONS } from './standards.js';
import { createDoc, newElement, elementHtml } from './blockdoc.js';
import { createEditor, mountSharedToolbar, textToHtml, htmlToPlain } from './richtext.js';
import { pillInput } from './pills.js';
import * as B from './booklet.js';
import * as F from './freemeet.js';
import { meetInviteHtml, bindMeetInvite } from './invite.js';
import { $, $$, esc, uid, toast, MND } from './ui.js';

let ctx = null;          // { me, house, root, go, logo, houseName }
let m = null;            // møtet som vises
let saveT = null, tick = null, prevT = null;
let archFolder = null;   // null = mappeoversikt, ellers 'hus' | 'avd' | 'standard'

const UKEDAG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const T = (mm) => MEETING_TYPES[mm.type];
const has = (mm, sec) => (T(mm).sections || []).includes(sec);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const name = (mm) => P.meetName(mm);
const SVG = {
  back: '<svg class="ico" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  print: '<svg class="ico" viewBox="0 0 24 24"><path d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v7H7z"/></svg>',
  dl: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
  play: '<svg class="ico" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>',
  edit: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  mail: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
  trash: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  up: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  later: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  chev: '<svg class="ico chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  dice: '<svg class="ico" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/></svg>',
  q: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/><path d="M10 9a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6 1v.3M12 14v.01"/></svg>',
  hist: '<svg class="ico" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>',
  book: '<svg class="ico" viewBox="0 0 24 24"><path d="M3 5c3-1.5 6-1.5 9 0v15c-3-1.5-6-1.5-9 0zM21 5c-3-1.5-6-1.5-9 0v15c3-1.5 6-1.5 9 0z"/></svg>',
  link: '<svg class="ico" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  dots: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>',
  pause: '<svg class="ico" viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  move: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  folder: '<svg class="ico" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  search: '<svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  stop: '<svg class="ico" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  gear: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
};

// ---------- inngang ----------
export async function show(c) {
  ctx = c;
  clearInterval(tick); clearTimeout(saveT);
  await S.load(ctx.house.id);
  S.ensureUpcoming();
  ensureDeptMeetingsForInbox();
  await tasks.loadDeps(ctx.house.id);
  const parts = (location.hash || '').replace(/^#\/?/, '').split('/'); // moter / m / id / view
  if (parts[1] === 'meld') return ctx.go(`#/sak/${ctx.house.id}`);
  if (parts[1] === 'ny') return renderNewPage();
  if (parts[1] === 'arkiv') return renderArchive();
  if (parts[1] === 'innstillinger') return isAdmin() ? renderSettings() : ctx.go('#/moter');
  if (parts[1] === 'papirkurv') return isAdmin() ? renderTrash() : ctx.go('#/moter');
  if (parts[1] === 'm' && parts[2]) {
    m = S.getMeeting(parts[2]);
    if (!m) { toast('Fant ikke møtet'); return ctx.go('#/moter'); }
    const view = parts[3] || (m.status === 'plan' ? 'plan' : m.status === 'live' ? 'live' : 'referat');
    if (F.isFree(m)) await F.render(freeHelpers(), view);
    else if (m.type === 'standard') {
      if (view === 'plan') await renderStdPlan();
      else if (view === 'live' || view === 'rediger') await renderStdLive(view === 'rediger');
      else await renderReferat();
    } else if (view === 'plan') await renderPlan();
    else if (view === 'live' || view === 'rediger') await renderLive(view === 'rediger');
    else await renderReferat();
    stepTabs(view);   // DESIGN 2026: faner planlegging → møtet → referat
    return;
  }
  renderOverview();
}
window.addEventListener('hashchange', () => { const h = document.getElementById('msteps'); if (h && !/^#\/moter\/m\//.test(location.hash)) h.innerHTML = ''; });
// ---------- faner for møtet: planlegging → møtet → referat og eksport ----------
// Man kan gå fritt mellom fanene; hopper man over et steg, får man en advarsel i stedet for en sperre.
function stepTabs(view) {
  if (!m) return;
  // ligger utenfor selve siden, så den blir stående når møtet tegnes på nytt
  let host = document.getElementById('msteps');
  if (!host) { host = document.createElement('div'); host.id = 'msteps'; const mn = document.getElementById('main'); mn.parentNode.insertBefore(host, mn); }
  host.innerHTML = '';
  const cur = view === 'plan' ? 'plan' : view === 'live' || view === 'rediger' ? 'live' : 'referat';
  const st = m.status;   // plan · live · done
  const steps = [['plan', 'Planlegging', st !== 'plan'], ['live', st === 'done' ? 'Møtet (rediger)' : 'Møtet', st === 'done'], ['referat', 'Referat og eksport', false]];
  const nav = document.createElement('nav'); nav.className = 'ms-steps'; nav.setAttribute('aria-label', 'Møtets steg');
  nav.innerHTML = steps.map(([k, l, done], i) => `<button type="button" data-step="${k}" class="${k === cur ? 'on' : ''}${done ? ' done' : ''}"><i>${done ? '✓' : i + 1}</i><span>${l}</span></button>`).join('<span class="ms-line" aria-hidden="true"></span>');
  host.appendChild(nav);
  nav.querySelectorAll('[data-step]').forEach((b) => b.onclick = () => {
    const k = b.dataset.step; if (k === cur) return;
    if (k === 'plan') return goto(m.id, 'plan');
    if (k === 'live') {
      if (st === 'plan') return stepWarn('Møtet er ikke startet', 'Vil du starte møtet nå? Da begynner klokka, og planen blir sakslisten.', 'Start møtet', () => { if (m.type === 'standard' && !(m.stds || []).length) { toast('Velg en standard først'); return; } startMeeting(m); });
      return goto(m.id, st === 'done' ? 'rediger' : 'live');
    }
    if (k === 'referat') {
      if (st !== 'done') return stepWarn('Møtet er ikke avsluttet', 'Referatet blir ikke ferdig før møtet er avsluttet. Vil du se det slik det er nå?', 'Vis likevel', () => goto(m.id, 'referat'));
      return goto(m.id, 'referat');
    }
  });
}
function stepWarn(title, text, okLabel, ok) {
  import('./modal.js').then(({ popup }) => {
    const p = popup({ title, size: 's', body: `<p style="margin:0">${esc(text)}</p>`, foot: `<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>${esc(okLabel)}</button>` });
    p.el.querySelector('[data-x]').onclick = () => p.close();
    p.el.querySelector('[data-ok]').onclick = () => { p.forceClose(); ok(); };
  });
}
/** Det frie møtet (freemeet.js) bruker de samme byggesteinene for topp, bunn og lagring */
function freeHelpers() {
  return { m: () => m, ctx, touch, goto, liveHeader, bindLiveHeader, liveBottom, bindLiveBottom, docOpts, noTab, startMeeting, modal, closeModal, reopenDialog };
}
/** Admin for huset (eller superadmin) */
const isAdmin = () => !!(ctx.me.superadmin || (ctx.me.role === 'admin' && ctx.me.house_id === ctx.house.id));
/** Avdelingsmøter finnes bare når det er en sak: lag møtet når det kommer inn en sak til avdelingen */
function ensureDeptMeetingsForInbox() {
  S.listInbox().forEach((x) => { if (x.target && x.target.type === 'avd' && x.target.deptId) S.deptMeeting(x.target.deptId); });
}
/** Lenke til skjemaet for å melde inn sak (brukes til QR-kode) */
export const submitUrl = (houseId) => `${location.origin}${location.pathname}#/sak/${houseId}`;
const goto = (id, view) => ctx.go(`#/moter/m/${id}${view ? '/' + view : ''}`);

// ---------- lagring ----------
function setSaved(t) { $$('.mt-saved').forEach((el) => { el.textContent = t; }); }
function touch() {
  setSaved('Lagrer …');
  clearTimeout(saveT);
  saveT = setTimeout(() => { S.saveMeeting(m); setSaved('Lagret'); }, 500);
}
export function flush() { if (saveT && m) { clearTimeout(saveT); saveT = null; S.saveMeeting(m); } clearInterval(tick); }

// ---------- felles ----------
/** Tab skal bare gå mellom tekst- og datofelt, ikke knapper */
function noTab(root) { root.querySelectorAll('button, a, select, summary, details').forEach((el) => { el.tabIndex = -1; }); }
const presentNames = () => (m ? m.present || [] : []);
function ensureDocs(mm) {
  (mm.orient || []).forEach((o) => { if (!o.doc) o.doc = [newElement('tema', { title: o.topic || '' })]; });
  (mm.saker || []).forEach((s) => { if (!s.doc) s.doc = [newElement('diskusjon', { fixed: true }), newElement('resultat')]; s.doc.forEach((e) => { if (e.t === 'resultat') e.fixed = false; }); });
  (mm.kultur || []).forEach((k) => { if (!k.doc) k.doc = [newElement('diskusjon', { fixed: true, ph: 'Hva kom fram? Skriv / for flere elementer' })]; });
  (mm.stds || []).forEach((b) => { if (!b.doc) b.doc = [newElement('tekst', { fixed: true, ph: 'Skriv hva som blir sagt … (bruk Spørsmål-knappen over for å stille et spørsmål)' })]; });
}
function pullTasks(mm) {
  const all = [...(mm.orient || []), ...(mm.saker || []), ...(mm.kultur || []), ...(mm.stds || [])].flatMap((x) => x.doc || []);
  all.filter((e) => e.t === 'oppgave').forEach(S.pullTask);
}
function docOpts(label, extra = {}) {
  return {
    types: T(m).elements,
    names: () => [...new Set([...presentNames(), ...tasks.nameSuggestions()])],
    onChange: touch,
    onTask: (el) => S.syncTaskFromElement(m, typeof label === 'function' ? label() : label, el),
    onTaskRemove: (el) => { if (el.taskId) S.deleteTask(el.taskId); },
    ...extra,
  };
}
const deptStyle = (mm) => (mm.type === 'avd' ? ` style="--dc:${P.meetColor(mm)}"` : '');
/** Hvor langt møtet er kommet: ny → planlegges → klar → pågår (eller pause) → ferdig */
function stage(mm) {
  if (mm.status === 'done') return 'done';
  if (mm.status === 'live') return mm.pausedAt ? 'paused' : 'live';
  if (mm.ready) return 'ready';
  const has = mm.planBegun || ['saker', 'orient', 'kultur', 'stds'].some((k) => (mm[k] || []).length) || (F.isFree(mm) && !!(mm.title || (mm.blocks || []).length > 1));
  return has ? 'planning' : 'new';
}
function meetCard(mm, compact) {
  const d = S.parseDay(mm.date);
  const sg = stage(mm);
  const st = { live: '<span class="mchip live">Pågår</span>', paused: '<span class="mchip paused">Pause</span>', done: '<span class="mchip done">Ferdig</span>',
    ready: '<span class="mchip done">Klar</span>', planning: '<span class="mchip plan">Planlegges</span>', new: '<span class="mchip">Ikke planlagt</span>' }[sg];
  const n = F.isFree(mm) ? F.cardInfo(mm) : mm.type === 'standard' ? ((mm.stds || [])[0] ? `Standard ${mm.stds.map((b) => b.n).join(', ')}` : 'Ingen standard valgt') : `${(mm.saker || []).filter((s) => !s.adhoc).length} saker`;
  const main = {
    done: `<a class="btn mc-go st-done" href="#/moter/m/${mm.id}">Referat</a>`,
    new: `<a class="btn mc-go st-new" href="#/moter/m/${mm.id}/plan">${SVG.edit} Planlegg</a>`,
    planning: `<a class="btn mc-go st-planning" href="#/moter/m/${mm.id}/plan">${SVG.edit} Planlegg videre</a>`,
    ready: `<button type="button" class="btn mc-go st-ready" data-start="${mm.id}">${SVG.play} Start</button>`,
    live: `<button type="button" class="btn mc-go st-live" data-start="${mm.id}">${SVG.play} Fortsett</button>`,
    paused: `<button type="button" class="btn mc-go st-paused" data-start="${mm.id}">${SVG.play} Fortsett</button>`,
  }[sg];
  // UX 19.12: midlertidige medlemmer ser «Meld inn sak» i stedet for planlegging
  const simple = ctx && ctx.me && /^medlem/.test(ctx.me.role || '') && !ctx.me.superadmin;
  const btns = simple ? (sg === 'done' ? main : `<a class="btn mc-go" href="#/sak/${ctx.house.id}">+ Meld inn sak</a>`) : sg === 'done' ? main : `${main}
       <button type="button" class="btn icon-btn" data-more="${mm.id}" title="Flere valg" aria-label="Flere valg">${SVG.dots}</button>`;
  return `<div class="mcard ${compact ? 'compact' : ''} t-${mm.type}${sg === 'done' ? ' is-done' : ''}"${deptStyle(mm)}><span class="cal"><b>${d.getDate()}</b>${MND[d.getMonth()].slice(0, 3)}</span>
    <div class="mc-main"><div class="mc-t"><button type="button" class="mc-tlink" data-go title="${{ done: 'Åpne referatet', new: 'Planlegg møtet', planning: 'Fortsett planleggingen', ready: 'Start møtet', live: 'Fortsett møtet', paused: 'Fortsett møtet' }[sg]}"><b>${esc(name(mm))}</b></button></div><span class="muted">${cap(UKEDAG[d.getDay()])} kl. ${esc(mm.time)}${mm.type === 'teams' ? teamsMark(mm) : ''}${n && !(mm.type === 'teams' && n === 'Teams') ? ` · ${esc(n)}` : ''}</span></div>
    <div class="mc-btns">${btns}</div></div>`;
}
/** Teams-ikonet (plattformens eget, fra nettsiden) – klikkbart når lenken finnes, med varseltrekant når den mangler */
const TEAMS_ICON = 'https://www.google.com/s2/favicons?domain=teams.microsoft.com&sz=32';
function teamsMark(mm) {
  const img = `<img class="mc-teams" src="${TEAMS_ICON}" alt="Teams" width="14" height="14" onerror="this.replaceWith(document.createTextNode('Teams'))">`;
  return mm.teamsUrl
    ? ` · <a class="mc-tl" href="${esc(mm.teamsUrl)}" target="_blank" rel="noopener" title="Åpne Teams-møtet">${img}</a>`
    : ` · <span class="mc-tl warn" title="Mangler lenke til Teams-møtet – legg den inn under planleggingen"><svg class="mc-warn" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 3 2 20h20z" fill="#e0a100"/><path d="M12 9v5M12 16.5v.5" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>${img}</span>`;
}
/** Prikkmenyen på møtekortet */
function moreMenu(anchor, mm) {
  closePop();
  const sg = stage(mm);
  const items = [
    ...(sg === 'ready' || sg === 'live' || sg === 'paused' ? [['plan', SVG.edit, sg === 'ready' ? 'Rediger planlegging' : 'Gå til planlegging']] : []),
    ...(sg === 'new' || sg === 'planning' ? [['start', SVG.play, 'Start møtet nå']] : []),
    ['print', SVG.print, F.isFree(mm) ? 'Skriv ut program' : mm.type === 'standard' ? 'Skriv ut standarden' : 'Skriv ut dagsorden'],
    ...(F.isFree(mm) ? [] : [['pdf', SVG.dl, mm.type === 'standard' ? 'Last ned standarden (PDF)' : 'Last ned dagsorden (PDF)'],
      ['blank', SVG.print, mm.type === 'standard' ? 'Skriv ut ark for ønske om standard' : 'Skriv ut ny saksliste (tomt ark)']]),
    ...(sg === 'live' || sg === 'paused' ? [['end', SVG.pause, 'Avslutt møtet …']] : [['cancel', SVG.trash, 'Avlys møtet']]),
  ];
  const pop = document.createElement('div');
  pop.className = 'mt-pop mt more-pop';
  pop.innerHTML = `<div class="pop-h">${esc(name(mm))} · ${esc(P.fmtShortDate(mm.date))}</div>${items.map(([k, ic, l]) => `<button type="button" class="pop-i${k === 'cancel' ? ' danger' : ''}" data-k="${k}">${ic}<span>${esc(l)}</span></button>`).join('')}`;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(r.right - 280, window.innerWidth - 290)) + 'px';
  $$('.pop-i', pop).forEach((b) => b.onclick = () => {
    closePop();
    const k = b.dataset.k;
    if (k === 'plan') ctx.go(`#/moter/m/${mm.id}/plan`);
    if (k === 'start') { if (mm.type === 'standard' && !(mm.stds || []).length) { toast('Velg en standard først'); ctx.go(`#/moter/m/${mm.id}/plan`); return; } startMeeting(mm); }
    if (k === 'print') { if (F.isFree(mm)) F.printAgenda(mm); else printAgenda(mm); }
    if (k === 'pdf') downloadAgenda(mm, anchor);
    if (k === 'blank') P.printHtml(P.blankListHtml(mm, ctx), P.pdfName(mm, 'saksliste'));
    if (k === 'end') endDialog(mm);
    if (k === 'cancel') {
      if (!confirm(`Avlyse ${name(mm).toLowerCase()} ${P.fmtShortDate(mm.date)}? Det flyttes til papirkurven.`)) return;
      S.deleteMeeting(mm.id, ctx.me.display_name || ctx.me.email, { cancelled: true });
      S.ensureUpcoming(); toast('Møtet er avlyst'); ctx.go(location.hash || '#/');
    }
  });
  setTimeout(() => document.addEventListener('click', closePopOutside), 0);
}
/** Knappene i møtekort (brukes også på dashbordet) */
export function bindMeetCards(scope, c) {
  if (c) ctx = { ...(ctx || {}), ...c };
  $$('[data-start]', scope).forEach((b) => b.onclick = () => startMeeting(S.getMeeting(b.dataset.start)));
  $$('[data-agenda]', scope).forEach((b) => b.onclick = () => downloadAgenda(S.getMeeting(b.dataset.agenda), b));
  $$('[data-print]', scope).forEach((b) => b.onclick = () => printAgenda(S.getMeeting(b.dataset.print)));
  $$('[data-more]', scope).forEach((b) => b.onclick = (e) => { e.stopPropagation(); moreMenu(b, S.getMeeting(b.dataset.more)); });
  $$('[data-refmenu]', scope).forEach((b) => b.onclick = (e) => { e.stopPropagation(); referatMenu(b); });
  $$('[data-end]', scope).forEach((b) => b.onclick = () => endDialog(S.getMeeting(b.dataset.end)));
  $$('.mcard [data-go]', scope).forEach((b) => b.onclick = () => { const g = $('.mc-go', b.closest('.mcard')); if (g) g.click(); });
  $$('[data-newmeet]', scope).forEach((b) => b.onclick = (e) => { e.stopPropagation(); newMeetingMenu(b); });
  $$('[data-blanklist]', scope).forEach((b) => b.onclick = (e) => { e.stopPropagation(); blankListMenu(b); });
}
/** Dashbord: møter + oppgaver (venstre kolonne) */
export async function dashHtml(c) {
  ctx = { ...(ctx || {}), ...c };
  await S.load(c.house.id); S.ensureUpcoming(); ensureDeptMeetingsForInbox();
  await tasks.loadDeps(c.house.id);
  const anyDone = S.listMeetings().some((x) => x.status === 'done');
  return `<section class="card mt">
      <div class="row"><h2 style="margin:0">Planlagte møter</h2><span class="spacer"></span>
        ${anyDone ? `<button type="button" class="link-btn" data-refmenu title="Last ned referat fra et av de siste møtene">${SVG.dl}<span>Referater</span></button>` : ''}<button type="button" class="link-btn" data-newmeet>+ Nytt møte</button><a class="muted" href="#/moter">Alle møter ›</a></div>
      <div class="mlist">${S.upcoming().slice(0, 5).map((mm) => meetCard(mm, true)).join('')}</div>
    </section>`;
}
/** Dashbord: oppgaver (alle brukere) */
export async function dashTasksHtml(c, loaded) {
  if (!loaded) await S.load(c.house.id);
  await tasks.loadDeps(c.house.id);
  const late = tasks.openForDash().filter(S.isOverdue);
  return `<section class="card mt dash-tasks">
      <div class="row"><h2 style="margin:0">Oppgaver</h2>${late.length ? `<span class="mchip" style="background:#fdecea;color:#c62828">⚠ ${late.length} over fristen</span>` : ''}<span class="spacer"></span><a class="muted" href="#/oppgaver">Alle ›</a></div>
      <div class="dt-list">${tasks.dashListHtml()}</div>
    </section>`;
}
function startMeeting(mm) {
  if (!mm.startedAt) mm.startedAt = S.now();
  resumeClock(mm);
  mm.status = 'live';
  S.refreshPrev(mm); ensureDocs(mm);
  S.saveMeeting(mm);
  ctx.go(`#/moter/m/${mm.id}/live`);
}
/** Pause: klokken står. Fortsett: pausen trekkes fra tiden brukt. */
function pauseClock(mm) { if (mm.status === 'live' && !mm.pausedAt) mm.pausedAt = S.now(); }
function resumeClock(mm) {
  if (!mm.pausedAt) return;
  mm.pausedMs = (mm.pausedMs || 0) + Math.max(0, Date.now() - new Date(mm.pausedAt).getTime());
  mm.pausedAt = null;
}
const resetClock = { startedAt: null, endedAt: null, pausedAt: null, pausedMs: 0 };
async function withBusy(btn, fn) {
  const old = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Lager PDF …'; }
  try { await fn(); } finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } }
}
/** Standardmøte: sidene fra standardheftet, forstørret til A4 */
async function stdA4(mm) { return B.a4Html(await B.standardPages((mm.stds || []).map((b) => b.n))); }
async function printAgenda(mm) {
  if (mm.type === 'standard') {
    if (!(mm.stds || []).length) { toast('Velg en standard først'); return; }
    P.printHtml(await stdA4(mm), P.pdfName(mm, 'standard'), B.A4_CSS); return;
  }
  P.printHtml(P.agendaHtml(mm, ctx), P.pdfName(mm, 'dagsorden'));
}
async function downloadAgenda(mm, btn) {
  if (mm.type === 'standard') {
    if (!(mm.stds || []).length) { toast('Velg en standard først'); return; }
    const html = await stdA4(mm);
    await withBusy(btn, async () => {
      try { await P.downloadHtmlPdf(html, P.pdfName(mm, 'standard'), '.bk-a4'); }
      catch (e) { console.error(e); toast('PDF feilet – åpner utskrift i stedet'); P.printHtml(html, P.pdfName(mm, 'standard'), B.A4_CSS); }
    });
    return;
  }
  S.refreshPrev(mm);
  const html = P.agendaHtml(mm, ctx);
  await withBusy(btn, async () => {
    try { await P.downloadHtmlPdf(html, P.pdfName(mm, 'saksliste')); }
    catch (e) { console.error(e); toast('PDF feilet – åpner utskrift i stedet'); P.printHtml(html, P.pdfName(mm, 'saksliste')); }
  });
}
async function downloadReferat(mm, btn) {
  const box = document.createElement('div');
  box.className = 'mp-offscreen';
  document.body.appendChild(box);
  await withBusy(btn, async () => {
    try { await P.renderReferat(box, mm, ctx); await P.downloadPdf(box.querySelectorAll('.mp-page'), P.pdfName(mm, 'referat')); }
    catch (e) { console.error(e); toast('PDF feilet – åpner utskrift i stedet'); P.printHtml(box.innerHTML, P.pdfName(mm, 'referat')); }
    finally { box.remove(); }
  });
}
/** Liste over referater gruppert etter type og dato */
function referatMenu(anchor) {
  closePop();
  const done = S.listMeetings().filter((x) => x.status === 'done' && !F.isFree(x)).reverse().slice(0, 5);
  const pop = document.createElement('div');
  pop.className = 'mt-pop mt';
  pop.innerHTML = `<div class="pop-h">Siste møter som er holdt</div>
    ${done.map((x) => `<button type="button" class="pop-i" data-id="${x.id}"><span class="pop-tx"><b>${esc(name(x))}</b><span class="muted">${esc(cap(P.fmtLong(x.date)))}${x.type === 'standard' && (x.stds || []).length ? ` · standard ${x.stds.map((b) => b.n).join(', ')}` : ''}</span></span><span class="pop-dl" title="Last ned referat (PDF)">${SVG.dl}</span></button>`).join('') || '<p class="muted">Ingen referater ennå.</p>'}
    <a class="pop-all" href="#/moter">Gå til alle møter ›</a>`;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(r.right - 320, window.innerWidth - 330)) + 'px';
  $$('.pop-i', pop).forEach((b) => b.onclick = () => { const x = S.getMeeting(b.dataset.id); closePop(); downloadReferat(x, null); toast('Lager referatet …'); });
  $('.pop-all', pop).onclick = () => closePop();
  setTimeout(() => document.addEventListener('click', closePopOutside), 0);
}
function closePop() { $$('.mt-pop').forEach((p) => p.remove()); document.removeEventListener('click', closePopOutside); }
function closePopOutside(e) { if (!e.target.closest('.mt-pop')) closePop(); }

/** Avslutt et pågående møte: tilbake til planlegging, slett det som er påbegynt, eller kanseller */
/** «Avbryt» nederst i møtet: pause, tilbakestill eller slett */
function abortDialog(mm) {
  const ov = modal(`<h2>Avbryt møtet</h2><p class="muted">${esc(name(mm))} ${esc(P.fmtLong(mm.date, false))}. Hva vil du gjøre?</p>
    <div class="reopen">
      <button type="button" class="q-row" data-a="pause"><b>Avbryt og sett på pause</b><span>Klokken stopper, og alt blir stående. Trykk «Fortsett» på møtekortet når dere tar det opp igjen.</span></button>
      <button type="button" class="q-row" data-a="reset"><b>Avbryt og tilbakestill</b><span>Møtet går tilbake til planlegging. Det som er planlagt blir stående, men det som er skrevet i møtet, de fremmøtte og klokken nullstilles.</span></button>
      <button type="button" class="q-row danger" data-a="delete"><b>Avbryt og slett møtet</b><span>Møtet slettes og flyttes til papirkurven.</span></button>
    </div>`);
  $$('[data-a]', ov).forEach((b) => b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'pause') { pauseClock(mm); S.saveMeeting(mm); clearInterval(tick); closeModal(); toast('Møtet er satt på pause'); ctx.go('#/moter'); return; }
    if (a === 'reset') {
      if (!confirm('Tilbakestille møtet? Det som er skrevet i møtet blir borte. Planleggingen blir stående.')) return;
      resetMeeting(mm); S.saveMeeting(mm); clearInterval(tick); closeModal(); toast('Møtet er tilbakestilt til planlegging'); goto(mm.id, 'plan'); return;
    }
    if (a === 'delete') {
      if (!confirm(`Slette ${name(mm).toLowerCase()} ${P.fmtShortDate(mm.date)}? Det flyttes til papirkurven.`)) return;
      S.deleteMeeting(mm.id, ctx.me.display_name || ctx.me.email, { cancelled: true });
      clearInterval(tick); S.ensureUpcoming(); closeModal(); toast('Møtet er slettet'); ctx.go('#/moter');
    }
  });
}
function endDialog(mm) {
  const ov = modal(`<h2>Avslutt møtet</h2><p class="muted">${esc(name(mm))} ${esc(P.fmtLong(mm.date, false))} pågår. Hva vil du gjøre?</p>
    <div class="reopen">
      <button type="button" class="q-row" data-e="plan"><b>Avslutt og gå tilbake til planlegging</b><span>Alt som er planlagt og skrevet blir stående. Klokken nullstilles til dere starter igjen.</span></button>
      <button type="button" class="q-row" data-e="wipe"><b>Avslutt og slett det påbegynte</b><span>Tømmer møtet helt – både planlegging og det som er skrevet. Innsendte saker legges tilbake i innboksen.</span></button>
      <button type="button" class="q-row danger" data-e="cancel"><b>Avslutt og kanseller møtet</b><span>Møtet holdes ikke. Det flyttes til papirkurven og regnes ikke som et manglende møte.</span></button>
    </div>`);
  const after = (msg) => { closeModal(); toast(msg); ctx.go(location.hash || '#/'); };
  $$('[data-e]', ov).forEach((b) => b.onclick = () => {
    const e = b.dataset.e;
    if (e === 'plan') { mm.status = 'plan'; Object.assign(mm, resetClock); S.saveMeeting(mm); after('Møtet er tilbake i planlegging'); return; }
    if (e === 'wipe') {
      if (!confirm('Tømme hele møtet? Dette kan ikke angres.')) return;
      (mm.saker || []).filter((x) => x.inboxId || x.from).forEach((x) => S.addInbox({ title: x.title || 'Sak', desc: htmlToPlain(x.desc || ''), from: x.from || '', target: mm.type === 'avd' ? { type: 'avd', deptId: mm.deptId } : { type: mm.type } }));
      const fresh = S.newMeeting(mm.type, mm.date, mm.deptId ? { deptId: mm.deptId } : {});
      Object.assign(mm, { ...fresh, id: mm.id, time: mm.time, duration: mm.duration });
      S.saveMeeting(mm); after('Møtet er tømt og klart til å planlegges på nytt'); return;
    }
    if (e === 'cancel') {
      if (!confirm(`Kansellere ${name(mm).toLowerCase()} ${P.fmtShortDate(mm.date)}?`)) return;
      S.deleteMeeting(mm.id, ctx.me.display_name || ctx.me.email, { cancelled: true });
      S.ensureUpcoming(); after('Møtet er kansellert');
    }
  });
}

/** Mørk bakgrunn med hvit boks (forrige gang, velg standard, spørsmål) */
function modal(html, cls = '') {
  closeModal();
  const ov = document.createElement('div');
  ov.className = 'mt-modal mt';
  ov.innerHTML = `<div class="mm-box ${cls}" role="dialog" aria-modal="true"><button type="button" class="mm-x" aria-label="Lukk">×</button>${html}</div>`;
  document.body.appendChild(ov);
  document.body.classList.add('modal-open');
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) closeModal(); });
  $('.mm-x', ov).onclick = closeModal;
  document.addEventListener('keydown', escClose);
  return ov;
}
function escClose(e) { if (e.key === 'Escape') closeModal(); }
function closeModal() { $$('.mt-modal').forEach((x) => x.remove()); document.body.classList.remove('modal-open'); document.removeEventListener('keydown', escClose); }

/** Overskrift for hoveddel: midtstilt og lett, så sakene får fokus */
const secHead = (title, sub, right) => `<div class="sec-head"><h2>${esc(title)}</h2>${sub ? `<p>${sub}</p>` : ''}${right ? `<div class="sec-right">${right}</div>` : ''}</div>`;

// ---------- flytt sak til avdelingsmøte ----------
function moveSelect(current) {
  const deps = tasks.getDeps().filter((d) => d.id !== current);
  if (!deps.length) return '';
  return `<label class="mv-wrap" title="Flytt til avdelingsmøte">${SVG.move}<select class="mv-dept" tabindex="-1"><option value="">Flytt til avdelingsmøte …</option>${deps.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label>`;
}
function moveSak(s, deptId) {
  const dep = tasks.getDeps().find((d) => d.id === deptId);
  if (!dep || !confirm(`Flytte «${s.title || 'saken'}» til avdelingsmøtet for ${dep.name}?`)) return false;
  const dm = S.deptMeeting(deptId);
  const keepDoc = (s.doc || []).some((e) => htmlToPlain(e.html || '').trim() || (e.title || '').trim());
  dm.saker.push({ id: uid(), title: s.title, desc: s.desc || '', from: `${name(m)} ${P.fmtShortDate(m.date)}`, ...(keepDoc ? { doc: s.doc } : {}) });
  S.saveMeeting(dm);
  m.saker.splice(m.saker.indexOf(s), 1);
  S.saveMeeting(m);
  toast(`Flyttet til ${dep.name}, ${P.fmtLong(dm.date, false)}`);
  return true;
}

// ---------- oversikt ----------
function renderOverview() {
  const up = S.upcoming();
  const inbox = S.listInbox();
  ctx.root.innerHTML = `<div class="mt">
    <div class="row"><div><div class="eyebrow">Møter ${S.storageMode() === 'local' ? '<span class="test-tag">lagres bare i denne nettleseren</span>' : ''}</div><h1 class="mt-h1">Møter</h1></div>
      <span class="spacer"></span>${/^medlem/.test(ctx.me.role || '') && !ctx.me.superadmin ? `<a class="btn primary or" href="#/sak/${ctx.house.id}">+ Meld inn en sak</a>` : ''}${isAdmin() && S.listTrash().length ? `<a class="btn" href="#/moter/papirkurv" data-mob-more="Papirkurv">${SVG.trash} Papirkurv (${S.listTrash().length})</a>` : ''}${isAdmin() ? `<a class="btn" href="#/moter/innstillinger" data-mob-more="Innstillinger for møter">${SVG.gear} Innstillinger</a>` : ''}</div>
    <section class="mt-sec"><div class="row"><h2>Kommende</h2><span class="spacer"></span>${/^medlem/.test(ctx.me.role || '') && !ctx.me.superadmin ? '' : '<button type="button" class="btn" id="new-meet">+ Nytt møte</button>'}</div>
      <div class="mlist">${up.map((x) => meetCard(x)).join('') || '<p class="muted">Ingen planlagte møter.</p>'}</div></section>
    <section class="mt-sec"><div class="row"><h2>Innsendte saker</h2><span class="spacer"></span>${/^medlem/.test(ctx.me.role || '') && !ctx.me.superadmin ? '' : `<button type="button" class="btn" id="sub-copy" title="Kopierer lenken til skjemaet – lag en QR-kode av den, så kan alle melde inn saker uten å logge inn">${SVG.link} Skjema for saker (QR)</button><a class="btn" href="#/sak/${ctx.house.id}">+ Meld inn sak</a>`}</div>
      ${inboxSummary(inbox)}
      ${S.storageMode() === 'local' ? '<p class="warn-local">⚠ Møtene lagres foreløpig bare i denne nettleseren. Kjør <code>supabase/migrations/004_moter_og_oppgaver.sql</code> i Supabase, så deles alt mellom enheter og brukere.</p>' : ''}</section>
    ${recentHtml()}
  </div>`;
  bindMeetCards(ctx.root);
  bindRecent(ctx.root);
  if ($('#sub-copy')) $('#sub-copy').onclick = () => { const u = submitUrl(ctx.house.id); navigator.clipboard.writeText(u).then(() => toast('Lenken til skjemaet er kopiert – lim den inn i en QR-kodelager'), () => prompt('Kopier lenken:', u)); };
  if ($('#new-meet')) $('#new-meet').onclick = (e) => { e.stopPropagation(); newMeetingMenu(e.currentTarget); };
}
/** Siste 5 gjennomførte møter med hurtigvalg */
function recentHtml() {
  const done = S.listMeetings().filter((x) => x.status === 'done').reverse().slice(0, 5);
  return `<section class="mt-sec recent-sec"><div class="row"><h2>Siste gjennomførte møter</h2><span class="spacer"></span><a class="btn" href="#/moter/arkiv">${SVG.folder} Gå til arkivet ›</a></div>
    ${done.length ? `<div class="recent-list">${done.map((x) => { const d = S.parseDay(x.date); return `<div class="recent-row t-${x.type}"${deptStyle(x)} data-id="${x.id}">
      <span class="cal"><b>${d.getDate()}</b>${MND[d.getMonth()].slice(0, 3)}</span>
      <a class="rc-main" href="#/moter/m/${x.id}"><b>${esc(name(x))}</b><span class="muted">${esc(cap(P.fmtLong(x.date)))}${(x.present || []).length ? ` · ${x.present.length} til stede` : ''}</span></a>
      <div class="rc-btns"><button type="button" class="btn" data-rc="print" title="Skriv ut referatet">${SVG.print}<span>Skriv ut</span></button><button type="button" class="btn" data-rc="share" title="Del referatet">${SVG.mail}<span>Del</span></button><button type="button" class="btn" data-rc="edit" title="Rediger referatet">${SVG.edit}<span>Rediger</span></button></div>
    </div>`; }).join('')}</div>` : '<div class="card empty">Ingen møter er holdt ennå.</div>'}
  </section>`;
}
function bindRecent(root) {
  $$('.recent-row', root).forEach((r) => {
    const x = S.getMeeting(r.dataset.id);
    $('[data-rc="print"]', r).onclick = (e) => printReferatOf(x, e.currentTarget);
    $('[data-rc="share"]', r).onclick = (e) => shareReferatOf(x, e.currentTarget);
    $('[data-rc="edit"]', r).onclick = () => goto(x.id, 'rediger');
  });
}
async function refBox(mm) {
  const box = document.createElement('div'); box.className = 'mp-offscreen'; document.body.appendChild(box);
  await P.renderReferat(box, mm, ctx); return box;
}
async function printReferatOf(mm, btn) {
  if (F.isFree(mm)) return F.printReferatOf(mm);
  await withBusy(btn, async () => { const box = await refBox(mm); P.printHtml(box.innerHTML, P.pdfName(mm, 'referat')); box.remove(); });
}
async function shareReferatOf(mm, btn) {
  const subject = `Referat ${name(mm).toLowerCase()} ${P.fmtShortDate(mm.date)}`;
  if (F.isFree(mm)) {
    const text = F.freeText(mm).slice(0, 1800);
    if (navigator.share) { try { await navigator.share({ title: subject, text }); return; } catch (err) { if (err.name === 'AbortError') return; } }
    location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`; return;
  }
  let file = null;
  await withBusy(btn, async () => { try { const box = await refBox(mm); const blob = await P.downloadPdf(box.querySelectorAll('.mp-page'), P.pdfName(mm, 'referat'), undefined, { blob: true }); box.remove(); file = new File([blob], P.pdfName(mm, 'referat'), { type: 'application/pdf' }); } catch (err) { console.error(err); } });
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: subject, text: P.referatText(mm, ctx) }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  if (file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(P.referatText(mm, ctx))}`;
  if (file) toast('PDF-en er lastet ned – legg den ved e-posten');
}
/** Eget menypunkt: Møtearkiv */
function renderArchive() {
  ctx.root.innerHTML = `<div class="mt">
    <div class="row"><div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Møtearkiv</h1></div><span class="spacer"></span><a class="btn" href="#/moter">Kommende møter ›</a></div>
    <section class="mt-sec arch-sec"><p class="muted" style="margin:2px 0 12px">Fullførte møter, samlet i mapper per møtetype.</p>
      <label class="arch-search">${SVG.search}<input type="search" id="arch-q" placeholder="Søk i møter, dato, deltakere og transkripsjoner" autocomplete="off"></label>
      ${isAdmin() ? '<div id="missing"></div>' : ''}
      <div id="arch"></div></section>
  </div>`;
  if (isAdmin()) drawMissing();
  const draw = () => {
    $('#arch').innerHTML = archive($('#arch-q').value);
    $$('[data-times]').forEach((b) => b.onclick = () => { const h = $(`[data-hist="${b.dataset.times}"]`); h.classList.toggle('hidden'); b.classList.toggle('on'); });
    $$('[data-folder]').forEach((b) => b.onclick = () => { archFolder = b.dataset.folder || null; draw(); });
  };
  $('#arch-q').oninput = draw;
  draw();
}
/** «+ Nytt møte» fra dashbordet */
export function openNewMeeting(anchor, c) { if (c) ctx = { ...(ctx || {}), ...c }; newMeetingMenu(anchor); }
/** «Skriv ut saksliste»: tomt ark for husmøtet eller en avdeling */
export function blankListMenu(anchor, c) {
  if (c) ctx = { ...(ctx || {}), ...c };
  const deps = tasks.getDeps();
  const forType = (type, deptId) => S.upcoming().find((x) => x.type === type && (!deptId || x.deptId === deptId)) || { type, deptId, date: S.ymd(S.nextDate(type)), saker: [] };
  popMenu(anchor, 'Skriv ut tom saksliste', [
    ['hus', SVG.print, 'Husmøte', () => { const x = forType('hus'); P.printHtml(P.blankListHtml(x, ctx), P.pdfName(x, 'saksliste')); }],
    ...deps.map((d) => [`d${d.id}`, SVG.print, `Avdelingsmøte · ${d.name}`, () => { const x = forType('avd', d.id); P.printHtml(P.blankListHtml(x, ctx), P.pdfName(x, 'saksliste')); }]),
  ]);
}
/** Side: «Planlegg nytt møte» – samme valg som «+ Møte» */
function renderNewPage() {
  const deps = tasks.getDeps();
  const up = S.upcoming();
  const nxt = (t, d) => up.find((x) => x.type === t && (!d || x.deptId === d));
  const card = (attr, color, title, sub, ex) => `<button type="button" class="nm-card" ${attr} style="--dc:${color}"><i></i><b>${esc(title)}</b><span class="muted">${esc(sub)}</span>${ex ? `<small>${ex}</small>` : ''}</button>`;
  const exist = (x) => (x ? `Neste: ${esc(P.fmtShortDate(x.date))} (${esc(stageLabel(x))})` : '');
  ctx.root.innerHTML = `<div class="mt">
    <a class="back" href="#/moter">‹ Møter</a>
    <h1 class="mt-h1">Planlegg nytt møte</h1>
    <p class="sub">Velg møtetype. Møtet legges på neste ledige dag, og du kan endre dato i planleggingen.</p>
    <div class="nm-grid">
      ${card('data-t="hus"', '#e8702a', 'Husmøte', 'Mandager kl. 14:00', exist(nxt('hus')))}
      ${card('data-t="standard"', '#2c4f9e', 'Standardmøte', 'Onsdager kl. 14:00', exist(nxt('standard')))}
    </div>
    <h2 class="nm-h">Avdelingsmøte <span class="muted">· tirsdager kl. 14:00</span></h2>
    <div class="nm-grid">${deps.map((d) => card(`data-d="${d.id}"`, S.deptColor(d.id, deps), d.name, d.subtitle || 'Avdelingsmøte', exist(nxt('avd', d.id)))).join('') || '<p class="muted">Ingen avdelinger.</p>'}</div>
    <h2 class="nm-h">Andre møter <span class="muted">· velg dag selv</span></h2>
    <div class="nm-grid">
      ${card('data-free="fri"', '#16867a', 'Fritt møte', 'Workshop, eksterne, opplæring – bygg det selv', (S.settings().meetTemplates || []).filter((t) => (t.kind || 'fri') === 'fri').length ? `${(S.settings().meetTemplates || []).filter((t) => (t.kind || 'fri') === 'fri').length} maler` : '')}
      ${card('data-free="teams"', '#5b5fc7', 'Teams-møte', 'Skjermbilder, transkripsjon og egne notater', '')}
    </div>
  </div>`;
  $$('[data-t]').forEach((b) => b.onclick = () => { const m2 = S.addMeeting(b.dataset.t); toast(`${T(m2).name} ${P.fmtShortDate(m2.date)} er lagt til`); goto(m2.id, 'plan'); });
  $$('[data-d]').forEach((b) => b.onclick = () => { const dm = S.deptMeeting(b.dataset.d); goto(dm.id, 'plan'); });
  $$('[data-free]').forEach((b) => b.onclick = () => F.picker(ctx, b.dataset.free, modal, closeModal, goto));
}
const stageLabel = (x) => ({ new: 'ikke planlagt', planning: 'planlegges', ready: 'klar', live: 'pågår', paused: 'pause', done: 'ferdig' }[stage(x)]);
/** «+ Møte»: velg møtetype (avdelingsmøte per avdeling) */
function newMeetingMenu(anchor) {
  closePop();
  const deps = tasks.getDeps();
  const pop = document.createElement('div');
  pop.className = 'mt-pop mt more-pop';
  pop.innerHTML = `<div class="pop-h">Nytt møte</div>
    <button type="button" class="pop-i" data-t="hus"><i class="tdot" style="background:#e8702a"></i><span>Husmøte<small class="muted"> · mandag</small></span></button>
    <button type="button" class="pop-i" data-t="standard"><i class="tdot" style="background:#2c4f9e"></i><span>Standardmøte<small class="muted"> · onsdag</small></span></button>
    <div class="pop-g">Avdelingsmøte · tirsdag</div>
    ${deps.map((d) => `<button type="button" class="pop-i" data-d="${d.id}"><i class="tdot" style="background:${S.deptColor(d.id, deps)}"></i><span>${esc(d.name)}</span></button>`).join('') || '<p class="muted">Ingen avdelinger.</p>'}
    <div class="pop-g">Andre møter</div>
    <button type="button" class="pop-i" data-free="fri"><i class="tdot" style="background:#16867a"></i><span>Fritt møte<small class="muted"> · workshop, eksterne, opplæring ›</small></span></button>
    <button type="button" class="pop-i" data-free="teams"><i class="tdot" style="background:#5b5fc7"></i><span>Teams-møte<small class="muted"> · skjermbilder og transkripsjon ›</small></span></button>`;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(r.right - 280, window.innerWidth - 290)) + 'px';
  $$('[data-t]', pop).forEach((b) => b.onclick = () => { closePop(); const m2 = S.addMeeting(b.dataset.t); toast(`${T(m2).name} ${P.fmtShortDate(m2.date)} er lagt til`); goto(m2.id, 'plan'); });
  $$('[data-d]', pop).forEach((b) => b.onclick = () => { closePop(); const dm = S.deptMeeting(b.dataset.d); goto(dm.id, 'plan'); });
  $$('[data-free]', pop).forEach((b) => b.onclick = () => { closePop(); F.picker(ctx, b.dataset.free, modal, closeModal, goto); });
  setTimeout(() => document.addEventListener('click', closePopOutside), 0);
}
/** Admin: uker uten møte i arkivet – legg inn referat eller fjern fra listen */
function drawMissing() {
  const box = $('#missing'); if (!box) return;
  const slots = ['hus', 'standard'].flatMap((t) => S.missingSlots(t)).sort((a, b) => a.date.localeCompare(b.date));
  const ign = S.ignoredMissingCount();
  if (!slots.length) { box.innerHTML = ign ? `<p class="muted miss-none">Ingen manglende møter. <button type="button" class="linkish" id="miss-show">Vis ${ign} fjernede igjen</button></p>` : ''; }
  else box.innerHTML = `<details class="missing" ${box.dataset.open ? 'open' : ''}><summary><b>⚠ ${slots.length} møter mangler i arkivet</b><span class="muted"> – bare synlig for admin</span></summary>
    <p class="muted">Uker uten møte mellom to ferdige møter. Finner dere referatet, legg det inn. Var det ikke møte den uka (ferie, helligdag), fjern det fra listen.</p>
    ${slots.map((x) => `<div class="miss-row" data-key="${esc(x.key)}" data-date="${x.date}" data-type="${x.type}">
      <span class="tdot t-${x.type}"></span><div class="miss-main"><b>${esc(MEETING_TYPES[x.type].name)} · uke ${x.week}</b><span class="muted">ca. ${esc(P.fmtLong(x.date))} · mellom ${P.fmtShortDate(x.after)} og ${x.before ? P.fmtShortDate(x.before) : 'i dag'}</span></div>
      <button type="button" class="btn" data-add>Legg inn referat</button><button type="button" class="btn" data-ign>Fjern</button></div>`).join('')}
    ${ign ? `<button type="button" class="linkish" id="miss-show">Vis ${ign} fjernede igjen</button>` : ''}</details>`;
  const d = $('details.missing', box); if (d) d.ontoggle = () => { box.dataset.open = d.open ? '1' : ''; };
  $$('.miss-row', box).forEach((r) => {
    $('[data-ign]', r).onclick = () => { S.ignoreMissing(r.dataset.key); box.dataset.open = '1'; drawMissing(); toast('Fjernet fra listen'); };
    $('[data-add]', r).onclick = () => {
      const mm = S.newMeeting(r.dataset.type, r.dataset.date, { status: 'done', imported: { file: 'Lagt inn for hånd', at: S.ymd(new Date()), notes: [] } });
      S.saveMeeting(mm); goto(mm.id, 'rediger');
    };
  });
  const sh = $('#miss-show', box); if (sh) sh.onclick = () => { S.unignoreAllMissing(); box.dataset.open = '1'; drawMissing(); };
}
const FOLDERS = [
  { k: 'hus', name: 'Husmøter', color: '#E07B45', bg: '#fdeee4' },
  { k: 'standard', name: 'Standarder', color: '#2c4f9e', bg: '#e8eef9' },
  { k: 'avd', name: 'Avdelingsmøter', color: '#7d64a8', bg: '#efeaf6' },
  { k: 'fri', name: 'Frie møter', color: '#16867a', bg: '#e3f3f1' },
  { k: 'teams', name: 'Teams-møter', color: '#5b5fc7', bg: '#ebebfa' },
];
const shortDate = (d) => { const x = S.parseDay(d); return `${x.getDate()}. ${MND[x.getMonth()].slice(0, 3)}.`; };
/** Ett møte i arkivet: liten boks med dato til venstre og tall som piller til høyre */
function archRow(x, snip, inFolder) {
  const d = S.parseDay(x.date);
  const ns = (x.saker || []).length;
  const pills = [
    F.isFree(x) ? F.cardInfo(x) : x.type === 'standard' ? (x.stds || []).map((b) => `Standard ${b.n}`).join(', ') : `${ns} ${ns === 1 ? 'sak' : 'saker'}`,
    `${(x.present || []).length} til stede`, `${P.referatStats(x).words} ord`,
  ];
  const rev = isAdmin() && x.imported && (x.imported.notes || []).length && !x.imported.reviewed;
  return `<a class="arch-card t-${x.type}"${deptStyle(x)} href="#/moter/m/${x.id}">
    <span class="cal"><b>${d.getDate()}</b>${MND[d.getMonth()].slice(0, 3)}</span>
    <span class="ac-main"><b>${inFolder ? esc(cap(P.fmtLong(x.date))) : `${esc(name(x))} <span class="ac-date">${esc(P.fmtLong(x.date))}</span>`}</b>
      ${snip ? `<span class="ac-snip">…${esc(snip)}…</span>` : ''}</span>
    <span class="ac-pills">${rev ? '<span class="mchip or">til gjennomsyn</span>' : ''}${pills.map((p) => `<span class="mchip">${esc(p)}</span>`).join('')}</span>
  </a>`;
}
function stdFolder(done) {
  const by = {};
  done.forEach((x) => (x.stds || []).forEach((b) => { (by[b.n] = by[b.n] || []).push({ x, b }); }));
  const words = (b) => S.wordCount((b.doc || []).map((e) => (e.title || '') + ' ' + htmlToPlain(e.html || '')).join(' '));
  const rows = Object.keys(by).map(Number).sort((a, b) => a - b).map((n) => {
    const st = S.getStandard(n), list = by[n];
    return `<div class="arch-std"><div class="as-h"><span class="std-badge">${n}</span><b>${esc(S.stdLabel(st, SETTINGS.stdArchiveChars))}</b><span class="spacer"></span>
        <a href="#/moter/m/${list[0].x.id}" class="mchip">${P.fmtShortDate(list[0].x.date)}</a>
        ${list.length > 1 ? `<button type="button" class="mchip times" data-times="${n}">${list.length} ganger</button>` : ''}</div>
      ${list.length > 1 ? `<div class="as-hist hidden" data-hist="${n}">${list.map(({ x, b }) => `<a class="as-row" href="#/moter/m/${x.id}"><b>${esc(cap(P.fmtLong(x.date)))}</b><span>${(x.present || []).length} deltakere</span><span>${words(b)} ord</span></a>`).join('')}</div>` : ''}</div>`;
  }).join('');
  return rows || '<p class="muted">Ingen standarder er diskutert ennå.</p>';
}
function inboxSummary(inbox) {
  if (!inbox.length) return '<div class="card empty">Ingen saker venter.</div>';
  const deps = tasks.getDeps();
  const g = { hus: 0, standard: 0 }; const avd = {};
  inbox.forEach((x) => { const t = (x.target && x.target.type) || 'hus'; if (t === 'avd') avd[x.target.deptId] = (avd[x.target.deptId] || 0) + 1; else g[t]++; });
  const chip = (label, n) => (n ? `<span class="mchip or">${esc(label)}: ${n}</span>` : '');
  return `<div class="inbox-sum">${chip('Husmøte', g.hus)}${Object.entries(avd).map(([id, n]) => chip((deps.find((d) => d.id === id) || {}).name || 'Avdeling', n)).join('')}${chip('Ønsker om standard', g.standard)}
    <span class="muted">Sakene vises når møtet planlegges.</span></div>`;
}
function archive(q) {
  q = (q || '').trim().toLowerCase();
  const done = S.listMeetings().filter((x) => x.status === 'done').reverse();
  if (!done.length) return '<p class="muted">Ingen ferdige møter ennå.</p>';
  // søk: treff i alle mapper
  if (q) {
    const hits = done.map((x) => {
      const raw = [name(x), P.fmtLong(x.date), P.fmtShortDate(x.date), (x.present || []).join(' '), S.meetingText(x), Object.values(x.tldr || {}).join(' '),
        ...(x.stds || []).map((b) => S.stdLabel(S.getStandard(b.n)))].join('\n');
      const i = raw.toLowerCase().indexOf(q);
      return i < 0 ? null : { x, snip: raw.slice(Math.max(0, i - 40), i + q.length + 60).replace(/\s+/g, ' ') };
    }).filter(Boolean);
    return `<div class="arch-list"><p class="muted">${hits.length} treff</p>${hits.map(({ x, snip }) => archRow(x, snip)).join('') || ''}</div>`;
  }
  // mappeoversikt
  if (!archFolder) {
    const first = done[done.length - 1];
    return `<div class="folders">${FOLDERS.map((f) => {
      const list = done.filter((x) => x.type === f.k);
      const n = f.k === 'standard' ? list.reduce((a, x) => a + (x.stds || []).length, 0) : list.length;
      return `<button type="button" class="folder" data-folder="${f.k}" style="--fc:${f.color};--fb:${f.bg}">
        <span class="folder-tab"></span><span class="folder-ic">${SVG.folder}</span>
        <span class="folder-t"><b>${f.name} <span>(${n})</span></b><small>${list.length ? 'Siste ' + shortDate(list[0].date) : 'Tom'}</small></span>${SVG.chev}</button>`;
    }).join('')}</div>
    <p class="arch-foot">${done.length} møter i arkivet · det eldste er fra ${esc(P.fmtLong(first.date))}.</p>`;
  }
  const f = FOLDERS.find((x) => x.k === archFolder);
  const list = done.filter((x) => x.type === archFolder);
  const head = `<button type="button" class="btn back-folders" data-folder="">${SVG.back} Alle mapper</button>
    <div class="folder-head" style="--fc:${f.color};--fb:${f.bg}"><span class="folder-ic">${SVG.folder}</span><b>${f.name}</b><span class="mchip">${list.length} møter</span></div>`;
  if (archFolder === 'standard') return head + stdFolder(list);
  if (archFolder === 'avd') {
    const deps = tasks.getDeps();
    const groups = deps.map((d) => [d, list.filter((x) => x.deptId === d.id)]).filter(([, l]) => l.length);
    return head + (groups.map(([d, l]) => `<div class="avd-group" style="--dc:${S.deptColor(d.id, deps)}"><h3><i></i>${esc(d.name)}</h3>${l.map((x) => archRow(x, null, true)).join('')}</div>`).join('') || '<p class="muted">Ingen avdelingsmøter ennå.</p>');
  }
  // husmøter: gruppert per måned
  const byMonth = {};
  list.forEach((x) => { const k = x.date.slice(0, 7); (byMonth[k] = byMonth[k] || []).push(x); });
  return head + Object.entries(byMonth).map(([k, l]) => { const [y, mo] = k.split('-'); return `<div class="month-group"><h3>${cap(MND[+mo - 1])} ${y}</h3>${l.map((x) => archRow(x, null, true)).join('')}</div>`; }).join('');
}

// ---------- felles toppkort og bunnlinje i planlegging ----------
function planTop() {
  const dep = m.type === 'avd' ? tasks.getDeps().find((d) => d.id === m.deptId) : null;
  return `<section class="mt-card mt-top"${deptStyle(m)}>
      <div class="row"><div><div class="eyebrow">Planlegging${dep ? ` · <span class="dep-name">${esc(dep.name)}</span>` : ''}</div><h1 class="mt-h1">${esc(T(m).name)}</h1><div class="muted">${esc(cap(P.fmtLong(m.date)))}</div></div>
        <span class="spacer"></span>${m.status === 'live' ? '<span class="mchip live">Pågår</span>' : '<span class="mchip plan">Planlegges</span>'}<span class="mt-saved muted">Lagres automatisk</span></div>
      <div class="mt-fields">
        <label>Dato<input type="date" id="p-date" value="${esc(m.date)}"></label>
        <label>Starttid<input type="time" id="p-time" value="${esc(m.time)}"></label>
        <label>Varighet (min)<input type="number" id="p-dur" min="5" step="5" value="${esc(m.duration)}"></label>
        <label>Forberedt av<input type="text" id="p-by" value="${esc(m.preparedBy || ctx.me.display_name || '')}" placeholder="Navn"></label>
      </div>
      ${meetInviteHtml(m)}
    </section>`;
}
const planBottom = () => `<div class="mt-bottom plan-bottom">
      <button type="button" class="btn big2" id="p-print" title="Dagsorden">${SVG.print}<span class="lbl"> Dagsorden</span></button>
      <button type="button" class="btn big2" id="p-pdf" title="Last ned">${SVG.dl}<span class="lbl"> Last ned</span></button>
      <span class="spacer"></span>
      ${m.status === 'live' ? '' : `<button type="button" class="btn big2 ready-btn ${m.ready ? 'on' : ''}" id="p-ready" title="Vises som «Start» på oversikten">${m.ready ? '✓ Klar' : 'Merk som klar'}</button>`}
      <button type="button" class="btn primary or big" id="p-start">${SVG.play} ${m.status === 'live' ? 'Fortsett' : 'Start'}</button>
    </div>`;
function bindPlanCommon(re) {
  $('#p-date').onchange = (e) => { if (e.target.value) { m.date = e.target.value; if (m.prev && m.prev.auto) m.prev = null; re(); } };
  $('#p-time').onchange = (e) => { m.time = e.target.value || m.time; touch(); };
  $('#p-dur').oninput = (e) => { m.duration = +e.target.value || 60; touch(); };
  $('#p-by').oninput = (e) => { m.preparedBy = e.target.value; touch(); };
  bindMeetInvite(document, m, touch); // KALENDER: sted og inviterte (Outlook)
  if (!m.preparedBy && ctx.me.display_name) { m.preparedBy = ctx.me.display_name; touch(); }
  $('#p-print').onclick = () => { S.saveMeeting(m); printAgenda(m); };
  const rb = $('#p-ready');
  if (rb) rb.onclick = () => {
    if (!m.ready && m.type === 'standard' && !(m.stds || []).length) { toast('Velg en standard først'); return; }
    m.ready = !m.ready; m.planBegun = true; S.saveMeeting(m);
    rb.classList.toggle('on', m.ready); rb.textContent = m.ready ? '✓ Klar' : 'Merk som klar';
    toast(m.ready ? 'Møtet er klart – på oversikten står det nå «Start»' : 'Møtet er ikke lenger merket som klart');
  };
  // Planleggingen regnes som påbegynt når noen skriver eller legger til noe
  const root = ctx.root;
  if (root._planHook) { root.removeEventListener('input', root._planHook, true); root.removeEventListener('click', root._planHook, true); }
  root._planHook = (e) => {
    if (m.planBegun || m.status !== 'plan' || !e.target.closest) return;
    if (e.type === 'click' && (!e.target.closest('button') || e.target.closest('.plan-bottom'))) return;
    if (e.target.closest('.mt-top')) return;
    m.planBegun = true; touch();
  };
  root.addEventListener('input', root._planHook, true); root.addEventListener('click', root._planHook, true);
  $('#p-pdf').onclick = (e) => { S.saveMeeting(m); downloadAgenda(m, e.currentTarget); };
  $('#p-start').onclick = () => {
    if (m.type === 'standard' && !(m.stds || []).length) { toast('Velg en standard først'); return; }
    S.saveMeeting(m); startMeeting(m);
  };
}

/** Vis en standard slik den står i heftet (norsk venstre, engelsk høyre) */
function bindHefte(root) {
  $$('[data-hefte]', root).forEach((b) => b.onclick = async () => {
    const n = +b.dataset.hefte;
    const pages = await B.standardPages([n]);
    const ov = modal(`<div class="mm-head"><h2>Standard ${n} i standardheftet</h2><a class="btn" href="#/dokumenter/standardhefte" id="hefte-all">${SVG.book} Hele heftet</a></div>
      <div class="bk-preview">${B.spreadsHtml(pages, false)}</div>`, 'wide');
    $('#hefte-all', ov).onclick = () => closeModal();
  });
}

// ---------- planlegging: husmøte og avdelingsmøte ----------
function renderPlan() {
  S.refreshPrev(m);
  const isHus = m.type === 'hus';
  const inbox = S.inboxFor(m);
  const fresh = inbox.filter((x) => x.snoozedFor !== m.id);
  const snoozed = inbox.filter((x) => x.snoozedFor === m.id);
  const saker = (m.saker || []).filter((s) => !s.adhoc);
  const prevName = isHus ? 'Forrige ukes saker' : 'Forrige møtes saker';
  ctx.root.innerHTML = `<div class="mt mt-plan"${deptStyle(m)}>
    <a class="back" href="#/moter">‹ Møter</a>
    ${planTop()}


    ${has(m, 'intro') ? `<section class="mt-card">
      ${secHead('Notat', 'Valgfritt: hvorfor møtet holdes, orienteringer eller noe til oppstart.')}
      <div id="p-intro" class="intro-ed"></div>
    </section>` : ''}
    ${has(m, 'prev') ? `<section class="mt-card">
      ${secHead(prevName, m.prev.src ? `Hentet fra referatet ${esc(P.fmtLong(m.prev.srcDate, false))}. Se at de ser greie ut.${m.prev.auto ? '' : ' (endret for hånd)'}` : 'Ingen tidligere møte i Kontor ennå – legg til for hånd ved behov.')}
      <div class="prev-list">${m.prev.items.map((p, i) => `<div class="prev-row" data-i="${i}">
          <input type="text" class="pv-t" value="${esc(p.title)}" placeholder="Sak">
          <input type="text" class="pv-l" value="${esc(p.tldr)}" maxlength="${SETTINGS.tldrMax}" placeholder="TLDR – hva ble bestemt / hva skjedde?">
          <button type="button" class="icon" data-rmprev="${i}" title="Fjern">${SVG.trash}</button></div>`).join('')}</div>
      <button type="button" class="add-row" id="add-prev">+ Legg til sak</button>
    </section>` : ''}

    ${has(m, 'orient') ? `<section class="mt-card">
      ${secHead('Orientering', 'Hvem skal orientere, og om hva?')}
      <div class="or-list">${(m.orient || []).map((o, i) => `<div class="or-row" data-i="${i}">
        <input type="text" class="or-who" value="${esc(o.who || '')}" placeholder="Hvem (f.eks. AK, Kjøkkenet)">
        <input type="text" class="or-topic" value="${esc(o.topic || '')}" placeholder="Tema (valgfritt)">
        <button type="button" class="icon" data-rmor="${i}" title="Fjern">${SVG.trash}</button></div>`).join('')}</div>
      <button type="button" class="add-row" id="add-or">+ Legg til orientør</button>
    </section>` : ''}

    <section class="mt-card">
      ${secHead('Saker', 'Formuler sakene på forhånd, så slipper møtet å synse.')}
      ${fresh.length ? `<div class="inbox"><div class="inbox-h">Innsendte saker <span class="mchip or">${fresh.length} nye</span><span class="spacer"></span><a href="#/moter/meld" class="muted">+ Meld inn</a></div>
        ${fresh.map((x) => `<div class="in-row" data-id="${x.id}"><div class="in-main"><b>${esc(x.title)}</b>${x.desc ? `<span>${esc(x.desc)}</span>` : ''}<small class="muted">${x.from ? esc(x.from) + ' · ' : ''}${new Date(x.created).toLocaleDateString('nb-NO')}${x.snoozedFor ? ' · utsatt fra et tidligere møte' : ''}</small></div>
          <div class="in-btns"><button type="button" class="btn primary or" data-inadd>+ Legg til</button><button type="button" class="btn" data-insnooze title="Ta med til møtet etter dette">${SVG.later} Utsett</button><button type="button" class="icon" data-indel title="Slett">${SVG.trash}</button></div></div>`).join('')}</div>` : ''}
      ${snoozed.length ? `<details class="snoozed"><summary>${snoozed.length} utsatt til neste møte</summary>${snoozed.map((x) => `<div class="in-row small" data-id="${x.id}"><div class="in-main"><b>${esc(x.title)}</b></div><button type="button" class="btn" data-inundo>Angre</button></div>`).join('')}</details>` : ''}
      <div class="sak-list">${saker.map((s, i) => `<div class="sak-plan" data-id="${s.id}">
          <div class="sak-ph"><span class="sak-n">Sak ${i + 1}</span><input type="text" class="sak-t" value="${esc(s.title)}" placeholder="Tittel på saken">
            <button type="button" class="icon" data-mv="-1" title="Flytt opp" ${i ? '' : 'disabled'}>${SVG.up}</button><button type="button" class="icon" data-mv="1" title="Flytt ned" ${i < saker.length - 1 ? '' : 'disabled'}>${SVG.down}</button>
            ${isHus ? `<button type="button" class="icon" data-later title="Utsett til neste møte">${SVG.later}</button>` : ''}<button type="button" class="icon" data-rm title="Slett">${SVG.trash}</button></div>
          <div class="sak-sub">${s.from ? `<span class="muted">Fra ${esc(s.from)}</span>` : ''}<span class="spacer"></span>${moveSelect(m.deptId)}</div>
          <div class="sak-desc"></div></div>`).join('')}</div>
      <button type="button" class="add-row" id="add-sak">+ Ny sak</button>
    </section>

    ${has(m, 'kultur') ? `<section class="mt-card">
      ${secHead('Kulturbygging', 'Velg spørsmål eller tema som passer stemningen på huset denne uka.')}
      <div class="kul-list">${(m.kultur || []).filter((k) => !k.adhoc).map((k) => `<div class="sak-plan" data-kid="${k.id}">
          <div class="sak-ph"><span class="sak-n kul">Punkt</span><input type="text" class="kul-t" value="${esc(k.title)}" placeholder="Spørsmål eller tema"><button type="button" class="icon" data-krm title="Slett">${SVG.trash}</button></div>
          <div class="kul-desc"></div></div>`).join('')}</div>
      <button type="button" class="add-row" id="add-kul">+ Legg til punkt</button>
    </section>` : ''}
    ${planBottom()}
  </div>`;

  const re = () => { S.saveMeeting(m); const y = window.scrollY; renderPlan(); window.scrollTo(0, y); };
  bindPlanCommon(re);
  // forrige saker
  const prevEdited = () => { m.prev.auto = false; touch(); };
  $$('.prev-row').forEach((r) => {
    const p = m.prev.items[+r.dataset.i];
    $('.pv-t', r).oninput = (e) => { p.title = e.target.value; prevEdited(); };
    $('.pv-l', r).oninput = (e) => { p.tldr = e.target.value; prevEdited(); };
  });
  $$('[data-rmprev]').forEach((b) => b.onclick = () => { m.prev.items.splice(+b.dataset.rmprev, 1); m.prev.auto = false; re(); });
  const ip = $('#p-intro');
  if (ip) createEditor(ip, m.intro || '', 'Skriv her …', (h) => { m.intro = h; touch(); }, { bar: false });
  if ($('#add-prev')) $('#add-prev').onclick = () => { m.prev.items.push({ id: uid(), title: '', tldr: '' }); m.prev.auto = false; re(); $$('.pv-t').pop().focus(); };
  // orientering
  if (has(m, 'orient')) {
    $$('.or-row').forEach((r) => {
      const o = m.orient[+r.dataset.i];
      $('.or-who', r).oninput = (e) => { o.who = e.target.value; touch(); };
      $('.or-topic', r).oninput = (e) => { o.topic = e.target.value; if (o.doc && o.doc[0] && o.doc[0].t === 'tema' && !o.doc[0].html) o.doc[0].title = o.topic; touch(); };
    });
    $$('[data-rmor]').forEach((b) => b.onclick = () => { m.orient.splice(+b.dataset.rmor, 1); re(); });
    $('#add-or').onclick = () => { m.orient.push({ id: uid(), who: '', topic: '' }); re(); $$('.or-who').pop().focus(); };
  }
  // innsendte
  $$('.in-row').forEach((r) => {
    const it = S.listInbox().find((x) => x.id === r.dataset.id);
    const a = $('[data-inadd]', r), z = $('[data-insnooze]', r), d = $('[data-indel]', r), u = $('[data-inundo]', r);
    if (a) a.onclick = () => { m.saker.push({ id: uid(), title: it.title, desc: it.desc ? textToHtml(it.desc, 'tekst') : '', from: it.from, inboxId: it.id }); S.deleteInbox(it.id); re(); toast('Lagt til som sak'); };
    if (z) z.onclick = () => { S.updateInbox(it.id, { snoozedFor: m.id }); re(); toast('Utsatt til møtet etter dette'); };
    if (d) d.onclick = () => { if (confirm(`Slette «${it.title}»?`)) { S.deleteInbox(it.id); re(); } };
    if (u) u.onclick = () => { S.updateInbox(it.id, { snoozedFor: null }); re(); };
  });
  // saker
  $$('.sak-plan[data-id]').forEach((r) => {
    const s = m.saker.find((x) => x.id === r.dataset.id);
    $('.sak-t', r).oninput = (e) => { s.title = e.target.value; touch(); };
    createEditor($('.sak-desc', r), s.desc || '', 'Beskrivelse – hva skal møtet ta stilling til?', (h) => { s.desc = h; touch(); }, { bar: false });
    $$('[data-mv]', r).forEach((b) => b.onclick = () => {
      const list = m.saker.filter((x) => !x.adhoc); const i = list.indexOf(s), j = i + +b.dataset.mv;
      if (j < 0 || j >= list.length) return;
      const a1 = m.saker.indexOf(list[i]), a2 = m.saker.indexOf(list[j]);
      [m.saker[a1], m.saker[a2]] = [m.saker[a2], m.saker[a1]]; re();
    });
    const later = $('[data-later]', r);
    if (later) later.onclick = () => {
      if (!confirm(`Utsette «${s.title || 'saken'}» til neste møte?`)) return;
      const it = S.addInbox({ title: s.title || 'Sak', desc: htmlToPlain(s.desc || ''), from: s.from || '', target: m.type === 'avd' ? { type: 'avd', deptId: m.deptId } : { type: m.type } });
      S.updateInbox(it.id, { snoozedFor: m.id });
      m.saker.splice(m.saker.indexOf(s), 1); re(); toast('Flyttet til neste møte');
    };
    $('[data-rm]', r).onclick = () => { if ((s.title || htmlToPlain(s.desc || '')).trim() && !confirm('Slette saken?')) return; m.saker.splice(m.saker.indexOf(s), 1); re(); };
    const mv = $('.mv-dept', r);
    if (mv) mv.onchange = () => { if (mv.value && moveSak(s, mv.value)) re(); else mv.value = ''; };
  });
  $('#add-sak').onclick = () => { m.saker.push({ id: uid(), title: '', desc: '' }); re(); $$('.sak-t').pop().focus(); };
  // kulturbygging
  if (has(m, 'kultur')) {
    $$('.sak-plan[data-kid]').forEach((r) => {
      const k = m.kultur.find((x) => x.id === r.dataset.kid);
      $('.kul-t', r).oninput = (e) => { k.title = e.target.value; touch(); };
      createEditor($('.kul-desc', r), k.desc || '', 'Hvorfor dette, og hva vil vi snakke om? (valgfritt)', (h) => { k.desc = h; touch(); }, { bar: false });
      $('[data-krm]', r).onclick = () => { m.kultur.splice(m.kultur.indexOf(k), 1); re(); };
    });
    $('#add-kul').onclick = () => { m.kultur.push({ id: uid(), title: '', desc: '' }); re(); $$('.kul-t').pop().focus(); };
  }
  noTab(ctx.root);
}

// ---------- sticky header under møtet (felles) ----------
function liveHeader(editMode) {
  const dep = m.type === 'avd' ? tasks.getDeps().find((d) => d.id === m.deptId) : null;
  return `<header class="mt-sticky"${deptStyle(m)}>
      <div class="ms-row1">
        <a class="icon ms-back" href="#/moter" title="Til møteoversikten">${SVG.back}</a>
        <div class="ms-title">${dep ? `<span class="ms-dep">${esc(dep.name)}</span>` : T(m).free ? `<span class="ms-dep">${esc(T(m).name)}</span>` : ''}<b>${esc(T(m).free ? m.title || T(m).name : T(m).name)}</b><span>${esc(cap(P.fmtLong(m.date, false)))}${editMode ? ' · redigerer referatet' : ''}</span></div>
        <label class="ms-role">Ordstyrer<input type="text" id="ms-chair" list="ms-names" value="${esc(m.chair || '')}" placeholder="Navn" autocomplete="off"></label>
        <label class="ms-role">Referent<input type="text" id="ms-min" list="ms-names" value="${esc(m.minutes || '')}" placeholder="Navn" autocomplete="off"></label>
        <datalist id="ms-names">${presentNames().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
        <span class="spacer"></span><span class="mt-saved muted">Lagret</span>
        ${editMode ? `<span class="ms-timer" id="ms-timer" title="Tid brukt">${clock()}</span>`
          : `<button type="button" class="ms-timer ${m.pausedAt ? 'paused' : ''}" id="ms-timer" title="${m.pausedAt ? 'Pause – trykk for å fortsette' : 'Trykk for pause'}"><span class="ms-pi">${m.pausedAt ? SVG.play : SVG.pause}</span><span id="ms-clock">${clock()}</span></button>`}
      </div>
    </header>
    <section class="ms-attend">
      <div class="ms-attend-top"><span class="ms-info"><span>Startet</span><b>${m.startedAt ? new Date(m.startedAt).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }) : '–'}</b></span>
        <span class="ms-info"><span>Tilstede</span><b id="ms-count">${(m.present || []).length}</b></span></div>
      <div id="ms-present"></div>
    </section>`;
}
/** Toppen gjemmes når man blar nedover, og kommer tilbake når man blar oppover (uten hopp i innholdet) */
let headroomOff = null;
function headroom() {
  if (headroomOff) headroomOff();
  const h = $('.mt-sticky'); if (!h) return;
  let last = window.scrollY, ticking = false;
  const on = () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      if (!h.isConnected) { headroomOff(); return; }
      const y = window.scrollY, d = y - last;
      if (y < 160 || d < -6) h.classList.remove('ms-hide');
      else if (d > 6 && !h.contains(document.activeElement)) h.classList.add('ms-hide');
      if (Math.abs(d) > 6) last = y;
    });
  };
  window.addEventListener('scroll', on, { passive: true });
  headroomOff = () => { window.removeEventListener('scroll', on); headroomOff = null; };
}
function bindLiveHeader(editMode) {
  headroom();
  const dl = $('#ms-names');
  pillInput($('#ms-present'), m.present || [], (n) => {
    m.present = n; $('#ms-count').textContent = n.length; touch();
    dl.innerHTML = n.map((x) => `<option value="${esc(x)}">`).join('');
  }, { placeholder: 'Skriv navn, trykk Tab', more: 'Navn …', onDuplicate: (v) => toast(`Det er allerede en «${v}» til stede. Kan du skille dem, f.eks. med etternavn?`) });
  $('#ms-chair').oninput = (e) => { m.chair = e.target.value; touch(); };
  $('#ms-min').oninput = (e) => { m.minutes = e.target.value; touch(); };
  if (!editMode) {
    const tb = $('#ms-timer');
    const paint = () => { tb.classList.toggle('paused', !!m.pausedAt); tb.title = m.pausedAt ? 'Pause – trykk for å fortsette' : 'Trykk for pause'; $('.ms-pi', tb).innerHTML = m.pausedAt ? SVG.play : SVG.pause; };
    tb.onclick = () => { if (m.pausedAt) { resumeClock(m); toast('Møtet fortsetter'); } else { pauseClock(m); toast('Pause – klokken står'); } paint(); S.saveMeeting(m); };
    tick = setInterval(() => {
      const t = $('#ms-clock'); if (!t) { clearInterval(tick); return; }
      t.textContent = clock();
    }, 1000);
  }
}
function liveBottom(editMode) {
  return `<div class="mt-bottom"><span class="muted">Alt lagres automatisk.${m.type === 'standard' ? ' Skriv <b>/</b> for spørsmål, felles forståelse eller enkelt forklart.' : ' Hold musen mellom linjene for <b>+</b>, eller skriv <b>/</b>.'}</span><span class="spacer"></span>
      ${editMode ? '<button type="button" class="btn primary or big" id="l-done">Ferdig – til referatet</button>' : '<button type="button" class="btn" id="l-plan">Planlegging</button><button type="button" class="btn" id="l-abort">Avbryt</button><button type="button" class="btn primary or big" id="l-finish">Fullfør møtet</button>'}</div>`;
}
function bindLiveBottom() {
  const fin = $('#l-finish');
  if (fin) fin.onclick = () => {
    const few = writtenWords(m) < 5;
    if (!confirm(few ? 'Det er nesten ikke skrevet noe i dette møtet. Vil du likevel fullføre det?\n\n(Et fullført møte kan gjenåpnes fra referatet.)'
      : 'Fullføre møtet? Du kan gjenåpne og redigere alt etterpå.')) return;
    resumeClock(m); m.status = 'done'; m.endedAt = S.now(); S.saveMeeting(m); clearInterval(tick);
    S.ensureUpcoming();
    goto(m.id, 'referat');
  };
  const pl = $('#l-plan'); if (pl) pl.onclick = () => { S.saveMeeting(m); goto(m.id, 'plan'); };
  const ab = $('#l-abort'); if (ab) ab.onclick = () => abortDialog(m);
  const dn = $('#l-done'); if (dn) dn.onclick = () => { S.saveMeeting(m); goto(m.id, 'referat'); };
}

// ---------- holde møtet: husmøte og avdelingsmøte ----------
function renderLive(editMode) {
  S.refreshPrev(m); ensureDocs(m); pullTasks(m);
  const planned = m.saker.filter((s) => !s.adhoc);
  const adhoc = m.saker.filter((s) => s.adhoc);
  const sakHtml = (s, label) => `<div class="live-item sak-live ${s.adhoc ? 'adhoc' : ''}" data-id="${s.id}">
      <div class="li-head"><span class="sak-n ${s.adhoc ? 'adhoc' : ''}" title="${s.adhoc ? 'Tatt opp i møtet, ikke planlagt' : ''}">${label}</span>
        <input type="text" class="li-title" value="${esc(s.title)}" placeholder="Tittel på saken">
        ${moveSelect(m.deptId)}
        ${s.adhoc ? `<button type="button" class="icon" data-rmsak title="Slett saken">${SVG.trash}</button>` : ''}</div>
      ${s.from ? `<div class="muted sak-from">Fra ${esc(s.from)}</div>` : ''}
      <div class="li-desc"></div>
      <div class="li-doc"></div></div>`;
  ctx.root.innerHTML = `<div class="mt mt-live"${deptStyle(m)}>
    ${liveHeader(editMode)}
    ${has(m, 'intro') ? `<section class="live-sec">${secHead('Notat')}<div id="l-intro" class="intro-ed"></div></section>` : ''}
    ${has(m, 'prev') ? `<section class="live-sec">
      ${secHead(m.type === 'hus' ? 'Forrige ukes saker' : 'Forrige møtes saker')}
      ${m.prev.items.length ? `<div class="prev-read">${m.prev.items.map((p) => `<div><b>${esc(p.title)}</b><span>${esc(p.tldr || '')}</span></div>`).join('')}</div>` : '<p class="muted center">Ingen saker fra forrige møte.</p>'}
    </section>` : ''}

    ${has(m, 'orient') ? `<section class="live-sec">
      ${secHead('Orientering')}
      <div id="or-live">${(m.orient || []).map((o) => `<div class="live-item" data-oid="${o.id}">
        <div class="li-head"><input type="text" class="li-title" value="${esc(o.who || '')}" placeholder="Hvem orienterer?"><span class="li-sub">orienterer</span><button type="button" class="icon" data-rmor title="Fjern">${SVG.trash}</button></div>
        <div class="li-doc"></div></div>`).join('')}</div>
      <button type="button" class="add-big" id="l-add-or">+ Legg til orientør</button>
    </section>` : ''}

    <section class="live-sec">
      ${secHead('Saker', '', '<button type="button" class="btn" id="l-add-sak-top">+ Ny sak i møtet</button>')}
      ${planned.map((s, i) => sakHtml(s, `Sak ${i + 1}`)).join('')}
      ${adhoc.map((s) => sakHtml(s, '(+)')).join('')}
      <button type="button" class="add-big" id="l-add-sak">+ Ny sak i møtet</button>
    </section>

    ${has(m, 'kultur') ? `<section class="live-sec">
      ${secHead('Kulturbygging')}
      ${(m.kultur || []).map((k) => `<div class="live-item ${k.adhoc ? 'adhoc' : ''}" data-kid="${k.id}">
        <div class="li-head">${k.adhoc ? '<span class="sak-n adhoc">(+)</span>' : ''}<input type="text" class="li-title" value="${esc(k.title || '')}" placeholder="Spørsmål eller tema"><button type="button" class="icon" data-rmk title="Slett">${SVG.trash}</button></div>
        <div class="li-desc"></div><div class="li-doc"></div></div>`).join('')}
      <button type="button" class="add-big" id="l-add-kul">+ Legg til punkt</button>
    </section>` : ''}
    ${liveBottom(editMode)}
  </div>`;
  bindLiveHeader(editMode);
  const li = $('#l-intro');
  if (li) createEditor(li, m.intro || '', 'Notat til møtet (valgfritt) …', (h) => { m.intro = h; touch(); }, { bar: false });
  const re = () => { S.saveMeeting(m); const y = window.scrollY; renderLive(editMode); window.scrollTo(0, y); };
  // orientering: uten +, men / virker
  $$('[data-oid]').forEach((box) => {
    const o = m.orient.find((x) => x.id === box.dataset.oid);
    $('.li-title', box).oninput = (e) => { o.who = e.target.value; touch(); };
    createDoc($('.li-doc', box), o.doc, docOpts(() => `Orientering: ${o.who || ''}`, { plus: false }));
    $('[data-rmor]', box).onclick = () => { if (!confirm('Fjerne orienteringen?')) return; m.orient.splice(m.orient.indexOf(o), 1); re(); };
  });
  const ao = $('#l-add-or');
  if (ao) ao.onclick = () => { m.orient.push({ id: uid(), who: '', topic: '', doc: [newElement('tema')] }); re(); $$('[data-oid] .li-title').pop().focus(); };
  // saker
  $$('.sak-live').forEach((box) => {
    const s = m.saker.find((x) => x.id === box.dataset.id);
    $('.li-title', box).oninput = (e) => { s.title = e.target.value; touch(); };
    createEditor($('.li-desc', box), s.desc || '', s.adhoc ? 'Kort beskrivelse (valgfritt)' : 'Beskrivelse', (h) => { s.desc = h; touch(); }, { bar: false });
    createDoc($('.li-doc', box), s.doc, docOpts(() => s.title));
    const rm = $('[data-rmsak]', box);
    if (rm) rm.onclick = () => { if (!confirm('Slette saken?')) return; m.saker.splice(m.saker.indexOf(s), 1); re(); };
    const mv = $('.mv-dept', box);
    if (mv) mv.onchange = () => { if (mv.value && moveSak(s, mv.value)) re(); else mv.value = ''; };
  });
  const addSak = () => {
    // i referater som legges inn i etterkant er nye saker vanlige saker, ikke (+)
    const s = { id: uid(), title: '', desc: '', adhoc: !(editMode && m.imported), doc: [newElement('diskusjon', { fixed: true }), newElement('resultat')] };
    m.saker.push(s); re();
    const el = $(`.sak-live[data-id="${s.id}"] .li-title`); el.focus(); el.scrollIntoView({ block: 'center' });
  };
  $('#l-add-sak').onclick = addSak; $('#l-add-sak-top').onclick = addSak;
  // kulturbygging
  $$('[data-kid]').forEach((box) => {
    const k = m.kultur.find((x) => x.id === box.dataset.kid);
    $('.li-title', box).oninput = (e) => { k.title = e.target.value; touch(); };
    createEditor($('.li-desc', box), k.desc || '', 'Beskrivelse', (h) => { k.desc = h; touch(); }, { bar: false });
    createDoc($('.li-doc', box), k.doc, docOpts(() => `Kulturbygging: ${k.title || ''}`));
    $('[data-rmk]', box).onclick = () => { if (!confirm('Slette punktet?')) return; m.kultur.splice(m.kultur.indexOf(k), 1); re(); };
  });
  const ak = $('#l-add-kul');
  if (ak) ak.onclick = () => {
    const k = { id: uid(), title: '', desc: '', adhoc: true, doc: [newElement('diskusjon', { fixed: true, ph: 'Hva kom fram? Skriv / for flere elementer' })] };
    m.kultur.push(k); re();
    const el = $(`[data-kid="${k.id}"] .li-title`); el.focus(); el.scrollIntoView({ block: 'center' });
  };
  bindLiveBottom();
  noTab(ctx.root);
}
function clock() {
  const s = Math.floor(P.elapsedMs(m) / 1000);
  const h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60), se = s % 60;
  return (h ? h + ':' : '') + String(mi).padStart(2, '0') + ':' + String(se).padStart(2, '0');
}

// ---------- standardmøte ----------
/** Velg standard: nummerert liste etter kapittel, søk og tilfeldig */
function pickStandard(onPick, exclude = []) {
  const all = S.getStandards();
  const last = Object.fromEntries(all.map((s) => [s.n, S.lastDiscussed(s.n)]));
  const row = (s) => `<button type="button" class="std-row ${exclude.includes(s.n) ? 'dis' : ''}" data-n="${s.n}" ${exclude.includes(s.n) ? 'disabled' : ''}>
      <span class="std-badge">${s.n}</span><span class="sr-t">${esc(S.stdLabel(s, 110))}</span><span class="sr-last">${last[s.n] ? 'Sist ' + P.fmtShortDate(last[s.n]) : 'Ikke tatt ennå'}</span></button>`;
  const ov = modal(`<div class="mm-head"><h2>Velg standard</h2><button type="button" class="btn primary or" id="std-rand">${SVG.dice} Tilfeldig</button></div>
    <input type="search" id="std-q" class="mt-search wide" placeholder="Søk etter nummer eller ord …">
    <div class="std-list" id="std-list"></div>`, 'wide');
  const draw = (q) => {
    q = (q || '').trim().toLowerCase();
    const list = all.filter((s) => !q || String(s.n) === q || (s.text + ' ' + s.textEn + ' ' + s.section).toLowerCase().includes(q));
    $('#std-list', ov).innerHTML = SECTIONS.map(([start, sec]) => {
      const inSec = list.filter((s) => s.section === sec);
      return inSec.length ? `<div class="std-sec">${esc(sec)}</div>${inSec.map(row).join('')}` : '';
    }).join('') || '<p class="muted">Ingen treff.</p>';
    $$('.std-row', ov).forEach((b) => b.onclick = () => { closeModal(); onPick(+b.dataset.n); });
  };
  draw('');
  $('#std-q', ov).oninput = (e) => draw(e.target.value);
  $('#std-q', ov).focus();
  $('#std-rand', ov).onclick = () => {
    // tilfeldig blant dem som ikke er tatt, ellers blant de ti som er tatt for lengst siden
    const cand = all.filter((s) => !exclude.includes(s.n));
    const never = cand.filter((s) => !last[s.n]);
    const pool = never.length ? never : cand.sort((a, b) => last[a.n].localeCompare(last[b.n])).slice(0, 10);
    const s = pool[Math.floor(Math.random() * pool.length)];
    closeModal(); onPick(s.n); toast(`Standard ${s.n} ble trukket`);
  };
}
function stdCard(b, opts = {}) {
  const s = S.getStandard(b.n);
  return `<div class="std-card">
      <div class="std-top"><span class="std-badge big">${s.n}</span><div><div class="eyebrow">Standard ${s.n} · ${esc(s.section)}</div>
        ${s.text ? `<div class="std-text">${esc(s.text)}</div>` : `<div class="std-missing">Den offisielle teksten er ikke lagt inn ennå. ${isAdmin() ? '<a href="#/moter/innstillinger">Legg den inn under Innstillinger ›</a>' : ''}</div>`}</div>
        ${opts.remove ? `<button type="button" class="icon std-rm" title="Fjern standarden">${SVG.trash}</button>` : ''}</div>
      ${s.textEn ? `<details class="std-en"><summary>English</summary><p>${esc(s.textEn)}</p></details>` : ''}
    </div>`;
}
function renderStdPlan() {
  const b = (m.stds || [])[0];
  const wishes = S.inboxFor(m).filter((x) => x.target && x.target.std);
  const hist = b ? S.stdHistory(b.n, m.id) : [];
  ctx.root.innerHTML = `<div class="mt mt-plan">
    <a class="back" href="#/moter">‹ Møter</a>
    ${planTop()}
    <section class="mt-card">
      ${secHead('Standard', b ? (hist.length ? `Sist diskutert ${esc(P.fmtLong(hist[0].m.date))}` : 'Denne standarden er ikke diskutert i Kontor før.') : 'Velg én standard til møtet. Flere kan legges til underveis.')}
      ${b ? `${stdCard(b)}<div class="center row-c"><button type="button" class="btn" id="std-change">Bytt standard</button><button type="button" class="btn" data-hefte="${b.n}">${SVG.book} Se i standardheftet</button></div>`
        : `<div class="std-choose"><button type="button" class="btn big2" id="std-pick">Velg fra listen</button><button type="button" class="btn primary or big2" id="std-rand2">${SVG.dice} Tilfeldig</button></div>`}
    </section>
    ${wishes.length ? `<section class="mt-card">
      ${secHead('Ønsker fra huset', 'Standarder som er meldt inn. Velg en for å bruke den i dette møtet.')}
      ${wishes.map((x) => { const st = S.getStandard(x.target.std); return `<div class="in-row" data-wid="${x.id}"><span class="std-badge">${x.target.std}</span>
        <div class="in-main"><b>${esc(st ? S.stdLabel(st, 90) : 'Standard ' + x.target.std)}</b>${x.desc ? `<span>«${esc(x.desc)}»</span>` : ''}<small class="muted">${x.from ? esc(x.from) + ' · ' : ''}${new Date(x.created).toLocaleDateString('nb-NO')}</small></div>
        <div class="in-btns"><button type="button" class="btn primary or" data-wuse>Velg</button><button type="button" class="icon" data-wdel title="Slett">${SVG.trash}</button></div></div>`; }).join('')}
    </section>` : ''}
    ${planBottom()}
  </div>`;
  const re = () => { S.saveMeeting(m); renderStdPlan(); };
  $$('[data-wid]').forEach((r) => {
    const x = wishes.find((w) => w.id === r.dataset.wid);
    $('[data-wuse]', r).onclick = () => { m.stds = [{ id: uid(), n: x.target.std, wish: { reason: x.desc, from: x.from } }]; S.deleteInbox(x.id); re(); toast(`Standard ${x.target.std} er valgt`); };
    $('[data-wdel]', r).onclick = () => { if (confirm('Slette ønsket?')) { S.deleteInbox(x.id); re(); } };
  });
  bindPlanCommon(re);
  const set = (n) => { m.stds = [{ id: uid(), n }]; re(); };
  const pk = $('#std-pick'); if (pk) pk.onclick = () => pickStandard(set);
  bindHefte(ctx.root);
  const ch = $('#std-change'); if (ch) ch.onclick = () => pickStandard(set);
  const rd = $('#std-rand2'); if (rd) rd.onclick = () => { pickStandard(set); $('#std-rand').click(); };
  noTab(ctx.root);
}
/** Spørsmål: generelle først, så de som hører til standarden */
function pickQuestion(n, onPick) {
  const s = S.getStandard(n);
  const gen = S.generalQuestions();
  const ov = modal(`<h2>Spørsmål til diskusjon</h2><p class="muted">Trykk på et spørsmål for å legge det inn i referatet.</p>
    <div class="q-grp">Til standard ${s.n}</div>${s.q.map((q, i) => `<button type="button" class="q-row" data-q="s${i}">${esc(q)}</button>`).join('')}
    <div class="q-grp">Generelle</div>${gen.map((q, i) => `<button type="button" class="q-row" data-q="g${i}">${esc(q)}</button>`).join('')}
    <button type="button" class="q-row own" data-q="own">+ Skriv et eget spørsmål</button>`);
  $$('[data-q]', ov).forEach((b) => b.onclick = () => {
    const k = b.dataset.q;
    closeModal();
    onPick(k === 'own' ? '' : k[0] === 's' ? s.q[+k.slice(1)] : gen[+k.slice(1)]);
  });
}
function showHistory(n) {
  const hist = S.stdHistory(n, m.id);
  if (!hist.length) return;
  let i = 0;
  const ov = modal('<div id="hist-body"></div>', 'reading');
  const draw = () => {
    const { m: x, b } = hist[i];
    const body = (b.doc || []).map(elementHtml).join('') || '<p class="muted">Ingenting ble skrevet.</p>';
    $('#hist-body', ov).innerHTML = `<div class="eyebrow">Standard ${n} · ${esc(cap(P.fmtLong(x.date)))}</div>
      <h2>Dette snakket vi om ${hist.length > 1 && i ? 'en tidligere gang' : 'sist'}</h2><div class="hist-text">${body}</div>
      ${hist.length > 1 ? `<div class="hist-nav">${hist.map((h, j) => `<button type="button" class="mchip ${j === i ? 'on' : ''}" data-i="${j}">${P.fmtShortDate(h.m.date)}</button>`).join('')}</div>` : ''}`;
    $$('[data-i]', ov).forEach((bb) => bb.onclick = () => { i = +bb.dataset.i; draw(); });
  };
  draw();
}
function renderStdLive(editMode) {
  ensureDocs(m); pullTasks(m);
  ctx.root.innerHTML = `<div class="mt mt-live">
    ${liveHeader(editMode)}
    ${(m.stds || []).map((b, i) => {
      const hist = S.stdHistory(b.n, m.id);
      return `<section class="live-sec std-block" data-bid="${b.id}">
        ${i ? secHead('Ekstra standard') : ''}
        ${stdCard(b, { remove: i > 0 })}
        <div class="std-actions"><button type="button" class="btn q-btn">${SVG.q} Spørsmål til diskusjon</button><button type="button" class="btn hefte-btn" data-hefte="${b.n}">${SVG.book} Standardheftet</button></div>
        <div class="live-item"><div class="li-doc"></div></div>
        ${hist.length ? `<button type="button" class="hist-btn">${SVG.hist} Se hva vi snakket om sist (${P.fmtShortDate(hist[0].m.date)})</button>` : ''}
      </section>`;
    }).join('')}
    <button type="button" class="add-big" id="std-extra">+ Ekstra standard</button>
    ${liveBottom(editMode)}
  </div>`;
  bindLiveHeader(editMode);
  const re = () => { S.saveMeeting(m); const y = window.scrollY; renderStdLive(editMode); window.scrollTo(0, y); };
  $$('.std-block').forEach((sec) => {
    const b = m.stds.find((x) => x.id === sec.dataset.bid);
    const doc = createDoc($('.li-doc', sec), b.doc, docOpts(() => `Standard ${b.n}`, {
      plus: false,
      onQuestion: (cb) => pickQuestion(b.n, cb),
      prefill: { enkelt: () => ({ html: `<p>${esc(S.getStandard(b.n).kort)}</p>` }) },
    }));
    $('.q-btn', sec).onclick = () => pickQuestion(b.n, (q) => doc.add('sporsmal', { title: q }));
    const h = $('.hist-btn', sec); if (h) h.onclick = () => showHistory(b.n);
    const rm = $('.std-rm', sec);
    if (rm) rm.onclick = () => { if (!confirm(`Fjerne standard ${b.n} fra møtet?`)) return; m.stds.splice(m.stds.indexOf(b), 1); re(); };
  });
  bindHefte(ctx.root);
  $('#std-extra').onclick = () => pickStandard((n) => {
    const b = { id: uid(), n }; m.stds.push(b); ensureDocs(m); re();
    const sec = $(`[data-bid="${b.id}"]`); if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, m.stds.map((b) => b.n));
  bindLiveBottom();
  noTab(ctx.root);
}

// ---------- avslutning og referat ----------
function renderReferat() {
  pullTasks(m);
  const saker = S.sakerInOrder(m);
  const planned = saker.filter((s) => !s.adhoc);
  const next = m.type === 'avd' ? null : S.nextOf(m.type);
  const showTldr = m.type !== 'standard';
  ctx.root.innerHTML = `<div class="mt mt-ref"${deptStyle(m)}>
    <a class="back" href="#/moter">‹ Møter</a>
    <div class="ref-head">
      <div><div class="eyebrow">Referat</div><h1 class="mt-h1">${esc(name(m))}</h1><div class="muted">${esc(cap(P.fmtLong(m.date)))}${m.type === 'standard' ? ' · ' + m.stds.map((b) => 'standard ' + b.n).join(', ') : ''}</div></div>
      <div class="ref-actions">
        <button type="button" class="btn" id="r-endre">${SVG.dots} Endre</button>
        <button type="button" class="btn" id="r-print">${SVG.print} Skriv ut${m.type === 'standard' ? '' : ' ▾'}</button>
        <button type="button" class="btn" id="r-share">${SVG.mail} Del</button>
        <button type="button" class="btn primary or" id="r-pdf">${SVG.dl} Last ned</button>
      </div>
    </div>

    ${isAdmin() && m.imported && (m.imported.notes || []).length && !m.imported.reviewed ? `<section class="mt-card imp-card">
      <div class="row"><div><b>Importert fra «${esc(m.imported.file)}»</b><p class="muted" style="margin:2px 0 0">Språk og skrivefeil er rettet. Dette bør du se over:</p></div><span class="spacer"></span><button type="button" class="btn" id="imp-ok">Merk som gjennomgått</button></div>
      <ul>${m.imported.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></section>` : ''}
    ${showTldr ? `<section class="mt-card">
      <div class="sec-h"><div><h2>Kort oppsummert</h2><p class="muted">Én linje per sak mens møtet er friskt i minne. Den blir «forrige møtes saker» neste gang, og står på side 2 i referatet.</p></div><span class="spacer"></span><span class="mt-saved muted"></span></div>
      <div class="tl-list">${saker.length ? saker.map((s) => `<div class="tl-row" data-id="${s.id}">
          <button type="button" class="tl-toggle" title="Vis hva som ble skrevet">${SVG.chev}<span class="sak-n ${s.adhoc ? 'adhoc' : ''}">${s.adhoc ? '(+)' : 'Sak ' + (planned.indexOf(s) + 1)}</span><b>${esc(s.title || 'Sak')}</b></button>
          <div class="tl-in"><input type="text" maxlength="${SETTINGS.tldrMax}" value="${esc((m.tldr || {})[s.id] || '')}" placeholder="TLDR – hva ble bestemt?"><span class="tl-c">${((m.tldr || {})[s.id] || '').length}/${SETTINGS.tldrMax}</span></div>
          <div class="tl-body"></div></div>`).join('') : '<p class="muted">Ingen saker i dette møtet.</p>'}</div>
    </section>` : ''}

    <section class="mt-card fb-ref">
      <div class="sec-h"><div><h2>Tilbakemelding på møteverktøyet</h2><p class="muted">Var det noe som var tungvint, manglet eller kunne vært bedre? Skriv fritt.</p></div></div>
      <textarea id="r-fb" rows="3" placeholder="F.eks. «Det var vanskelig å finne …»"></textarea>
      <div class="row"><span class="spacer"></span><button type="button" class="btn" id="r-fb-send">Send tilbakemelding</button></div>
    </section>

    <section>
      <div class="row prev-h"><h2>Forhåndsvisning</h2><span class="muted" id="r-pages"></span><span class="spacer"></span><span class="muted">Hold musen over et avsnitt for å starte ny side der.</span></div>
      <div class="ref-preview" id="r-prev"></div>
    </section>
  </div>`;
  const preview = async () => {
    const n = await P.renderReferat($('#r-prev'), m, ctx, { editable: true, onBreak: (key) => {
      const b = new Set(m.breaks || []); if (b.has(key)) b.delete(key); else b.add(key);
      m.breaks = [...b]; S.saveMeeting(m); preview();
    } });
    $('#r-pages').textContent = `${n} sider`;
  };
  preview();
  $('#r-fb-send').onclick = async () => {
    const text = $('#r-fb').value.trim();
    if (!text) { $('#r-fb').focus(); return; }
    const b = $('#r-fb-send'); b.disabled = true;
    try {
      await api.addFeedback({ status: 'ny', user_name: ctx.me.display_name || ctx.me.email, house_id: ctx.house.id, scope: 'usikker', text,
        route: location.hash, context: { crumbs: `Referat › ${name(m)} ${P.fmtShortDate(m.date)}`, viewport: `${innerWidth}×${innerHeight}`, mobile: innerWidth < 700 },
        element: { tag: 'textarea', text: 'Tilbakemelding fra referatsiden', selector: '#r-fb' } });
      $('#r-fb').value = ''; toast('Takk! Tilbakemeldingen er sendt 💡');
    } catch (e) { console.error(e); toast('Kunne ikke sende – prøv igjen senere'); }
    b.disabled = false;
  };
  $$('.tl-row').forEach((r) => {
    const s = m.saker.find((x) => x.id === r.dataset.id);
    const inp = $('.tl-in input', r);
    inp.oninput = () => {
      m.tldr = m.tldr || {}; m.tldr[s.id] = inp.value; $('.tl-c', r).textContent = `${inp.value.length}/${SETTINGS.tldrMax}`;
      touch(); clearTimeout(prevT); prevT = setTimeout(preview, 500);
    };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { const nx = r.nextElementSibling; if (nx) $('.tl-in input', nx).focus(); } };
    $('.tl-toggle', r).onclick = () => {
      r.classList.toggle('open');
      const body = $('.tl-body', r);
      if (r.classList.contains('open')) {
        const items = [s.desc && htmlToPlain(s.desc).trim() ? `<div class="mp-desc">${s.desc}</div>` : '', ...(s.doc || []).map((e) => elementHtml(e))].join('');
        body.innerHTML = `<div class="tl-read">${items || '<p class="muted">Ingenting skrevet.</p>'}</div>`;
      } else body.innerHTML = '';
    };
  });
  $('#r-endre').onclick = (e) => { e.stopPropagation(); endreMenu(e.currentTarget); };
  const io = $('#imp-ok'); if (io) io.onclick = () => { m.imported.reviewed = true; S.saveMeeting(m); renderReferat(); toast('Merket som gjennomgått'); };
  const refHtml = () => $('#r-prev').innerHTML;
  const nextFor = () => next || { ...m, date: S.ymd(S.nextDate(m.type)) };
  $('#r-print').onclick = (e) => {
    if (m.type === 'standard') return P.printHtml(refHtml(), P.pdfName(m, 'referat'));
    e.stopPropagation();
    popMenu(e.currentTarget, 'Skriv ut', [
      ['ref', SVG.print, 'Referat', () => P.printHtml(refHtml(), P.pdfName(m, 'referat'))],
      ['both', SVG.print, 'Referat + ny saksliste', () => P.printHtml(refHtml() + P.blankListHtml(nextFor(), ctx), P.pdfName(m, 'referat'))],
      ['list', SVG.print, 'Ny saksliste', () => P.printHtml(P.blankListHtml(nextFor(), ctx), P.pdfName(nextFor(), 'saksliste'))],
      ['tldr', SVG.print, 'TLDR (kort oppsummert)', () => P.printHtml(P.tldrHtml(m, ctx), P.pdfName(m, 'kort oppsummert'))],
    ]);
  };
  $('#r-pdf').onclick = async (e) => {
    await withBusy(e.currentTarget, async () => {
      try { await P.downloadPdf($$('#r-prev .mp-page'), P.pdfName(m, 'referat')); }
      catch (err) { console.error(err); toast('PDF feilet – åpner utskrift i stedet'); P.printHtml($('#r-prev').innerHTML, P.pdfName(m, 'referat')); }
    });
  };
  // Del: åpner e-post/deling med referatet som PDF-vedlegg der nettleseren støtter det
  $('#r-share').onclick = async (e) => {
    const subject = `Referat ${name(m).toLowerCase()} ${P.fmtShortDate(m.date)}`;
    let blob = null;
    await withBusy(e.currentTarget, async () => { try { blob = await P.downloadPdf($$('#r-prev .mp-page'), P.pdfName(m, 'referat'), undefined, { blob: true }); } catch (err) { console.error(err); } });
    const file = blob ? new File([blob], P.pdfName(m, 'referat'), { type: 'application/pdf' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: subject, text: P.referatText(m, ctx) }); return; }
      catch (err) { if (err.name === 'AbortError') return; console.warn(err); }
    }
    // Nettleseren kan ikke legge ved filer i e-post: last ned PDF-en og åpne e-posten
    if (file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(P.referatText(m, ctx))}`;
    toast('PDF-en er lastet ned – legg den ved e-posten');
  };
}

// ---------- «Endre»-menyen på referatet ----------
function popMenu(anchor, head, items) {
  closePop();
  const pop = document.createElement('div');
  pop.className = 'mt-pop mt more-pop';
  pop.innerHTML = `<div class="pop-h">${esc(head)}</div>${items.map(([k, ic, l, , cls]) => `<button type="button" class="pop-i ${cls || ''}" data-k="${k}">${ic}<span>${esc(l)}</span></button>`).join('')}`;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(r.left + window.scrollX, window.innerWidth - 290)) + 'px';
  items.forEach(([k, , , fn]) => { $(`[data-k="${k}"]`, pop).onclick = () => { closePop(); fn(); }; });
  setTimeout(() => document.addEventListener('click', closePopOutside), 0);
  return pop;
}
function endreMenu(anchor) {
  const pop = popMenu(anchor, 'Endre', [
    ['reopen', SVG.hist, 'Gjenåpne', () => reopenDialog()],
    ['edit', SVG.edit, 'Rediger', () => goto(m.id, 'rediger')],
    ...(m.type === 'standard' ? [] : [['move', SVG.move, 'Flytt til annen mappe …', () => {}]]),
    ['del', SVG.trash, 'Slett', () => {
      if (!confirm(`Slette ${name(m).toLowerCase()} ${P.fmtShortDate(m.date)}? Det flyttes til papirkurven.`)) return;
      S.deleteMeeting(m.id, ctx.me.display_name || ctx.me.email); toast('Møtet er flyttet til papirkurven'); ctx.go('#/moter');
    }, 'danger'],
  ]);
  const mv = $('[data-k="move"]', pop);
  if (mv) mv.onclick = (e) => {
    e.stopPropagation();
    const deps = tasks.getDeps();
    const cur = m.type === 'hus' ? 'hus' : m.deptId;
    mv.insertAdjacentHTML('afterend', `<div class="pop-move"><select><option value="hus" ${cur === 'hus' ? 'selected' : ''}>Husmøte</option>${deps.map((d) => `<option value="${d.id}" ${cur === d.id ? 'selected' : ''}>Avdelingsmøte · ${esc(d.name)}</option>`).join('')}</select></div>`);
    mv.remove();
    const sel = $('.pop-move select', pop); sel.focus(); try { sel.showPicker(); } catch (_) { /* */ }
    sel.onchange = () => {
      if (sel.value === cur) return closePop();
      if (sel.value === 'hus') { m.type = 'hus'; delete m.deptId; m.kultur = m.kultur || []; m.orient = m.orient || []; }
      else { m.type = 'avd'; m.deptId = sel.value; }
      S.saveMeeting(m); closePop(); toast(`Flyttet til ${name(m)}`); renderReferat();
    };
  };
}

// ---------- angre fullføring ----------
const writtenWords = (mm) => F.isFree(mm) ? S.wordCount(F.freeText(mm)) : S.wordCount([...(mm.orient || []), ...(mm.saker || []), ...(mm.kultur || []), ...(mm.stds || [])]
  .flatMap((x) => x.doc || []).map((e) => (e.t === 'tema' || e.t === 'sporsmal' ? '' : e.title || '') + ' ' + htmlToPlain(e.html || '')).join(' '));
/** Tøm det som ble skrevet under møtet, men behold planleggingen */
function resetMeeting(mm) {
  if (F.isFree(mm)) F.resetFree(mm);
  mm.saker = (mm.saker || []).filter((x) => !x.adhoc).map((x) => ({ ...x, doc: undefined }));
  mm.kultur = (mm.kultur || []).filter((x) => !x.adhoc).map((x) => ({ ...x, doc: undefined }));
  mm.orient = (mm.orient || []).map((o) => ({ ...o, doc: undefined }));
  mm.stds = (mm.stds || []).slice(0, 1).map((b) => ({ ...b, doc: undefined }));
  Object.assign(mm, { status: 'plan', ...resetClock, ready: false, present: [], chair: '', minutes: '', tldr: {}, breaks: [] });
}
function reopenDialog() {
  const ov = modal(`<h2>Gjenåpne møtet</h2><p class="muted">Ble møtet fullført ved et uhell, eller vil dere fortsette?</p>
    <div class="reopen">
      <button type="button" class="q-row" data-r="live"><b>Fortsett møtet</b><span>Alt som er skrevet blir stående, og klokken fortsetter.</span></button>
      <button type="button" class="q-row" data-r="reset"><b>Start på nytt</b><span>Beholder planleggingen (saker${m.type === 'standard' ? ', standard' : ''}), men tømmer det som ble skrevet i møtet.</span></button>
      <button type="button" class="q-row danger" data-r="del"><b>Slett møtet</b><span>Flyttes til papirkurven. Admin kan gjenopprette det.</span></button>
    </div>`);
  $$('[data-r]', ov).forEach((b) => b.onclick = () => {
    const r = b.dataset.r;
    if (r === 'live') { m.status = 'live'; m.endedAt = null; S.saveMeeting(m); closeModal(); goto(m.id, 'live'); return; }
    if (r === 'reset') {
      if (!confirm('Tømme det som ble skrevet i møtet og starte på nytt?')) return;
      resetMeeting(m); S.saveMeeting(m); closeModal(); toast('Møtet er klart til å holdes på nytt'); goto(m.id, 'plan'); return;
    }
    if (r === 'del') {
      if (!confirm(`Slette ${name(m).toLowerCase()} ${P.fmtShortDate(m.date)}? Det flyttes til papirkurven.`)) return;
      S.deleteMeeting(m.id, ctx.me.display_name || ctx.me.email); closeModal(); S.ensureUpcoming(); toast('Møtet er flyttet til papirkurven'); ctx.go('#/moter');
    }
  });
}

// ---------- papirkurv (bare admin) ----------
function renderTrash() {
  const list = S.listTrash();
  const when = (iso) => new Date(iso).toLocaleString('nb-NO', { dateStyle: 'medium', timeStyle: 'short' });
  const st = (x) => (x.cancelled ? 'Kansellert' : x.status === 'done' ? 'Ferdig' : x.status === 'live' ? 'Pågikk' : 'Planlagt');
  ctx.root.innerHTML = `<div class="mt">
    <a class="back" href="#/moter">‹ Møter</a>
    <div class="eyebrow">Møter · bare synlig for admin</div><h1 class="mt-h1">Papirkurv</h1>
    <p class="sub">Slettede møter havner her. Gjenopprett et møte for å få det tilbake i arkivet eller blant kommende møter.</p>
    <div class="trash-list">${list.map((x) => `<div class="trash-row"${deptStyle(x)} data-id="${x.id}">
        <div class="tr-main"><b><i class="tdot t-${x.type}"></i>${esc(name(x))} · ${esc(cap(P.fmtLong(x.date)))}</b>
          <span class="muted">${st(x)} · ${P.referatStats(x).words} ord${x.type === 'standard' && (x.stds || []).length ? ' · standard ' + x.stds.map((b) => b.n).join(', ') : ''}</span>
          <span class="muted">Slettet ${esc(when(x.deletedAt))}${x.deletedBy ? ' av ' + esc(x.deletedBy) : ''}</span></div>
        <div class="tr-btns"><button type="button" class="btn primary or" data-restore>Gjenopprett</button><button type="button" class="btn danger" data-purge>Slett for godt</button></div>
      </div>`).join('') || '<div class="mt-card"><p class="muted" style="margin:0">Papirkurven er tom.</p></div>'}</div>
  </div>`;
  $$('.trash-row').forEach((r) => {
    const id = r.dataset.id;
    $('[data-restore]', r).onclick = () => {
      const x = S.restoreMeeting(id);
      toast(`${name(x)} ${P.fmtShortDate(x.date)} er gjenopprettet`);
      goto(x.id);
    };
    $('[data-purge]', r).onclick = () => {
      if (!confirm('Slette møtet for godt? Dette kan ikke angres.')) return;
      S.purgeMeeting(id); renderTrash();
    };
  });
}

// ---------- innstillinger ----------
function renderSettings() {
  const deps = tasks.getDeps();
  const st = S.settings();
  const all = S.getStandards();
  ctx.root.innerHTML = `<div class="mt">
    <a class="back" href="#/moter">‹ Møter</a>
    <div class="eyebrow">Møter</div><h1 class="mt-h1">Innstillinger</h1>
    <section class="mt-card">
      <h2>Sikkerhetskopi og import</h2><p class="muted">Møtene lagres foreløpig bare i denne nettleseren. Last ned en kopi innimellom. Import brukes også til å legge inn gamle referater.</p>
      <div class="row"><button class="btn" id="exp">Last ned alle møtedata</button><label class="btn" style="margin:0">Importer fil …<input type="file" id="imp" accept=".json,application/json" hidden></label><span class="muted" id="imp-res"></span></div>
    </section>
    <section class="mt-card">
      <h2>Avdelingsfarger</h2><p class="muted">Brukes i appen og som bakgrunn på sakslisten til avdelingsmøtet.</p>
      <div class="dep-colors">${deps.map((d) => `<label class="dep-color"><input type="color" data-dep="${d.id}" value="${S.deptColor(d.id, deps)}"><span>${esc(d.name)}</span></label>`).join('') || '<p class="muted">Ingen avdelinger.</p>'}</div>
    </section>
    <section class="mt-card">
      <h2>Generelle spørsmål til standardmøtet</h2><p class="muted">Ett spørsmål per linje. Vises for alle standarder.</p>
      <textarea id="set-gen" rows="7">${esc(S.generalQuestions().join('\n'))}</textarea>
      <div class="row"><button class="btn primary or" id="save-gen">Lagre</button>${st.general ? '<button class="btn" id="reset-gen">Tilbakestill</button>' : ''}</div>
    </section>
    <section class="mt-card">
      <h2>Standardene</h2>
      <p class="muted">Lim inn den offisielle teksten på norsk og engelsk når standardene revideres. Lim inn hele listen, så deles den opp etter nummer. Teksten brukes i møtet, i arkivet, på dagsorden, i referatet og i standardheftet.</p>
      <details class="bulk"><summary>Lim inn alle standardene på én gang</summary>
        <div class="seg" id="bulk-lang"><button type="button" class="on" data-l="text">Norsk</button><button type="button" data-l="en">Engelsk</button></div>
        <textarea id="bulk" rows="8" placeholder="1. Medlemskap er frivillig …&#10;2. …"></textarea>
        <div class="row"><button class="btn" id="bulk-go">Del opp og lagre</button><span class="muted" id="bulk-res"></span></div>
      </details>
      <div class="std-edit">${all.map((s) => `<details class="std-ed" data-n="${s.n}"><summary><span class="std-badge">${s.n}</span>${esc(S.stdLabel(s, 80))}${s.text ? '' : ' <span class="mchip">mangler norsk tekst</span>'}${s.textEn ? '' : ' <span class="mchip">mangler engelsk tekst</span>'}</summary>
        <label>Enkelt forklart <span class="muted">– vises bare når noen skriver /enkelt-forklart i møtet</span><input type="text" class="se-kort" value="${esc(s.kort)}"></label>
        <label>Offisiell tekst – norsk<textarea class="se-text" rows="4">${esc(s.text)}</textarea></label>
        <label>Official text – English<textarea class="se-en" rows="4">${esc(s.textEn)}</textarea></label>
        <label>Spørsmål til denne standarden (ett per linje)<textarea class="se-q" rows="4">${esc(s.q.join('\n'))}</textarea></label>
        <div class="row"><button class="btn primary or se-save">Lagre</button><button class="btn se-reset">Tilbakestill til standard</button></div>
      </details>`).join('')}</div>
    </section>
  </div>`;
  $('#exp').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([S.exportAll()], { type: 'application/json' }));
    a.download = `Kontor moter ${S.ymd(new Date())}.json`; a.click();
  };
  $('#imp').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const r = S.importData(await f.text()); $('#imp-res').textContent = `La inn ${r.meetings} møter, ${r.tasks} oppgaver og ${r.inbox} innsendte saker${r.std ? ` – og offisiell tekst for ${r.std} standarder` : ''}`; }
    catch (err) { console.error(err); $('#imp-res').textContent = 'Kunne ikke lese filen'; }
  };
  $$('[data-dep]').forEach((inp) => inp.onchange = () => { st.deptColors[inp.dataset.dep] = inp.value; S.saveSettings(); toast('Farge lagret'); });
  $('#save-gen').onclick = () => { st.general = $('#set-gen').value.split('\n').map((x) => x.trim()).filter(Boolean); S.saveSettings(); toast('Lagret'); renderSettings(); };
  const rg = $('#reset-gen'); if (rg) rg.onclick = () => { st.general = null; S.saveSettings(); renderSettings(); };
  let bulkKey = 'text';
  $$('#bulk-lang [data-l]').forEach((b) => b.onclick = () => { bulkKey = b.dataset.l; $$('#bulk-lang [data-l]').forEach((x) => x.classList.toggle('on', x === b)); });
  $('#bulk-go').onclick = () => {
    const txt = $('#bulk').value.replace(/\r/g, '');
    let n = 0;
    txt.split('\n').reduce((acc, line) => {
      const mm = line.match(/^\s*(?:Standard\s*)?(\d{1,2})[.):]\s+(.*)$/i);
      // bare neste nummer i rekken teller som ny standard (så nummererte punkter inni en standard blir med)
      const last = acc.length ? acc[acc.length - 1].n : 0;
      if (mm && +mm[1] === last + 1 && +mm[1] <= 37) acc.push({ n: +mm[1], t: mm[2] });
      else if (acc.length && line.trim()) acc[acc.length - 1].t += '\n' + line.trim();
      return acc;
    }, []).forEach(({ n: k, t }) => { st.std[k] = { ...(st.std[k] || {}), [bulkKey]: t.trim() }; n++; });
    S.saveSettings();
    $('#bulk-res').textContent = n ? `${n} standarder oppdatert` : 'Fant ingen nummererte standarder';
    if (n) setTimeout(renderSettings, 900);
  };
  $$('.std-ed').forEach((d) => {
    const k = +d.dataset.n;
    $('.se-save', d).onclick = () => {
      st.std[k] = { kort: $('.se-kort', d).value.trim(), text: $('.se-text', d).value.trim(), en: $('.se-en', d).value.trim() };
      st.specific[k] = $('.se-q', d).value.split('\n').map((x) => x.trim()).filter(Boolean);
      S.saveSettings(); toast(`Standard ${k} lagret`);
    };
    $('.se-reset', d).onclick = () => { if (!confirm('Tilbakestille tekst og spørsmål for denne standarden?')) return; delete st.std[k]; delete st.specific[k]; S.saveSettings(); renderSettings(); };
  });
}
