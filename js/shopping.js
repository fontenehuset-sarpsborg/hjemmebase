// HANDLELISTER (del av Innkjøp, migrasjon 027): egne lister man lager og fyller ut i en tabell,
// skriver ut eller laster ned (Excel), gir ansvar (person eller avdeling) og kan gjøre om til oppgave + kalender.
// Oversikten er som notatarkivet: Mapper eller Tabell.
// Lagres i møtelageret (meet_items kind 'handel'), én post per liste:
//   { id, title, folder, owner ('d:<avd-id>' | 'p:<navn>' | ''), due, note, status ('aktiv'|'handlet'),
//     rows: [{ id, item, qty, store, price, url, note, done }], taskId, by, byName, created, updated }
// Mappene: settings.handelFolders (navn). Ønskelista (purchase_items) er det huset ønsker seg på sikt;
// rader flyttes begge veier (høyreklikk på raden / på ønsket).
// Fjernes med: denne fila, fanen i js/purchase.js, 'handel' i js/meetstore.js og
//   delete from public.meet_items where kind = 'handel';
import * as api from './api.js';
import * as S from './meetstore.js';
import * as people from './people.js';
import { popup } from './modal.js';
import { printHtml } from './meetprint.js';
import { $, $$, esc, toast, uid, copyText, MND } from './ui.js';

const DEFAULT_FOLDERS = ['Kjøkken', 'Drift', 'Arrangementer', 'Diverse'];
const FOLDER_COLORS = ['#e8702a', '#2c4f9e', '#2f7d32', '#8e44ad', '#c0392b', '#16a085', '#b7950b', '#5d6d7e'];
const COLS = [['item', 'Vare', 'Hva skal handles?'], ['qty', 'Antall', '2 pk'], ['store', 'Butikk', ''], ['price', 'Ca. pris', 'kr'], ['url', 'Lenke', 'https://'], ['note', 'Merknad', '']];
const SVG = {
  folder: '<svg class="ico" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  dots: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>',
  chev: '<svg class="ico chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  search: '<svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  link: '<svg class="ico" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
};
let ctx = null;
let view = (() => { try { return localStorage.getItem('hb_hl_view') || 'mapper'; } catch { return 'mapper'; } })();
let q = '';
const T = { sort: 'updated', dir: -1, folder: '', owner: '', status: 'aktiv' };

// ---------- hjelpere ----------
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const shortDate = (iso) => { if (!iso) return ''; const d = new Date(iso.length === 10 ? iso + 'T12:00' : iso); return `${d.getDate()}. ${MND[d.getMonth()].slice(0, 3)}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`; };
const num = (s) => { const v = String(s ?? '').replace(/\s|kr/gi, '').replace(',', '.'); return v === '' || isNaN(+v) ? null : +v; };
const kr = (v) => (v == null ? '' : Number(v).toLocaleString('nb-NO', { maximumFractionDigits: 2 }) + ' kr');
const meName = (c) => c.me.display_name || c.me.email;
const deps = (c) => (c.deps || []).filter((d) => !d.archived);
const deptOf = (c, id) => (c.deps || []).find((d) => d.id === id) || null;
const filled = (r) => !!(r.item || '').trim();

export const lists = () => S.listItems('handel').filter((x) => Array.isArray(x.rows));
export const folders = () => {
  const st = S.settings().handelFolders;
  const base = Array.isArray(st) && st.length ? st : DEFAULT_FOLDERS;
  return [...new Set([...base, ...lists().map((l) => l.folder).filter(Boolean)])];
};
const fColor = (f) => FOLDER_COLORS[Math.max(0, folders().indexOf(f)) % FOLDER_COLORS.length];
export function ownerName(c, o) {
  if (!o) return '';
  if (o.startsWith('d:')) { const d = deptOf(c, o.slice(2)); return d ? api.prettyDept(d.name) : ''; }
  return o.slice(2);
}
const ownerOpts = (c, cur) => `<option value="">Ingen ennå</option>
  <optgroup label="Avdeling">${deps(c).map((d) => `<option value="d:${d.id}" ${cur === 'd:' + d.id ? 'selected' : ''}>${esc(api.prettyDept(d.name))}</option>`).join('')}</optgroup>
  <optgroup label="Person">${[...new Set([...people.names(), ...(cur && cur.startsWith('p:') ? [cur.slice(2)] : [])])].sort((a, b) => a.localeCompare(b, 'nb')).map((n) => `<option value="p:${esc(n)}" ${cur === 'p:' + n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>`;
const count = (l) => { const f = l.rows.filter(filled); return { n: f.length, done: f.filter((r) => r.done).length, sum: f.reduce((s, r) => s + (num(r.price) || 0), 0) }; };
const blankRow = () => ({ id: uid(), item: '', qty: '', store: '', price: '', url: '', note: '', done: false });

/** Ny liste (lagres med en gang). */
export function newList(c, p = {}) {
  return S.saveItem('handel', { id: uid(), title: '', folder: 'Diverse', owner: '', due: '', note: '', status: 'aktiv', rows: [], by: c.me.email, byName: meName(c), ...p });
}
/** Eldre enkeltvarer (før lister fantes) samles i én liste. */
function migrateOld(c) {
  const old = S.listItems('handel').filter((x) => !Array.isArray(x.rows));
  if (!old.length) return;
  newList(c, { title: 'Handleliste', rows: old.map((x) => ({ id: uid(), item: x.title || '', qty: x.qty || '', store: x.store || '', price: x.price ?? '', url: x.url || '', note: x.note || '', done: !!x.done })) });
  old.forEach((x) => S.deleteItem('handel', x.id));
}
async function prep(c) {
  ctx = c;
  await S.init(c.house.id);
  try { await people.load(c.house.id); } catch { /* navn er bare forslag */ }
  migrateOld(c);
}

// ---------- oversikt (som notatarkivet) ----------
/** c = { me, house, deps, go, root, sub: '' | 'm/<mappe>' | 'l/<id>', toWish(prefill), onWish(row) } */
export async function render(c) {
  await prep(c);
  const [kind, id] = (c.sub || '').split('/');
  if (kind === 'l') return renderList(decodeURIComponent(id || ''));
  if (kind === 'm') return renderHome(decodeURIComponent(id || ''));
  return renderHome();
}
function renderHome(folder = '') {
  const all = lists();
  const ql = q.trim().toLowerCase();
  const hits = ql ? all.filter((l) => [l.title, l.note, ownerName(ctx, l.owner), ...l.rows.map((r) => `${r.item} ${r.store} ${r.note}`)].join(' ').toLowerCase().includes(ql)) : null;
  const root = ctx.root;
  const inFolder = folder ? all.filter((l) => (l.folder || 'Diverse') === folder) : null;
  root.innerHTML = `<div class="mt hl">
    <div class="nt-bar2"><label class="arch-search">${SVG.search}<input type="search" id="hl-q" placeholder="Søk i handlelister og varer" value="${esc(q)}" autocomplete="off"></label>
      ${folder ? '' : `<div class="seg nt-view" role="tablist"><button type="button" data-v="mapper" class="${view === 'mapper' ? 'on' : ''}">Mapper</button><button type="button" data-v="tabell" class="${view === 'tabell' ? 'on' : ''}">Tabell</button></div>`}
      <button type="button" class="btn" id="hl-folder" data-mob-more="Ny mappe">+ Ny mappe</button></div>
    ${folder ? `<div class="hl-fh"><a href="#/innkjop">Handlelister</a> › <b>${esc(folder)}</b></div>${tableOnly(hits ? hits.filter((l) => l.folder === folder) : inFolder, true)}`
      : view === 'tabell' ? tableHtml(hits || all)
      : hits ? `<section class="mt-sec"><h2>${hits.length} treff</h2>${tableOnly(hits, false)}</section>`
      : `<div class="folders nt-folders">${folders().map((f) => {
          const l = all.filter((x) => (x.folder || 'Diverse') === f).sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
          const act = l.filter((x) => x.status !== 'handlet').length;
          return `<a class="folder" href="#/innkjop/m/${encodeURIComponent(f)}" style="--fc:${fColor(f)};--fb:color-mix(in srgb, ${fColor(f)} 12%, white)">
            <span class="folder-tab"></span><span class="folder-ic">${SVG.folder}</span>
            <span class="folder-t"><b>${esc(f)} <span>(${l.length})</span></b><small>${l.length ? `${act} aktive · sist endret ${shortDate(l[0].updated)}` : 'Tom'}</small></span>${SVG.chev}</a>`;
        }).join('')}</div>
        <section class="mt-sec"><h2>Sist endret</h2>${all.length ? tableOnly(all.slice().sort((a, b) => (b.updated || '').localeCompare(a.updated || '')).slice(0, 10), false) : '<div class=\"card empty\">Ingen handlelister ennå. Trykk «+ Ny handleliste».</div>'}
          ${all.length > 10 ? `<button type="button" class="linkbtn" data-v="tabell">Se alle ${all.length} handlelister ›</button>` : ''}</section>`}
  </div>`;
  const inp = $('#hl-q', root);
  inp.oninput = () => { q = inp.value; const p = inp.selectionStart; renderHome(folder); const i2 = $('#hl-q', ctx.root); i2.focus(); i2.setSelectionRange(p, p); };
  $('#hl-folder', root).onclick = () => newFolder(() => renderHome(folder));
  $$('[data-v]', root).forEach((b) => b.onclick = () => { view = b.dataset.v; try { localStorage.setItem('hb_hl_view', view); } catch { /* */ } renderHome(folder); });
  bindTable(() => renderHome(folder));
}
const TCOLS = [['title', 'Handleliste'], ['folder', 'Mappe'], ['owner', 'Ansvar'], ['n', 'Varer'], ['due', 'Frist'], ['updated', 'Sist endret']];
function tableHtml(src) {
  const owners = [...new Set(lists().map((l) => l.owner).filter(Boolean))];
  const l = src.filter((x) => (!T.folder || (x.folder || 'Diverse') === T.folder) && (!T.owner || (T.owner === '-' ? !x.owner : x.owner === T.owner))
    && (!T.status || (T.status === 'handlet' ? x.status === 'handlet' : x.status !== 'handlet')));
  const sel = (id, lbl, opts, all = 'Alle') => `<label class="nt-flt"><span>${lbl}</span><select id="${id}"><option value="">${all}</option>${opts}</select></label>`;
  return `<div class="nt-filters mf-fold">
      ${sel('hlf-folder', 'Mappe', folders().map((f) => `<option ${T.folder === f ? 'selected' : ''}>${esc(f)}</option>`).join(''))}
      ${sel('hlf-owner', 'Ansvar', owners.map((o) => `<option value="${esc(o)}" ${T.owner === o ? 'selected' : ''}>${esc(ownerName(ctx, o))}</option>`).join('') + `<option value="-" ${T.owner === '-' ? 'selected' : ''}>Mangler ansvar</option>`)}
      ${sel('hlf-status', 'Status', `<option value="aktiv" ${T.status === 'aktiv' ? 'selected' : ''}>Aktive</option><option value="handlet" ${T.status === 'handlet' ? 'selected' : ''}>Handlet</option>`, 'Alle')}
      <span class="spacer"></span><small class="muted">${l.length} handleliste${l.length === 1 ? '' : 'r'}</small></div>
    ${tableOnly(l, true)}`;
}
function tableOnly(l, sortable) {
  const key = (x) => ({ title: (x.title || '').toLowerCase(), folder: (x.folder || '').toLowerCase(), owner: ownerName(ctx, x.owner).toLowerCase() || '~', n: count(x).n, due: x.due || '9999', updated: x.updated || x.created || '' })[T.sort];
  if (sortable) l = l.slice().sort((a, b) => { const x = key(a), y = key(b); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'nb')) * T.dir; });
  return `<div class="nt-tw"><table class="nt-table hl-table${sortable ? ' sortable' : ''}"><colgroup><col><col class="c-f"><col class="c-d"><col class="c-w"><col class="c-u"><col class="c-u"><col class="c-m"></colgroup>
    <thead><tr>${TCOLS.map(([k, lb]) => `<th ${sortable ? `data-sort="${k}"` : ''} class="${sortable && T.sort === k ? 'on' : ''}${['n', 'due', 'updated'].includes(k) ? ' num' : ''}">${lb}${sortable && T.sort === k ? (T.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}<th></th></tr></thead>
    <tbody>${l.map((x) => { const c = count(x); return `<tr data-open="${x.id}" class="${x.status === 'handlet' ? 'hl-done' : ''}">
      <td class="nt-tt"><b>${esc(x.title || 'Uten navn')}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</td>
      <td><span class="nt-fd" style="--fc:${fColor(x.folder || 'Diverse')}">${esc(x.folder || 'Diverse')}</span></td>
      <td>${esc(ownerName(ctx, x.owner))}</td>
      <td class="num">${x.status === 'handlet' ? '<span class="hl-ok">Handlet</span>' : c.n ? `${c.done}/${c.n}` : '0'}</td>
      <td class="num ${x.due && x.due < today() && x.status !== 'handlet' ? 'hl-late' : ''}">${x.due ? shortDate(x.due) : ''}</td>
      <td class="num muted">${shortDate(x.updated || x.created)}</td>
      <td class="nt-mcol"><button type="button" class="icon nt-dots" data-menu="${x.id}" title="Flere valg" aria-label="Flere valg">${SVG.dots}</button></td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">Ingen handlelister her ennå.</td></tr>'}</tbody></table></div>`;
}
function bindTable(re) {
  const root = ctx.root;
  $$('[data-sort]', root).forEach((th) => th.onclick = () => { const k = th.dataset.sort; if (T.sort === k) T.dir = -T.dir; else { T.sort = k; T.dir = k === 'updated' ? -1 : 1; } re(); });
  [['hlf-folder', 'folder'], ['hlf-owner', 'owner'], ['hlf-status', 'status']].forEach(([id, k]) => { const el = $('#' + id, root); if (el) el.onchange = () => { T[k] = el.value; re(); }; });
  $$('[data-open]', root).forEach((tr) => {
    const l = S.getItem('handel', tr.dataset.open);
    tr.onclick = (e) => { if (e.target.closest('[data-menu]')) return; ctx.go(`#/innkjop/l/${l.id}`); };
    tr.oncontextmenu = (e) => { e.preventDefault(); listMenu(e.clientX, e.clientY, l, re); };
    $('[data-menu]', tr).onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); listMenu(r.right - 230, r.bottom + 4, l, re); };
  });
}
function listMenu(x0, y0, l, re) {
  ctxMenu(x0, y0, l.title || 'Handleliste', [
    ['Åpne', () => ctx.go(`#/innkjop/l/${l.id}`)],
    [l.status === 'handlet' ? 'Merk som aktiv' : 'Merk som handlet', () => { l.status = l.status === 'handlet' ? 'aktiv' : 'handlet'; S.saveItem('handel', l); re(); }],
    ['Flytt til mappe …', () => pickFolder(l, re)],
    ['Lag kopi', () => { const n = newList(ctx, { title: `${l.title || 'Handleliste'} (kopi)`, folder: l.folder, owner: l.owner, note: l.note, rows: l.rows.map((r) => ({ ...r, id: uid(), done: false })) }); ctx.go(`#/innkjop/l/${n.id}`); }],
    ['Skriv ut', () => printList(l)],
    ['Last ned (Excel)', () => exportXlsx(l)],
    ['Slett', () => { if (!confirm(`Slette handlelista «${l.title || 'Uten navn'}»?`)) return; S.deleteItem('handel', l.id); toast('Slettet'); re(); }, 'danger-txt'],
  ]);
}
function newFolder(after) {
  const name = (prompt('Navn på den nye mappen:') || '').trim();
  if (!name) return;
  if (folders().some((f) => f.toLowerCase() === name.toLowerCase())) return toast(`Det finnes allerede en mappe som heter «${name}»`);
  const st = S.settings(); st.handelFolders = [...folders(), name]; S.saveSettings();
  toast(`Mappen «${name}» er laget`); after && after();
}
function pickFolder(l, re) {
  const p = popup({ title: 'Flytt til mappe', cls: 'kp-form', body: `<label>Mappe<select id="pf-f">${folders().map((f) => `<option ${f === l.folder ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>`,
    foot: '<span class="spacer"></span><button type="button" class="btn" id="pf-x">Avbryt</button><button type="button" class="btn primary or" id="pf-ok">Flytt</button>' });
  $('#pf-x', p.el).onclick = () => p.close();
  $('#pf-ok', p.el).onclick = () => { l.folder = $('#pf-f', p.el).value; S.saveItem('handel', l); p.close(); re(); };
}

// ---------- én handleliste: tabell ----------
function renderList(id) {
  const l = S.getItem('handel', id);
  const root = ctx.root;
  if (!l || !Array.isArray(l.rows)) { root.innerHTML = '<p class="muted">Fant ikke handlelista. Den kan være slettet.</p><a href="#/innkjop">‹ Til handlelistene</a>'; return; }
  if (!l.rows.length || filled(l.rows[l.rows.length - 1])) l.rows.push(blankRow());
  let saveT = null;
  const save = (now) => {
    clearTimeout(saveT);
    const go = () => { S.saveItem('handel', { ...l, rows: l.rows.filter(filled) }); const s = $('#hl-saved', root); if (s) s.textContent = 'Lagret'; };
    if (now) go(); else { const s = $('#hl-saved', root); if (s) s.textContent = 'Lagrer …'; saveT = setTimeout(go, 500); }
  };
  const draw = () => {
    const c = count(l);
    root.innerHTML = `<div class="mt hl hl-one">
      <div class="hl-fh"><a href="#/innkjop">Handlelister</a> › <a href="#/innkjop/m/${encodeURIComponent(l.folder || 'Diverse')}">${esc(l.folder || 'Diverse')}</a></div>
      <div class="mt-card hl-head">
        <input type="text" class="hl-title" id="hl-title" maxlength="140" value="${esc(l.title)}" placeholder="Navn på handlelista, f.eks. Julebord 18.12.">
        <div class="hl-meta">
          <label>Mappe<select id="hl-fold">${folders().map((f) => `<option ${f === (l.folder || 'Diverse') ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
          <label>Ansvar<select id="hl-owner">${ownerOpts(ctx, l.owner)}</select></label>
          <label>Handles innen<input type="date" id="hl-due" value="${esc(l.due || '')}"></label>
          <label>Status<select id="hl-status"><option value="aktiv" ${l.status !== 'handlet' ? 'selected' : ''}>Aktiv</option><option value="handlet" ${l.status === 'handlet' ? 'selected' : ''}>Handlet</option></select></label>
        </div>
        <textarea id="hl-note" rows="1" maxlength="1000" placeholder="Notat til den som handler (valgfritt)">${esc(l.note || '')}</textarea>
        ${l.taskId ? `<p class="hl-task">✓ Er en oppgave${l.taskDue ? ` med frist ${shortDate(l.taskDue)}` : ''}. <a href="#/oppgaver">Til oppgaver ›</a></p>` : ''}
      </div>
      <div class="row hl-acts"><span class="muted" id="hl-sum"></span><span class="muted hl-saved" id="hl-saved"></span><span class="spacer"></span>
        <button type="button" class="btn" id="hl-copy" data-mob-more="Kopier som tekst">Kopier</button>
        <button type="button" class="btn" id="hl-print" data-mob-more="Skriv ut">Skriv ut</button>
        <button type="button" class="btn" id="hl-xlsx" data-mob-more="Last ned (Excel)">Last ned</button>
        <button type="button" class="btn primary or" id="hl-task">${l.taskId ? 'Endre oppgaven' : 'Sett som oppgave'}</button></div>
      <div class="hl-tw"><table class="hl-grid">
        <thead><tr><th class="hl-ckc" title="Handlet">✓</th>${COLS.map(([k, lb]) => `<th class="hl-c-${k}">${lb}</th>`).join('')}<th></th></tr></thead>
        <tbody>${l.rows.map((r, i) => `<tr data-r="${r.id}" class="${r.done ? 'done' : ''}">
          <td class="hl-ckc"><label class="sh-ck"><input type="checkbox" ${r.done ? 'checked' : ''} ${filled(r) ? '' : 'disabled'} aria-label="Handlet"><span></span></label></td>
          ${COLS.map(([k, , ph]) => `<td class="hl-c-${k}">${k === 'url' && r.url && /^https?:/i.test(r.url) ? `<a class="hl-go" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" title="Åpne lenken">${SVG.link}</a>` : ''}<input type="text" data-k="${k}" value="${esc(r[k] ?? '')}" placeholder="${i === l.rows.length - 1 ? esc(ph) : ''}" ${k === 'price' ? 'inputmode="decimal"' : ''} aria-label="${esc(COLS.find((x) => x[0] === k)[1])}"></td>`).join('')}
          <td class="hl-x">${filled(r) ? `<button type="button" class="icon" data-rm title="Mer" aria-label="Mer">${SVG.dots}</button>` : ''}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="muted hl-tip">Skriv rett i tabellen. Enter går til neste linje, og en ny linje kommer av seg selv. Høyreklikk på en vare for å flytte den til ønskelista.</p>
    </div>`;
    bind(); sumLine();
  };
  const sumLine = () => { const c = count(l); const s = $('#hl-sum', root); if (s) s.textContent = `${c.n} ${c.n === 1 ? 'vare' : 'varer'}${c.done ? ` · ${c.done} handlet` : ''}${c.sum ? ` · ca. ${kr(c.sum)}` : ''}`; };
  const focusCell = (ri, k) => { const tr = $$('tbody tr', root)[ri]; const inp = tr && $(`input[data-k="${k}"]`, tr); if (inp) { inp.focus(); inp.select(); } };
  function bind() {
    $('#hl-title', root).oninput = (e) => { l.title = e.target.value; save(); };
    const nt = $('#hl-note', root);
    const grow = () => { nt.style.height = 'auto'; nt.style.height = nt.scrollHeight + 2 + 'px'; };
    nt.oninput = () => { l.note = nt.value; grow(); save(); }; if (l.note) grow();
    $('#hl-fold', root).onchange = (e) => { l.folder = e.target.value; save(true); draw(); };
    $('#hl-owner', root).onchange = (e) => { l.owner = e.target.value; save(true); };
    $('#hl-due', root).onchange = (e) => { l.due = e.target.value; save(true); };
    $('#hl-status', root).onchange = (e) => { l.status = e.target.value; if (l.status === 'handlet') l.rows.forEach((r) => { if (filled(r)) r.done = true; }); save(true); draw(); };
    $('#hl-copy', root).onclick = () => copyText(textOf(l), 'Handlelista er kopiert');
    $('#hl-print', root).onclick = () => printList(l);
    $('#hl-xlsx', root).onclick = () => exportXlsx(l);
    $('#hl-task', root).onclick = () => setAsTask(ctx, l, draw);
    $$('tbody tr', root).forEach((tr, ri) => {
      const r = l.rows.find((x) => x.id === tr.dataset.r);
      $$('input[data-k]', tr).forEach((inp) => {
        inp.oninput = () => {
          r[inp.dataset.k] = inp.value;
          if (ri === l.rows.length - 1 && filled(r)) {
            l.rows.push(blankRow()); const k = inp.dataset.k, p = inp.selectionStart; save(); draw();
            const i2 = $(`tbody tr:nth-child(${ri + 1}) input[data-k="${k}"]`, root); if (i2) { i2.focus(); i2.setSelectionRange(p, p); }
            return;
          }
          if (inp.dataset.k === 'price' || inp.dataset.k === 'item') sumLine();
          save();
        };
        inp.onkeydown = (e) => {
          const k = inp.dataset.k, ci = COLS.findIndex((c) => c[0] === k);
          if (e.key === 'Enter') { e.preventDefault(); focusCell(Math.min(ri + 1, l.rows.length - 1), e.shiftKey ? k : 'item'); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); focusCell(Math.min(ri + 1, l.rows.length - 1), k); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); focusCell(Math.max(ri - 1, 0), k); }
          else if (e.key === 'Tab' && !e.shiftKey && ci === COLS.length - 1 && ri < l.rows.length - 1) { e.preventDefault(); focusCell(ri + 1, 'item'); }
        };
        inp.onblur = () => { if (inp.dataset.k === 'url' && (r.url || '').trim() && !/^https?:\/\//i.test(r.url)) { r.url = 'https://' + r.url.trim(); inp.value = r.url; save(); } };
      });
      const ck = $('input[type=checkbox]', tr);
      ck.onchange = () => { r.done = ck.checked; tr.classList.toggle('done', r.done); sumLine(); save(true); };
      tr.oncontextmenu = (e) => { if (!filled(r)) return; e.preventDefault(); rowMenu(e.clientX, e.clientY, r); };
      const m = $('[data-rm]', tr); if (m) m.onclick = (e) => { const b = e.currentTarget.getBoundingClientRect(); rowMenu(b.right - 220, b.bottom + 4, r); };
    });
  }
  function rowMenu(x0, y0, r) {
    ctxMenu(x0, y0, r.item, [
      ['Flytt til ønskelista', async () => { const ok = await rowToWish(ctx, l, r); if (ok) { l.rows = l.rows.filter((x) => x.id !== r.id); save(true); draw(); } }],
      [r.done ? 'Ikke handlet likevel' : 'Merk som handlet', () => { r.done = !r.done; save(true); draw(); }],
      ['Sett inn linje over', () => { const i = l.rows.indexOf(r); l.rows.splice(i, 0, blankRow()); draw(); focusCell(i, 'item'); }],
      ['Slett linjen', () => { l.rows = l.rows.filter((x) => x.id !== r.id); save(true); draw(); }, 'danger-txt'],
    ]);
  }
  draw();
  if (!l.title) setTimeout(() => { const t = $('#hl-title', root); if (t) t.focus(); }, 30);
}

// ---------- ny handleliste (popup, også Ctrl/⌘+klikk på Innkjøp) ----------
/** Øverst velges Handleliste eller Ønskeliste. Velger du Ønskeliste, åpner c.toWish({ name }) ønske-skjemaet. */
export async function openNew(c, pre = {}) {
  await prep(c);
  let shared = false; try { shared = (await import('./deptmsg.js')).isShared(c.me); } catch { /* */ }  // fellesbruker: skriv navnet (UX 19.12)
  const body = `${c.toWish ? `<div class="seg sh-which" role="tablist"><button type="button" class="on" data-w="handel">Handleliste</button><button type="button" data-w="onske">Ønskeliste</button></div>
      <p class="muted sh-which-t">En handleliste fylles ut som en tabell og kan skrives ut eller lastes ned. Ønskelista er det huset ønsker seg på sikt, med pris, prioritet og budsjett.</p>` : ''}
    <label>Navn på handlelista<input type="text" id="hn-t" maxlength="140" value="${esc(pre.title || '')}" placeholder="F.eks. Julebord 18.12. eller Ukeshandel uke 51"></label>
    ${shared ? '<label>Navnet ditt<input type="text" id="hn-n" maxlength="60" placeholder="Må fylles ut, så vi vet hvem som laget lista"></label>' : ''}
    <details class="sh-more"${pre.folder || pre.owner ? ' open' : ''}><summary>Flere valg (mappe, ansvar, dato)</summary>
    <div class="sh-2"><label>Mappe<select id="hn-f">${folders().map((f) => `<option ${f === (pre.folder || 'Diverse') ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
      <label>Ansvar<select id="hn-o">${ownerOpts(c, pre.owner || '')}</select></label></div>
    <label>Handles innen (valgfritt)<input type="date" id="hn-d" value=""></label></details>`;
  const p = popup({ title: 'Ny handleliste', body, cls: 'kp-form sh-pop', foot: '<span class="spacer"></span><button type="button" class="btn" id="hn-x">Avbryt</button><button type="button" class="btn primary or" id="hn-ok">Lag handlelista</button>' });
  const box = p.el;
  $$('[data-w]', box).forEach((b) => b.onclick = () => { if (b.dataset.w !== 'onske') return; const name = $('#hn-t', box).value.trim(); p.close(true); c.toWish({ name }); });
  $('#hn-x', box).onclick = () => p.close();
  const ok = () => {
    const nm = shared ? ($('#hn-n', box).value || '').trim() : '';
    if (shared && !nm) { import('./deptmsg.js').then((m) => m.fieldErr($('#hn-n', box), 'Skriv navnet ditt, så vi vet hvem som laget lista.')); return; }
    const l = newList(c, { ...(nm ? { byName: nm } : {}), title: $('#hn-t', box).value.trim(), folder: $('#hn-f', box).value, owner: $('#hn-o', box).value, due: $('#hn-d', box).value });
    p.close(true); c.go(`#/innkjop/l/${l.id}`);
  };
  $('#hn-ok', box).onclick = ok;
  $('#hn-t', box).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } };
  setTimeout(() => $('#hn-t', box).focus(), 40);
}

// ---------- sett som oppgave (+ kalender) ----------
async function setAsTask(c, l, after) {
  const t = l.taskId ? S.listTasks().find((x) => x.id === l.taskId) : null;
  const body = `<p class="muted" style="margin:0 0 12px">Oppgaven får lenke til handlelista og varene som tekst, og vises under Oppgaver.</p>
    <label>Hvem har ansvaret?<select id="st-o">${ownerOpts(c, l.owner)}</select></label>
    <div class="sh-2"><label>Frist<input type="date" id="st-d" value="${esc((t && t.due) || l.due || today())}"></label>
      <label>Tittel på oppgaven<input type="text" id="st-t" maxlength="140" value="${esc((t && t.title) || `Handle: ${l.title || 'handleliste'}`)}"></label></div>
    <label class="check"><input type="checkbox" id="st-cal" ${t ? '' : 'checked'}> Legg den også i kalenderen (du ser over før den lagres)</label>`;
  const p = popup({ title: t ? 'Endre oppgaven' : 'Sett som oppgave', cls: 'kp-form', body, foot: '<span class="spacer"></span><button type="button" class="btn" id="st-x">Avbryt</button><button type="button" class="btn primary or" id="st-ok">Lagre oppgaven</button>' });
  const box = p.el;
  $('#st-x', box).onclick = () => p.close();
  $('#st-ok', box).onclick = async () => {
    const owner = $('#st-o', box).value, due = $('#st-d', box).value, title = $('#st-t', box).value.trim() || `Handle: ${l.title}`;
    const d = owner.startsWith('d:') ? deptOf(c, owner.slice(2)) : null;
    const rows = l.rows.filter(filled);
    const html = `<p><a href="#/innkjop/l/${l.id}">Åpne handlelista «${esc(l.title || 'Handleliste')}»</a></p>${l.note ? `<p>${esc(l.note)}</p>` : ''}<ul>${rows.map((r) => `<li>${r.qty ? esc(r.qty) + ' ' : ''}${esc(r.item)}${r.store ? ` (${esc(r.store)})` : ''}</li>`).join('')}</ul>`;
    const task = { ...(t || { id: uid(), steps: [], notes: [], done: false }), title, html, due, who: owner ? [ownerName(c, owner)] : [], dept: d ? d.id : '', handel: l.id };
    S.saveTask(task);
    Object.assign(l, { owner, due: l.due || due, taskId: task.id, taskDue: due });
    S.saveItem('handel', { ...l, rows: l.rows.filter(filled) });
    const cal = $('#st-cal', box).checked;
    p.close(true);
    toast(t ? 'Oppgaven er endret' : 'Lagt inn som oppgave');
    after && after();
    if (cal) {
      try {
        const calm = await import('./calendar.js');
        const text = [`Handleliste: ${l.title || ''}`, ownerName(c, owner) ? `Ansvar: ${ownerName(c, owner)}` : '', l.note || '', '', ...rows.map((r) => `☐ ${r.qty ? r.qty + ' ' : ''}${r.item}${r.store ? ` (${r.store})` : ''}`), '', `Åpne i Kontor: ${location.origin}${location.pathname}#/innkjop/l/${l.id}`].join('\n').replace(/\n{3,}/g, '\n\n');
        calm.quickNew(c, 'annet', () => null, { title, body: text, date: due });
      } catch (e) { console.error(e); toast('Fikk ikke åpnet kalenderen'); }
    }
  };
}

// ---------- flytt mellom handleliste og ønskeliste ----------
async function rowToWish(c, l, r) {
  const d = l.owner && l.owner.startsWith('d:') ? deptOf(c, l.owner.slice(2)) : null;
  const p = num(r.price);
  const qn = parseInt(String(r.qty || '').replace(/[^\d]/g, ''), 10);
  try {
    const saved = await api.piSave(c.house.id, {
      name: r.item.slice(0, 300), description: r.note || '', product_url: /^https?:\/\//i.test(r.url || '') ? r.url : '', image_url: '',
      quantity: qn > 0 ? qn : 1, priority: 5, price_ex: p == null ? null : Math.round((p / 1.25) * 100) / 100,
      department: d ? d.name : '', proposed_by: meName(c), status: 'aktiv', updated_by: meName(c),
    });
    if (c.onWish) c.onWish(saved);
    toast('Flyttet til ønskelista');
    return true;
  } catch (e) { console.error(e); toast('Kunne ikke flytte: ' + e.message); return false; }
}
/** Ønske → handleliste: velg liste (eller ny). Gir lista når raden er lagt inn (null = avbrutt); kalleren sletter ønsket. */
export async function wishToList(c, it) {
  await prep(c);
  const act = lists().filter((x) => x.status !== 'handlet').sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
  return new Promise((res) => {
    let done = false;
    const p = popup({ title: 'Flytt til handleliste', cls: 'kp-form', onClose: () => { if (!done) res(null); }, body: `<p class="muted" style="margin:0 0 12px">«${esc(it.name)}» flyttes fra ønskelista til handlelista du velger.</p>
      <label>Handleliste<select id="wl-l">${act.map((x) => `<option value="${x.id}">${esc(x.title || 'Uten navn')} · ${esc(x.folder || 'Diverse')}</option>`).join('')}<option value="">+ Ny handleliste …</option></select></label>
      <label id="wl-nl" ${act.length ? 'hidden' : ''}>Navn på ny handleliste<input type="text" id="wl-n" maxlength="140" value="${esc(it.department ? 'Innkjøp ' + it.department : '')}"></label>`,
      foot: '<span class="spacer"></span><button type="button" class="btn" id="wl-x">Avbryt</button><button type="button" class="btn primary or" id="wl-ok">Flytt</button>' });
    const box = p.el;
    const sel = $('#wl-l', box);
    sel.onchange = () => { $('#wl-nl', box).hidden = !!sel.value; };
    $('#wl-x', box).onclick = () => { p.close(true); res(null); done = true; };
    $('#wl-ok', box).onclick = () => {
      const d = (c.deps || []).find((y) => y.name.toLocaleLowerCase('nb') === String(it.department || '').toLocaleLowerCase('nb'));
      const l = sel.value ? S.getItem('handel', sel.value) : newList(c, { title: $('#wl-n', box).value.trim() || it.name, owner: d ? 'd:' + d.id : '' });
      const inc = it.price_ex == null ? '' : String(Math.round(Number(it.price_ex) * 1.25 * (it.quantity || 1) * 100) / 100);
      l.rows = [...l.rows.filter(filled), { id: uid(), item: it.name, qty: it.quantity > 1 ? String(it.quantity) : '', store: '', price: inc, url: it.product_url || '', note: it.description || '', done: false }];
      S.saveItem('handel', l);
      done = true; p.close(true); res(l);
    };
  });
}
/** Ny liste med varer (f.eks. fra kjøkkenets handleliste). */
export function listFromLines(c, title, lines, p = {}) {
  return newList(c, { title, rows: lines.map((t) => ({ ...blankRow(), item: t })), ...p });
}

// ---------- høyreklikk-meny ----------
export function ctxMenu(x0, y0, head, items) {
  document.querySelectorAll('.cal-ctx').forEach((e) => e.remove());
  const el = document.createElement('div'); el.className = 'cal-ctx sh-ctx'; el.setAttribute('role', 'menu');
  el.innerHTML = `<div class="cal-ctx-h">${esc(head)}</div>${items.map(([lb, , cls], i) => `<button type="button" role="menuitem" data-i="${i}" class="${cls || ''}">${esc(lb)}</button>`).join('')}`;
  document.body.appendChild(el);
  el.style.left = `${Math.max(8, Math.min(x0, innerWidth - el.offsetWidth - 8))}px`; el.style.top = `${Math.max(8, Math.min(y0, innerHeight - el.offsetHeight - 8))}px`;
  $$('button', el).forEach((b) => b.onclick = () => { el.remove(); items[+b.dataset.i][1](); });
  setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!el.contains(e.target)) { el.remove(); document.removeEventListener('pointerdown', off, true); } }, true), 0);
}

// ---------- eksport ----------
function textOf(l) {
  const rows = l.rows.filter(filled);
  return [l.title || 'Handleliste', l.note || '', ...rows.map((r) => `${r.done ? '☑' : '☐'} ${r.qty ? r.qty + ' ' : ''}${r.item}${r.store ? ` (${r.store})` : ''}${r.note ? ` – ${r.note}` : ''}`)].filter(Boolean).join('\n');
}
export function printList(l) {
  const rows = l.rows.filter(filled);
  const c = count(l);
  const html = `<div class="mp"><div class="mp-page hl-print"><div class="hp-h"><h1>${esc(l.title || 'Handleliste')}</h1>
    <p>${[ownerName(ctx, l.owner) && `Ansvar: ${esc(ownerName(ctx, l.owner))}`, l.due && `Handles innen ${esc(shortDate(l.due))}`, esc(ctx.house.name || '')].filter(Boolean).join(' · ')}</p>${l.note ? `<p class="hp-n">${esc(l.note)}</p>` : ''}</div>
    <table><thead><tr><th class="b"></th><th>Vare</th><th>Antall</th><th>Butikk</th><th class="r">Ca. pris</th><th>Merknad</th></tr></thead>
    <tbody>${rows.map((r) => `<tr><td class="b"><span>${r.done ? '✓' : ''}</span></td><td><b>${esc(r.item)}</b></td><td>${esc(r.qty || '')}</td><td>${esc(r.store || '')}</td><td class="r">${num(r.price) != null ? esc(kr(num(r.price))) : ''}</td><td>${esc(r.note || '')}</td></tr>`).join('')}
    ${Array.from({ length: Math.max(0, 4 - rows.length) }, () => '<tr><td class="b"><span></span></td><td></td><td></td><td></td><td></td><td></td></tr>').join('')}</tbody>
    ${c.sum ? `<tfoot><tr><td></td><td colspan="3">Sum (ca.)</td><td class="r"><b>${esc(kr(c.sum))}</b></td><td></td></tr></tfoot>` : ''}</table></div></div>`;
  printHtml(html, l.title || 'Handleliste', `@page { size: A4; margin: 0; }
    .hl-print{padding:16mm 16mm;font-family:'Jost',Arial,sans-serif;color:#1d1d1b}.hp-h h1{margin:0;font-size:22pt}.hp-h p{color:#666;margin:1.5mm 0 0;font-size:10.5pt}.hp-h .hp-n{color:#1d1d1b}
    .hl-print table{width:100%;border-collapse:collapse;margin-top:7mm;font-size:11pt}.hl-print th{text-align:left;font-size:9pt;text-transform:uppercase;letter-spacing:.5pt;color:#777;border-bottom:.4mm solid #333;padding:1.5mm 2mm}
    .hl-print td{border-bottom:.2mm solid #ccc;padding:2.6mm 2mm;vertical-align:top}.hl-print .r{text-align:right;white-space:nowrap}.hl-print td.b,.hl-print th.b{width:7mm;padding-left:0}
    .hl-print td.b span{display:inline-block;width:4.6mm;height:4.6mm;border:.4mm solid #555;border-radius:1mm;text-align:center;line-height:4.4mm;font-size:9pt}.hl-print tfoot td{border-bottom:0;padding-top:3mm}`);
}
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Fikk ikke lastet ' + src)); document.head.appendChild(s); });
}
export async function exportXlsx(l) {
  try {
    if (!window.XLSX) await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
    const X = window.XLSX;
    const rows = l.rows.filter(filled).map((r) => ({ Handlet: r.done ? 'Ja' : '', Vare: r.item, Antall: r.qty || '', Butikk: r.store || '', 'Ca. pris (kr)': num(r.price), Lenke: r.url || '', Merknad: r.note || '' }));
    const ws = X.utils.aoa_to_sheet([[l.title || 'Handleliste'], [[ownerName(ctx, l.owner) && `Ansvar: ${ownerName(ctx, l.owner)}`, l.due && `Handles innen ${l.due}`].filter(Boolean).join(' · ')], []]);
    X.utils.sheet_add_json(ws, rows, { origin: 'A4' });
    const c = count(l); if (c.sum) X.utils.sheet_add_aoa(ws, [[], ['', 'Sum (ca.)', '', '', c.sum]], { origin: -1 });
    ws['!cols'] = [8, 36, 10, 16, 12, 36, 36].map((w) => ({ wch: w }));
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Handleliste');
    X.writeFile(wb, `${(l.title || 'Handleliste').replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'Handleliste'}.xlsx`);
  } catch (e) { console.error(e); toast('Fikk ikke laget Excel-fila: ' + e.message); }
}
