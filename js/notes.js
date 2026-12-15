// Notater: korte avklaringer og minimøter som ikke hører hjemme i møtene.
// Samme skrivesystem som sakene i møtene (blockdoc), med tittel, kort beskrivelse, personer, avdelinger og mappe.
import * as S from './meetstore.js';
import * as tasks from './tasks.js';
import { createDoc, docToText, docToHtml } from './blockdoc.js';
import { mountSharedToolbar, htmlToPlain } from './richtext.js';
import { pillInput } from './pills.js';
import * as people from './people.js';
import { $, $$, esc, toast, MND } from './ui.js';
import { projectSelect, bindProjectSelect } from './projpick.js';

const TYPES = ['tekst', 'kommentar', 'forslag', 'resultat', 'ansvarlig', 'oppgave', 'tema'];
const FOLDER_COLORS = ['#e8702a', '#2c4f9e', '#2f7d32', '#8e44ad', '#c0392b', '#16a085', '#b7950b', '#5d6d7e'];
const SVG = {
  folder: '<svg class="ico" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  dots: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>',
  chev: '<svg class="ico chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  search: '<svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  trash: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  move: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  edit: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
};

let ctx = null;
let note = null;
let q = '';

const meName = () => ctx.me.display_name || ctx.me.email;
const fColor = (id) => { const i = S.noteFolders().findIndex((f) => f.id === id); return FOLDER_COLORS[Math.max(0, i) % FOLDER_COLORS.length]; };
const folderName = (id) => (S.noteFolders().find((f) => f.id === id) || S.DEFAULT_FOLDER).name;
const shortDate = (iso) => { const d = new Date(iso); return `${d.getDate()}. ${MND[d.getMonth()].slice(0, 3)}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`; };
const noteText = (n) => [n.title, n.desc, ...(n.people || []), ...(n.doc || []).map((e) => [e.title, htmlToPlain(e.html || ''), ...(e.names || [])].join(' '))].join(' ').toLowerCase();
const deps = () => tasks.getDeps();
/** Antall ord i notatet (tittel og beskrivelse teller ikke) */
export const wordCount = (n) => { const t = docToText(n.doc || []).trim(); return t ? t.split(/\s+/).length : 0; };
/** Hvem notatet hører til: «Huset», avdelingens navn, eller '' hvis det mangler */
const scopeName = (n, dd) => n.scope === 'hus' ? 'Huset' : ((dd.find((d) => d.id === (n.depts || [])[0]) || {}).name || '');
const missing = (n) => !(n.scope === 'hus' || (n.depts || []).length) || !(n.people || []).length;
let view = (() => { try { return localStorage.getItem('hb_nt_view') || 'mapper'; } catch { return 'mapper'; } })();
const T = { sort: 'updated', dir: -1, folder: '', dept: '', person: '' };

export async function show(c, sub, param) {
  ctx = c;
  ctx.root.innerHTML = '<div class="loading">Laster …</div>';
  await S.load(ctx.house.id);
  await tasks.loadDeps(ctx.house.id);
  if (param) param = param.split('?')[0];
  if (sub === 'n' && param) {
    if (param === 'ny') { const qs = new URLSearchParams(location.hash.split('?')[1] || ''); const n = S.newNote(qs.get('mappe') || 'diverse', meName()); await prefill(n); if (qs.get('prosjekt')) { n.projectId = qs.get('prosjekt'); S.saveNote(n); } if (qs.get('avd')) { n.depts = [qs.get('avd')]; S.saveNote(n); } return ctx.go(`#/notater/n/${n.id}`); }
    note = S.getNote(param);
    if (!note) { toast('Fant ikke notatet'); return ctx.go('#/notater'); }
    return renderEditor();
  }
  if (sub === 'm' && param) return renderFolder(decodeURIComponent(param));
  renderHome();
}

/** Nytt notat: du selv som person og din hovedavdeling som avdeling (kan endres) */
export async function prefill(n) {
  if (!(n.people || []).length && ctx.me.display_name) n.people = [ctx.me.display_name];
  if (!(n.depts || []).length && !n.scope) { try { const md = (await import('./shell.js')).mainDept(); if (md) n.depts = [md.id]; } catch { /* */ } }
  S.saveNote(n);
}
// ---------- oversikt: mapper ----------
function noteRow(n) {
  const dd = deps();
  return `<div class="nt-row" data-id="${n.id}">
    <a class="nt-main" href="#/notater/n/${n.id}">
      <b>${esc(n.title || 'Uten tittel')}</b>
      ${n.desc ? `<span class="nt-desc">${esc(n.desc)}</span>` : ''}
      <span class="nt-meta">${(n.depts || []).map((id) => { const d = dd.find((x) => x.id === id); return d ? `<span class="nt-dep" style="--dc:${S.deptColor(id, dd)}">${esc(d.name)}</span>` : ''; }).join('')}${(n.people || []).map((p) => `<span class="el-pill">${esc(p)}</span>`).join('')}</span>
    </a>
    <span class="nt-date muted">${shortDate(n.updated || n.created)}</span>
    <button type="button" class="icon nt-dots" data-menu="${n.id}" title="Flere valg" aria-label="Flere valg">${SVG.dots}</button>
  </div>`;
}
function renderHome() {
  const all = S.listNotes();
  const hits = q.trim() ? all.filter((n) => noteText(n).includes(q.trim().toLowerCase())) : null;
  ctx.root.innerHTML = `<div class="mt nt">
    <div class="row"><div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Notater</h1></div><span class="spacer"></span>
      <button type="button" class="btn" id="nt-folder">+ Ny mappe</button><a class="btn primary or" href="#/notater/n/ny">+ Nytt notat</a></div>
    <p class="sub">Korte avklaringer, minimøter og notater som ikke hører hjemme i møtene.</p>
    <div class="nt-bar2"><label class="arch-search">${SVG.search}<input type="search" id="nt-q" placeholder="Søk i notater, personer og tekst" value="${esc(q)}" autocomplete="off"></label>
      <div class="seg nt-view" role="tablist"><button type="button" data-v="mapper" class="${view === 'mapper' ? 'on' : ''}">Mapper</button><button type="button" data-v="tabell" class="${view === 'tabell' ? 'on' : ''}">Tabell</button></div></div>
    ${view === 'tabell' ? tableHtml(hits || all) : hits ? `<section class="mt-sec"><h2>${hits.length} treff</h2>${tableOnly(hits, false)}</section>` : `
    <div class="folders nt-folders">${S.noteFolders().map((f) => {
      const list = all.filter((n) => (n.folder || 'diverse') === f.id);
      return `<a class="folder" href="#/notater/m/${encodeURIComponent(f.id)}" style="--fc:${fColor(f.id)};--fb:color-mix(in srgb, ${fColor(f.id)} 12%, white)">
        <span class="folder-tab"></span><span class="folder-ic">${SVG.folder}</span>
        <span class="folder-t"><b>${esc(f.name)} <span>(${list.length})</span></b><small>${list.length ? 'Sist endret ' + shortDate(list[0].updated) : 'Tom'}</small></span>${SVG.chev}</a>`;
    }).join('')}</div>
    <section class="mt-sec"><h2>Sist endret</h2>${all.length ? tableOnly(all.slice().sort((a, b) => (b.updated || '').localeCompare(a.updated || '')).slice(0, 10), false) : '<div class=\"card empty\">Ingen notater ennå. Trykk «+ Nytt notat».</div>'}
      ${all.length > 10 ? `<button type="button" class="linkbtn nt-all" data-v="tabell">Se alle ${all.length} notater ›</button>` : ''}</section>`}
  </div>`;
  const inp = $('#nt-q');
  inp.oninput = () => { q = inp.value; const pos = inp.selectionStart; renderHome(); const i2 = $('#nt-q'); i2.focus(); i2.setSelectionRange(pos, pos); };
  $('#nt-folder').onclick = newFolder;
  $$('[data-v]').forEach((b) => b.onclick = () => { view = b.dataset.v; try { localStorage.setItem('hb_nt_view', view); } catch { /* */ } renderHome(); });
  bindTable(renderHome);
  bindRows(renderHome);
}
// ---------- tabell: sorter og filtrer ----------
const COLS = [['title', 'Tittel'], ['folder', 'Mappe'], ['scope', 'Avdeling'], ['people', 'Personer'], ['words', 'Ord'], ['updated', 'Sist endret']];
function tableHtml(src) {
  const dd = deps();
  const persons = [...new Set(S.listNotes().flatMap((n) => n.people || []))].sort((a, b) => a.localeCompare(b, 'nb'));
  let list = src.filter((n) => (!T.folder || (n.folder || 'diverse') === T.folder)
    && (!T.dept || (T.dept === 'hus' ? n.scope === 'hus' : T.dept === '-' ? missing(n) : (n.depts || []).includes(T.dept)))
    && (!T.person || (n.people || []).includes(T.person)));
  const key = (n) => ({ title: (n.title || '').toLowerCase(), folder: folderName(n.folder).toLowerCase(), scope: scopeName(n, dd).toLowerCase() || '~', people: (n.people || []).join(', ').toLowerCase() || '~', words: wordCount(n), updated: n.updated || n.created || '' })[T.sort];
  list = list.slice().sort((a, b) => { const x = key(a), y = key(b); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'nb')) * T.dir; });
  const sel = (id, lbl, opts) => `<label class="nt-flt"><span>${lbl}</span><select id="${id}"><option value="">Alle</option>${opts}</select></label>`;
  return `<div class="nt-filters mf-fold">
      ${sel('ntf-folder', 'Mappe', S.noteFolders().map((f) => `<option value="${esc(f.id)}" ${T.folder === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join(''))}
      ${sel('ntf-dept', 'Avdeling', `<option value="hus" ${T.dept === 'hus' ? 'selected' : ''}>Huset</option>${dd.map((d) => `<option value="${d.id}" ${T.dept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}<option value="-" ${T.dept === '-' ? 'selected' : ''}>Mangler avdeling eller person</option>`)}
      ${sel('ntf-person', 'Person', persons.map((p) => `<option ${T.person === p ? 'selected' : ''}>${esc(p)}</option>`).join(''))}
      <span class="spacer"></span><small class="muted">${list.length} notat${list.length === 1 ? '' : 'er'}</small></div>
    ${tableOnly(list, true)}`;
}
/** Selve tabellen (brukes både i tabellvisningen og under «Sist endret») */
function tableOnly(list, sortable) {
  const dd = deps();
  return `<div class="nt-tw"><table class="nt-table${sortable ? ' sortable' : ''}"><colgroup><col><col class="c-f"><col class="c-d"><col class="c-p"><col class="c-w"><col class="c-u"><col class="c-m"></colgroup>
    <thead><tr>${COLS.map(([k, l]) => `<th ${sortable ? `data-sort="${k}"` : ''} class="${sortable && T.sort === k ? 'on' : ''}${k === 'words' || k === 'updated' ? ' num' : ''}">${l}${sortable && T.sort === k ? (T.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}<th></th></tr></thead>
    <tbody>${list.map((n) => `<tr data-open="${n.id}" data-nid="note:${n.id}">
      <td class="nt-tt"><b>${esc(n.title || 'Uten tittel')}</b>${n.desc ? `<small>${esc(n.desc)}</small>` : ''}</td>
      <td><span class="nt-fd" style="--fc:${fColor(n.folder || 'diverse')}">${esc(folderName(n.folder))}</span></td>
      <td>${esc(scopeName(n, dd))}</td>
      <td>${esc((n.people || []).join(', '))}</td>
      <td class="num">${wordCount(n)}</td>
      <td class="num muted">${shortDate(n.updated || n.created)}</td>
      <td class="nt-mcol"><button type="button" class="icon nt-dots" data-menu="${n.id}" title="Flere valg" aria-label="Flere valg">${SVG.dots}</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Ingen notater passer.</td></tr>'}</tbody></table></div>`;
}
function bindTable(re) {
  $$('[data-sort]').forEach((th) => th.onclick = () => { const k = th.dataset.sort; if (T.sort === k) T.dir = -T.dir; else { T.sort = k; T.dir = k === 'updated' || k === 'words' ? -1 : 1; } re(); });
  [['ntf-folder', 'folder'], ['ntf-dept', 'dept'], ['ntf-person', 'person']].forEach(([id, k]) => { const el = $('#' + id); if (el) el.onchange = () => { T[k] = el.value; re(); }; });
  $$('[data-open]').forEach((tr) => tr.onclick = (e) => { if (e.target.closest('[data-menu]')) return; ctx.go(`#/notater/n/${tr.dataset.open}`); });
}
function newFolder() {
  const name = (prompt('Navn på den nye mappen:') || '').trim();
  if (!name) return;
  if (S.noteFolders().some((f) => f.name.toLowerCase() === name.toLowerCase())) return toast(`Det finnes allerede en mappe som heter «${name}»`);
  S.addNoteFolder(name); toast(`Mappen «${name}» er laget`); renderHome();
}
function renderFolder(id) {
  const f = S.noteFolders().find((x) => x.id === id);
  if (!f) return ctx.go('#/notater');
  const list = S.listNotes().filter((n) => (n.folder || 'diverse') === id);
  ctx.root.innerHTML = `<div class="mt nt">
    <a class="back" href="#/notater">‹ Notater</a>
    <div class="folder-head" style="--fc:${fColor(id)};--fb:color-mix(in srgb, ${fColor(id)} 12%, white)"><span class="folder-ic">${SVG.folder}</span><b>${esc(f.name)}</b><span class="mchip">${list.length} notat${list.length === 1 ? '' : 'er'}</span>
      <span class="spacer"></span>${id === 'diverse' ? '' : `<button type="button" class="btn" id="f-ren">${SVG.edit} Gi nytt navn</button><button type="button" class="btn" id="f-del">${SVG.trash} Slett mappe</button>`}
      <a class="btn primary or" href="#/notater/n/ny?mappe=${encodeURIComponent(id)}">+ Nytt notat</a></div>
    <div class="nt-list">${list.map(noteRow).join('') || '<p class="muted">Ingen notater i mappen ennå.</p>'}</div>
  </div>`;
  const ren = $('#f-ren');
  if (ren) ren.onclick = () => { const n = (prompt('Nytt navn på mappen:', f.name) || '').trim(); if (n) { S.renameNoteFolder(id, n); renderFolder(id); } };
  const del = $('#f-del');
  if (del) del.onclick = () => { if (confirm(`Slette mappen «${f.name}»? ${list.length ? `De ${list.length} notatene flyttes til «Diverse».` : ''}`)) { S.deleteNoteFolder(id); toast('Mappen er slettet'); ctx.go('#/notater'); } };
  bindRows(() => renderFolder(id));
}
function bindRows(re) { $$('[data-menu]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); rowMenu(b, S.getNote(b.dataset.menu), re); }); }

// Prikkmeny: Åpne · Endre mappe (nedtrekk) · Slett
function closePop() { $$('.mt-pop').forEach((p) => p.remove()); document.removeEventListener('click', outside); }
function outside(e) { if (!e.target.closest('.mt-pop')) closePop(); }
function rowMenu(anchor, n, re) {
  closePop();
  const pop = document.createElement('div');
  pop.className = 'mt-pop mt more-pop';
  pop.innerHTML = `<div class="pop-h">${esc(n.title || 'Uten tittel')}</div>
    <a class="pop-i" href="#/notater/n/${n.id}">${SVG.edit}<span>Åpne</span></a>
    <button type="button" class="pop-i" data-k="move">${SVG.move}<span>Endre mappe</span></button>
    <div class="pop-move hidden"><select>${S.noteFolders().map((f) => `<option value="${esc(f.id)}" ${f.id === (n.folder || 'diverse') ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></div>
    <button type="button" class="pop-i danger" data-k="del">${SVG.trash}<span>Slett notatet</span></button>`;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(r.right - 280, window.innerWidth - 290)) + 'px';
  $('[data-k="move"]', pop).onclick = () => { const box = $('.pop-move', pop); box.classList.remove('hidden'); const sel = $('select', box); sel.focus(); try { sel.showPicker(); } catch (_) { /* */ } };
  $('.pop-move select', pop).onchange = (e) => { n.folder = e.target.value; S.saveNote(n); closePop(); toast(`Flyttet til «${folderName(n.folder)}»`); re(); };
  $('[data-k="del"]', pop).onclick = () => { closePop(); if (confirm(`Slette notatet «${n.title || 'Uten tittel'}»? Dette kan ikke angres.`)) { S.deleteNote(n.id); toast('Notatet er slettet'); re(); } };
  setTimeout(() => document.addEventListener('click', outside), 0);
}

// ---------- skriving ----------
let saveT = null;
function touch() {
  const st = $('#nt-saved'); if (st) st.textContent = 'Lagrer …';
  clearTimeout(saveT);
  saveT = setTimeout(() => { S.saveNote(note); const s2 = $('#nt-saved'); if (s2) s2.textContent = 'Lagret'; }, 400);
}
function renderEditor(host = ctx.root, inModal = false) {
  const n = note;
  if (!n.doc.length) n.doc.push({ id: Math.random().toString(36).slice(2, 10), t: 'tekst', html: '' });
  const dd = deps();
  host.innerHTML = `<div class="mt nt nt-ed ${inModal ? 'nt-modal' : ''}">
    <div class="row">${inModal ? '<span class="eyebrow" style="margin:0">Notat til oppgaven</span>' : `<a class="back" href="#/notater/m/${encodeURIComponent(n.folder || 'diverse')}" style="margin:0">‹ ${esc(folderName(n.folder))}</a>`}<span class="spacer"></span><span class="mt-saved muted" id="nt-saved">Lagres automatisk</span>
      <button type="button" class="btn sm nt-copy" id="nt-copy" title="Kopierer tittel, beskrivelse og all tekst – notatet endres ikke">Kopier alt</button>
      ${inModal ? '' : `<button type="button" class="icon nt-dots" id="nt-menu" title="Flere valg">${SVG.dots}</button>`}</div>
    <section class="mt-card nt-head">
      <input type="text" id="nt-title" class="nt-title" maxlength="160" placeholder="Tittel" value="${esc(n.title)}">
      <input type="text" id="nt-desc" class="nt-desc-in" maxlength="240" placeholder="Kort beskrivelse – hva gjelder notatet?" value="${esc(n.desc)}">
      <div class="nt-fields">
        <label>Mappe<select id="nt-folder">${S.noteFolders().map((f) => `<option value="${esc(f.id)}" ${f.id === (n.folder || 'diverse') ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}<option value="__ny">+ Ny mappe …</option></select></label>
        <div class="nt-f nt-f-wide nt-scope${n.scope === 'hus' || (n.depts || []).length ? '' : ' need'}"><span>Hører til <em class="nt-req">må velges</em></span><div class="nt-chips">
          <button type="button" class="nt-chip${n.scope === 'hus' ? ' on' : ''}" data-scope="hus">Huset</button>${dd.map((d) => `<button type="button" class="nt-chip${n.scope !== 'hus' && (n.depts || [])[0] === d.id ? ' on' : ''}" data-scope="${d.id}" style="--dc:${S.deptColor(d.id, dd)}">${esc(d.name)}</button>`).join('')}</div></div>
        <label class="nt-proj">Prosjekt${projectSelect(n.projectId)}</label>
        <div class="nt-f nt-f-wide nt-ppl${(n.people || []).length ? '' : ' need'}"><span>Personer <em class="nt-req">minst én</em></span><div id="nt-people"></div></div>
      </div>
      <div class="muted nt-by">${n.by ? `Laget av ${esc(people.name(n.by))} · ` : ''}${shortDate(n.created)}</div>
    </section>
    <div id="nt-bar" class="nt-bar"></div>
    <section class="mt-card nt-body"><div id="nt-doc"></div></section>
  </div>`;
  mountSharedToolbar($('#nt-bar'));
  $('#nt-title').oninput = (e) => { n.title = e.target.value; touch(); };
  $('#nt-desc').oninput = (e) => { n.desc = e.target.value; touch(); };
  $('#nt-folder').onchange = (e) => {
    if (e.target.value === '__ny') {
      const name = (prompt('Navn på den nye mappen:') || '').trim();
      if (!name) { e.target.value = n.folder || 'diverse'; return; }
      n.folder = S.addNoteFolder(name).id; S.saveNote(n); renderEditor(host, inModal); return;
    }
    n.folder = e.target.value; touch();
    const bk = $('.nt-ed .back'); if (bk) { bk.textContent = '‹ ' + folderName(n.folder); bk.href = `#/notater/m/${encodeURIComponent(n.folder)}`; }
  };
  pillInput($('#nt-people'), n.people || [], (list) => { n.people = list; touch(); $('.nt-ppl', host).classList.toggle('need', !list.length); }, { placeholder: 'Skriv navn, trykk Tab', more: 'Navn …', suggest: () => tasks.nameSuggestions() });
  $$('[data-scope]', host).forEach((b) => b.onclick = () => {
    const v = b.dataset.scope;
    if (v === 'hus') { n.scope = 'hus'; n.depts = []; } else { delete n.scope; n.depts = [v]; }
    $$('[data-scope]', host).forEach((x) => x.classList.toggle('on', x === b)); $('.nt-scope', host).classList.remove('need'); touch();
  });
  bindProjectSelect($('.nt-proj select'), n.projectId, (id) => { n.projectId = id || null; touch(); });
  createDoc($('#nt-doc'), n.doc, {
    types: TYPES,
    names: () => [...new Set([...(n.people || []), ...tasks.nameSuggestions()])],
    onChange: touch,
    onTask: (el) => S.syncTaskFromElement({ id: n.id, type: 'note', date: (n.created || '').slice(0, 10) }, n.title || 'Notat', el),
    onTaskRemove: (el) => { if (el.taskId) S.deleteTask(el.taskId); },
  });
  $('#nt-copy').onclick = () => copyNote(n);
  if ($('#nt-menu')) $('#nt-menu').onclick = (e) => { e.stopPropagation(); rowMenu(e.currentTarget, n, () => ctx.go(`#/notater/m/${encodeURIComponent(n.folder || 'diverse')}`)); };
  if (!n.title) $('#nt-title').focus();
}
/** Kopier hele notatet til utklippstavla (ren tekst + formatert), uten å endre det */
async function copyNote(n) {
  const head = [n.title, n.desc].map((x) => (x || '').trim()).filter(Boolean);
  const text = [...head, docToText(n.doc)].filter(Boolean).join('\n\n');
  const html = `${n.title ? `<h2>${esc(n.title)}</h2>` : ''}${n.desc ? `<p><i>${esc(n.desc)}</i></p>` : ''}${docToHtml(n.doc)}`;
  try {
    if (window.ClipboardItem && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
    } else await navigator.clipboard.writeText(text);
    toast('Hele notatet er kopiert');
  } catch {
    // reserve: vis teksten ferdig merket
    const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px'; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Hele notatet er kopiert'); } catch { toast('Kunne ikke kopiere'); } finally { ta.remove(); }
  }
}
/** Lagre det som er skrevet før man går videre */
export function flush() { if (saveT && note) { clearTimeout(saveT); saveT = null; S.saveNote(note); } }

/** Notat i et vindu (fra /notat i en oppgave). onClose(note) kalles når vinduet lukkes. */
export async function openModal(c, noteId, onClose) {
  ctx = c;
  await tasks.loadDeps(ctx.house.id);
  note = S.getNote(noteId);
  if (!note) return;
  const ov = document.createElement('div');
  ov.className = 'pu-modal-bg';
  ov.innerHTML = '<div class="pu-modal nt-modal-box" role="dialog"><button type="button" class="pu-x" aria-label="Lagre og lukk" title="Lagre og lukk">×</button><div class="nt-modal-host"></div><div class="row" style="margin-top:12px"><span class="spacer"></span><button type="button" class="btn primary or" id="nt-modal-done">Lagre og lukk</button></div></div>';
  document.body.appendChild(ov);
  renderEditor($('.nt-modal-host', ov), true);
  const close = () => { flush(); const n = note; ov.remove(); document.removeEventListener('keydown', onKey, true); if (onClose) onClose(n); };
  // notatet lagres hele tiden, så Esc og klikk utenfor lagrer og lukker
  const onKey = (e) => { if (e.key === 'Escape' && ov.isConnected && ![...document.querySelectorAll('.bd-menu, .rt-pop, .tk-dp, .bd-slash')].some((x) => x.offsetParent)) { e.preventDefault(); close(); } };
  document.addEventListener('keydown', onKey, true);
  let down = false;
  ov.addEventListener('mousedown', (e) => { down = e.target === ov; });
  ov.addEventListener('click', (e) => { if (e.target === ov && down) close(); });
  $('.pu-x', ov).onclick = close;
  $('#nt-modal-done', ov).onclick = close;
}
/** Kort visning av et notat (ikon, tittel og utdrag) */
export function snippet(n) {
  const text = (n.doc || []).map((e) => htmlToPlain(e.html || '')).join(' ').replace(/\s+/g, ' ').trim();
  return { title: n.title || 'Notat uten tittel', text: (n.desc || text).slice(0, 110) };
}
