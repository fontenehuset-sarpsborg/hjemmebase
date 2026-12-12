// Prosjekter: aktive prosjekter og drømmeprosjekter.
// To typer: «Med frist» (status Under arbeid → Ferdigstilles → Klart for distribusjon → Fullført)
// og «Fast» (pågående, f.eks. podkast) med episoder som hver har egen plan, delmål og oppgaver.
// Oppgavene er vanlige oppgaver. Hver oppgave kan være «Kun i prosjektet» eller «Også i Oppgaver».
// Drømmeprosjektenes oppgaver vises ikke i Oppgaver før prosjektet gjøres aktivt.
import * as S from './meetstore.js';
import * as tasks from './tasks.js';
import * as contacts from './contacts.js';
import * as api from './api.js';
import { shrink, kb } from './imgsmall.js';
import { createDoc, checklistItems } from './blockdoc.js';
import { mountSharedToolbar } from './richtext.js';
import { $, $$, esc, toast, uid, MND } from './ui.js';
import * as F from './freemeet.js';
import * as P from './meetprint.js';

export const STATUS = {
  drom: { l: 'Drømmeprosjekt', c: 'drom' },
  arbeid: { l: 'Under arbeid', c: 'arbeid' },
  ferdigstilles: { l: 'Ferdigstilles', c: 'ferdigstilles' },
  klart: { l: 'Klart for distribusjon', c: 'klart' },
  fast: { l: 'Fast / pågående', c: 'fast' },
  ferdig: { l: 'Fullført', c: 'ferdig' },
};
const FLOW = { vanlig: ['arbeid', 'ferdigstilles', 'klart', 'ferdig'], fast: ['fast', 'ferdig'] };
const EP = { ide: 'Idé', planlagt: 'Planlagt', arbeid: 'Under arbeid', ferdig: 'Ferdig' };
const DOC_TYPES = ['tekst', 'delmal', 'kommentar', 'forslag', 'resultat', 'ansvarlig', 'tema'];
const SVG = {
  dots: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>',
  chev: '<svg class="ico chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  img: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
  star: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
  x: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  note: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/></svg>',
  phone: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
  mail: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
};

let ctx = null;
let cur = null;        // prosjektet som vises
let creating = null;   // nytt prosjekt-skjema
let showDone = false;
let tab = 'oversikt', tabFor = null;
let phaseSel = '', phaseFor = null;   // valgt fase i Oppgaver-fanen   // fane på prosjektsiden

const meName = () => ctx.me.display_name || ctx.me.email;
const fmt = (d) => { if (!d) return ''; const x = S.parseDay(d); return `${x.getDate()}. ${MND[x.getMonth()].slice(0, 3)}${x.getFullYear() !== new Date().getFullYear() ? ' ' + x.getFullYear() : ''}`; };
const daysTo = (d) => Math.round((S.parseDay(d) - S.parseDay(S.ymd(new Date()))) / 864e5);
const pill = (st) => { const s = STATUS[st] || STATUS.arbeid; return `<span class="pj-st st-${s.c}">${esc(s.l)}</span>`; };
const unit = (p) => (p.unit || 'Episode').trim() || 'Episode';
const plural = (u) => (/e$/i.test(u) ? u + 'r' : u + 'er');

function prog(p) {
  const ts = S.projectTasks(p.id);
  const steps = [...checklistItems(p.doc), ...(p.episodes || []).flatMap((e) => checklistItems(e.doc))];
  const n = ts.length + steps.length, done = ts.filter((t) => t.done).length + steps.filter((x) => x.done).length;
  return { n, done, open: ts.filter((t) => !t.done).length };
}
function dueText(p) {
  if (p.type === 'fast') return 'Fast prosjekt';
  if (!p.due) return 'Ingen frist';
  if (p.status === 'ferdig') return `Frist var ${fmt(p.due)}`;
  const d = daysTo(p.due);
  return `Frist ${fmt(p.due)} · ${d < 0 ? `<b class="late-txt">${-d} dag${d === -1 ? '' : 'er'} over</b>` : d === 0 ? 'i dag' : `${d} dag${d === 1 ? '' : 'er'} igjen`}`;
}

export async function show(c) {
  ctx = c;
  ctx.root.innerHTML = '<div class="loading">Laster …</div>';
  await S.load(ctx.house.id);
  await tasks.loadDeps(ctx.house.id);
  const parts = (location.hash.split('?')[0] || '').split('/');   // #/prosjekter/p/<id>/e/<ep>
  if (parts[2] === 'p' && parts[3]) {
    cur = S.getProject(parts[3]);
    if (!cur) { toast('Fant ikke prosjektet'); return ctx.go('#/prosjekter'); }
    if (parts[4] === 'e' && parts[5]) return renderEpisode(parts[5]);
    return renderProject();
  }
  cur = null;
  renderList(parts[2] === 'drom');
}

// ---------- lister ----------
function card(p) {
  const pr = prog(p);
  const eps = (p.episodes || []);
  const next = eps.filter((e) => e.status !== 'ferdig').sort((a, b) => (a.date || '9').localeCompare(b.date || '9'))[0];
  const cts = (p.contacts || []).length;
  return `<div class="pj-card st-${(STATUS[p.status] || STATUS.arbeid).c}" data-id="${p.id}">
    <a class="pj-card-main" href="#/prosjekter/p/${p.id}">
      <div class="pj-card-h"><b>${esc(p.title || 'Uten navn')}</b>${pill(p.status)}</div>
      ${p.desc ? `<p class="pj-desc">${esc(p.desc)}</p>` : ''}
      ${pr.n ? `<div class="tk-progrow wide"><span class="tk-prog-pct">${Math.round((pr.done / pr.n) * 100)} %</span><div class="tk-prog"><i style="width:${Math.round((pr.done / pr.n) * 100)}%"></i></div><span class="tk-prog-n">${pr.done}/${pr.n}</span></div>` : ''}
      <span class="pj-meta">${p.status === 'drom' ? '' : `<span>${dueText(p)}</span>`}${pr.open ? `<span>${pr.open} åpne oppgave${pr.open === 1 ? '' : 'r'}</span>` : ''}${p.type === 'fast' ? `<span>${eps.length} ${esc((eps.length === 1 ? unit(p) : plural(unit(p))).toLowerCase())}${next ? ` · neste: ${esc(next.title || unit(p))}${next.date ? ' ' + fmt(next.date) : ''}` : ''}</span>` : ''}${cts ? `<span>${cts} kontakt${cts === 1 ? '' : 'er'}</span>` : ''}${(p.images || []).length ? `<span>${p.images.length} bilde${p.images.length === 1 ? '' : 'r'}</span>` : ''}</span>
    </a>
    ${p.status === 'drom' ? `<button type="button" class="btn pj-activate" data-act="${p.id}">${SVG.star} Gjør til aktivt prosjekt</button>` : ''}
  </div>`;
}
function renderList(drom) {
  const all = S.listProjects();
  const list = all.filter((p) => (drom ? p.status === 'drom' : p.status !== 'drom' && p.status !== 'ferdig'))
    .sort((a, b) => (a.type === 'fast') - (b.type === 'fast') || (a.due || '9').localeCompare(b.due || '9'));
  const done = drom ? [] : all.filter((p) => p.status === 'ferdig');
  ctx.root.innerHTML = `<div class="mt pj">
    <div class="row" style="align-items:flex-end">
      <div><div class="eyebrow">Prosjekter</div><h1 class="mt-h1">${drom ? 'Drømmeprosjekter' : 'Aktive prosjekter'}</h1>
      <p class="sub" style="margin:0">${drom ? 'Idéer vi har lyst til å gjøre. Oppgavene her vises ikke i Oppgaver før prosjektet blir aktivt.' : `${list.length} aktive${done.length ? ` · ${done.length} fullført` : ''}`}</p></div>
      <span class="spacer"></span>
      <a class="btn" href="${drom ? '#/prosjekter' : '#/prosjekter/drom'}">${drom ? 'Aktive prosjekter' : `${SVG.star} Drømmeprosjekter (${all.filter((p) => p.status === 'drom').length})`}</a>
      <button class="primary or" id="pj-new">+ ${drom ? 'Ny drøm' : 'Nytt prosjekt'}</button>
    </div>
    <div id="pj-create"></div>
    <section class="pj-grid">${list.map(card).join('') || `<div class="card empty">${drom ? 'Ingen drømmeprosjekter ennå. Skriv ned idéen – den blir liggende her til dere er klare.' : 'Ingen aktive prosjekter. Lag et nytt, eller gjør et drømmeprosjekt aktivt.'}</div>`}</section>
    ${done.length ? `<section class="tk-group donegrp"><button type="button" class="tk-toggle" id="pj-done">${showDone ? '▾' : '▸'} Fullført (${done.length})</button>${showDone ? `<div class="pj-grid">${done.map(card).join('')}</div>` : ''}</section>` : ''}
  </div>`;
  $('#pj-new').onclick = () => { creating = { title: '', type: 'vanlig', due: '', desc: '', drom }; drawCreate(); };
  const pd = $('#pj-done'); if (pd) pd.onclick = () => { showDone = !showDone; renderList(drom); };
  $$('[data-act]').forEach((b) => b.onclick = () => activate(S.getProject(b.dataset.act), () => renderList(drom)));
  if (creating && creating.drom === drom) drawCreate();
}
function drawCreate() {
  const c = creating, host = $('#pj-create');
  host.innerHTML = `<div class="card pj-form">
    <input type="text" id="pjc-title" class="tk-title-in" placeholder="${c.drom ? 'Hva drømmer dere om? F.eks. «Tur til Fountain House i New York»' : 'Navn på prosjektet, f.eks. «Magasin – julenummer»'}" value="${esc(c.title)}">
    <input type="text" id="pjc-desc" class="nt-desc-in" placeholder="Kort beskrivelse (valgfritt)" value="${esc(c.desc)}">
    <div class="pj-form-row">
      <div class="seg">${[['vanlig', 'Med frist'], ['fast', 'Fast / pågående']].map(([k, l]) => `<button type="button" data-ty="${k}" class="${c.type === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${c.type === 'vanlig' && !c.drom ? `<label class="pj-due">Frist<input type="date" id="pjc-due" value="${esc(c.due)}"></label>` : ''}
      <span class="muted pj-ty-h">${c.type === 'fast' ? 'Varig prosjekt med episoder/utgaver som planlegges hver for seg, f.eks. podkast.' : 'Har en sluttdato, f.eks. et magasin eller et arrangement.'}</span>
      <span class="spacer"></span><button id="pjc-cancel">Avbryt</button><button class="primary or" id="pjc-ok">Opprett</button>
    </div></div>`;
  $('#pjc-title').oninput = (e) => { c.title = e.target.value; };
  $('#pjc-desc').oninput = (e) => { c.desc = e.target.value; };
  const du = $('#pjc-due'); if (du) du.onchange = (e) => { c.due = e.target.value; };
  $$('[data-ty]', host).forEach((b) => b.onclick = () => { c.type = b.dataset.ty; drawCreate(); });
  $('#pjc-cancel').onclick = () => { creating = null; host.innerHTML = ''; };
  $('#pjc-ok').onclick = () => {
    if (!c.title.trim()) { toast('Gi prosjektet et navn'); $('#pjc-title').focus(); return; }
    const p = { id: uid(), title: c.title.trim(), desc: c.desc.trim(), type: c.type, due: c.type === 'vanlig' ? c.due : '',
      status: c.drom ? 'drom' : c.type === 'fast' ? 'fast' : 'arbeid', unit: 'Episode', doc: [{ id: uid(), t: 'tekst', html: '' }],
      contacts: [], images: [], episodes: [], by: ctx.me.email };
    S.saveProject(p); creating = null; ctx.go(`#/prosjekter/p/${p.id}`);
  };
  $('#pjc-title').focus();
}
function activate(p, after) {
  p.status = p.type === 'fast' ? 'fast' : 'arbeid'; p.activatedAt = S.now(); S.saveProject(p);
  const n = S.projectTasks(p.id).filter((t) => !t.local && !t.done).length;
  toast(`«${p.title}» er nå et aktivt prosjekt${n ? ` – ${n} oppgave${n === 1 ? '' : 'r'} vises nå i Oppgaver` : ''}`);
  if (ctx.onChange) ctx.onChange();
  after();
}

// ---------- ett prosjekt ----------
let saveT = null;
function touch() {
  const st = $('#pj-saved'); if (st) st.textContent = 'Lagrer …';
  clearTimeout(saveT);
  saveT = setTimeout(() => { saveT = null; if (cur) S.saveProject(cur); const s2 = $('#pj-saved'); if (s2) s2.textContent = 'Lagret'; }, 400);
}
export function flush() { if (saveT && cur) { clearTimeout(saveT); saveT = null; S.saveProject(cur); } }

function renderProject() {
  const p = cur;
  if (tabFor !== p.id) { tab = 'oversikt'; tabFor = p.id; }
  if (!Array.isArray(p.doc) || !p.doc.length) p.doc = [{ id: uid(), t: 'tekst', html: '' }];
  const drom = p.status === 'drom';
  const flow = FLOW[p.type] || FLOW.vanlig;
  ctx.root.innerHTML = `<div class="mt pj pj-page">
    <div class="row"><a class="back" href="${drom ? '#/prosjekter/drom' : '#/prosjekter'}" style="margin:0">‹ ${drom ? 'Drømmeprosjekter' : 'Prosjekter'}</a><span class="spacer"></span><span class="mt-saved muted" id="pj-saved">Lagres automatisk</span>
      <button type="button" class="icon nt-dots" id="pj-menu" title="Flere valg">${SVG.dots}</button></div>
    <section class="mt-card nt-head pj-head st-${(STATUS[p.status] || STATUS.arbeid).c}">
      <input type="text" id="pj-title" class="nt-title" maxlength="160" placeholder="Navn på prosjektet" value="${esc(p.title)}">
      <input type="text" id="pj-desc" class="nt-desc-in" maxlength="240" placeholder="Kort beskrivelse" value="${esc(p.desc || '')}">
      <div class="pj-fields">
        ${drom ? `<div class="pj-f"><span>Status</span><div class="pj-drom-row">${pill('drom')}<button type="button" class="btn primary or" id="pj-activate">${SVG.star} Gjør til aktivt prosjekt</button></div></div>`
          : `<label>Status<select id="pj-status" class="pj-st-sel st-${(STATUS[p.status] || STATUS.arbeid).c}">${flow.map((k) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${esc(k === 'ferdig' && p.type === 'fast' ? 'Avsluttet' : STATUS[k].l)}</option>`).join('')}</select></label>`}
        <div class="pj-f"><span>Type</span><div class="seg pj-type">${[['vanlig', 'Med frist'], ['fast', 'Fast / pågående']].map(([k, l]) => `<button type="button" data-ty="${k}" class="${(p.type || 'vanlig') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        ${p.type === 'fast' ? `<label>Enhetene heter<input type="text" id="pj-unit" value="${esc(unit(p))}" placeholder="Episode" style="width:120px"></label>`
          : `<label>Frist<input type="date" id="pj-due" value="${esc(p.due || '')}"></label>${!drom && p.due ? `<span class="pj-left">${dueText(p)}</span>` : ''}`}
        <label>Avdeling<select id="pj-dept"><option value="">Hele huset</option>${tasks.getDeps().map((d) => `<option value="${d.id}" ${p.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>
      </div>
    </section>
    <nav class="pj-tabs" role="tablist">${tabs(p).map(([k, l, n]) => `<button type="button" role="tab" class="${tab === k ? 'on' : ''}" data-tab="${k}">${l}${n ? ` <span>${n}</span>` : ''}</button>`).join('')}</nav>
    ${tab === 'oversikt' ? `<div id="nt-bar" class="nt-bar"></div>
    <section class="mt-card pj-sec"><div class="row pj-sec-h"><h2>Plan og notater</h2></div><div id="pj-doc"></div></section>
    ${p.type === 'fast' ? `<section class="mt-card pj-sec" id="pj-eps"></section>` : ''}` : ''}
    ${tab === 'oppgaver' ? `${phaseBar(p)}<section class="mt-card pj-sec" id="pj-tasks"></section>` : ''}
    ${tab === 'arkiv' ? archiveHtml(p) : ''}
    ${tab === 'kontakter' ? `<div class="pj-two">
      <section class="mt-card pj-sec" id="pj-contacts"></section>
      <section class="mt-card pj-sec" id="pj-images"></section>
    </div>` : ''}
  </div>`;
  $$('[data-tab]').forEach((b) => b.onclick = () => { flush(); tab = b.dataset.tab; renderProject(); });
  if ($('#nt-bar')) mountSharedToolbar($('#nt-bar'));
  $('#pj-title').oninput = (e) => { p.title = e.target.value; touch(); };
  $('#pj-desc').oninput = (e) => { p.desc = e.target.value; touch(); };
  const ps = $('#pj-status'); if (ps) ps.onchange = (e) => { p.status = e.target.value; flush(); S.saveProject(p); renderProject(); if (p.status === 'ferdig') toast('Prosjektet er flyttet til «Fullført»'); };
  const pa = $('#pj-activate'); if (pa) pa.onclick = () => activate(p, renderProject);
  const pu = $('#pj-unit'); if (pu) pu.oninput = (e) => { p.unit = e.target.value; touch(); };
  const pdep = $('#pj-dept'); if (pdep) pdep.onchange = (e) => { p.dept = e.target.value || null; flush(); S.saveProject(p); };
  const pd = $('#pj-due'); if (pd) pd.onchange = (e) => { p.due = e.target.value; flush(); S.saveProject(p); renderProject(); };
  $$('[data-ty]').forEach((b) => b.onclick = () => {
    if (p.type === b.dataset.ty) return;
    p.type = b.dataset.ty;
    if (p.status !== 'drom' && p.status !== 'ferdig') p.status = p.type === 'fast' ? 'fast' : 'arbeid';
    flush(); S.saveProject(p); renderProject();
  });
  $('#pj-menu').onclick = (e) => { e.stopPropagation(); projectMenu(e.currentTarget, p); };
  if (tab === 'oversikt') { createDoc($('#pj-doc'), p.doc, { types: DOC_TYPES, names: tasks.nameSuggestions, onChange: touch, pickDate: tasks.pickStepDate }); if (p.type === 'fast') drawEpisodes(); }
  if (tab === 'oppgaver') { bindPhases(p); tasks.mountProject({ ...ctx, onChange: () => { ctx.onChange && ctx.onChange(); renderPhaseCounts(p); } }, $('#pj-tasks'), { projectId: p.id, local: p.type === 'fast', ...(phaseSel ? { phase: phaseSel } : {}) }); }
  if (tab === 'arkiv') bindArchive(p);
  if (tab === 'kontakter') { drawContacts(); drawImages(); }
}
// ----- faser: oppgavelister i faner. Neste fase vises i Oppgaver når forrige er ferdig, eller når noen slår den på -----
function phaseBar(p) {
  if (phaseFor !== p.id) { phaseFor = p.id; phaseSel = ''; }
  const ph = p.phases || [];
  if (ph.length && phaseSel && !ph.some((x) => x.id === phaseSel)) phaseSel = '';
  const cnt = (id) => S.projectTasks(p.id).filter((t) => !t.done && (t.project.phase || '') === id).length;
  const cur = ph.find((x) => x.id === phaseSel);
  return `<div class="ph-bar"><div class="seg ph-tabs">${ph.length ? `<button type="button" data-ph="" class="${phaseSel ? '' : 'on'}">Alle</button>` : ''}${ph.map((x, i) => {
      const open = S.phaseOpen(p, x.id);
      return `<button type="button" data-ph="${x.id}" class="${phaseSel === x.id ? 'on' : ''}${open ? '' : ' wait'}" title="${open ? '' : 'Venter på forrige fase – oppgavene vises ikke i Oppgaver ennå'}">${i + 1}. ${esc(x.name)} <span class="ph-n" data-phn="${x.id}">${cnt(x.id) || ''}</span></button>`;
    }).join('')}</div>
    <button type="button" class="btn sm" id="ph-add">+ Fase</button>
    ${cur ? `<span class="spacer"></span>${S.phaseOpen(p, cur.id) ? (cur.open ? '<button type="button" class="btn sm" id="ph-close">Skjul til forrige fase er ferdig</button>' : '<span class="muted ph-st">Vises i Oppgaver</span>') : '<span class="muted ph-st">Venter på forrige fase</span><button type="button" class="btn sm primary or" id="ph-open">Vis oppgavene nå</button>'}
      <button type="button" class="icon" id="ph-ren" title="Gi nytt navn">✎</button><button type="button" class="icon dd-del" id="ph-del" title="Slett fasen">×</button>` : ph.length ? '' : '<span class="muted ph-st">Del prosjektet i faser, f.eks. Design · Rive · Bygge · Interiør. Oppgavene i neste fase dukker opp i Oppgaver når forrige fase er ferdig.</span>'}
  </div>`;
}
function renderPhaseCounts(p) { (p.phases || []).forEach((x) => { const el = document.querySelector(`[data-phn="${x.id}"]`); if (el) el.textContent = S.projectTasks(p.id).filter((t) => !t.done && (t.project.phase || '') === x.id).length || ''; }); }
function bindPhases(p) {
  $$('[data-ph]').forEach((b) => b.onclick = () => { phaseSel = b.dataset.ph; renderProject(); });
  $('#ph-add').onclick = () => {
    const name = (prompt('Navn på fasen:', `Fase ${(p.phases || []).length + 1}`) || '').trim(); if (!name) return;
    const x = { id: uid(), name, open: false };
    // første fase: oppgaver uten fase blir med i den
    if (!(p.phases || []).length) S.projectTasks(p.id).filter((t) => !t.project.phase).forEach((t) => { t.project = { ...t.project, phase: x.id }; S.saveTask(t); });
    p.phases = [...(p.phases || []), x]; phaseSel = x.id; flush(); S.saveProject(p); renderProject();
  };
  const set = (k, v) => { const x = p.phases.find((y) => y.id === phaseSel); x[k] = v; flush(); S.saveProject(p); renderProject(); };
  const o = $('#ph-open'); if (o) o.onclick = () => { set('open', true); toast('Oppgavene i fasen vises nå i Oppgaver'); };
  const c = $('#ph-close'); if (c) c.onclick = () => set('open', false);
  const r = $('#ph-ren'); if (r) r.onclick = () => { const x = p.phases.find((y) => y.id === phaseSel); const n = (prompt('Nytt navn på fasen:', x.name) || '').trim(); if (n) set('name', n); };
  const d = $('#ph-del'); if (d) d.onclick = () => {
    const x = p.phases.find((y) => y.id === phaseSel), ts = S.projectTasks(p.id).filter((t) => t.project.phase === x.id);
    if (!confirm(`Slette fasen «${x.name}»?${ts.length ? ` De ${ts.length} oppgavene blir liggende i prosjektet uten fase.` : ''}`)) return;
    ts.forEach((t) => { const pr = { ...t.project }; delete pr.phase; t.project = pr; S.saveTask(t); });
    p.phases = p.phases.filter((y) => y.id !== x.id); phaseSel = ''; flush(); S.saveProject(p); renderProject();
  };
}
function tabs(p) {
  const open = S.projectTasks(p.id).filter((t) => !t.done).length;
  const arch = S.listMeetings().filter((m) => m.projectId === p.id).length + S.listNotes().filter((n) => n.projectId === p.id).length;
  return [['oversikt', 'Oversikt'], ['oppgaver', 'Oppgaver', open], ['arkiv', 'Møter og notater', arch], ['kontakter', 'Kontakter og bilder', (p.contacts || []).length + (p.images || []).length]];
}
// ----- arkiv: møter og notater som hører til prosjektet -----
function archiveHtml(p) {
  const ms = S.listMeetings().filter((m) => m.projectId === p.id).reverse();
  const ns = S.listNotes().filter((n) => n.projectId === p.id);
  const st = (m) => (m.status === 'done' ? 'Referat' : m.status === 'live' ? 'Pågår' : 'Planlegges');
  return `<div class="pj-two">
    <section class="mt-card pj-sec"><div class="row pj-sec-h"><h2>Møter</h2><span class="spacer"></span><button type="button" class="btn primary or" id="pj-newmeet">+ Nytt møte</button></div>
      <div class="pj-alist">${ms.map((m) => { const d = S.parseDay(m.date); return `<a class="pj-arow" href="#/moter/m/${m.id}"><span class="cal tk-cal"><b>${d.getDate()}</b>${MND[d.getMonth()].slice(0, 3)}</span><span><b>${esc(P.meetName(m))}</b><small class="muted">${esc(st(m))}${m.type === 'teams' ? ' · Teams' : ''}</small></span>${SVG.chev}</a>`; }).join('') || '<p class="muted pj-empty">Ingen møter ennå. Velg prosjektet under «Tilhører prosjekt» i et fritt møte eller Teams-møte, eller lag et nytt her.</p>'}</div></section>
    <section class="mt-card pj-sec"><div class="row pj-sec-h"><h2>Notater</h2><span class="spacer"></span><a class="btn primary or" href="#/notater/n/ny?prosjekt=${p.id}">+ Nytt notat</a></div>
      <div class="pj-alist">${ns.map((n) => `<a class="pj-arow" href="#/notater/n/${n.id}"><span class="pj-nic">${SVG.note}</span><span><b>${esc(n.title || 'Uten tittel')}</b><small class="muted">${esc(n.desc || '')}${n.desc ? ' · ' : ''}endret ${esc(fmt((n.updated || n.created || '').slice(0, 10)))}</small></span>${SVG.chev}</a>`).join('') || '<p class="muted pj-empty">Ingen notater ennå. Velg prosjektet i et notat, eller lag et nytt her.</p>'}</div></section>
  </div>`;
}
function bindArchive(p) {
  const b = $('#pj-newmeet');
  if (b) b.onclick = () => {
    const pop = document.createElement('div'); pop.className = 'mt-pop mt more-pop';
    pop.innerHTML = '<div class="pop-h">Nytt møte i prosjektet</div><button type="button" class="pop-i" data-k="fri"><span>Fritt møte</span></button><button type="button" class="pop-i" data-k="teams"><span>Teams-møte</span></button>';
    document.body.appendChild(pop);
    const r = b.getBoundingClientRect(); pop.style.top = (r.bottom + window.scrollY + 6) + 'px'; pop.style.left = Math.max(8, Math.min(r.right - 280, window.innerWidth - 290)) + 'px';
    $$('[data-k]', pop).forEach((x) => x.onclick = () => { pop.remove(); const mm = F.create(x.dataset.k); mm.projectId = p.id; mm.title = p.title; S.saveMeeting(mm); ctx.go(`#/moter/m/${mm.id}/plan`); });
    setTimeout(() => document.addEventListener('click', function off(e) { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('click', off); } }), 0);
  };
}

function closePop() { $$('.mt-pop').forEach((x) => x.remove()); }
function projectMenu(anchor, p) {
  closePop();
  const pop = document.createElement('div');
  pop.className = 'mt-pop mt more-pop';
  pop.innerHTML = `<div class="pop-h">${esc(p.title || 'Prosjekt')}</div>
    ${p.status === 'drom' ? '<button type="button" class="pop-i" data-k="act"><span>Gjør til aktivt prosjekt</span></button>' : '<button type="button" class="pop-i" data-k="drom"><span>Flytt til drømmeprosjekter</span></button>'}
    <button type="button" class="pop-i danger" data-k="del"><span>Slett prosjektet</span></button>`;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(r.right - 280, window.innerWidth - 290)) + 'px';
  const k = (n) => $(`[data-k="${n}"]`, pop);
  if (k('act')) k('act').onclick = () => { closePop(); activate(p, renderProject); };
  if (k('drom')) k('drom').onclick = () => { closePop(); p.status = 'drom'; S.saveProject(p); toast('Flyttet til drømmeprosjekter – oppgavene er skjult fra Oppgaver'); ctx.onChange && ctx.onChange(); renderProject(); };
  k('del').onclick = () => {
    closePop();
    const n = S.projectTasks(p.id).length;
    if (!confirm(`Slette prosjektet «${p.title}»?${n ? ` De ${n} oppgavene blir liggende i Oppgaver uten prosjekt.` : ''} Bildene slettes.`)) return;
    (p.images || []).forEach((im) => api.deleteProjectImage(im.path).catch(() => null));
    S.deleteProject(p.id); cur = null; toast('Prosjektet er slettet'); ctx.go('#/prosjekter');
  };
  setTimeout(() => document.addEventListener('click', function off(e) { if (!pop.contains(e.target)) { closePop(); document.removeEventListener('click', off); } }), 0);
}

// ----- episoder (faste prosjekter) -----
function drawEpisodes() {
  const p = cur, host = $('#pj-eps');
  const u = unit(p);
  const eps = [...(p.episodes || [])].sort((a, b) => (a.status === 'ferdig') - (b.status === 'ferdig') || (a.date || '9').localeCompare(b.date || '9'));
  host.innerHTML = `<div class="row pj-sec-h"><h2>${esc(plural(u))} <span class="muted">${eps.filter((e) => e.status !== 'ferdig').length} planlagt</span></h2><span class="spacer"></span><button class="btn primary or" id="ep-new">+ Ny ${esc(u.toLowerCase())}</button></div>
    <div class="ep-list">${eps.map((e) => {
      const ts = S.projectTasks(p.id, e.id), st = checklistItems(e.doc);
      const n = ts.length + st.length, d = ts.filter((t) => t.done).length + st.filter((x) => x.done).length;
      const x = e.date ? S.parseDay(e.date) : null;
      return `<a class="ep-row ${e.status === 'ferdig' ? 'done' : ''}" href="#/prosjekter/p/${p.id}/e/${e.id}">
        ${x ? `<span class="cal tk-cal"><b>${x.getDate()}</b>${MND[x.getMonth()].slice(0, 3)}</span>` : '<span class="cal tk-cal none">–</span>'}
        <span class="ep-main"><b>${esc(e.title || u)}</b>${n ? `<span class="tk-progrow wide"><span class="tk-prog-pct">${Math.round((d / n) * 100)} %</span><span class="tk-prog"><i style="width:${Math.round((d / n) * 100)}%"></i></span><span class="tk-prog-n">${d}/${n}</span></span>` : ''}</span>
        <span class="ep-st ep-${e.status || 'ide'}">${esc(EP[e.status || 'ide'])}</span>${SVG.chev}</a>`;
    }).join('') || `<p class="muted pj-empty">Ingen ${esc(plural(u).toLowerCase())} ennå. Hver får sin egen plan, delmål og oppgaver.</p>`}</div>`;
  $('#ep-new').onclick = () => {
    const title = (prompt(`Navn på ${u.toLowerCase()}en:`, `${u} ${(p.episodes || []).length + 1}`) || '').trim();
    if (!title) return;
    const e = { id: uid(), title, date: '', status: 'ide', doc: [{ id: uid(), t: 'tekst', html: '' }] };
    p.episodes = [...(p.episodes || []), e]; flush(); S.saveProject(p);
    ctx.go(`#/prosjekter/p/${p.id}/e/${e.id}`);
  };
}
function renderEpisode(epId) {
  const p = cur, e = (p.episodes || []).find((x) => x.id === epId);
  if (!e) { toast('Fant ikke episoden'); return ctx.go(`#/prosjekter/p/${p.id}`); }
  if (!Array.isArray(e.doc) || !e.doc.length) e.doc = [{ id: uid(), t: 'tekst', html: '' }];
  const u = unit(p);
  ctx.root.innerHTML = `<div class="mt pj pj-page">
    <div class="row"><a class="back" href="#/prosjekter/p/${p.id}" style="margin:0">‹ ${esc(p.title || 'Prosjekt')}</a><span class="spacer"></span><span class="mt-saved muted" id="pj-saved">Lagres automatisk</span>
      <button type="button" class="btn danger" id="ep-del">Slett ${esc(u.toLowerCase())}</button></div>
    <section class="mt-card nt-head pj-head st-fast">
      <div class="eyebrow" style="margin:0 0 -4px">${esc(u)} i ${esc(p.title || 'prosjektet')}</div>
      <input type="text" id="ep-title" class="nt-title" maxlength="160" placeholder="Tittel" value="${esc(e.title || '')}">
      <div class="pj-fields">
        <label>Status<select id="ep-status">${Object.entries(EP).map(([k, l]) => `<option value="${k}" ${(e.status || 'ide') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Dato<input type="date" id="ep-date" value="${esc(e.date || '')}"></label>
        ${e.date && e.status !== 'ferdig' ? `<span class="pj-left">${(() => { const d = daysTo(e.date); return d < 0 ? `<b class="late-txt">${-d} dager siden</b>` : d === 0 ? 'I dag' : `${d} dag${d === 1 ? '' : 'er'} igjen`; })()}</span>` : ''}
      </div>
    </section>
    <div id="nt-bar" class="nt-bar"></div>
    <section class="mt-card pj-sec"><div class="row pj-sec-h"><h2>Plan, manus og delmål</h2><span class="muted">Skriv <b>/delmål</b> for en sjekkliste</span></div><div id="ep-doc"></div></section>
    <section class="mt-card pj-sec" id="pj-tasks"></section>
  </div>`;
  mountSharedToolbar($('#nt-bar'));
  $('#ep-title').oninput = (ev) => { e.title = ev.target.value; touch(); };
  $('#ep-status').onchange = (ev) => { e.status = ev.target.value; flush(); S.saveProject(p); };
  $('#ep-date').onchange = (ev) => { e.date = ev.target.value; flush(); S.saveProject(p); renderEpisode(epId); };
  $('#ep-del').onclick = () => {
    const n = S.projectTasks(p.id, e.id).length;
    if (!confirm(`Slette «${e.title || u}»?${n ? ` De ${n} oppgavene blir liggende i prosjektet.` : ''}`)) return;
    S.projectTasks(p.id, e.id).forEach((t) => { delete t.project.ep; S.saveTask(t); });
    p.episodes = p.episodes.filter((x) => x.id !== e.id); S.saveProject(p); ctx.go(`#/prosjekter/p/${p.id}`);
  };
  createDoc($('#ep-doc'), e.doc, { types: DOC_TYPES, names: tasks.nameSuggestions, onChange: touch, pickDate: tasks.pickStepDate });
  tasks.mountProject(ctx, $('#pj-tasks'), { projectId: p.id, ep: e.id, local: true });
}

// ----- kontakter -----
function drawContacts() {
  const p = cur, host = $('#pj-contacts');
  const linked = (p.contacts || []).map(S.getContact).filter(Boolean);
  const free = S.listContacts().filter((c) => !(p.contacts || []).includes(c.id));
  host.innerHTML = `<div class="row pj-sec-h"><h2>Kontakter</h2><span class="spacer"></span>
      <select id="pj-addc" class="pj-addc"><option value="">+ Koble til kontakt</option>${free.map((c) => `<option value="${c.id}">${esc(c.name)}${c.org ? ' – ' + esc(c.org) : ''}</option>`).join('')}<option value="__ny">+ Ny kontakt …</option></select></div>
    <div class="pj-cts">${linked.map((c) => { const s = contacts.consentState(c); return `<div class="pj-ct">
      <span class="pj-ct-main"><b>${esc(c.name)}</b>${c.org ? `<small>${esc(c.org)}</small>` : ''}${s && !s.ok ? `<span class="ct-b ${s.late ? 'late' : 'warn'}">Mangler samtykke</span>` : ''}</span>
      <span class="ct-links">${c.phone ? `<a href="tel:${esc(c.phone.replace(/\s+/g, ''))}">${SVG.phone}<span>${esc(c.phone)}</span></a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${SVG.mail}<span>${esc(c.email)}</span></a>` : ''}</span>
      <button type="button" class="icon" data-unlink="${c.id}" title="Fjern fra prosjektet">${SVG.x}</button></div>`; }).join('') || '<p class="muted pj-empty">Ingen kontakter koblet til. Velg fra kontaktlisten.</p>'}</div>`;
  $('#pj-addc').onchange = (e) => {
    const v = e.target.value; e.target.value = '';
    if (v === '__ny') return newContactModal();
    if (v) { p.contacts = [...(p.contacts || []), v]; S.saveProject(p); drawContacts(); }
  };
  $$('[data-unlink]', host).forEach((b) => b.onclick = () => { p.contacts = p.contacts.filter((x) => x !== b.dataset.unlink); S.saveProject(p); drawContacts(); });
}
function newContactModal() {
  const c = { id: uid(), type: 'bedrift', name: '', org: '', phone: '', email: '', comment: '' };
  const ov = document.createElement('div');
  ov.className = 'pu-modal-bg';
  ov.innerHTML = `<div class="pu-modal ct-modal" role="dialog"><button type="button" class="pu-x" aria-label="Lukk">×</button>
    <div class="row"><h2 style="margin:0">Ny kontakt</h2><span class="spacer"></span><span class="gd-wrap"><button type="button" class="gd-q" aria-label="Personvern (GDPR)">?</button><div class="gd-pop" hidden>${contacts.GDPR_HTML}</div></span></div>
    <div class="ct-form-host"></div>
    <div class="row" style="margin-top:12px"><span class="spacer"></span><button type="button" id="ctm-cancel">Avbryt</button><button type="button" class="primary or" id="ctm-ok">Lagre og koble til</button></div></div>`;
  document.body.appendChild(ov);
  const draw = () => { const h = $('.ct-form-host', ov); h.innerHTML = contacts.formHtml(c); contacts.bindForm(h, c, draw); };
  draw();
  $('.gd-q', ov).onclick = () => { const pp = $('.gd-pop', ov); pp.hidden = !pp.hidden; };
  const close = () => ov.remove();
  $('.pu-x', ov).onclick = close; $('#ctm-cancel', ov).onclick = close;
  $('#ctm-ok', ov).onclick = () => {
    const err = contacts.validate(c); if (err) { toast(err); return; }
    c.by = ctx.me.email; c.created = S.now(); S.saveContact(c);
    cur.contacts = [...(cur.contacts || []), c.id]; S.saveProject(cur);
    close(); toast('Kontakten er lagret og koblet til'); drawContacts();
  };
  $('[data-f="name"]', ov).focus();
}

// ----- bilder (gjøres små før opplasting) -----
async function drawImages() {
  const p = cur, host = $('#pj-images');
  const ims = p.images || [];
  host.innerHTML = `<div class="row pj-sec-h"><h2>Bilder</h2><span class="spacer"></span><label class="btn pj-up">${SVG.img} Legg til bilder<input type="file" accept="image/*" multiple hidden id="pj-file"></label></div>
    <div class="pj-imgs">${ims.map((im) => `<figure class="pj-img" data-path="${esc(im.path)}"><img alt="${esc(im.name || '')}" loading="lazy"><button type="button" class="icon pj-img-x" title="Slett bildet">${SVG.x}</button><figcaption>${esc(im.name || '')}<small>${im.size ? kb(im.size) : ''}</small></figcaption></figure>`).join('') || '<p class="muted pj-empty">Ingen bilder. De gjøres små automatisk (ca. 1600 px, WebP) før de lastes opp.</p>'}</div>`;
  $('#pj-file').onchange = (e) => upload([...e.target.files]);
  $$('.pj-img-x', host).forEach((b) => b.onclick = async () => {
    const path = b.closest('.pj-img').dataset.path;
    if (!confirm('Slette bildet?')) return;
    try { await api.deleteProjectImage(path); } catch (_) { /* finnes kanskje ikke lenger */ }
    p.images = p.images.filter((x) => x.path !== path); S.saveProject(p); drawImages();
  });
  if (!ims.length) return;
  try {
    const urls = await api.projectImageUrls(ims.map((x) => x.path));
    $$('.pj-img', host).forEach((f) => { const u = urls[f.dataset.path]; const img = $('img', f); if (u) { img.src = u; img.onclick = () => lightbox(u); } else f.classList.add('missing'); });
  } catch (e) { console.warn(e); }
}
async function upload(files) {
  const p = cur;
  if (!files.length) return;
  const st = $('#pj-saved'); if (st) st.textContent = `Gjør ${files.length} bilde${files.length === 1 ? '' : 'r'} små …`;
  let before = 0, after = 0, n = 0;
  for (const f of files) {
    try {
      const sm = await shrink(f);
      const path = await api.uploadProjectImage(ctx.house.id, p.id, sm.blob, sm.type, sm.ext);
      p.images = [...(p.images || []), { path, name: f.name.replace(/\.[^.]+$/, ''), w: sm.w, h: sm.h, size: sm.after, at: S.now(), by: ctx.me.email }];
      before += sm.before; after += sm.after; n++;
    } catch (e) {
      console.error(e);
      toast(/bucket|not found|row-level/i.test(e.message || '') ? 'Bilder er ikke satt opp ennå – kjør 009_kontakter_og_prosjekter.sql i Supabase' : `Kunne ikke laste opp ${f.name}`);
    }
  }
  if (n) { S.saveProject(p); toast(`${n} bilde${n === 1 ? '' : 'r'} lagt til · ${kb(before)} → ${kb(after)}`); }
  if (st) st.textContent = 'Lagret';
  drawImages();
}
function lightbox(url) {
  const ov = document.createElement('div');
  ov.className = 'pj-lightbox';
  ov.innerHTML = `<img src="${esc(url)}" alt="">`;
  ov.onclick = () => ov.remove();
  document.body.appendChild(ov);
}
