// Fritt møte og Teams-møte: møter som bygges av byggeklosser (program, saksliste, orienteringer, kulturbygging,
// deltakere, avtaler, opplæring, notat og bilder), med maler som kan lagres og oppdateres.
// Teams-møtet har bilder øverst (lim inn med Cmd/Ctrl+V eller dra inn) og transkripsjon fra Teams (.vtt/.docx/.txt) som dras inn.
// Bilder og transkripsjon kan også brukes i frie møter.
import * as S from './meetstore.js';
import * as api from './api.js';
import * as P from './meetprint.js';
import * as tasks from './tasks.js';
import { shrink, kb } from './imgsmall.js';
import { createDoc, newElement, elementHtml } from './blockdoc.js';
import { createEditor, htmlToPlain } from './richtext.js';
import { $, $$, esc, uid, toast, MND } from './ui.js';
import { projectSelect, bindProjectSelect } from './projpick.js';
import { meetInviteHtml, bindMeetInvite } from './invite.js';

export const FREE = ['fri', 'teams'];
export const isFree = (mm) => !!mm && FREE.includes(mm.type);

const IC = {
  program: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 6h2M5 12h2M5 18h2M10 6h9M10 12h9M10 18h9"/></svg>',
  saker: '<svg class="ico" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  orient: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 10v4h3l5 4V6L7 10z"/><path d="M16 9a4 4 0 0 1 0 6"/></svg>',
  kultur: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  deltakere: '<svg class="ico" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.4 0 4 1.5 4.6 4"/></svg>',
  avtaler: '<svg class="ico" viewBox="0 0 24 24"><path d="M8 11l3 3 5-6"/><rect x="3" y="3" width="18" height="18" rx="3"/></svg>',
  opplaering: '<svg class="ico" viewBox="0 0 24 24"><path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/></svg>',
  notat: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/></svg>',
  bilder: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
  up: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  trash: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  x: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  cam: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  link: '<svg class="ico" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  text: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  print: '<svg class="ico" viewBox="0 0 24 24"><path d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v7H7z"/></svg>',
  play: '<svg class="ico" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>',
  save: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7M8 21v-7h8v7"/></svg>',
  dots: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>',
  search: '<svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  folder: '<svg class="ico" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  chev: '<svg class="ico chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
};
export const BLOCKS = {
  program: { l: 'Program', h: 'Steg for steg – vises ett og ett når møtet holdes' },
  saker: { l: 'Saksliste', h: 'Saker med diskusjon og vedtak' },
  orient: { l: 'Orienteringer', h: 'Hvem orienterer om hva' },
  kultur: { l: 'Kulturbygging', h: 'Spørsmål eller tema' },
  deltakere: { l: 'Deltakere', h: 'Eksterne fra Kontakter', once: true },
  avtaler: { l: 'Oppgaver og oppfølging', h: 'Blir vanlige oppgaver (Oppgaver og dashbordet). Det som ikke er gjort, vises igjen neste gang fra samme mal', once: true },
  opplaering: { l: 'Opplæring', h: 'Gjennomgang med avkrysning per deltaker' },
  notat: { l: 'Notat', h: 'Fri tekst' },
  bilder: { l: 'Bilder', h: 'Skjermbilder og foto som miniatyrer', once: true },
};
const EP = ['program', 'saker', 'orient', 'kultur', 'opplaering'];   // blokker med en liste i .items

let H = null;     // hjelpere fra meetings.js (ctx, m, touch, goto, liveHeader …)
let view = '';
const m = () => H.m();
const meName = () => H.ctx.me.display_name || H.ctx.me.email;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const T = (mm) => (mm.type === 'teams' ? 'Teams-møte' : 'Fritt møte');
export const freeTitle = (mm) => mm.title || T(mm);

// ---------- maler ----------
const templates = () => S.settings().meetTemplates || [];
const saveTemplates = (list) => { S.settings().meetTemplates = list; S.saveSettings(); };
export const templateFolders = () => [...new Set(templates().map((t) => t.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'nb'));
/** Bare oppsettet: overskrifter, programsteg, saker osv. – aldri det som ble skrevet i møtet */
function strip(blocks) {
  return (blocks || []).map((b) => {
    const o = { kind: b.kind, title: b.title || '' };
    if (b.kind === 'program') o.items = (b.items || []).map((s) => ({ title: s.title || '', min: s.min || '', who: s.who || '', desc: s.desc || '' }));
    if (b.kind === 'saker') o.items = (b.items || []).filter((s) => !s.adhoc).map((s) => ({ title: s.title || '', desc: s.desc || '' }));
    if (b.kind === 'orient') o.items = (b.items || []).map((s) => ({ who: s.who || '', topic: s.topic || '' }));
    if (b.kind === 'kultur') o.items = (b.items || []).filter((s) => !s.adhoc).map((s) => ({ title: s.title || '' }));
    if (b.kind === 'opplaering') o.items = (b.items || []).map((s) => ({ title: s.title || '', desc: s.desc || '' }));
    if (b.kind === 'deltakere') o.contacts = [...(b.contacts || [])];
    return o;
  });
}
function unstrip(blocks) {
  return (blocks || []).map((b) => ({ ...JSON.parse(JSON.stringify(b)), id: uid(), items: (b.items || []).map((x) => ({ ...x, id: uid() })) }));
}
/** Nytt fritt møte eller Teams-møte (fra mal eller blankt) */
export function create(kind, tplId) {
  const tpl = tplId && templates().find((t) => t.id === tplId);
  const d = new Date();
  const time = tpl && tpl.time ? tpl.time : `${String(Math.min(20, d.getHours() + 1)).padStart(2, '0')}:00`;
  const blocks = tpl ? unstrip(tpl.blocks) : kind === 'teams' ? [{ id: uid(), kind: 'notat', title: 'Egne notater' }] : [{ id: uid(), kind: 'notat', title: 'Notat' }];
  // avtaler som ikke ble gjort sist med samme mal, tas med
  if (tpl) {
    const prev = S.listMeetings().filter((x) => x.templateId === tpl.id && x.status === 'done').pop();
    const pa = prev && (prev.blocks || []).find((b) => b.kind === 'avtaler');
    const open = pa ? (pa.items || []).filter((x) => (x.text || '').trim()).map((x) => ({ ...x, taskId: x.taskId || 't' + x.id })).filter((x) => { const t = S.getTask(x.taskId); return t ? !t.done : !x.done; }) : [];
    const ab = blocks.find((b) => b.kind === 'avtaler');
    if (ab && open.length) ab.items = open.map((x) => ({ ...x, id: uid(), carried: x.carried || prev.date }));
    const all = templates().map((t) => (t.id === tpl.id ? { ...t, used: S.now(), uses: (t.uses || 0) + 1 } : t));
    saveTemplates(all);
  }
  const mm = S.newMeeting(kind, S.ymd(d), { title: tpl ? tpl.name : '', time, duration: (tpl && tpl.duration) || 60, blocks, images: [], templateId: tpl ? tpl.id : null, teamsUrl: '' });
  S.saveMeeting(mm);
  return mm;
}

// ---------- inngang fra meetings.js ----------
export function render(helpers, v) {
  H = helpers; view = v;
  const mm = m();
  mm.blocks = mm.blocks || []; mm.images = mm.images || [];
  installDropAndPaste();
  if (v === 'plan') return renderPlan();
  if (v === 'live' || v === 'rediger') return renderLive(v === 'rediger');
  return renderReferat();
}

// ---------- felles: topp, maler ----------
function tplBar() {
  const mm = m();
  const tpl = mm.templateId && templates().find((t) => t.id === mm.templateId);
  return `<div class="fm-tpl">${tpl ? `<span class="muted">Fra malen <b>${esc(tpl.name)}</b></span><button type="button" class="btn" data-tpl="update">${IC.save} Oppdater malen</button>` : ''}
    <button type="button" class="btn" data-tpl="new">${IC.save} ${tpl ? 'Lagre som ny mal' : 'Lagre som mal'}</button></div>`;
}
function bindTpl(root) {
  $$('[data-tpl]', root).forEach((b) => b.onclick = () => (b.dataset.tpl === 'update' ? updateTemplate() : saveAsTemplate()));
}
function saveAsTemplate() {
  const mm = m();
  const folders = templateFolders();
  const ov = H.modal(`<h2>Lagre som mal</h2><p class="muted">Malen tar vare på oppsettet: delene, programsteg, saker og overskrifter. Det som skrives i møtet blir ikke med.</p>
    <div class="fm-form"><label>Navn på malen<input type="text" id="tp-name" value="${esc(mm.title || '')}" placeholder="F.eks. Samarbeidspartnermøte"></label>
    <label>Mappe (valgfritt)<input type="text" id="tp-folder" list="tp-folders" placeholder="F.eks. Eksternt, Workshop, Opplæring"><datalist id="tp-folders">${folders.map((f) => `<option value="${esc(f)}">`).join('')}</datalist></label></div>
    <div class="row" style="margin-top:14px"><span class="spacer"></span><button type="button" class="btn" id="tp-no">Avbryt</button><button type="button" class="btn primary or" id="tp-ok">Lagre malen</button></div>`);
  $('#tp-name', ov).focus();
  $('#tp-no', ov).onclick = H.closeModal;
  $('#tp-ok', ov).onclick = () => {
    const name = $('#tp-name', ov).value.trim();
    if (!name) { toast('Gi malen et navn'); return; }
    if (templates().some((t) => t.name.toLowerCase() === name.toLowerCase() && t.kind === mm.type)) { toast(`Det finnes allerede en mal som heter «${name}». Bruk «Oppdater malen» eller velg et annet navn.`); return; }
    const t = { id: uid(), name, folder: $('#tp-folder', ov).value.trim(), kind: mm.type, time: mm.time, duration: mm.duration, blocks: strip(mm.blocks), updated: S.now(), used: S.now(), uses: 1, by: meName() };
    saveTemplates([...templates(), t]);
    mm.templateId = t.id; S.saveMeeting(mm);
    H.closeModal(); toast(`Malen «${name}» er lagret – den finnes under «${T(mm)}» når du lager et nytt møte`);
    rerender();
  };
}
function updateTemplate() {
  const mm = m();
  const tpl = templates().find((t) => t.id === mm.templateId); if (!tpl) return;
  if (!confirm(`Oppdatere malen «${tpl.name}» med oppsettet fra dette møtet?\n\nMalen får de samme delene, programstegene og sakene som nå. Det som er skrevet i møtet blir ikke med.`)) return;
  saveTemplates(templates().map((t) => (t.id === tpl.id ? { ...t, blocks: strip(mm.blocks), time: mm.time, duration: mm.duration, updated: S.now() } : t)));
  toast(`Malen «${tpl.name}» er oppdatert`);
}
function rerender() { const y = window.scrollY; render(H, view); window.scrollTo(0, y); }

// ---------- velger: nytt fritt møte / Teams-møte ----------
let pickQ = '';
export function picker(c, kind, modalFn, closeFn, goto) {
  const draw = () => {
    const all = templates().filter((t) => (t.kind || 'fri') === kind);
    const q = pickQ.trim().toLowerCase();
    const hits = q ? all.filter((t) => [t.name, t.folder].join(' ').toLowerCase().includes(q)) : all;
    const recent = [...all].sort((a, b) => (b.used || '').localeCompare(a.used || '')).slice(0, 3);
    const groups = {};
    hits.forEach((t) => { const f = t.folder || 'Uten mappe'; (groups[f] = groups[f] || []).push(t); });
    const row = (t) => `<div class="fp-row"><button type="button" class="fp-pick" data-tid="${t.id}"><b>${esc(t.name)}</b><small class="muted">${(t.blocks || []).map((b) => BLOCKS[b.kind] ? BLOCKS[b.kind].l : '').filter(Boolean).join(' · ')}</small></button><button type="button" class="icon fp-dots" data-tm="${t.id}" title="Gi nytt navn, flytt eller slett">${IC.dots}</button></div>`;
    $('.fp-body', ov).innerHTML = `
      <button type="button" class="fp-blank" data-tid=""><b>${kind === 'teams' ? 'Nytt Teams-møte' : 'Blankt møte'}</b><small class="muted">${kind === 'teams' ? 'Egne notater, skjermbilder (lim inn) og transkripsjon fra Teams' : 'Start tomt og legg til delene du trenger'}</small></button>
      ${all.length ? `<label class="arch-search fp-q">${IC.search}<input type="search" id="fp-q" placeholder="Søk i maler" value="${esc(pickQ)}" autocomplete="off"></label>` : '<p class="muted fp-none">Ingen maler ennå. Lag et møte, og trykk «Lagre som mal» – da dukker den opp her neste gang.</p>'}
      ${!q && recent.length ? `<div class="fp-h">Sist brukt</div>${recent.map(row).join('')}` : ''}
      ${Object.entries(groups).sort(([a], [b]) => (a === 'Uten mappe') - (b === 'Uten mappe') || a.localeCompare(b, 'nb')).map(([f, l]) => `<details class="fp-folder" ${q ? 'open' : ''}><summary>${IC.folder}<b>${esc(f)}</b><span class="muted">${l.length}</span>${IC.chev}</summary>${l.map(row).join('')}</details>`).join('')}
      ${q && !hits.length ? '<p class="muted">Ingen maler passer søket.</p>' : ''}`;
    const qi = $('#fp-q', ov);
    if (qi) qi.oninput = () => { pickQ = qi.value; const pos = qi.selectionStart; draw(); const n = $('#fp-q', ov); n.focus(); n.setSelectionRange(pos, pos); };
    $$('[data-tid]', ov).forEach((b) => b.onclick = () => { closeFn(); const mm = create(kind, b.dataset.tid || null); pickQ = ''; goto(mm.id, 'plan'); });
    $$('[data-tm]', ov).forEach((b) => b.onclick = (e) => { e.stopPropagation(); tplMenu(b, b.dataset.tm, draw); });
  };
  const ov = modalFn(`<h2>${kind === 'teams' ? 'Nytt Teams-møte' : 'Nytt fritt møte'}</h2><div class="fp-body"></div>`, 'fp-modal');
  draw();
  const qi = $('#fp-q', ov); if (qi) qi.focus();
}
function tplMenu(anchor, id, redraw) {
  $$('.fp-menu').forEach((x) => x.remove());
  const t = templates().find((x) => x.id === id); if (!t) return;
  const pop = document.createElement('div');
  pop.className = 'mt-pop mt more-pop fp-menu';
  pop.innerHTML = `<div class="pop-h">${esc(t.name)}</div><button type="button" class="pop-i" data-k="ren"><span>Gi nytt navn</span></button><button type="button" class="pop-i" data-k="mv"><span>Flytt til mappe</span></button><button type="button" class="pop-i danger" data-k="del"><span>Slett malen</span></button>`;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = (r.bottom + window.scrollY + 4) + 'px'; pop.style.left = Math.max(8, r.right - 220) + 'px'; pop.style.zIndex = 90;
  const set = (patch) => { saveTemplates(templates().map((x) => (x.id === id ? { ...x, ...patch } : x))); pop.remove(); redraw(); };
  $('[data-k="ren"]', pop).onclick = () => { const n = (prompt('Nytt navn på malen:', t.name) || '').trim(); if (n) set({ name: n }); else pop.remove(); };
  $('[data-k="mv"]', pop).onclick = () => { const f = prompt(`Mappe (${templateFolders().join(', ') || 'skriv et navn'}). Tomt = uten mappe:`, t.folder || ''); if (f !== null) set({ folder: f.trim() }); else pop.remove(); };
  $('[data-k="del"]', pop).onclick = () => { if (confirm(`Slette malen «${t.name}»? Møter som er laget fra den blir ikke rørt.`)) { saveTemplates(templates().filter((x) => x.id !== id)); pop.remove(); redraw(); } else pop.remove(); };
  setTimeout(() => document.addEventListener('click', function off(e) { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('click', off); } }), 0);
}

// ---------- planlegging ----------
function blockHead(b, i, n, live) {
  const B = BLOCKS[b.kind];
  return `<div class="fb-head">${live ? '' : '<span class="fb-grip" title="Dra for å flytte" draggable="true">⋮⋮</span>'}<span class="fbk-ic">${IC[b.kind]}</span>
    <input type="text" class="fb-title" value="${esc(b.title || '')}" placeholder="${esc(B.l)}">
    ${live ? '' : `<button type="button" class="icon" data-bmv="-1" title="Flytt opp" ${i ? '' : 'disabled'}>${IC.up}</button><button type="button" class="icon" data-bmv="1" title="Flytt ned" ${i < n - 1 ? '' : 'disabled'}>${IC.down}</button>`}
    <button type="button" class="icon" data-brm title="Fjern delen">${IC.trash}</button></div>`;
}
function planBody(b) {
  const it = b.items || [];
  if (b.kind === 'program') {
    const sum = it.reduce((a, s) => a + (+s.min || 0), 0);
    return `<div class="fb-prog">${it.map((s, i) => `<div class="fb-step" data-i="${i}"><span class="fb-n">${i + 1}</span>
        <input type="text" class="fs-t" value="${esc(s.title || '')}" placeholder="Hva skjer i dette steget?">
        <label class="fs-min"><input type="number" min="0" step="5" class="fs-m" value="${esc(s.min || '')}" placeholder="min"><span>min</span></label>
        <input type="text" class="fs-w" value="${esc(s.who || '')}" placeholder="Hvem leder">
        <button type="button" class="icon" data-imv="-1" ${i ? '' : 'disabled'} title="Flytt opp">${IC.up}</button><button type="button" class="icon" data-irm title="Fjern steget">${IC.x}</button>
        <div class="fs-desc"></div></div>`).join('')}</div>
      <div class="row"><button type="button" class="add-row" data-iadd>+ Nytt steg</button><span class="spacer"></span>${sum ? `<span class="muted ${sum > (+m().duration || 0) ? 'late-txt' : ''}">Sum ${sum} min${m().duration ? ` av ${m().duration}` : ''}</span>` : ''}</div>`;
  }
  if (b.kind === 'saker' || b.kind === 'kultur' || b.kind === 'opplaering') {
    const ph = { saker: 'Tittel på saken', kultur: 'Spørsmål eller tema', opplaering: 'Hva skal gjennomgås?' }[b.kind];
    return `<div class="fb-items">${it.filter((s) => !s.adhoc).map((s, i) => `<div class="fb-it" data-i="${it.indexOf(s)}"><span class="fb-n">${i + 1}</span><input type="text" class="fi-t" value="${esc(s.title || '')}" placeholder="${ph}">
        <button type="button" class="icon" data-irm title="Fjern">${IC.x}</button>${b.kind === 'kultur' ? '' : '<div class="fi-desc"></div>'}</div>`).join('')}</div>
      <button type="button" class="add-row" data-iadd>+ ${{ saker: 'Ny sak', kultur: 'Nytt punkt', opplaering: 'Nytt punkt' }[b.kind]}</button>`;
  }
  if (b.kind === 'orient') {
    return `<div class="fb-items">${it.map((s, i) => `<div class="fb-it or" data-i="${i}"><input type="text" class="fo-w" value="${esc(s.who || '')}" placeholder="Hvem orienterer"><input type="text" class="fo-t" value="${esc(s.topic || '')}" placeholder="Om hva (valgfritt)"><button type="button" class="icon" data-irm title="Fjern">${IC.x}</button></div>`).join('')}</div>
      <button type="button" class="add-row" data-iadd>+ Legg til orientør</button>`;
  }
  if (b.kind === 'deltakere') return deltakereHtml(b);
  if (b.kind === 'avtaler') return avtalerHtml(b);
  if (b.kind === 'notat') return '<div class="fb-doc"></div>';
  if (b.kind === 'bilder') return stripHtml('fb');
  return '';
}
function deltakereHtml(b) {
  const linked = (b.contacts || []).map(S.getContact).filter(Boolean);
  const free = S.listContacts().filter((c) => !(b.contacts || []).includes(c.id));
  return `<div class="fb-cts">${linked.map((c) => `<span class="fb-ct"><b>${esc(c.name)}</b>${c.org ? `<small>${esc(c.org)}</small>` : ''}${c.phone ? `<a href="tel:${esc(c.phone.replace(/\s+/g, ''))}">${esc(c.phone)}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}<button type="button" class="icon" data-cun="${c.id}" title="Fjern">${IC.x}</button></span>`).join('') || '<span class="muted">Ingen eksterne lagt til.</span>'}</div>
    <div class="row"><select class="fb-addc"><option value="">+ Legg til fra Kontakter</option>${free.map((c) => `<option value="${c.id}">${esc(c.name)}${c.org ? ' – ' + esc(c.org) : ''}</option>`).join('')}</select><a class="muted" href="#/kontakter" target="_blank" rel="noopener">Ny kontakt ›</a></div>`;
}
function avtalerHtml(b) {
  pullAvt(b);
  const it = b.items || [];
  return `<div class="fb-avt">${it.map((a, i) => `<div class="fa-row ${a.done ? 'done' : ''}" data-i="${i}"><input type="checkbox" class="fa-d" ${a.done ? 'checked' : ''} title="Gjort">
      <input type="text" class="fa-t" value="${esc(a.text || '')}" placeholder="Hva skal gjøres?"><input type="text" class="fa-w" value="${esc(a.who || '')}" placeholder="Hvem"><input type="date" class="fa-due" value="${esc(a.due || '')}" title="Frist">
      ${a.carried ? `<span class="fa-c" title="Oppgave fra møtet ${esc(P.fmtShortDate(a.carried))} som ikke er gjort">fra forrige</span>` : ''}<button type="button" class="icon" data-irm title="Fjern">${IC.x}</button></div>`).join('') || '<p class="muted">Ingen oppgaver ennå. Det du skriver her, havner også under Oppgaver.</p>'}</div>
    <button type="button" class="add-row" data-iadd>+ Ny oppgave</button>`;
}
/** Hver linje i «Oppgaver og oppfølging» er en vanlig oppgave (samme id begge veier) */
function pullAvt(b) {
  (b.items || []).forEach((a) => {
    const t = a.taskId && S.getTask(a.taskId);
    if (t) { a.text = t.title || a.text; a.who = (t.who || [])[0] || ''; a.due = t.due || ''; a.done = !!t.done; }
    else if ((a.text || '').trim() && !a.taskId) syncAvt(a, b);
  });
}
function syncAvt(a, b) {
  const mm = m();
  a.taskId = a.taskId || 't' + a.id;
  const prev = S.getTask(a.taskId);
  if (!(a.text || '').trim()) { if (prev && !a.carried) S.deleteTask(a.taskId); return; }
  S.saveTask({ ...(prev || {}), id: a.taskId, title: a.text.trim(), who: a.who ? [a.who.trim()] : [], due: a.due || '', done: !!a.done,
    ...(a.done && !(prev && prev.done) ? { doneAt: S.now() } : {}), ...(prev && prev.source ? {} : { source: { meetingId: mm.id, type: mm.type, date: mm.date, label: freeTitle(mm) } }),
    ...(mm.projectId && !(prev && prev.project) ? { project: { id: mm.projectId } } : {}) });
}
function bindBlockCommon(sec, b, re) {
  const mm = m();
  $('.fb-title', sec).oninput = (e) => { b.title = e.target.value; H.touch(); };
  $$('[data-bmv]', sec).forEach((x) => x.onclick = () => { const i = mm.blocks.indexOf(b), j = i + +x.dataset.bmv; if (j < 0 || j >= mm.blocks.length) return; [mm.blocks[i], mm.blocks[j]] = [mm.blocks[j], mm.blocks[i]]; re(); });
  $('[data-brm]', sec).onclick = () => {
    const has = (b.items || []).some((x) => (x.title || x.text || x.who || '').trim()) || (b.doc || []).some((e) => htmlToPlain(e.html || '').trim()) || (b.contacts || []).length;
    if (has && !confirm(`Fjerne «${b.title || BLOCKS[b.kind].l}» med innholdet?`)) return;
    mm.blocks.splice(mm.blocks.indexOf(b), 1); re();
  };
  // felles for lister
  const add = $('[data-iadd]', sec);
  if (add) add.onclick = () => {
    b.items = b.items || [];
    b.items.push(b.kind === 'orient' ? { id: uid(), who: '', topic: '' } : b.kind === 'avtaler' ? { id: uid(), text: '', who: '', due: '', done: false } : { id: uid(), title: '', ...(b.kind === 'program' ? { min: '', who: '' } : {}), ...(view !== 'plan' && b.kind !== 'program' && b.kind !== 'opplaering' ? { adhoc: true } : {}) });
    re();
    const inputs = $$(`[data-b="${b.id}"] .fs-t, [data-b="${b.id}"] .fi-t, [data-b="${b.id}"] .fo-w, [data-b="${b.id}"] .fa-t, [data-b="${b.id}"] .li-title`); if (inputs.length) inputs.pop().focus();
  };
  $$('[data-irm]', sec).forEach((x) => x.onclick = () => { const i = +x.closest('[data-i]').dataset.i; const it = b.items[i];
    if (b.kind === 'avtaler' && it.taskId && S.getTask(it.taskId)) {
      if (it.carried) { b.items.splice(i, 1); re(); toast('Fjernet fra møtet – oppgaven finnes fortsatt under Oppgaver'); return; }
      if (!confirm('Slette oppgaven? Den forsvinner også fra Oppgaver.')) return; S.deleteTask(it.taskId); b.items.splice(i, 1); re(); return;
    }
    if ((it.title || it.text || '').trim() && !confirm('Fjerne punktet?')) return; b.items.splice(i, 1); if (b.kind === 'program' && b.cur >= b.items.length) b.cur = Math.max(0, b.items.length - 1); re(); });
  $$('[data-imv]', sec).forEach((x) => x.onclick = () => { const i = +x.closest('[data-i]').dataset.i, j = i + +x.dataset.imv; if (j < 0) return; [b.items[i], b.items[j]] = [b.items[j], b.items[i]]; re(); });
  // deltakere
  const ac = $('.fb-addc', sec);
  if (ac) ac.onchange = () => { if (ac.value) { b.contacts = [...(b.contacts || []), ac.value]; re(); } };
  $$('[data-cun]', sec).forEach((x) => x.onclick = () => { b.contacts = b.contacts.filter((y) => y !== x.dataset.cun); re(); });
  // avtaler
  $$('.fa-row', sec).forEach((r) => {
    const a = b.items[+r.dataset.i];
    $('.fa-t', r).oninput = (e) => { a.text = e.target.value; syncAvt(a, b); H.touch(); };
    $('.fa-w', r).oninput = (e) => { a.who = e.target.value; syncAvt(a, b); H.touch(); };
    $('.fa-due', r).onchange = (e) => { a.due = e.target.value; syncAvt(a, b); H.touch(); };
    $('.fa-d', r).onchange = (e) => { a.done = e.target.checked; r.classList.toggle('done', a.done); syncAvt(a, b); H.touch(); };
  });
}
function renderPlan() {
  const mm = m();
  planOpen = mm.id;
  const root = H.ctx.root;
  root.innerHTML = `<div class="mt mt-plan fm-page fm-${mm.type}">
    <a class="back" href="#/moter">‹ Møter</a>
    <section class="mt-card mt-top fm-top">
      <div class="row"><div class="eyebrow">Planlegging · ${esc(T(mm))}</div>${mm.type === 'teams' ? helpQ() : ''}<span class="spacer"></span><span class="mchip plan">Planlegges</span><span class="mt-saved muted">Lagres automatisk</span></div>
      <input type="text" id="fm-title" class="fm-title-in" maxlength="140" value="${esc(mm.title || '')}" placeholder="${mm.type === 'teams' ? 'Hva handler Teams-møtet om?' : 'Navn på møtet, f.eks. «Workshop: årshjul»'}">
      <div class="mt-fields">
        <label>Dato<input type="date" id="p-date" value="${esc(mm.date)}"></label>
        <label>Starttid<input type="time" id="p-time" value="${esc(mm.time)}"></label>
        <label>Varighet (min)<input type="number" id="p-dur" min="5" step="5" value="${esc(mm.duration)}"></label>
        <label class="fm-proj">Tilhører prosjekt${projectSelect(mm.projectId)}</label>
        <label class="fm-adept">Avdeling<select id="fm-adept"><option value="">Hele huset</option>${tasks.getDeps().map((d) => `<option value="${d.id}" ${mm.assignDept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>
        ${mm.type === 'teams' ? `<div class="fm-wide fm-urlw"><label>Lenke til Teams-møtet (valgfritt)<input type="url" id="fm-url" value="${esc(mm.teamsUrl || '')}" placeholder="https://teams.microsoft.com/…"></label>
          <button type="button" class="linkbtn fm-notteams" id="fm-notteams">Er ikke et Teams-møte likevel</button></div>` : ''}
      </div>
      ${meetInviteHtml(mm)}
      ${tplBar()}
    </section>
    ${mm.type === 'teams' && (mm.images || []).length ? `<section class="mt-card fm-imgs">${stripHtml('top')}</section>` : ''}
    ${mm.blocks.map((b, i) => `<section class="mt-card fb-block fb-${b.kind}" data-b="${b.id}">${blockHead(b, i, mm.blocks.length)}${planBody(b)}</section>`).join('')}
    <section class="fb-palette"><div class="fb-pal-h">Legg til i møtet</div>
      <div class="fb-pal">${Object.entries(BLOCKS).filter(([k, B]) => !(B.once && mm.blocks.some((b) => b.kind === k))).map(([k, B]) => `<button type="button" class="fb-pal-b" data-add="${k}" draggable="true" title="${esc(B.h)} – trykk, eller dra dit du vil ha den">${IC[k]}<span><b>${B.l}</b><small>${esc(B.h)}</small></span></button>`).join('')}</div></section>
    <div class="mt-bottom plan-bottom">
      <button type="button" class="btn big2" id="fm-print">${IC.print}<span class="lbl"> Skriv ut program</span></button>
      <span class="spacer"></span>
      <button type="button" class="btn primary or big" id="p-start">${IC.play} ${mm.status === 'live' ? 'Fortsett' : 'Start'}</button>
    </div>
  </div>`;
  const re = () => { S.saveMeeting(mm); rerender(); };
  $('#fm-title').oninput = (e) => { mm.title = e.target.value; mm.planBegun = true; H.touch(); };
  $('#p-date').onchange = (e) => { if (e.target.value) { mm.date = e.target.value; H.touch(); } };
  $('#p-time').onchange = (e) => { mm.time = e.target.value || mm.time; H.touch(); };
  $('#p-dur').oninput = (e) => { mm.duration = +e.target.value || 60; H.touch(); };
  bindHelp(root);
  bindProjectSelect($('.fm-proj select'), mm.projectId, (id) => { mm.projectId = id || null; H.touch(); });
  const adep = $('#fm-adept', root); if (adep) adep.onchange = () => { mm.assignDept = adep.value || null; H.touch(); };
  const u = $('#fm-url'); if (u) u.oninput = (e) => { mm.teamsUrl = e.target.value.trim(); H.touch(); };
  const nt = $('#fm-notteams'); if (nt) nt.onclick = () => {
    if (mm.teamsUrl && !confirm('Gjøre om til et vanlig fritt møte? Lenken til Teams fjernes.')) return;
    mm.type = 'fri'; mm.teamsUrl = '';
    (mm.blocks || []).forEach((b) => { if (b.kind === 'notat' && b.title === 'Egne notater') b.title = 'Notat'; });
    H.touch(); toast('Gjort om til et fritt møte'); renderPlan();
  };
  bindMeetInvite(root, mm, H.touch); // KALENDER: sted og inviterte (Outlook)
  bindTpl(root);
  $$('[data-add]').forEach((x) => x.onclick = () => {
    const k = x.dataset.add;
    const b = { id: uid(), kind: k, title: '' };
    if (EP.includes(k) || k === 'avtaler') b.items = k === 'avtaler' ? [] : [EP.includes(k) ? (k === 'orient' ? { id: uid(), who: '', topic: '' } : { id: uid(), title: '', ...(k === 'program' ? { min: '', who: '' } : {}) }) : null].filter(Boolean);
    if (k === 'deltakere') b.contacts = [];
    mm.blocks.push(b); mm.planBegun = true; re();
    const sec = $(`[data-b="${b.id}"]`); if (sec) { sec.scrollIntoView({ block: 'center', behavior: 'smooth' }); const f = $('.fs-t, .fi-t, .fo-w, .fa-t', sec) || $('.fb-title', sec); f.focus(); }
  });
  mm.blocks.forEach((b) => {
    const sec = $(`[data-b="${b.id}"]`);
    bindBlockCommon(sec, b, re);
    if (b.kind === 'program') $$('.fb-step', sec).forEach((r) => {
      const s = b.items[+r.dataset.i];
      $('.fs-t', r).oninput = (e) => { s.title = e.target.value; H.touch(); };
      $('.fs-m', r).oninput = (e) => { s.min = e.target.value; H.touch(); };
      $('.fs-w', r).oninput = (e) => { s.who = e.target.value; H.touch(); };
      createEditor($('.fs-desc', r), s.desc || '', 'Beskrivelse (valgfritt) – vises når steget holdes', (h) => { s.desc = h; H.touch(); }, { bar: false });
    });
    if (b.kind === 'saker' || b.kind === 'kultur' || b.kind === 'opplaering') $$('.fb-it', sec).forEach((r) => {
      const s = b.items[+r.dataset.i];
      $('.fi-t', r).oninput = (e) => { s.title = e.target.value; H.touch(); };
      const d = $('.fi-desc', r); if (d) createEditor(d, s.desc || '', b.kind === 'saker' ? 'Beskrivelse – hva skal møtet ta stilling til?' : 'Hva skal vises eller forklares?', (h) => { s.desc = h; H.touch(); }, { bar: false });
    });
    if (b.kind === 'orient') $$('.fb-it', sec).forEach((r) => {
      const s = b.items[+r.dataset.i];
      $('.fo-w', r).oninput = (e) => { s.who = e.target.value; H.touch(); };
      $('.fo-t', r).oninput = (e) => { s.topic = e.target.value; H.touch(); };
    });
    if (b.kind === 'notat') { b.doc = b.doc || [newElement('tekst')]; createDoc($('.fb-doc', sec), b.doc, H.docOpts(() => b.title || 'Notat')); }
  });
  drawStrips();
  bindDrag(mm, re);
  $('#fm-print').onclick = () => { S.saveMeeting(mm); printProgram(mm); };
  $('#p-start').onclick = () => { S.saveMeeting(mm); H.startMeeting(mm); };
}
/** Liten (?) med forklaringen på skjermbilder og transkripsjon */
const helpQ = () => `<span class="gd-wrap fm-help"><button type="button" class="gd-q" title="Slik virker Teams-møtet" aria-label="Slik virker Teams-møtet">?</button><div class="gd-pop fm-help-pop" hidden>${teamsHelpHtml().replace('<section class="mt-card fm-teams-help">', '').replace('</section>', '')}</div></span>`;
function bindHelp(root) {
  $$('.fm-help .gd-q', root).forEach((q) => q.onclick = (e) => {
    e.stopPropagation(); const pop = q.nextElementSibling; pop.hidden = !pop.hidden;
    if (!pop.hidden) document.addEventListener('click', function off(ev) { if (!pop.contains(ev.target)) { pop.hidden = true; document.removeEventListener('click', off); } });
  });
}
const teamsHelpHtml = () => `<section class="mt-card fm-teams-help">
    <div class="fm-th"><span>${IC.cam}</span><div><b>Skjermbilder</b><small>Ta skjermbilde til utklippstavlen (Mac: <kbd>Cmd</kbd>+<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>4</kbd> · Windows: <kbd>Win</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>), og lim inn hvor som helst i møtet med <kbd>Cmd</kbd>/<kbd>Ctrl</kbd>+<kbd>V</kbd>. Bildet gjøres lite og blir en miniatyr øverst – aldri inne i teksten.</small></div></div>
    <div class="fm-th"><span>${IC.link}</span><div><b>Ta bilde av Teams (valgfritt)</b><small>Trykk «Ta bilde av Teams» og velg Teams-vinduet første gang. Etter det tar knappen et skjermbilde av Teams med ett klikk, uten at du trenger å bytte vindu. Virker i Chrome og Edge.</small></div></div>
    <div class="fm-th"><span>${IC.text}</span><div><b>Transkripsjon</b><small>Etter møtet: last ned transkripsjonen fra Teams (Oppsummering › Transkripsjon › Last ned) og dra filen inn hit. Egne notater blir ikke rørt.</small></div></div>
  </section>`;

// ---------- dra og slipp: nye deler fra paletten og flytting av deler ----------
function newBlock(k) {
  const b = { id: uid(), kind: k, title: '' };
  if (k === 'avtaler') b.items = [];
  else if (k === 'orient') b.items = [{ id: uid(), who: '', topic: '' }];
  else if (EP.includes(k)) b.items = [{ id: uid(), title: '', ...(k === 'program' ? { min: '', who: '' } : {}) }];
  if (k === 'deltakere') b.contacts = [];
  return b;
}
function bindDrag(mm, re) {
  const page = $('.fm-page'); if (!page) return;
  let drag = null; let line = null;
  const secs = () => $$('.fb-block', page);
  const indexAt = (y) => { const l = secs(); for (let i = 0; i < l.length; i++) { const r = l[i].getBoundingClientRect(); if (y < r.top + r.height / 2) return i; } return l.length; };
  const showLine = (i) => {
    const l = secs(); line = line || Object.assign(document.createElement('div'), { className: 'fb-drop-line' });
    if (!l.length) { $('.fb-palette', page).before(line); return; }
    if (i < l.length) l[i].before(line); else l[l.length - 1].after(line);
  };
  const clear = () => { if (line) line.remove(); line = null; secs().forEach((x) => x.classList.remove('dragging')); drag = null; };
  $$('[data-add]', page).forEach((b) => b.addEventListener('dragstart', (e) => { drag = { kind: b.dataset.add }; e.dataTransfer.setData('text/plain', 'kontor-blokk'); e.dataTransfer.effectAllowed = 'copy'; }));
  $$('.fb-grip', page).forEach((g) => g.addEventListener('dragstart', (e) => {
    const sec = g.closest('.fb-block'); drag = { id: sec.dataset.b };
    e.dataTransfer.setData('text/plain', 'kontor-blokk'); e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setDragImage(sec, 30, 20); } catch (_) { /* */ }
    setTimeout(() => sec.classList.add('dragging'), 0);
  }));
  page.addEventListener('dragover', (e) => { if (!drag) return; e.preventDefault(); showLine(indexAt(e.clientY)); });
  page.addEventListener('drop', (e) => {
    if (!drag) return; e.preventDefault();
    let i = indexAt(e.clientY);
    if (drag.kind) {
      const B = BLOCKS[drag.kind];
      if (B.once && mm.blocks.some((b) => b.kind === drag.kind)) { toast(`«${B.l}» finnes allerede i møtet`); clear(); return; }
      const b = newBlock(drag.kind); mm.blocks.splice(i, 0, b); mm.planBegun = true;
      clear(); re(); const sec = $(`[data-b="${b.id}"]`); if (sec) { const f = $('.fs-t, .fi-t, .fo-w', sec) || $('.fb-title', sec); f.focus(); }
      return;
    }
    const from = mm.blocks.findIndex((b) => b.id === drag.id);
    if (from >= 0) { const [b] = mm.blocks.splice(from, 1); if (i > from) i--; mm.blocks.splice(i, 0, b); }
    clear(); re();
  });
  page.addEventListener('dragend', clear);
}

// ---------- tomt møte: spør om det skal beholdes når man går ut ----------
let planOpen = null;
export function isEmptyFree(mm) {
  if ((mm.title || '').trim() || (mm.images || []).length || mm.transcript || mm.projectId) return false;
  return !(mm.blocks || []).some((b) => (b.items || []).some((x) => (x.title || x.text || x.who || x.topic || '').trim() || htmlToPlain(x.desc || '').trim())
    || (b.doc || []).some((e) => htmlToPlain(e.html || '').trim() || (e.title || '').trim() || (e.items || []).some((y) => (y.text || '').trim()))
    || (b.contacts || []).length);
}
function checkLeftEmpty() {
  const id = planOpen; if (!id) return;
  if (location.hash.startsWith(`#/moter/m/${id}`)) return;
  planOpen = null;
  const mm = S.getMeeting(id);
  if (!mm || mm.status !== 'plan' || !isEmptyFree(mm)) return;
  setTimeout(() => {
    const ov = H.modal(`<h2>Tomt møte</h2><p>Jeg ser du ikke har lagt inn noen tittel eller beskrivelse i ${mm.type === 'teams' ? 'Teams-møtet' : 'det frie møtet'} ${esc(P.fmtShortDate(mm.date))}. Vil du fortsatt lagre møtet, eller skal det slettes?</p>
      <div class="row" style="margin-top:14px"><button type="button" class="btn" id="em-open">Gå tilbake til møtet</button><span class="spacer"></span><button type="button" class="btn" id="em-keep">Behold</button><button type="button" class="btn primary or" id="em-del">Slett møtet</button></div>`);
    $('#em-keep', ov).onclick = H.closeModal;
    $('#em-open', ov).onclick = () => { H.closeModal(); location.hash = `#/moter/m/${id}/plan`; };
    $('#em-del', ov).onclick = () => {
      S.dropMeeting(id); H.closeModal(); toast('Det tomme møtet er slettet');
      if (!location.hash || location.hash === '#/' || location.hash.startsWith('#/moter')) window.dispatchEvent(new HashChangeEvent('hashchange'));
    };
  }, 350);
}

// ---------- bilder: miniatyrer, lim inn, dra inn, «Ta bilde» fra Teams-vinduet ----------
const urls = new Map();   // path -> { u, t }
function stripHtml(where) {
  const ims = m().images || [];
  return `<div class="fm-strip" data-strip="${where}">${ims.map((im, i) => `<figure class="fm-th-img" data-path="${esc(im.path)}"><button type="button" class="fm-im" data-open="${i}" title="Åpne"><img alt=""></button>
      <figcaption>${im.at ? new Date(im.at).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }) : ''}</figcaption>
      <button type="button" class="icon fm-im-x" data-imx="${i}" title="Slett bildet">${IC.x}</button></figure>`).join('')}
    <div class="fm-drop-hint">${IC.cam}<span>${ims.length ? 'Lim inn flere med Cmd/Ctrl+V' : 'Lim inn skjermbilder med Cmd/Ctrl+V, eller dra bilder hit'}</span></div></div>`;
}
async function drawStrips() {
  const ims = m().images || [];
  $$('.fm-strip').forEach((st) => { st.outerHTML = stripHtml(st.dataset.strip); });
  $$('[data-open]').forEach((b) => b.onclick = () => lightbox(+b.dataset.open));
  $$('[data-imx]').forEach((b) => b.onclick = async () => {
    const im = ims[+b.dataset.imx]; if (!im || !confirm('Slette bildet?')) return;
    try { await api.deleteProjectImage(im.path); } catch (_) { /* */ }
    m().images = ims.filter((x) => x !== im); S.saveMeeting(m()); drawStrips();
  });
  const need = ims.map((x) => x.path).filter((p) => { const c = urls.get(p); return !c || Date.now() - c.t > 45 * 60000; });
  if (need.length) { try { const got = await api.projectImageUrls(need); Object.entries(got).forEach(([p, u]) => urls.set(p, { u, t: Date.now() })); } catch (e) { console.warn(e); } }
  $$('.fm-th-img').forEach((f) => { const c = urls.get(f.dataset.path); if (c) $('img', f).src = c.u; else f.classList.add('missing'); });
  $$('.tr-img[data-path]').forEach((f) => { const c = urls.get(f.dataset.path); if (c) $('img', f).src = c.u; });
}
function lightbox(i) {
  const ims = m().images || [];
  const ov = document.createElement('div');
  ov.className = 'pj-lightbox fm-lb';
  const show = () => { const c = urls.get((ims[i] || {}).path); ov.innerHTML = `<img src="${esc(c ? c.u : '')}" alt=""><div class="fm-lb-bar">${ims.length > 1 ? '<button type="button" data-lb="-1">‹</button>' : ''}<span>${i + 1} av ${ims.length}${ims[i].at ? ' · ' + new Date(ims[i].at).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }) : ''}</span>${ims.length > 1 ? '<button type="button" data-lb="1">›</button>' : ''}</div>`;
    $$('[data-lb]', ov).forEach((b) => b.onclick = (e) => { e.stopPropagation(); i = (i + +b.dataset.lb + ims.length) % ims.length; show(); }); };
  show();
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { i = (i + (e.key === 'ArrowRight' ? 1 : -1) + ims.length) % ims.length; show(); } };
  const close = () => { ov.remove(); document.removeEventListener('keydown', key); };
  ov.onclick = (e) => { if (!e.target.closest('.fm-lb-bar')) close(); };
  document.addEventListener('keydown', key);
  document.body.appendChild(ov);
}
let busy = 0;
async function addImages(files) {
  const mm = m(); if (!mm) return;
  const st = $$('.mt-saved');
  busy += files.length; st.forEach((x) => { x.textContent = `Laster opp ${busy} bilde${busy === 1 ? '' : 'r'} …`; });
  let n = 0, before = 0, after = 0;
  for (const f of files) {
    try {
      const sm = await shrink(f);
      const path = await api.uploadProjectImage(H.ctx.house.id, `moter/${mm.id}`, sm.blob, sm.type, sm.ext);
      mm.images = [...(mm.images || []), { path, w: sm.w, h: sm.h, size: sm.after, at: S.now(), name: (f.name || '').replace(/\.[^.]+$/, '') }];
      before += sm.before; after += sm.after; n++;
      S.saveMeeting(mm); drawStrips();
    } catch (e) {
      console.error(e);
      toast(/bucket|not found|row-level|policy/i.test(e.message || '') ? 'Bilder er ikke satt opp ennå – kjør 009_kontakter_og_prosjekter.sql i Supabase' : 'Kunne ikke laste opp bildet');
    } finally { busy--; }
  }
  st.forEach((x) => { x.textContent = 'Lagret'; });
  if (n) toast(`${n} bilde${n === 1 ? '' : 'r'} lagt til · ${kb(before)} → ${kb(after)}`);
}
// «Koble til Teams»: velg Teams-vinduet én gang, så tar «Ta bilde» et bilde av det med ett klikk
let capt = null;
async function connectWindow() {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'window' }, audio: false, selfBrowserSurface: 'exclude' });
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream; await v.play();
    capt = { stream, v };
    stream.getVideoTracks()[0].onended = () => { capt = null; paintCapBtn(); };
    paintCapBtn(); toast('Koblet til Teams – trykk «Ta bilde nå» hver gang du vil ta vare på noe');
  } catch (e) { if (e.name !== 'NotAllowedError') toast('Fikk ikke koblet til vinduet'); }
}
async function snap() {
  if (!capt) return connectWindow();
  const { v } = capt; const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const fl = $('.fm-flash'); if (fl) { fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go'); }
  addImages([new File([blob], 'teams.png', { type: 'image/png' })]);
}
function stopCap() { if (capt) { capt.stream.getTracks().forEach((t) => t.stop()); capt = null; paintCapBtn(); } }
function paintCapBtn() {
  const b = $('#fm-snap'); if (!b) return;
  b.innerHTML = capt ? `${IC.cam} Ta bilde nå` : `${IC.cam} Ta bilde av Teams`;
  b.classList.toggle('on', !!capt);
  const s = $('#fm-unsnap'); if (s) s.hidden = !capt;
}

// lim inn og dra inn – gjelder bare når et fritt møte / Teams-møte vises
let installed = false, dragDepth = 0;
const onPage = () => !!$('.fm-page') && H && m();
function installDropAndPaste() {
  if (installed) return; installed = true;
  document.addEventListener('paste', (e) => {
    if (!onPage()) return;
    const files = [...(e.clipboardData && e.clipboardData.files || [])].filter((f) => /^image\//.test(f.type));
    if (!files.length) return;
    e.preventDefault(); e.stopPropagation();
    addImages(files);
  }, true);
  const ov = () => $('.fm-dropzone') || (() => { const d = document.createElement('div'); d.className = 'fm-dropzone'; d.innerHTML = `<div><b>Slipp filen her</b><span>Bilder blir miniatyrer · transkripsjon (.vtt, .docx, .txt) legges i eget felt under notatene</span></div>`; document.body.appendChild(d); return d; })();
  document.addEventListener('dragenter', (e) => { if (!onPage() || !(e.dataTransfer && [...e.dataTransfer.types].includes('Files'))) return; dragDepth++; ov().classList.add('on'); });
  document.addEventListener('dragleave', () => { if (!onPage()) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) ov().classList.remove('on'); });
  document.addEventListener('dragover', (e) => { if (onPage() && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', async (e) => {
    if (!onPage()) return;
    const files = [...(e.dataTransfer && e.dataTransfer.files || [])];
    dragDepth = 0; ov().classList.remove('on');
    if (!files.length) return;
    e.preventDefault(); e.stopPropagation();
    const imgs = files.filter((f) => /^image\//.test(f.type));
    const trs = files.filter((f) => /\.(vtt|docx|txt)$/i.test(f.name));
    const other = files.filter((f) => !imgs.includes(f) && !trs.includes(f));
    if (imgs.length) addImages(imgs);
    for (const f of trs) await importTranscript(f);
    if (other.length) toast(`Kan bare ta imot bilder og transkripsjon (.vtt, .docx, .txt) – ${other.map((f) => f.name).join(', ')} ble ikke lagt til`);
  }, true);
  window.addEventListener('hashchange', () => { if (!/^#\/moter\/m\//.test(location.hash)) stopCap(); checkLeftEmpty(); });
}

// ---------- transkripsjon ----------
const tsec = (s) => { const p = s.trim().split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };
const fmtT = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60), se = s % 60; return (h ? h + ':' + String(mi).padStart(2, '0') : mi) + ':' + String(se).padStart(2, '0'); };
export function parseVtt(txt) {
  const out = [];
  txt.replace(/\r/g, '').split(/\n\n+/).forEach((blk) => {
    const lines = blk.split('\n');
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti < 0) return;
    const t = tsec(lines[ti].split('-->')[0]);
    let raw = lines.slice(ti + 1).join(' ').trim(); if (!raw) return;
    let who = '';
    const v = raw.match(/<v\s+([^>]+)>/); if (v) who = v[1].trim();
    raw = raw.replace(/<[^>]+>/g, '').trim();
    const sp = !who && raw.match(/^([^:]{2,40}):\s+(.*)$/); if (sp) { who = sp[1]; raw = sp[2]; }
    out.push({ t, who, text: raw });
  });
  return merge(out);
}
/** Teams-dokument (.docx) og ren tekst: «Navn   0:03» / tid / tekst, eller vtt-lignende linjer */
export function parseLines(paras) {
  const out = []; let cur = null, pendingT = null, pendingWho = '';
  const TIME = /^(\d{1,2}:\d{2}(?::\d{2})?)(?:\.\d+)?$/;
  for (let p of paras) {
    p = p.replace(/\s+/g, ' ').trim(); if (!p) continue;
    let mt;
    if ((mt = p.match(/^(\d{1,2}:\d{2}(?::\d{2})?)(?:\.\d+)?\s*-->/))) { pendingT = tsec(mt[1]); cur = null; continue; }
    if ((mt = p.match(/^(.{2,60}?)\s+(\d{1,2}:\d{2}(?::\d{2})?)(?:\.\d+)?$/)) && !/[.!?]$/.test(mt[1])) { pendingWho = mt[1].trim(); pendingT = tsec(mt[2]); cur = null; continue; }
    if ((mt = p.match(TIME))) { pendingT = tsec(mt[1]); cur = null; continue; }
    if (pendingT != null && !cur && p.length < 50 && !/[.!?,]$/.test(p) && !pendingWho) { pendingWho = p; continue; }
    if (!cur) { cur = { t: pendingT != null ? pendingT : (out.length ? out[out.length - 1].t : 0), who: pendingWho, text: p }; out.push(cur); pendingWho = ''; pendingT = null; } else cur.text += ' ' + p;
  }
  return merge(dropHeader(out));
}
/** Overskrift/dato før første innlegg med navn (f.eks. «Transkripsjon 10. desember …») tas bort */
function dropHeader(list) {
  const first = list.findIndex((x) => x.who);
  return first > 0 ? list.slice(first) : list;
}
function merge(list) {
  const out = [];
  list.forEach((x) => { const l = out[out.length - 1]; if (l && l.who === x.who && (l.text.length + x.text.length) < 700 && x.t - l.t < 90) l.text += ' ' + x.text; else out.push({ ...x }); });
  return out;
}
/** Minimal zip-leser for .docx (bare word/document.xml) */
async function docxParas(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const dv = new DataView(buf.buffer);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Ikke en gyldig .docx');
  let p = dv.getUint32(eocd + 16, true); const n = dv.getUint16(eocd + 10, true);
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    if (name === 'word/document.xml') {
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      let data = buf.subarray(start, start + csize);
      if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      const xml = new TextDecoder().decode(data);
      return xml.split(/<\/w:p>/).map((para) => {
        const t = [...para.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g)].map((x) => (x[1] != null ? x[1] : ' ')).join('');
        return t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
      });
    }
    p += 46 + nlen + elen + clen;
  }
  throw new Error('Fant ikke teksten i .docx-filen');
}
async function importTranscript(file) {
  const mm = m();
  try {
    let entries;
    if (/\.vtt$/i.test(file.name)) entries = parseVtt(await file.text());
    else if (/\.docx$/i.test(file.name)) entries = parseLines(await docxParas(file));
    else { const txt = await file.text(); entries = /-->/.test(txt) && /^WEBVTT/m.test(txt) ? parseVtt(txt) : parseLines(txt.split(/\r?\n/)); }
    entries = entries.filter((x) => x.text && x.text.trim());
    if (!entries.length) { toast('Fant ingen tekst i filen'); return; }
    if (mm.transcript && mm.transcript.entries && mm.transcript.entries.length && !confirm(`Erstatte transkripsjonen «${mm.transcript.name}» med «${file.name}»?`)) return;
    mm.transcript = { name: file.name, at: S.now(), by: meName(), entries };
    S.saveMeeting(mm);
    toast(`Transkripsjonen er lagt til (${entries.length} innlegg${(new Set(entries.map((x) => x.who).filter(Boolean))).size ? `, ${new Set(entries.map((x) => x.who).filter(Boolean)).size} personer` : ''})`);
    rerender();
    const tp = $('.fm-tr'); if (tp) { tp.open = true; tp.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  } catch (e) { console.error(e); toast(`Kunne ikke lese ${file.name}: ${e.message || 'ukjent feil'}`); }
}
function transcriptHtml(mm, q = '') {
  const tr = mm.transcript;
  if (!tr || !(tr.entries || []).length) {
    return mm.type === 'teams' ? `<section class="fm-tr-empty"><div>${IC.text}</div><p><b>Transkripsjon fra Teams</b><br><span class="muted">Etter møtet: dra transkripsjonsfilen (.vtt eller .docx) hit fra nedlastinger eller OneDrive – eller</span> <label class="link-add">velg fil<input type="file" accept=".vtt,.docx,.txt" hidden id="fm-trfile"></label></p></section>` : '';
  }
  // bildene plasseres i tidslinjen ut fra når møtet startet i Kontor
  const t0 = mm.startedAt ? new Date(mm.startedAt).getTime() : null;
  const rows = tr.entries.map((x) => ({ ...x, k: 'tx' }));
  if (t0) (mm.images || []).forEach((im) => { if (im.at) rows.push({ k: 'img', t: (new Date(im.at).getTime() - t0) / 1000, im }); });
  rows.sort((a, b) => a.t - b.t || (a.k === 'img') - (b.k === 'img'));
  const ql = q.trim().toLowerCase();
  const who = [...new Set(tr.entries.map((x) => x.who).filter(Boolean))];
  const col = (w) => `hsl(${[...w].reduce((a, c) => a + c.charCodeAt(0), 0) % 360} 45% 40%)`;
  return `<details class="fm-tr" ${q ? 'open' : ''}><summary><span>${IC.text}</span><b>Transkripsjon fra Teams</b><span class="muted">${tr.entries.length} innlegg${who.length ? ` · ${who.length} personer` : ''}</span><span class="spacer"></span><span class="fm-tr-tog muted">Vis</span></summary>
    <div class="fm-tr-tools"><label class="arch-search">${IC.search}<input type="search" id="fm-trq" placeholder="Søk i transkripsjonen" value="${esc(q)}" autocomplete="off"></label><span class="muted">${esc(tr.name)}</span><button type="button" class="btn" id="fm-trdel">${IC.trash} Fjern</button></div>
    <div class="fm-tr-list">${rows.filter((r) => !ql || r.k === 'img' || r.text.toLowerCase().includes(ql) || (r.who || '').toLowerCase().includes(ql)).map((r) => (r.k === 'img'
      ? `<div class="tr-img" data-path="${esc(r.im.path)}"><span class="tr-t">${fmtT(r.t)}</span><button type="button" data-open="${(mm.images || []).indexOf(r.im)}"><img alt=""></button><small class="muted">Skjermbilde</small></div>`
      : `<div class="tr-row"><span class="tr-t">${fmtT(r.t)}</span><div>${r.who ? `<b style="color:${col(r.who)}">${esc(r.who)}</b>` : ''}<p>${ql ? esc(r.text).replace(new RegExp(ql.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (x) => `<mark>${x}</mark>`) : esc(r.text)}</p></div></div>`)).join('')}</div>
  </details>`;
}
function bindTranscript(root) {
  const f = $('#fm-trfile', root); if (f) f.onchange = () => { if (f.files[0]) importTranscript(f.files[0]); };
  const q = $('#fm-trq', root);
  if (q) q.oninput = () => { const pos = q.selectionStart; const box = $('.fm-tr', root); box.outerHTML = transcriptHtml(m(), q.value); bindTranscript(root); drawStrips(); const n = $('#fm-trq', root); n.focus(); n.setSelectionRange(pos, pos); };
  const d = $('#fm-trdel', root); if (d) d.onclick = () => { if (!confirm('Fjerne transkripsjonen fra møtet? Egne notater og bilder blir stående.')) return; delete m().transcript; S.saveMeeting(m()); rerender(); };
  $$('.tr-img [data-open]', root).forEach((b) => b.onclick = () => lightbox(+b.dataset.open));
}

// ---------- holde møtet ----------
function ensureLive(b) {
  if (b.kind === 'notat') b.doc = b.doc || [newElement('tekst')];
  if (b.kind === 'program') (b.items || []).forEach((s) => { s.doc = s.doc || [newElement('tekst', { fixed: true, ph: 'Notater fra steget …' })]; });
  if (b.kind === 'saker') (b.items || []).forEach((s) => { s.doc = s.doc || [newElement('diskusjon', { fixed: true }), newElement('resultat')]; });
  if (b.kind === 'orient') (b.items || []).forEach((s) => { s.doc = s.doc || [newElement('tema', { title: s.topic || '' })]; });
  if (b.kind === 'kultur') (b.items || []).forEach((s) => { s.doc = s.doc || [newElement('diskusjon', { fixed: true, ph: 'Hva kom fram?' })]; });
  if (b.kind === 'opplaering') b.checks = b.checks || {};
}
function liveBody(b, editMode) {
  const it = b.items || [];
  if (b.kind === 'program') {
    if (!it.length) return '<p class="muted">Ingen steg i programmet. Legg til i planleggingen.</p>';
    const cur = Math.min(b.cur || 0, it.length - 1), s = it[cur];
    const spent = (b.spent || {})[s.id] || 0;
    return `<div class="fp-steps">${it.map((x, i) => `<button type="button" class="fp-chip ${i === cur ? 'on' : ''} ${i < cur || (b.doneSteps || {})[x.id] ? 'done' : ''}" data-go="${i}"><span>${i + 1}</span>${esc(x.title || 'Steg ' + (i + 1))}</button>`).join('')}</div>
      <div class="fp-cur" data-i="${cur}">
        <div class="fp-cur-h"><span class="fp-big">${cur + 1}<small>/${it.length}</small></span><div><b>${esc(s.title || 'Steg ' + (cur + 1))}</b><span class="muted">${s.who ? esc(s.who) + ' · ' : ''}${s.min ? `planlagt ${esc(s.min)} min` : 'ingen tid satt'}</span></div>
          <span class="spacer"></span>${editMode ? '' : `<span class="fp-clock ${s.min && spent / 60000 > +s.min ? 'over' : ''}" id="fp-clock" data-min="${esc(s.min || '')}">${fmtT(stepMs(b, s) / 1000)}</span>`}</div>
        ${htmlToPlain(s.desc || '').trim() ? `<div class="fp-desc">${s.desc}</div>` : ''}
        <div class="fp-doc"></div>
        <div class="fp-nav"><button type="button" class="btn big2" data-step="-1" ${cur ? '' : 'disabled'}>‹ Forrige</button><span class="spacer"></span>
          <button type="button" class="btn primary or big2" data-step="1">${cur < it.length - 1 ? `Neste: ${esc((it[cur + 1].title || 'steg ' + (cur + 2)).slice(0, 34))} ›` : 'Ferdig med programmet ✓'}</button></div>
      </div>`;
  }
  if (b.kind === 'saker' || b.kind === 'kultur' || b.kind === 'orient') {
    const planned = it.filter((s) => !s.adhoc), adh = it.filter((s) => s.adhoc);
    const label = (s) => (b.kind === 'saker' ? (s.adhoc ? '(+)' : `Sak ${planned.indexOf(s) + 1}`) : s.adhoc ? '(+)' : '');
    return `${[...planned, ...adh].map((s) => `<div class="live-item ${s.adhoc ? 'adhoc' : ''}" data-i="${it.indexOf(s)}">
        <div class="li-head">${label(s) ? `<span class="sak-n ${s.adhoc ? 'adhoc' : ''}">${label(s)}</span>` : ''}<input type="text" class="li-title" value="${esc(b.kind === 'orient' ? s.who || '' : s.title || '')}" placeholder="${b.kind === 'orient' ? 'Hvem orienterer?' : b.kind === 'saker' ? 'Tittel på saken' : 'Spørsmål eller tema'}">${b.kind === 'orient' ? '<span class="li-sub">orienterer</span>' : ''}<button type="button" class="icon" data-irm title="Fjern">${IC.x}</button></div>
        ${htmlToPlain(s.desc || '').trim() ? `<div class="li-desc-ro">${s.desc}</div>` : ''}<div class="li-doc"></div></div>`).join('')}
      <button type="button" class="add-big" data-iadd>+ ${{ saker: 'Ny sak i møtet', kultur: 'Legg til punkt', orient: 'Legg til orientør' }[b.kind]}</button>`;
  }
  if (b.kind === 'opplaering') {
    const ppl = m().present || [];
    if (!it.length) return '<p class="muted">Ingen punkter. Legg til i planleggingen.</p>';
    return `${ppl.length ? '' : '<p class="muted">Skriv inn hvem som er til stede øverst, så kan du krysse av for hver person.</p>'}
      <div class="fo-wrap"><table class="fo-tab"><thead><tr><th></th>${ppl.map((p) => `<th>${esc(p)}</th>`).join('')}</tr></thead><tbody>${it.map((s) => `<tr><td><b>${esc(s.title || 'Punkt')}</b>${htmlToPlain(s.desc || '').trim() ? `<div class="muted fo-d">${s.desc}</div>` : ''}</td>${ppl.map((p) => `<td><input type="checkbox" data-chk="${s.id}" data-p="${esc(p)}" ${(b.checks[s.id] || {})[p] ? 'checked' : ''}></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  if (b.kind === 'deltakere') return deltakereHtml(b);
  if (b.kind === 'avtaler') return avtalerHtml(b);
  if (b.kind === 'notat') return '<div class="fb-doc"></div>';
  if (b.kind === 'bilder') return stripHtml('fb');
  return '';
}
function stepMs(b, s) {
  const base = (b.spent || {})[s.id] || 0;
  return base + (b.stepAt && m().status === 'live' && !m().pausedAt ? Date.now() - new Date(b.stepAt).getTime() : 0);
}
function goStep(b, to) {
  const it = b.items; const cur = Math.min(b.cur || 0, it.length - 1);
  b.spent = b.spent || {};
  if (b.stepAt) { b.spent[it[cur].id] = stepMs(b, it[cur]); }
  b.doneSteps = b.doneSteps || {}; if (to > cur) b.doneSteps[it[cur].id] = true;
  b.cur = Math.max(0, Math.min(it.length - 1, to)); b.stepAt = S.now();
}
let stepTick = null;
function renderLive(editMode) {
  const mm = m();
  mm.blocks.forEach(ensureLive);
  const prog = mm.blocks.find((b) => b.kind === 'program');
  if (prog && !editMode && mm.status === 'live' && !prog.stepAt && (prog.items || []).length) prog.stepAt = S.now();
  const topStrip = mm.type === 'teams' || ((mm.images || []).length && !mm.blocks.some((b) => b.kind === 'bilder'));
  H.ctx.root.innerHTML = `<div class="mt mt-live fm-page fm-${mm.type}">
    ${H.liveHeader(editMode)}
    ${mm.type === 'teams' ? `<div class="fm-teamsbar">${mm.teamsUrl ? `<a class="btn" href="${esc(mm.teamsUrl)}" target="_blank" rel="noopener">${IC.link} Åpne Teams-møtet</a>` : ''}
      <button type="button" class="btn fm-snap" id="fm-snap" title="Første gang velger du Teams-vinduet – etter det tar knappen et skjermbilde med ett klikk">${IC.cam} Ta bilde av Teams</button><button type="button" class="btn" id="fm-unsnap" hidden>Stopp</button>${helpQ()}<div class="fm-flash"></div></div>` : ''}
    ${topStrip && mm.type === 'teams' ? `<section class="live-sec fm-imgs">${stripHtml('top')}</section>` : ''}
    ${mm.blocks.map((b, i) => `<section class="live-sec fb-block fb-${b.kind}" data-b="${b.id}">${blockHead(b, i, mm.blocks.length, true)}${liveBody(b, editMode)}</section>`).join('')}
    ${transcriptHtml(mm)}
    <div class="fm-addlive"><span class="muted">Legg til:</span>${Object.entries(BLOCKS).filter(([k, B]) => !(B.once && mm.blocks.some((b) => b.kind === k))).map(([k, B]) => `<button type="button" class="chip-btn" data-add="${k}">${IC[k]} ${B.l}</button>`).join('')}</div>
    ${topStrip && mm.type !== 'teams' ? `<section class="live-sec fm-imgs bottom">${stripHtml('top')}</section>` : ''}
    ${H.liveBottom(editMode)}
  </div>`;
  H.bindLiveHeader(editMode);
  bindHelp(H.ctx.root);
  const re = () => { S.saveMeeting(mm); rerender(); };
  mm.blocks.forEach((b) => {
    const sec = $(`[data-b="${b.id}"]`);
    bindBlockCommon(sec, b, re);
    if (b.kind === 'notat') createDoc($('.fb-doc', sec), b.doc, H.docOpts(() => b.title || 'Notat'));
    if (b.kind === 'program' && (b.items || []).length) {
      const cur = Math.min(b.cur || 0, b.items.length - 1), s = b.items[cur];
      createDoc($('.fp-doc', sec), s.doc, H.docOpts(() => `${b.title || 'Program'}: ${s.title || ''}`));
      $$('[data-go]', sec).forEach((x) => x.onclick = () => { goStep(b, +x.dataset.go); re(); });
      $$('[data-step]', sec).forEach((x) => x.onclick = () => {
        if (+x.dataset.step > 0 && cur === b.items.length - 1) { goStep(b, cur); b.doneSteps[s.id] = true; b.stepAt = null; toast('Programmet er gjennomført'); re(); return; }
        goStep(b, cur + +x.dataset.step); re(); $(`[data-b="${b.id}"]`).scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
    }
    if (b.kind === 'saker' || b.kind === 'kultur' || b.kind === 'orient') $$('.live-item', sec).forEach((r) => {
      const s = b.items[+r.dataset.i];
      $('.li-title', r).oninput = (e) => { if (b.kind === 'orient') s.who = e.target.value; else s.title = e.target.value; H.touch(); };
      createDoc($('.li-doc', r), s.doc, H.docOpts(() => `${b.title || BLOCKS[b.kind].l}: ${s.title || s.who || ''}`, b.kind === 'orient' ? { plus: false } : {}));
    });
    if (b.kind === 'opplaering') $$('[data-chk]', sec).forEach((x) => x.onchange = () => { b.checks[x.dataset.chk] = b.checks[x.dataset.chk] || {}; b.checks[x.dataset.chk][x.dataset.p] = x.checked; H.touch(); });
  });
  $$('[data-add]').forEach((x) => x.onclick = () => {
    const k = x.dataset.add; const b = { id: uid(), kind: k, title: '', items: [] };
    if (k === 'deltakere') b.contacts = [];
    mm.blocks.push(b); ensureLive(b); re();
    $(`[data-b="${b.id}"]`).scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  bindTranscript(H.ctx.root);
  const sn = $('#fm-snap'); if (sn) { sn.onclick = snap; $('#fm-unsnap').onclick = stopCap; paintCapBtn(); }
  drawStrips();
  clearInterval(stepTick);
  if (prog && !editMode) stepTick = setInterval(() => {
    const c = $('#fp-clock'); if (!c) { clearInterval(stepTick); return; }
    const s = prog.items[Math.min(prog.cur || 0, prog.items.length - 1)]; if (!s) return;
    const ms = stepMs(prog, s); c.textContent = fmtT(ms / 1000);
    c.classList.toggle('over', !!(s.min && ms / 60000 > +s.min));
  }, 1000);
  H.bindLiveBottom();
  H.noTab(H.ctx.root);
}

// ---------- referat ----------
const docHtml = (els) => (els || []).map((e) => (e.t === 'tekst' ? (htmlToPlain(e.html || '').trim() ? `<div class="fr-tx">${e.html}</div>` : '') : elementHtml(e))).join('');
function blockReadHtml(b, mm) {
  const it = b.items || [];
  const head = `<h3 class="fr-h">${IC[b.kind]}${esc(b.title || BLOCKS[b.kind].l)}</h3>`;
  if (b.kind === 'notat') { const h = docHtml(b.doc); return h ? head + h : ''; }
  if (b.kind === 'program') return it.length ? head + it.map((s, i) => `<div class="fr-step"><span class="fb-n">${i + 1}</span><div><b>${esc(s.title || 'Steg ' + (i + 1))}</b><small class="muted">${[s.who, s.min ? `planlagt ${s.min} min` : '', (b.spent || {})[s.id] ? `brukt ${Math.round(b.spent[s.id] / 60000)} min` : ''].filter(Boolean).map(esc).join(' · ')}</small>${docHtml(s.doc)}</div></div>`).join('') : '';
  if (b.kind === 'saker' || b.kind === 'kultur' || b.kind === 'orient') return it.length ? head + it.map((s) => `<div class="fr-item"><b>${esc(b.kind === 'orient' ? `${s.who || ''}${s.topic ? ' – ' + s.topic : ''}` : s.title || '')}${s.adhoc ? ' <small class="muted">(tatt opp i møtet)</small>' : ''}</b>${htmlToPlain(s.desc || '').trim() ? `<div class="muted">${s.desc}</div>` : ''}${docHtml(s.doc)}</div>`).join('') : '';
  if (b.kind === 'avtaler') pullAvt(b);
  if (b.kind === 'avtaler') return it.length ? head + `<ul class="fr-avt">${it.map((a) => `<li class="${a.done ? 'done' : ''}">${a.done ? '✓ ' : ''}${esc(a.text || '')}${a.who ? ` <small>· ${esc(a.who)}</small>` : ''}${a.due ? ` <small>· frist ${esc(P.fmtShortDate(a.due))}</small>` : ''}</li>`).join('')}</ul>` : '';
  if (b.kind === 'deltakere') { const l = (b.contacts || []).map(S.getContact).filter(Boolean); return l.length ? head + `<p>${l.map((c) => esc(c.name + (c.org ? ` (${c.org})` : ''))).join(', ')}</p>` : ''; }
  if (b.kind === 'opplaering') { const ppl = mm.present || []; return it.length ? head + `<table class="fo-tab"><thead><tr><th></th>${ppl.map((p) => `<th>${esc(p)}</th>`).join('')}</tr></thead><tbody>${it.map((s) => `<tr><td>${esc(s.title || '')}</td>${ppl.map((p) => `<td>${((b.checks || {})[s.id] || {})[p] ? '✓' : ''}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''; }
  if (b.kind === 'bilder') return '';
  return '';
}
function renderReferat() {
  const mm = m();
  const used = P.usedMinutes(mm);
  H.ctx.root.innerHTML = `<div class="mt fm-page fm-ref fm-${mm.type}">
    <a class="back" href="#/moter">‹ Møter</a>
    <section class="mt-card fm-ref-top">
      <div class="eyebrow">${esc(T(mm))} · referat</div>
      <h1 class="mt-h1">${esc(freeTitle(mm))}</h1>
      <div class="muted">${esc(cap(P.fmtLong(mm.date)))}${mm.startedAt ? ` · kl. ${new Date(mm.startedAt).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}` : ''}${used ? ` · ${P.fmtDur(used)}` : ''}</div>
      ${mm.projectId && S.getProject(mm.projectId) ? `<p class="fm-present"><b>Prosjekt:</b> <a href="#/prosjekter/p/${mm.projectId}">${esc(S.getProject(mm.projectId).title || 'Prosjekt')}</a></p>` : ''}
      ${(mm.present || []).length ? `<p class="fm-present"><b>Til stede:</b> ${esc(mm.present.join(', '))}</p>` : ''}
      ${mm.chair || mm.minutes ? `<p class="muted">${mm.chair ? `Ordstyrer: ${esc(mm.chair)}` : ''}${mm.chair && mm.minutes ? ' · ' : ''}${mm.minutes ? `Referent: ${esc(mm.minutes)}` : ''}</p>` : ''}
      <div class="fm-ref-btns"><button type="button" class="btn" id="fr-reopen">Gjenåpne</button><button type="button" class="btn" id="fr-edit">Rediger</button><button type="button" class="btn" id="fr-print">${IC.print} Skriv ut</button><span class="spacer"></span>${tplBar()}</div>
    </section>
    ${(mm.images || []).length || mm.type === 'teams' ? `<section class="mt-card"><h3 class="fr-h">${IC.bilder}Bilder</h3>${stripHtml('ref')}</section>` : ''}
    <section class="mt-card fm-ref-body">${mm.blocks.map((b) => blockReadHtml(b, mm)).join('') || '<p class="muted">Ingenting skrevet.</p>'}</section>
    ${transcriptHtml(mm)}
  </div>`;
  $('#fr-reopen').onclick = H.reopenDialog;
  $('#fr-edit').onclick = () => H.goto(mm.id, 'rediger');
  $('#fr-print').onclick = () => printReferat(mm);
  bindTpl(H.ctx.root);
  bindTranscript(H.ctx.root);
  drawStrips();
}

// ---------- utskrift ----------
const PRINT_CSS = `<style>.fx{font-family:'Jost',system-ui,sans-serif;color:#1d1d1b;padding:14mm 16mm;font-size:11pt;line-height:1.45}.fx h1{font-size:22pt;margin:0 0 2mm}.fx .k{color:#e8702a;text-transform:uppercase;letter-spacing:.15em;font-size:8.5pt;font-weight:600}.fx .w{color:#666;margin-bottom:6mm}.fx h3{font-size:13pt;margin:7mm 0 2mm;border-bottom:1px solid #eee;padding-bottom:1mm}.fx h3 svg{display:none}.fx table{border-collapse:collapse;width:100%}.fx td,.fx th{border-bottom:1px solid #eee;padding:2mm 1mm;text-align:left;vertical-align:top}.fx .n{color:#e8702a;font-weight:700;width:8mm}.fx .tr p{margin:0 0 1.5mm}.fx .tr b{font-size:9pt}.fx .fr-item,.fx .fr-step{margin:0 0 3mm}.fx .fb-n{color:#e8702a;font-weight:700;margin-right:2mm}.fx small{color:#777}.fx .ims{display:flex;flex-wrap:wrap;gap:3mm}.fx .ims img{width:55mm;border:1px solid #ddd;border-radius:2mm}</style>`;
function printProgram(mm) {
  const prog = mm.blocks.find((b) => b.kind === 'program');
  let t = mm.time ? (() => { const [h, mi] = mm.time.split(':').map(Number); return h * 60 + mi; })() : null;
  const hhmm = (x) => `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
  const rows = prog ? (prog.items || []).map((s, i) => { const at = t != null ? hhmm(t) : ''; if (t != null) t += +s.min || 0; return `<tr><td class="n">${i + 1}</td><td>${at}</td><td><b>${esc(s.title || '')}</b>${htmlToPlain(s.desc || '').trim() ? `<div>${s.desc}</div>` : ''}</td><td>${esc(s.who || '')}</td><td>${s.min ? esc(s.min) + ' min' : ''}</td></tr>`; }).join('') : '';
  const others = mm.blocks.filter((b) => ['saker', 'orient', 'kultur', 'opplaering'].includes(b.kind)).map((b) => `<h3>${esc(b.title || BLOCKS[b.kind].l)}</h3>${(b.items || []).filter((s) => !s.adhoc).map((s, i) => `<div class="fr-item"><span class="fb-n">${i + 1}</span><b>${esc(b.kind === 'orient' ? (s.who || '') + (s.topic ? ' – ' + s.topic : '') : s.title || '')}</b>${htmlToPlain(s.desc || '').trim() ? `<div>${s.desc}</div>` : ''}</div>`).join('')}`).join('');
  P.printHtml(`${PRINT_CSS}<div class="fx"><div class="k">${esc(T(mm))}</div><h1>${esc(freeTitle(mm))}</h1><div class="w">${esc(cap(P.fmtLong(mm.date)))}${mm.time ? ' kl. ' + esc(mm.time) : ''}${mm.duration ? ` · ${P.fmtDur(+mm.duration)}` : ''}</div>
    ${rows ? `<h3>${esc(prog.title || 'Program')}</h3><table><tbody>${rows}</tbody></table>` : ''}${others}</div>`, `${freeTitle(mm)} ${mm.date}`);
}
export function printAgenda(mm) { printProgram(mm); }
export async function printReferatOf(mm) { H = H || { m: () => mm }; const need = (mm.images || []).map((x) => x.path).filter((p) => !urls.get(p)); if (need.length) { try { const got = await api.projectImageUrls(need); Object.entries(got).forEach(([p, u]) => urls.set(p, { u, t: Date.now() })); } catch (_) { /* */ } } printReferat(mm); }
function printReferat(mm) {
  const ims = (mm.images || []).map((im) => urls.get(im.path)).filter(Boolean);
  const tr = mm.transcript && (mm.transcript.entries || []).length ? `<h3>Transkripsjon</h3><div class="tr">${mm.transcript.entries.map((x) => `<p><small>${fmtT(x.t)}</small> ${x.who ? `<b>${esc(x.who)}:</b> ` : ''}${esc(x.text)}</p>`).join('')}</div>` : '';
  P.printHtml(`${PRINT_CSS}<div class="fx"><div class="k">${esc(T(mm))} · referat</div><h1>${esc(freeTitle(mm))}</h1><div class="w">${esc(cap(P.fmtLong(mm.date)))}${(mm.present || []).length ? ` · til stede: ${esc(mm.present.join(', '))}` : ''}</div>
    ${mm.blocks.map((b) => blockReadHtml(b, mm)).join('')}
    ${ims.length ? `<h3>Bilder</h3><div class="ims">${ims.map((c) => `<img src="${esc(c.u)}">`).join('')}</div>` : ''}${tr}</div>`, `${freeTitle(mm)} referat ${mm.date}`);
}

// ---------- tekst til søk, tilbakestilling, kort ----------
export function freeText(mm) {
  const parts = [mm.title || ''];
  const els = (l) => (l || []).forEach((e) => parts.push(e.title || '', (e.names || []).join(' '), htmlToPlain(e.html || '')));
  (mm.blocks || []).forEach((b) => {
    parts.push(b.title || '');
    els(b.doc);
    (b.items || []).forEach((s) => { parts.push(s.title || '', s.who || '', s.topic || '', s.text || '', htmlToPlain(s.desc || '')); els(s.doc); });
  });
  if (mm.transcript) (mm.transcript.entries || []).forEach((x) => parts.push(x.text));
  return parts.filter(Boolean).join('\n');
}
export function resetFree(mm) {
  (mm.blocks || []).forEach((b) => {
    if (b.kind === 'notat') delete b.doc;
    (b.items || []).forEach((s) => delete s.doc);
    if (b.items) b.items = b.items.filter((s) => !s.adhoc);
    delete b.cur; delete b.spent; delete b.stepAt; delete b.doneSteps; delete b.checks;
  });
}
export function cardInfo(mm) {
  const b = mm.blocks || [];
  const prog = b.find((x) => x.kind === 'program');
  const bits = [prog ? `${(prog.items || []).length} steg` : '', b.filter((x) => x.kind === 'saker').reduce((a, x) => a + (x.items || []).length, 0) ? `${b.filter((x) => x.kind === 'saker').reduce((a, x) => a + (x.items || []).length, 0)} saker` : '',
    (mm.images || []).length ? `${mm.images.length} bilder` : '', mm.transcript ? 'transkripsjon' : ''].filter(Boolean);
  return bits.join(' · ') || (mm.type === 'teams' ? 'Teams' : `${b.length} del${b.length === 1 ? '' : 'er'}`);
}
