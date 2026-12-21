// Innkjøp i faner: Handleliste (js/shopping.js, det som skal kjøpes nå), Ønskeliste (felles liste med budsjett,
// det huset ønsker seg på sikt), Nye ønsker (fra QR-skjema) og Til nettsiden (offentlig ønskeliste).
// Priser lagres eks. mva (price_ex) og vises inkl. 25 % mva.
import * as api from './api.js';
import { prettyDept } from './api.js';
import { guard } from './modal.js';
import { printHtml } from './meetprint.js';
import * as SH from './shopping.js';  // HANDLELISTE
import { $, $$, esc, toast, copyText, safe } from './ui.js';

// ---------- regler (samme som i den gamle innkjøpsportalen) ----------
export const withVat = (ex) => (ex == null ? null : Math.round(ex * 125) / 100);
export const exVat = (inc) => (inc == null ? null : Math.round((inc / 1.25) * 10000) / 10000);
const lineEx = (it) => (it.price_ex == null ? 0 : Number(it.price_ex) * (it.quantity || 1));
const lineInc = (it) => (it.price_ex == null ? 0 : Math.round(withVat(Number(it.price_ex)) * (it.quantity || 1) * 100) / 100);
const hasDiscount = (it) => it.original_price_ex != null && it.price_ex != null && Number(it.original_price_ex) > Number(it.price_ex);
export const prioGroup = (p) => (p >= 9 ? 'Svært høy' : p >= 7 ? 'Høy' : p >= 4 ? 'Middels' : 'Lav');
const prioCls = (p) => (p >= 9 ? 'p4' : p >= 7 ? 'p3' : p >= 4 ? 'p2' : 'p1');
const kr = (v, dec = 0) => (v == null ? '–' : Number(v).toLocaleString('nb-NO', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + ' kr');
const kr2 = (v) => kr(v, Number(v) % 1 ? 2 : 0);
const LEGACY_DEPTS = ['NØRDS', 'Kjøkken', 'Jobb og studie', 'Byggdrift', 'Admin og ledelse'];
const SVG = {
  plus: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  edit: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  dl: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
  print: '<svg class="ico" viewBox="0 0 24 24"><path d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v7H7z"/></svg>',
  img: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-6-6-9 9"/></svg>',
  link: '<svg class="ico" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  trash: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  check: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>',
  heart: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
};

let ctx = null;
let items = [];
let budget = null;
let deps = [];
let contacts = [];
const f = { q: '', dept: '', prio: '', status: 'aktiv', sort: 'prio' };

const meName = () => ctx.me.display_name || ctx.me.email;
export const formUrl = (houseId) => `${location.origin}${location.pathname}#/onske/${houseId}`;
export const wishlistUrl = (houseId) => `${location.origin}${location.pathname}#/onskeliste/${houseId}`;
const deptOptions = (cur) => {
  // samme avdeling med store og små bokstaver vises én gang
  const seen = new Set(), names = [];
  [...deps.map((d) => d.name), ...LEGACY_DEPTS, ...items.map((i) => i.department).filter(Boolean)].forEach((n) => { const k = n.toLocaleLowerCase('nb'); if (!seen.has(k)) { seen.add(k); names.push(prettyDept(n)); } });
  const c = String(cur || '').toLocaleLowerCase('nb');
  return `<option value="">Ingen avdeling</option>${names.map((n) => `<option ${n.toLocaleLowerCase('nb') === c ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;
};

/** Antall nye ønsker (til merket i sidemenyen) */
export async function newCount(houseId) {
  try { const r = await api.piList(houseId); return r.filter((x) => x.status === 'ny').length; } catch (_) { return 0; }
}

export async function show(c, sub) {
  ctx = c;
  ctx.root.innerHTML = '<div class="loading">Laster …</div>';
  try {
    const [list, b, d] = await Promise.all([api.piList(ctx.house.id), api.pbGet(ctx.house.id), api.listDepartments(ctx.house.id).catch(() => [])]);
    items = list; budget = b; deps = d;
  } catch (e) {
    console.error(e);
    ctx.root.innerHTML = `<div class="pu"><h1>Innkjøp</h1><div class="card warn-local"><b>Innkjøp er ikke satt opp i databasen ennå.</b><br>
      Kjør <code>supabase/migrations/005_innkjop.sql</code> i Supabase › SQL Editor, og last siden på nytt.<br><span class="muted">${esc(e.message)}</span></div></div>`;
    return;
  }
  // Fra et avdelingsdashbord: nytt ønske med avdelingen ferdig utfylt
  let preDept = null; try { preDept = sessionStorage.getItem('hb_pu_new_dept'); sessionStorage.removeItem('hb_pu_new_dept'); } catch { /* */ }
  if (preDept) setTimeout(() => editItem(null, preDept), 50);
  if (sub === 'nye') return renderNew();
  if (sub === 'onskeliste') { contacts = await api.pcList(ctx.house.id).catch(() => []); return renderWishAdmin(); }
  if (sub === 'onsker') return renderList();
  renderShop();
}

// ---------- faner ----------
const TABS = [['', 'Handlelister'], ['onsker', 'Ønskeliste'], ['nye', 'Nye ønsker'], ['onskeliste', 'Til nettsiden']];
function top(cur, sub, btn = true) {
  const nNew = items.filter((x) => x.status === 'ny').length;
  return `<div class="row pu-head"><div><h1>Innkjøp</h1><p class="sub" style="margin:0">${sub}</p></div><span class="spacer"></span>
      ${btn ? `<button type="button" class="btn primary" id="pu-add">${SVG.plus} Legg til</button>` : ''}</div>
    <div class="seg pu-tabs" role="tablist">${TABS.filter(([k]) => !(ctx.me && ctx.me.role === 'medlem' && !ctx.me.superadmin && ['nye', 'onskeliste'].includes(k)) || cur === k).map(([k, l]) => `<a href="#/innkjop${k ? '/' + k : ''}" class="${cur === k ? 'on' : ''}" ${cur === k ? 'aria-current="page"' : ''}>${l}${k === 'nye' && nNew ? ` <span class="pu-tabn">${nNew}</span>` : ''}</a>`).join('')}</div>`;
}
/** Kontekst for handlelista (js/shopping.js) */
const shopSub = () => { const p = location.hash.split('?')[0].split('/'); return /^(l|m)$/.test(p[2] || '') ? `${p[2]}/${p[3] || ''}` : ''; };
const shopCtx = (root) => ({ me: ctx.me, house: ctx.house, deps, go: ctx.go, root, sub: shopSub(),
  toWish: (pre) => editItem(null, pre.department || '', pre),
  onWish: (saved) => { if (saved && !items.some((y) => y.id === saved.id)) items.push(saved); rerender(); } });
function renderShop() {
  const one = shopSub().startsWith('l/');
  ctx.root.innerHTML = `<div class="pu">${top('', 'Handlelister lages og fylles ut som tabeller, og kan skrives ut, lastes ned eller gjøres om til oppgaver.')}<div id="pu-shop"><div class="loading">Laster …</div></div></div>`;
  const add = $('#pu-add'); add.innerHTML = `${SVG.plus} Ny handleliste`;
  add.onclick = () => SH.openNew(shopCtx($('#pu-shop')), { folder: shopSub().startsWith('m/') ? decodeURIComponent(shopSub().slice(2)) : '' });
  if (one) $('.pu-head .sub', ctx.root).hidden = true;
  SH.render(shopCtx($('#pu-shop')));
}
/** Ønskeliste → handleliste (høyreklikk på kortet eller knappen i vinduet) */
async function moveToShop(it) {
  try {
    const l = await SH.wishToList(shopCtx(null), it);
    if (!l) return;
    await api.piDelete(it.id); items = items.filter((y) => y.id !== it.id);
    toast(`Flyttet til «${l.title || 'handlelista'}»`); rerender();
  } catch (e) { console.error(e); toast('Kunne ikke flytte: ' + e.message); }
}

/** Ctrl/⌘+klikk på Innkjøp i menyen: ny vare i popup der du står, med avdelingen fylt ut */
export async function quickAdd(c, deptName = '') {
  // Ctrl/⌘+klikk: ny på handlelista (øverst i vinduet kan du bytte til ønskelista)
  if (!(location.hash.startsWith('#/innkjop') && ctx)) {
    ctx = { ...c, root: document.createElement('div') };
    try { [items, deps] = await Promise.all([api.piList(c.house.id), api.listDepartments(c.house.id).catch(() => [])]); } catch (e) { console.error(e); toast('Innkjøp er ikke satt opp ennå'); return; }
  }
  const d = deps.find((x) => x.name.toLocaleLowerCase('nb') === String(deptName).toLocaleLowerCase('nb'));
  SH.openNew(shopCtx($('#pu-shop')), { owner: d ? 'd:' + d.id : '' });
}

// ---------- ønskelista (innkjøp på sikt, med budsjett) ----------
function filtered() {
  const q = f.q.trim().toLowerCase();
  const pr = { lav: [1, 3], middels: [4, 6], hoy: [7, 8], sv: [9, 10] }[f.prio];
  let l = items.filter((it) => (f.status === 'alle' ? it.status !== 'ny' && it.status !== 'avvist' : it.status === f.status));
  if (f.dept) l = l.filter((it) => String(it.department || '').toLocaleLowerCase('nb') === f.dept.toLocaleLowerCase('nb'));
  if (pr) l = l.filter((it) => it.priority >= pr[0] && it.priority <= pr[1]);
  if (q) l = l.filter((it) => [it.name, it.description, it.proposed_by, it.public_name].some((x) => (x || '').toLowerCase().includes(q)));
  const by = { prio: (a, b) => b.priority - a.priority || a.name.localeCompare(b.name), ny: (a, b) => b.created_at.localeCompare(a.created_at),
    pris: (a, b) => lineInc(b) - lineInc(a), navn: (a, b) => a.name.localeCompare(b.name, 'nb') }[f.sort];
  return l.sort(by);
}
function budgetHtml() {
  const total = Number(budget ? budget.amount : 0);
  const sel = items.filter((it) => it.status === 'aktiv' && it.selected);
  const used = sel.reduce((s, it) => s + lineInc(it), 0);
  const left = total - used;
  const pct = total ? Math.round((used / total) * 100) : 0;
  const state = !total ? 'none' : used > total ? 'over' : pct >= 90 ? 'near' : 'ok';
  const label = { none: 'Sett et budsjett', over: 'Overskredet', near: 'Nærmer seg', ok: 'Innenfor' }[state];
  return `<section class="card pu-budget ${state}">
    <div class="pb-cell"><span>Budsjett</span><button type="button" class="pb-amount" id="pb-edit" title="Endre budsjett">${total ? kr(total) : 'Sett budsjett'} ${SVG.edit}</button></div>
    <div class="pb-cell"><span>Valgt (${sel.length} ${sel.length === 1 ? 'vare' : 'varer'}, inkl. mva)</span><b>${kr2(used)}</b></div>
    <div class="pb-cell"><span>Gjenstår</span><b class="${left < 0 ? 'neg' : ''}">${kr2(left)}</b></div>
    <div class="pb-cell pb-state"><span>${pct} % brukt</span><b>${label}</b></div>
    <div class="pb-bar"><i style="width:${Math.min(100, pct)}%"></i></div>
  </section>`;
}
function card(it) {
  const inc = withVat(it.price_ex);
  const img = it.image_url ? `<img src="${esc(it.image_url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'pu-noimg',textContent:'Bilde mangler'}))">` : `<span class="pu-noimg">${SVG.img}</span>`;
  return `<article class="pu-card ${it.selected ? 'sel' : ''} ${it.status === 'kjopt' ? 'bought' : ''}" data-id="${it.id}">
    <div class="pu-img">${img}
      ${it.status === 'aktiv' ? `<label class="pu-check" title="${it.selected ? 'Fjern fra valgte' : 'Velg for innkjøp'}"><input type="checkbox" data-sel ${it.selected ? 'checked' : ''}><span>${SVG.check}</span></label>` : ''}
      ${it.status === 'kjopt' ? '<span class="pu-badge">Kjøpt</span>' : ''}
      ${it.public_show ? `<span class="pu-pub" title="Vises på ønskelisten som «${esc(it.public_name || it.name)}»">${SVG.heart}</span>` : ''}</div>
    <div class="pu-body">
      <div class="pu-tags"><span class="pu-prio ${prioCls(it.priority)}" title="Prioritet ${it.priority} av 10">${it.priority} · ${prioGroup(it.priority)}</span>${it.department ? `<span class="pu-dep">${esc(prettyDept(it.department))}</span>` : ''}</div>
      <h3>${it.product_url ? `<a href="${esc(it.product_url)}" target="_blank" rel="noopener noreferrer">${esc(it.name)}</a>` : esc(it.name)}</h3>
      ${it.description ? `<p class="pu-desc">${esc(it.description)}</p>` : ''}
      <div class="pu-price">${inc == null ? '<span class="muted">Pris ikke satt</span>'
        : `<b>${kr2(inc)}</b>${hasDiscount(it) ? `<s>${kr2(withVat(it.original_price_ex))}</s><span class="pu-save">−${kr2(withVat(it.original_price_ex - it.price_ex))}</span>` : ''}<span class="muted">${kr2(it.price_ex)} eks. mva</span>`}</div>
      <div class="pu-foot">
        <div class="pu-qty"><button type="button" data-q="-1" aria-label="Færre">−</button><span>${it.quantity}</span><button type="button" data-q="1" aria-label="Flere">+</button></div>
        ${it.quantity > 1 && inc != null ? `<span class="pu-line">= ${kr2(lineInc(it))}</span>` : ''}
        <span class="spacer"></span>
        <button type="button" class="icon" data-edit title="Rediger">${SVG.edit}</button>
      </div>
      ${it.proposed_by ? `<div class="pu-by">Foreslått av ${esc(it.proposed_by)}</div>` : ''}
    </div>
  </article>`;
}
function renderList() {
  const l = filtered();
  const nNew = items.filter((x) => x.status === 'ny').length;
  const allSel = l.length && l.every((it) => it.selected);
  const selN = items.filter((it) => it.status === 'aktiv' && it.selected).length;
  ctx.root.innerHTML = `<div class="pu">
    ${top('onsker', 'Ønskelista er det huset ønsker å kjøpe inn på sikt, med prioritet og budsjett.')}
    ${nNew ? `<a class="pu-newbar" href="#/innkjop/nye"><b>${nNew} ${nNew === 1 ? 'nytt ønske' : 'nye ønsker'}</b> venter på å bli lagt på ønskelista ›</a>` : ''}
    ${budgetHtml()}
    <div class="pu-filters mf-fold">
      <label class="tk-search mf-keep"><svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" id="pf-q" placeholder="Søk i navn, begrunnelse og hvem som foreslo" value="${esc(f.q)}"></label>
      <select id="pf-dept"><option value="">Alle avdelinger</option>${[...new Set(items.map((i) => prettyDept(i.department)).filter(Boolean))].sort().map((d) => `<option ${d === f.dept ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
      <select id="pf-prio">${[['', 'Alle prioriteter'], ['sv', 'Svært høy (9–10)'], ['hoy', 'Høy (7–8)'], ['middels', 'Middels (4–6)'], ['lav', 'Lav (1–3)']].map(([v, l2]) => `<option value="${v}" ${f.prio === v ? 'selected' : ''}>${l2}</option>`).join('')}</select>
      <select id="pf-status">${[['aktiv', 'På listen'], ['kjopt', 'Kjøpt'], ['alle', 'Alle']].map(([v, l2]) => `<option value="${v}" ${f.status === v ? 'selected' : ''}>${l2}</option>`).join('')}</select>
      <select id="pf-sort">${[['prio', 'Sorter: prioritet'], ['ny', 'Sorter: nyeste'], ['pris', 'Sorter: pris'], ['navn', 'Sorter: navn']].map(([v, l2]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${l2}</option>`).join('')}</select>
    </div>
    <div class="row pu-actions">
      <span class="muted">${l.length} ${l.length === 1 ? 'vare' : 'varer'}${l.length ? ` · ${kr2(l.reduce((s, it) => s + lineInc(it), 0))} inkl. mva` : ''}</span><span class="spacer"></span>
      ${f.status === 'aktiv' && l.length ? `<button type="button" class="btn" id="pu-all">${allSel ? 'Fjern alle valg' : 'Velg alle'}</button>` : ''}
      ${f.status === 'aktiv' && selN ? `<button type="button" class="btn" id="pu-bought">${SVG.check} Marker valgte som kjøpt</button>` : ''}
      <button type="button" class="btn" id="pu-xlsx" data-mob-more="Last ned Excel">${SVG.dl} Excel</button>
      <button type="button" class="btn" id="pu-pdf" data-mob-more="Skriv ut / PDF">${SVG.print} PDF</button>
    </div>
    <div class="pu-grid">${l.map(card).join('') || `<div class="card empty pu-empty">${items.length ? 'Ingen varer passer filteret.' : 'Ønskelista er tom. Trykk «Legg til», eller importer fra den gamle innkjøpsportalen nederst på siden.'}</div>`}</div>
    <details class="pu-more"><summary>Importer fra den gamle innkjøpsportalen</summary>${importHtml()}</details>
  </div>`;
  bindList(l);
}
function bindList(l) {
  const re = () => renderList();
  $('#pu-add').onclick = () => editItem(null);
  $('#pb-edit').onclick = editBudget;
  $('#pf-q').oninput = (e) => { f.q = e.target.value; const pos = e.target.selectionStart; re(); const q = $('#pf-q'); q.focus(); q.setSelectionRange(pos, pos); };
  [['#pf-dept', 'dept'], ['#pf-prio', 'prio'], ['#pf-status', 'status'], ['#pf-sort', 'sort']].forEach(([s, k]) => { $(s).onchange = (e) => { f[k] = e.target.value; re(); }; });
  const all = $('#pu-all');
  if (all) all.onclick = () => safe(async () => {
    const to = !l.every((it) => it.selected);
    const ids = l.filter((it) => it.selected !== to).map((it) => it.id);
    if (!ids.length) return;
    await api.piUpdateMany(ids, { selected: to, updated_by: meName() });
    items.forEach((it) => { if (ids.includes(it.id)) it.selected = to; }); re();
  });
  const bo = $('#pu-bought');
  if (bo) bo.onclick = () => safe(async () => {
    const sel = items.filter((it) => it.status === 'aktiv' && it.selected);
    if (!confirm(`Markere ${sel.length} ${sel.length === 1 ? 'vare' : 'varer'} som kjøpt? De flyttes til «Kjøpt».`)) return;
    await api.piUpdateMany(sel.map((x) => x.id), { status: 'kjopt', selected: false, updated_by: meName() });
    sel.forEach((it) => { it.status = 'kjopt'; it.selected = false; }); toast('Flyttet til «Kjøpt»'); re();
  });
  $('#pu-xlsx').onclick = () => safe(() => exportXlsx(l));
  $('#pu-pdf').onclick = () => exportPdf(l);
  $$('.pu-card').forEach((el) => {
    const it = items.find((x) => x.id === el.dataset.id);
    el.oncontextmenu = (e) => { if (e.target.closest('input, a')) return; e.preventDefault(); wishMenu(e.clientX, e.clientY, it); };
    const cb = $('[data-sel]', el);
    if (cb) cb.onchange = () => patch(it, { selected: cb.checked }, re);
    $$('[data-q]', el).forEach((b) => b.onclick = () => { const q = Math.max(1, it.quantity + +b.dataset.q); if (q !== it.quantity) patch(it, { quantity: q }, re); });
    $('[data-edit]', el).onclick = () => editItem(it);
  });
  bindImport();
}
function wishMenu(x0, y0, it) {
  SH.ctxMenu(x0, y0, it.name, [['Rediger …', () => editItem(it)], ['Flytt til handlelista', () => moveToShop(it)],
    ...(it.status === 'aktiv' ? [['Merk som kjøpt', () => patch(it, { status: 'kjopt', selected: false }, rerender)]] : [])]);
}
async function patch(it, p, after) {
  const old = { ...it };
  Object.assign(it, p); if (after) after();
  try { await api.piSave(ctx.house.id, { id: it.id, ...p, updated_by: meName() }); }
  catch (e) { Object.assign(it, old); if (after) after(); toast('Kunne ikke lagre: ' + e.message); }
}
function editBudget() {
  const cur = budget ? Number(budget.amount) : 0;
  const v = prompt('Budsjett for innkjøp (kr, inkl. mva):', cur ? String(cur) : '');
  if (v == null) return;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  if (!(n >= 0)) return toast('Skriv et tall');
  safe(async () => { budget = await api.pbSave(ctx.house.id, { amount: n, settings: (budget && budget.settings) || {} }); renderList(); toast('Budsjettet er lagret'); });
}

// ---------- rediger / legg til ----------
function modal(html, cls = '') {
  const ov = document.createElement('div');
  ov.className = 'pu-modal-bg';
  ov.innerHTML = `<div class="pu-modal ${cls}" role="dialog"><button type="button" class="pu-x" aria-label="Lukk">×</button>${html}</div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  // X, Esc og klikk utenfor spør først hvis noe er endret (lagre-knappen er den primære i vinduet)
  let g = null; setTimeout(() => { g = guard(ov.firstElementChild, { save: () => { const b = ov.querySelector('.btn.primary'); if (b) b.click(); } }); }, 0);
  const tryClose = () => (g ? g.check(close) : close());
  const onKey = (e) => { if (e.key === 'Escape' && ov.isConnected) { const q = ov.querySelector('.kp-ask'); if (q) q.remove(); else tryClose(); } };
  document.addEventListener('keydown', onKey);
  let down = false;
  ov.onmousedown = (e) => { down = e.target === ov; };
  ov.onclick = (e) => { if (e.target === ov && down) tryClose(); };
  $('.pu-x', ov).onclick = tryClose;
  return { ov, close, tryClose };
}
function editItem(it, preDept = '', pre = {}) {
  const isNew = !it;
  const x = it ? { ...it } : { name: pre.name || '', description: pre.description || '', price_ex: null, original_price_ex: null, quantity: 1, priority: 5, department: preDept || '', proposed_by: meName(), image_url: '', product_url: pre.product_url || '', status: 'aktiv', public_show: false, public_name: '', public_note: '' };
  let vatMode = 'inc';
  const priceVal = (ex) => (ex == null ? '' : String(vatMode === 'inc' ? withVat(Number(ex)) : Number(ex)));
  const { ov, close, tryClose } = modal(`<h2>${isNew ? 'Ny på ønskelista' : 'Rediger ønske'}</h2>
    ${isNew ? `<div class="seg sh-which" role="tablist"><button type="button" data-w="handel">Handleliste</button><button type="button" class="on" data-w="onske">Ønskeliste</button></div>` : ''}
    <div class="pu-form">
      <label class="full">Hva er det?<input type="text" id="e-name" maxlength="300" value="${esc(x.name)}" placeholder="F.eks. Sony ZV-E10 videokamera"></label>
      <label class="full">Lenke til nettbutikk<input type="url" id="e-url" value="${esc(x.product_url)}" placeholder="https://"></label>
      <label class="full">Begrunnelse<textarea id="e-desc" rows="3" placeholder="Hvorfor trenger huset dette?">${esc(x.description)}</textarea></label>
      <div class="full pu-vat"><span>Prisen jeg skriver er</span><button type="button" data-vat="inc" class="on">inkl. mva</button><button type="button" data-vat="ex">eks. mva</button></div>
      <label>Pris per stk<input type="text" inputmode="decimal" id="e-price" value="${priceVal(x.price_ex)}"><small id="e-price-o" class="muted"></small></label>
      <label>Førpris (hvis tilbud)<input type="text" inputmode="decimal" id="e-orig" value="${priceVal(x.original_price_ex)}"></label>
      <label>Antall<input type="number" id="e-qty" min="1" value="${x.quantity}"></label>
      <label>Prioritet (1–10)<select id="e-prio">${Array.from({ length: 10 }, (_, i) => 10 - i).map((p) => `<option value="${p}" ${p === x.priority ? 'selected' : ''}>${p} · ${prioGroup(p)}</option>`).join('')}</select></label>
      <label>Avdeling<select id="e-dept">${deptOptions(x.department)}</select></label>
      <label>Foreslått av<input type="text" id="e-by" value="${esc(x.proposed_by)}"></label>
      <div class="full pu-imgrow"><div class="pu-imgprev" id="e-imgprev">${x.image_url ? `<img src="${esc(x.image_url)}" alt="" referrerpolicy="no-referrer">` : SVG.img}</div>
        <div><label>Bilde-lenke<input type="url" id="e-img" value="${esc(x.image_url)}" placeholder="https://…"></label>
        <label class="btn pu-upl">Last opp bilde<input type="file" id="e-file" accept="image/*" hidden></label></div></div>
      ${isNew ? '' : `<label class="full">Status<select id="e-status">${[['aktiv', 'På listen'], ['kjopt', 'Kjøpt'], ['ny', 'Nytt ønske (ikke godkjent)']].map(([v, l]) => `<option value="${v}" ${x.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`}
      <fieldset class="full pu-pubset"><legend>${SVG.heart} Ønskelisten (offentlig)</legend>
        <label class="pu-switch"><input type="checkbox" id="e-pub" ${x.public_show ? 'checked' : ''}> Vis på ønskelisten</label>
        <label>Enkelt navn på ønskelisten<input type="text" id="e-pname" maxlength="80" value="${esc(x.public_name)}" placeholder="F.eks. Videokamera"></label>
        <label>Kort linje (valgfritt)<input type="text" id="e-pnote" maxlength="120" value="${esc(x.public_note)}" placeholder="F.eks. Til medlemsvideoer og podcast"></label>
        <small class="muted">På ønskelisten vises bare enkelt navn, kort linje og bilde. Pris, begrunnelse og navn vises aldri.</small></fieldset>
    </div>
    <p class="err" id="e-err"></p>
    <div class="row pu-mfoot">${isNew ? '' : `<button type="button" class="btn danger-txt" id="e-del">${SVG.trash} Slett</button><button type="button" class="btn" id="e-shop">Flytt til handlelista</button>`}<span class="spacer"></span>
      <button type="button" class="btn" id="e-cancel">Avbryt</button><button type="button" class="btn primary" id="e-save">${isNew ? 'Legg til' : 'Lagre'}</button></div>`, 'wide');
  const num = (s) => { const v = String(s || '').replace(/\s|kr/gi, '').replace(',', '.'); return v === '' ? null : Number(v); };
  const other = () => { const v = num($('#e-price', ov).value); $('#e-price-o', ov).textContent = v == null || isNaN(v) ? '' : vatMode === 'inc' ? `= ${kr2(exVat(v))} eks. mva` : `= ${kr2(withVat(v))} inkl. mva`; };
  $$('[data-vat]', ov).forEach((b) => b.onclick = () => {
    if (b.dataset.vat === vatMode) return;
    const p = num($('#e-price', ov).value), o = num($('#e-orig', ov).value);
    const conv = (v) => (v == null || isNaN(v) ? '' : String(b.dataset.vat === 'ex' ? exVat(v) : withVat(v)));
    vatMode = b.dataset.vat; $('#e-price', ov).value = conv(p); $('#e-orig', ov).value = conv(o);
    $$('[data-vat]', ov).forEach((y) => y.classList.toggle('on', y === b)); other();
  });
  $('#e-price', ov).oninput = other; other();
  const prev = () => { const u = $('#e-img', ov).value.trim(); $('#e-imgprev', ov).innerHTML = u ? `<img src="${esc(u)}" alt="" referrerpolicy="no-referrer">` : SVG.img; };
  $('#e-img', ov).onchange = prev;
  $('#e-file', ov).onchange = (e) => safe(async () => {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 6e6) return toast('Bildet er for stort (maks 6 MB)');
    $('#e-imgprev', ov).innerHTML = '<span class="muted">Laster opp …</span>';
    $('#e-img', ov).value = await api.uploadPurchaseImage(ctx.house.id, file); prev();
  });
  $('#e-pname', ov).oninput = () => { if ($('#e-pname', ov).value.trim()) $('#e-pub', ov).checked = true; };
  $('#e-cancel', ov).onclick = tryClose;
  const sw = $('[data-w="handel"]', ov);
  if (sw) sw.onclick = () => {
    const d = deps.find((y) => y.name.toLocaleLowerCase('nb') === $('#e-dept', ov).value.toLocaleLowerCase('nb'));
    close(); SH.openNew(shopCtx($('#pu-shop')), { title: $('#e-name', ov).value.trim(), owner: d ? 'd:' + d.id : '' });
  };
  const ms = $('#e-shop', ov); if (ms) ms.onclick = () => { close(); moveToShop(it); };
  const del = $('#e-del', ov);
  if (del) del.onclick = () => safe(async () => {
    if (!confirm(`Slette «${x.name}» fra listen? Dette kan ikke angres.`)) return;
    await api.piDelete(x.id); items = items.filter((y) => y.id !== x.id); close(); toast('Slettet'); rerender();
  });
  $('#e-save', ov).onclick = () => safe(async () => {
    const err = $('#e-err', ov); err.textContent = '';
    const p = num($('#e-price', ov).value), o = num($('#e-orig', ov).value);
    if ((p != null && (isNaN(p) || p < 0)) || (o != null && (isNaN(o) || o < 0))) { err.textContent = 'Prisen må være et tall.'; return; }
    const toEx = (v) => (v == null ? null : vatMode === 'inc' ? Math.round(exVat(v) * 100) / 100 : Math.round(v * 100) / 100);
    const row = {
      ...(isNew ? {} : { id: x.id }),
      name: $('#e-name', ov).value.trim(), product_url: $('#e-url', ov).value.trim(), description: $('#e-desc', ov).value.trim(),
      price_ex: toEx(p), original_price_ex: toEx(o), quantity: Math.max(1, +$('#e-qty', ov).value || 1), priority: +$('#e-prio', ov).value,
      department: $('#e-dept', ov).value, proposed_by: $('#e-by', ov).value.trim(), image_url: $('#e-img', ov).value.trim(),
      status: isNew ? 'aktiv' : $('#e-status', ov).value,
      public_show: $('#e-pub', ov).checked, public_name: $('#e-pname', ov).value.trim(), public_note: $('#e-pnote', ov).value.trim(), updated_by: meName(),
    };
    if (!row.name) { err.textContent = 'Skriv hva det er.'; $('#e-name', ov).focus(); return; }
    if (row.product_url && !/^https?:\/\//i.test(row.product_url)) { err.textContent = 'Lenken må starte med https://'; return; }
    const saved = await api.piSave(ctx.house.id, row);
    if (isNew) items.push(saved); else Object.assign(items.find((y) => y.id === x.id), saved);
    close(); toast(isNew ? 'Lagt til' : 'Lagret'); rerender();
  });
  setTimeout(() => $('#e-name', ov).focus(), 30);
}
function rerender() {
  const h = location.hash;
  if (!h.startsWith('#/innkjop')) { if (ctx.onChange) ctx.onChange(); return; }
  if (h.startsWith('#/innkjop/nye')) renderNew(); else if (h.startsWith('#/innkjop/onskeliste')) renderWishAdmin(); else if (h.startsWith('#/innkjop/onsker')) renderList(); else renderShop();
  if (ctx.onChange) ctx.onChange();
}

// ---------- nye ønsker ----------
function renderNew() {
  const l = items.filter((x) => x.status === 'ny').sort((a, b) => a.created_at.localeCompare(b.created_at));
  ctx.root.innerHTML = `<div class="pu">
    ${top('nye', 'Nye ønsker er sendt inn via skjemaet. Juster og legg dem på ønskelista, eller avvis.', false)}
    ${qrBox()}
    <div class="pu-grid">${l.map((it) => `<article class="pu-card new" data-id="${it.id}">
      <div class="pu-img">${it.image_url ? `<img src="${esc(it.image_url)}" alt="" referrerpolicy="no-referrer">` : `<span class="pu-noimg">${SVG.img}</span>`}</div>
      <div class="pu-body">
        <h3>${it.product_url ? `<a href="${esc(it.product_url)}" target="_blank" rel="noopener noreferrer">${esc(it.name)}</a>` : esc(it.name)}</h3>
        ${it.description ? `<p class="pu-desc full">${esc(it.description)}</p>` : ''}
        <div class="pu-by">${it.proposed_by ? `Fra ${esc(it.proposed_by)} · ` : ''}${new Date(it.created_at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })}</div>
        <div class="pu-mini">
          <label>Prioritet<select data-f="priority">${Array.from({ length: 10 }, (_, i) => 10 - i).map((p) => `<option value="${p}" ${p === it.priority ? 'selected' : ''}>${p} · ${prioGroup(p)}</option>`).join('')}</select></label>
          <label>Antall<input type="number" min="1" data-f="quantity" value="${it.quantity}"></label>
          <label>Pris inkl. mva<input type="text" inputmode="decimal" data-f="price" value="${it.price_ex == null ? '' : withVat(Number(it.price_ex))}" placeholder="Ukjent"></label>
          <label>Avdeling<select data-f="department">${deptOptions(it.department)}</select></label>
        </div>
        <div class="row pu-newbtns"><button type="button" class="btn" data-more>${SVG.edit} Mer</button><button type="button" class="btn danger-txt" data-no>Avvis</button><span class="spacer"></span><button type="button" class="btn primary" data-yes>${SVG.check} Legg på ønskelista</button></div>
      </div></article>`).join('') || '<div class="card empty">Ingen nye ønsker. 🎉</div>'}</div>
  </div>`;
  bindQr();
  $$('.pu-card.new').forEach((el) => {
    const it = items.find((x) => x.id === el.dataset.id);
    $$('[data-f]', el).forEach((inp) => inp.onchange = () => {
      const k = inp.dataset.f; let v = inp.value;
      if (k === 'price') { const n = v.trim() === '' ? null : Number(v.replace(/\s/g, '').replace(',', '.')); if (n != null && (isNaN(n) || n < 0)) return toast('Skriv et tall'); patch(it, { price_ex: n == null ? null : Math.round(exVat(n) * 100) / 100 }); return; }
      if (k === 'priority' || k === 'quantity') v = Math.max(1, +v || 1);
      patch(it, { [k]: v });
    });
    $('[data-more]', el).onclick = () => editItem(it);
    $('[data-yes]', el).onclick = () => patch(it, { status: 'aktiv' }, () => { renderNew(); if (ctx.onChange) ctx.onChange(); toast('Lagt på ønskelista'); });
    $('[data-no]', el).onclick = () => safe(async () => {
      if (!confirm(`Avvise «${it.name}»? Ønsket slettes.`)) return;
      await api.piDelete(it.id); items = items.filter((y) => y.id !== it.id); renderNew(); if (ctx.onChange) ctx.onChange();
    });
  });
}
function qrBox() {
  return `<div class="qr-link"><div><b>Skjema for nye ønsker</b><span class="muted">Lag en QR-kode av lenken, så kan alle foreslå innkjøp uten å logge inn.</span></div>
    <input type="text" readonly value="${esc(formUrl(ctx.house.id))}" id="pu-form-url"><button type="button" class="btn" data-copy="#pu-form-url">Kopier</button></div>`;
}
function bindQr() { $$('[data-copy]').forEach((b) => b.onclick = () => copyText($(b.dataset.copy).value, 'Lenken er kopiert')); }

// ---------- ønskelisten (admin) ----------
function renderWishAdmin() {
  const act = items.filter((x) => x.status === 'aktiv').sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name, 'nb'));
  const pub = act.filter((x) => x.public_show);
  const st = (budget && budget.settings) || {};
  const open = contacts.filter((c) => !c.handled).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const done = contacts.filter((c) => c.handled);
  ctx.root.innerHTML = `<div class="pu">
    ${top('onskeliste', 'Ønskelista vist enkelt for støttespillere på nettsiden – uten priser, begrunnelser eller navn.', false)}
    <div class="qr-link"><div><b>Offentlig ønskeliste</b><span class="muted">Lenk til denne fra nettsiden. Der kan støttespillere trykke «Ta kontakt».</span></div>
      <input type="text" readonly value="${esc(wishlistUrl(ctx.house.id))}" id="pu-wl-url"><button type="button" class="btn" data-copy="#pu-wl-url">Kopier</button><a class="btn" href="#/onskeliste/${ctx.house.id}" target="_blank" rel="noopener">Åpne</a></div>
    ${open.length || done.length ? `<section class="card pu-contacts"><h2>Henvendelser ${open.length ? `<span class="mchip or">${open.length} nye</span>` : ''}</h2>
      ${[...open, ...done.slice(0, 5)].map((c) => `<div class="pc-row ${c.handled ? 'handled' : ''}" data-cid="${c.id}"><div class="pc-main"><b>${esc(c.name)}</b> · <a href="${/@/.test(c.contact) ? 'mailto:' : 'tel:'}${esc(c.contact)}">${esc(c.contact)}</a>
        <span class="muted"> · ${new Date(c.created_at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })}</span>
        ${(c.item_ids || []).length ? `<div class="pc-items">Gjelder: ${c.item_ids.map((id) => { const it = items.find((y) => y.id === id); return it ? esc(it.public_name || it.name) : ''; }).filter(Boolean).join(', ')}</div>` : ''}
        ${c.message ? `<p>${esc(c.message)}</p>` : ''}</div>
        <label class="pc-done"><input type="checkbox" ${c.handled ? 'checked' : ''}> Fulgt opp</label></div>`).join('')}</section>` : ''}
    <section class="card"><div class="row"><h2 style="margin:0">Hva vises</h2><span class="spacer"></span><span class="muted">${pub.length} av ${act.length} på ønskelisten</span></div>
      <label class="pu-intro">Tekst øverst på ønskelisten<textarea id="wl-intro" rows="2" placeholder="F.eks. Fontenehuset Sarpsborg drives på frivillige bidrag. Kan du eller bedriften din hjelpe med noe av dette? Ta kontakt!">${esc(st.wishIntro || '')}</textarea></label>
      <div class="wl-rows">${act.map((it) => `<div class="wl-row ${it.public_show ? 'on' : ''}" data-id="${it.id}">
        <label class="pu-switch"><input type="checkbox" data-pub ${it.public_show ? 'checked' : ''}><span></span></label>
        <div class="wl-name"><input type="text" data-pname maxlength="80" value="${esc(it.public_name)}" placeholder="${esc(simpleName(it.name))}"><small class="muted">${esc(it.name)}</small></div>
        <input type="text" data-pnote maxlength="120" value="${esc(it.public_note)}" placeholder="Kort linje (valgfritt)">
        <span class="pu-prio ${prioCls(it.priority)}">${it.priority}</span></div>`).join('') || '<div class="card empty">Ingen varer på ønskelista ennå.</div>'}</div>
    </section>
    <section class="card"><div class="row"><h2 style="margin:0">Bilde til nettsiden</h2><span class="spacer"></span>
      <label class="muted">Kolonner <select id="wl-cols">${[2, 3, 4].map((n) => `<option ${n === (st.wishCols || 3) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button type="button" class="btn primary" id="wl-png">${SVG.dl} Last ned PNG</button></div>
      <p class="muted" style="margin:4px 0 12px">Sortert etter prioritet. Gjennomsiktig bakgrunn, så bildet kan legges rett på nettsiden.</p>
      <div class="wl-stage"><div class="wl-export" id="wl-export" style="--cols:${st.wishCols || 3}">${pub.map(wishCard).join('') || '<p class="muted">Slå på varer over for å vise dem her.</p>'}</div></div>
    </section>
  </div>`;
  bindQr();
  const saveSt = (p) => safe(async () => { budget = await api.pbSave(ctx.house.id, { amount: budget ? budget.amount : 0, settings: { ...st, ...p } }); });
  $('#wl-intro').onchange = (e) => saveSt({ wishIntro: e.target.value.trim() });
  $('#wl-cols').onchange = (e) => { st.wishCols = +e.target.value; $('#wl-export').style.setProperty('--cols', st.wishCols); saveSt({ wishCols: st.wishCols }); };
  $('#wl-png').onclick = (e) => exportPng(e.currentTarget);
  $$('.wl-row').forEach((r) => {
    const it = items.find((x) => x.id === r.dataset.id);
    $('[data-pub]', r).onchange = (e) => patch(it, { public_show: e.target.checked, ...(e.target.checked && !it.public_name ? { public_name: simpleName(it.name) } : {}) }, renderWishAdmin);
    $('[data-pname]', r).onchange = (e) => patch(it, { public_name: e.target.value.trim(), ...(e.target.value.trim() ? { public_show: true } : {}) }, renderWishAdmin);
    $('[data-pnote]', r).onchange = (e) => patch(it, { public_note: e.target.value.trim() }, renderWishAdmin);
  });
  $$('.pc-row').forEach((r) => { $('input', r).onchange = (e) => safe(async () => { await api.pcUpdate(r.dataset.cid, { handled: e.target.checked }); contacts.find((c) => c.id === r.dataset.cid).handled = e.target.checked; renderWishAdmin(); }); });
}
/** Forslag til enkelt navn: fjerner modellnumre og merkenavn-støy (bare et forslag – kan endres) */
function simpleName(n) {
  const first = String(n || '').split(/[,–|(/]| med | for | til | inkl\.? /i)[0];
  const words = first.split(/\s+/).filter((w) => w && !/\d/.test(w) && w.length > 1);
  const best = words.sort((a, b) => b.length - a.length)[0] || String(n || '').trim();
  return best.charAt(0).toUpperCase() + best.slice(1).toLowerCase();
}
const wishCard = (it) => `<div class="wl-card"><div class="wl-img">${it.image_url ? `<img src="${esc(it.image_url)}" alt="" crossorigin="anonymous" referrerpolicy="no-referrer">` : `<span>${SVG.heart}</span>`}</div>
  <div class="wl-t">${esc(it.public_name || simpleName(it.name))}</div>${it.public_note ? `<div class="wl-n">${esc(it.public_note)}</div>` : ''}</div>`;
async function exportPng(btn) {
  const el = $('#wl-export');
  if (!el || !$('.wl-card', el)) return toast('Ingen varer på ønskelisten ennå');
  btn.disabled = true; const old = btn.innerHTML; btn.textContent = 'Lager bilde …';
  try {
    if (!window.html2canvas) await loadScript('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js');
    const canvas = await window.html2canvas(el, { backgroundColor: null, scale: 2, useCORS: true, logging: false });
    const a = document.createElement('a');
    a.download = `Onskeliste ${new Date().toISOString().slice(0, 10)}.png`;
    a.href = canvas.toDataURL('image/png'); a.click();
  } catch (e) { console.error(e); toast('Kunne ikke lage bildet: ' + e.message); }
  finally { btn.disabled = false; btn.innerHTML = old; }
}
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Fikk ikke lastet ' + src)); document.head.appendChild(s); });
}

// ---------- eksport ----------
function exportRows(l) {
  return l.map((it) => ({
    Valgt: it.selected ? 'Ja' : '', Navn: it.name, Begrunnelse: it.description, Avdeling: it.department,
    Prioritet: it.priority, Nivå: prioGroup(it.priority), Antall: it.quantity,
    'Pris eks. mva': it.price_ex == null ? null : Number(it.price_ex), 'Pris inkl. mva': it.price_ex == null ? null : withVat(Number(it.price_ex)),
    'Sum eks. mva': it.price_ex == null ? null : Math.round(lineEx(it) * 100) / 100, 'Sum inkl. mva': it.price_ex == null ? null : lineInc(it),
    'Førpris inkl. mva': hasDiscount(it) ? withVat(Number(it.original_price_ex)) : null, 'Foreslått av': it.proposed_by, Lenke: it.product_url,
  }));
}
function summary(l) {
  const total = Number(budget ? budget.amount : 0);
  const used = items.filter((it) => it.status === 'aktiv' && it.selected).reduce((s, it) => s + lineInc(it), 0);
  return { total, used, left: total - used, listInc: l.reduce((s, it) => s + lineInc(it), 0) };
}
async function exportXlsx(l) {
  if (!window.XLSX) await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
  const X = window.XLSX;
  const s = summary(l);
  const ws = X.utils.json_to_sheet(exportRows(l));
  X.utils.sheet_add_aoa(ws, [[], ['Sum listen inkl. mva', s.listInc], ['Budsjett', s.total], ['Valgt inkl. mva', s.used], ['Gjenstår', s.left]], { origin: -1 });
  ws['!cols'] = [6, 40, 50, 18, 9, 10, 7, 13, 13, 13, 13, 14, 18, 40].map((w) => ({ wch: w }));
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Innkjøp');
  X.writeFile(wb, `Innkjop ${new Date().toISOString().slice(0, 10)}.xlsx`);
}
function exportPdf(l) {
  const s = summary(l);
  const html = `<div class="mp"><div class="mp-page pu-print">
    <div class="pp-head"><h1>Ønskeliste</h1><span>${esc(ctx.house.name)} · ${new Date().toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
    <div class="pp-sum"><div><span>Budsjett</span><b>${kr(s.total)}</b></div><div><span>Valgt inkl. mva</span><b>${kr2(s.used)}</b></div><div><span>Gjenstår</span><b>${kr2(s.left)}</b></div><div><span>Hele listen inkl. mva</span><b>${kr2(s.listInc)}</b></div></div>
    <table class="pp-t"><thead><tr><th></th><th>Vare</th><th>Avdeling</th><th>Pri.</th><th>Ant.</th><th class="r">Pris inkl.</th><th class="r">Sum inkl.</th></tr></thead><tbody>
    ${l.map((it) => `<tr><td>${it.selected ? '✓' : ''}</td><td><b>${esc(it.name)}</b>${it.description ? `<div class="pp-d">${esc(it.description)}</div>` : ''}</td><td>${esc(it.department)}</td><td>${it.priority}</td><td>${it.quantity}</td>
      <td class="r">${it.price_ex == null ? '–' : kr2(withVat(Number(it.price_ex)))}</td><td class="r">${it.price_ex == null ? '–' : kr2(lineInc(it))}</td></tr>`).join('')}
    </tbody></table></div></div>`;
  printHtml(html, `Onskeliste ${new Date().toISOString().slice(0, 10)}`, '@page { size: A4; margin: 0; }');
}

// ---------- import fra den gamle portalen (Lovable) ----------
function importHtml() {
  return `<div class="pu-import"><p class="muted">Kjør dette i SQL Editor i den gamle portalens Supabase, og kopier resultatet (JSON) inn her:<br>
    <code>select json_agg(p) from (select * from public.products order by created_at) p;</code></p>
    <p class="muted">Bilder lagret i den gamle portalen (<code>storage:…</code>) trenger adressen til lagringen der, f.eks. <code>https://xxxx.supabase.co/storage/v1/object/public/BØTTE/</code>.</p>
    <textarea id="imp-json" rows="5" placeholder='[{"id": "...", "name": "...", "price_ex": 1000, ...}]'></textarea>
    <label>Adresse til bilder i gammel portal (valgfritt)<input type="url" id="imp-store" placeholder="https://xxxx.supabase.co/storage/v1/object/public/product-images/"></label>
    <label>Budsjett fra gammel portal (valgfritt)<input type="text" inputmode="decimal" id="imp-budget" placeholder="50000"></label>
    <button type="button" class="btn primary" id="imp-go">Importer</button> <span id="imp-res" class="muted"></span></div>`;
}
function bindImport() {
  const b = $('#imp-go'); if (!b) return;
  b.onclick = () => safe(async () => {
    let raw = $('#imp-json').value.trim();
    if (!raw) return toast('Lim inn JSON først');
    raw = raw.replace(/^[^[{]*/, '');
    let arr; try { arr = JSON.parse(raw); } catch (e) { return toast('Fant ikke gyldig JSON: ' + e.message); }
    if (arr && !Array.isArray(arr)) arr = arr.json_agg || arr.products || [arr];
    if (Array.isArray(arr) && arr.length === 1 && Array.isArray(arr[0].json_agg)) arr = arr[0].json_agg;
    const store = $('#imp-store').value.trim();
    const img = (u) => { u = u || ''; if (u.startsWith('storage:')) return store ? store.replace(/\/?$/, '/') + u.slice(8) : ''; return u; };
    const have = new Set(items.map((x) => x.legacy_id).filter(Boolean));
    const rows = arr.filter((p) => p && p.name && !have.has(String(p.id))).map((p) => ({
      legacy_id: p.id ? String(p.id) : null, status: 'aktiv', name: String(p.name).slice(0, 300), description: p.description || '',
      price_ex: p.price_ex == null ? null : Number(p.price_ex), original_price_ex: p.original_price_ex == null ? null : Number(p.original_price_ex),
      quantity: Math.max(1, +p.quantity || 1), priority: Math.min(10, Math.max(1, +p.priority || 5)), department: p.department || '',
      proposed_by: p.proposed_by || '', updated_by: p.updated_by || '', image_url: img(p.image_url), product_url: p.product_url || '',
      selected: !!p.selected, ...(p.created_at ? { created_at: p.created_at } : {}),
    }));
    const missingImg = arr.filter((p) => (p.image_url || '').startsWith('storage:')).length;
    if (!rows.length) { $('#imp-res').textContent = 'Ingen nye varer (alt er importert fra før).'; return; }
    const saved = await api.piSaveMany(ctx.house.id, rows);
    items.push(...saved);
    const bud = Number(String($('#imp-budget').value).replace(/\s/g, '').replace(',', '.'));
    if (bud > 0) budget = await api.pbSave(ctx.house.id, { amount: bud, settings: (budget && budget.settings) || {} });
    toast(`${saved.length} varer importert`);
    renderList();
    if (missingImg && !store) toast(`${missingImg} bilder lå i den gamle portalens lagring og mangler – importer på nytt med bildeadressen, eller legg dem inn manuelt.`);
  });
}

// ================= uten innlogging =================
/** QR-skjema: foreslå et innkjøp */
export async function showForm(root, houseId) {
  document.body.classList.add('public-form');
  root.innerHTML = '<div class="loading">Laster …</div>';
  let info = null;
  try { info = await api.publicHouseInfo(houseId); } catch (e) { console.error(e); }
  if (!info) { root.innerHTML = '<div class="mt sub-wrap"><div class="mt-card"><h2>Fant ikke skjemaet</h2><p class="muted">Lenken ser ut til å være feil.</p></div></div>'; return; }
  const deps2 = [...new Set([...(info.departments || []).map((d) => d.name)])];
  const draw = () => {
    root.innerHTML = `<div class="mt sub-wrap">
      <div class="sub-brand">${info.logo ? `<img src="${esc(info.logo)}" alt="${esc(info.name)}">` : `<b>${esc(info.name)}</b>`}</div>
      <h1 class="mt-h1">Foreslå et innkjøp</h1>
      <p class="sub">Er det noe huset trenger? Fortell oss hva og hvorfor, så ser vi på det.</p>
      <div class="mt-card sub-card">
        <label>Hva trenger vi?<input type="text" id="w-name" maxlength="300" placeholder="F.eks. Ny vaffeljern"></label>
        <label>Hvorfor?<textarea id="w-desc" rows="4" placeholder="Hva skal det brukes til?"></textarea></label>
        <label>Lenke til produktet (valgfritt)<input type="url" id="w-url" placeholder="https://"></label>
        <div class="sub-2"><label>Pris inkl. mva (valgfritt)<input type="text" inputmode="decimal" id="w-price" placeholder="kr"></label>
          <label>Antall<input type="number" id="w-qty" min="1" value="1"></label></div>
        ${deps2.length ? `<label>Avdeling (valgfritt)<select id="w-dept"><option value="">Vet ikke / hele huset</option>${deps2.map((d) => `<option>${esc(d)}</option>`).join('')}</select></label>` : ''}
        <label>Ditt navn (valgfritt)<input type="text" id="w-by" maxlength="100"></label>
        <p class="err" id="w-err"></p>
        <button class="primary or wide big-btn" id="w-go">Send forslag</button>
      </div></div>`;
    $('#w-go', root).onclick = async () => {
      const err = $('#w-err', root); err.textContent = '';
      const name = $('#w-name', root).value.trim();
      if (!name) { err.textContent = 'Skriv hva huset trenger.'; $('#w-name', root).focus(); return; }
      const pr = $('#w-price', root).value.replace(/\s|kr/gi, '').replace(',', '.');
      if (pr && (isNaN(+pr) || +pr < 0)) { err.textContent = 'Prisen må være et tall.'; return; }
      const url = $('#w-url', root).value.trim();
      if (url && !/^https?:\/\//i.test(url)) { err.textContent = 'Lenken må starte med https://'; return; }
      const btn = $('#w-go', root); btn.disabled = true; btn.textContent = 'Sender …';
      try {
        await api.submitWish(houseId, { name, description: $('#w-desc', root).value.trim(), product_url: url, price_ex: pr ? Math.round(exVat(+pr) * 100) / 100 : null,
          quantity: +$('#w-qty', root).value || 1, department: $('#w-dept', root) ? $('#w-dept', root).value : '', proposed_by: $('#w-by', root).value.trim() });
        $('.sub-card', root).innerHTML = '<div class="sub-done"><div class="sub-check">✓</div><h2>Takk!</h2><p>Forslaget er sendt inn.</p><button class="btn" id="w-again">Foreslå noe mer</button></div>';
        $('#w-again', root).onclick = draw;
      } catch (e) { err.textContent = e.message || 'Noe gikk galt. Prøv igjen.'; btn.disabled = false; btn.textContent = 'Send forslag'; }
    };
  };
  draw();
}

/** Den offentlige ønskelisten med «Ta kontakt» */
export async function showWishlist(root, houseId) {
  document.body.classList.add('public-form', 'public-wish');
  root.innerHTML = '<div class="loading">Laster …</div>';
  let w = null;
  try { w = await api.publicWishlist(houseId); } catch (e) { console.error(e); }
  if (!w) { root.innerHTML = '<div class="mt sub-wrap"><div class="mt-card"><h2>Fant ikke ønskelisten</h2></div></div>'; return; }
  const picked = new Set();
  root.innerHTML = `<div class="wl-pub">
    <div class="sub-brand">${w.logo ? `<img src="${esc(w.logo)}" alt="${esc(w.name)}">` : `<b>${esc(w.name)}</b>`}</div>
    <h1 class="mt-h1">Ønskeliste</h1>
    <p class="sub">${esc(w.intro || `Dette trenger ${w.name}. Kan du eller bedriften din hjelpe med noe av det? Ta gjerne kontakt.`)}</p>
    <div class="wl-pubgrid">${(w.items || []).map((it) => `<button type="button" class="wl-card pick" data-id="${it.id}"><div class="wl-img">${it.image ? `<img src="${esc(it.image)}" alt="" referrerpolicy="no-referrer">` : `<span>${SVG.heart}</span>`}</div>
      <div class="wl-t">${esc(it.name)}</div>${it.note ? `<div class="wl-n">${esc(it.note)}</div>` : ''}<span class="wl-tick">${SVG.check}</span></button>`).join('') || '<p class="muted">Ønskelisten er tom akkurat nå.</p>'}</div>
    <div class="wl-cta"><div><b>Kan du hjelpe?</b><span class="muted" id="wl-pickinfo">Trykk på det du kan hjelpe med, og ta kontakt.</span></div><button class="primary or big-btn" id="wl-contact">Ta kontakt</button></div>
  </div>`;
  $$('.wl-card.pick', root).forEach((b) => b.onclick = () => {
    const id = b.dataset.id; if (picked.has(id)) picked.delete(id); else picked.add(id);
    b.classList.toggle('on', picked.has(id));
    $('#wl-pickinfo', root).textContent = picked.size ? `${picked.size} valgt` : 'Trykk på det du kan hjelpe med, og ta kontakt.';
  });
  $('#wl-contact', root).onclick = () => {
    const names = (w.items || []).filter((x) => picked.has(x.id)).map((x) => x.name);
    const { ov, close } = modal(`<h2>Ta kontakt</h2>${names.length ? `<p class="muted">Gjelder: ${esc(names.join(', '))}</p>` : ''}
      <div class="sub-card" style="padding:0">
        <label>Navn eller bedrift<input type="text" id="c-name" maxlength="150"></label>
        <label>E-post eller telefon<input type="text" id="c-contact" maxlength="200"></label>
        <label>Melding (valgfritt)<textarea id="c-msg" rows="4"></textarea></label>
        <p class="err" id="c-err"></p><button class="primary or wide big-btn" id="c-go">Send</button></div>`);
    $('#c-go', ov).onclick = async () => {
      const err = $('#c-err', ov); err.textContent = '';
      const btn = $('#c-go', ov); btn.disabled = true;
      try {
        await submitContact(houseId, { name: $('#c-name', ov).value.trim(), contact: $('#c-contact', ov).value.trim(), message: $('#c-msg', ov).value.trim(), items: [...picked] });
        $('.pu-modal', ov).innerHTML = '<div class="sub-done"><div class="sub-check">✓</div><h2>Tusen takk!</h2><p>Vi tar kontakt med deg så snart vi kan.</p><button class="btn" id="c-close">Lukk</button></div>';
        $('#c-close', ov).onclick = close;
      } catch (e) { err.textContent = e.message; btn.disabled = false; }
    };
  };
}
const submitContact = (h, p) => api.submitWishContact(h, p);
