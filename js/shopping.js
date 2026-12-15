// HANDLELISTE (del av Innkjøp, migrasjon 027): det som faktisk skal handles, som en avkrysningsliste.
// Lagres i møtelageret (meet_items kind 'handel') på samme måte som oppgaver, men med felt for handling:
//   enkelt: title (hva), qty (antall, fritekst), note (beskrivelse), url (lenke)
//   avansert: dept (avdeling-id), store (butikk), price (ca. pris inkl. mva), due (trengs innen), who (hvem handler), prio (viktig)
//   ellers: done, doneAt, doneBy, by (e-post), byName, img (fra ønskelista)
// Ønskelista (purchase_items) er det huset ønsker seg på sikt; varer kan flyttes begge veier (høyreklikk / ⋯).
// Fjernes med: denne fila, fanen i js/purchase.js, 'handel' i js/meetstore.js og
//   delete from public.meet_items where kind = 'handel';
import * as api from './api.js';
import * as S from './meetstore.js';
import { popup } from './modal.js';
import { printHtml } from './meetprint.js';
import { $, $$, esc, toast, uid, copyText } from './ui.js';

const ADV = 'hb_handel_adv';
const f = { q: '', dept: '', group: 'ingen' };
let ctx = null;

const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const pd = (s) => { const [y, m, d] = String(s || '').split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const DG = ['søn.', 'man.', 'tir.', 'ons.', 'tor.', 'fre.', 'lør.'];
const shortDate = (s) => { const d = pd(s); return `${DG[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; };
const dueText = (s) => { const n = Math.round((pd(s) - pd(today())) / 864e5); return n < 0 ? `forfalt ${shortDate(s)}` : n === 0 ? 'i dag' : n === 1 ? 'i morgen' : `innen ${shortDate(s)}`; };
const kr = (v) => (v == null || v === '' ? '' : Number(v).toLocaleString('nb-NO', { maximumFractionDigits: 2 }) + ' kr');
const num = (s) => { const v = String(s || '').replace(/\s|kr/gi, '').replace(',', '.'); return v === '' || isNaN(+v) ? null : +v; };
const meName = (c) => c.me.display_name || c.me.email;
const deps = (c) => (c.deps || []).filter((d) => !d.archived);
const deptOf = (c, id) => (c.deps || []).find((d) => d.id === id) || null;
const WARN = '<svg class="sh-warn" viewBox="0 0 24 24" aria-label="Viktig"><path d="M12 3 2 21h20L12 3z" fill="currentColor"/><path d="M12 10v5M12 18v.01" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>';
const LINK = '<svg class="ico" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';

export const list = () => S.listItems('handel');
/** Antall som ikke er handlet (til merker og avdelingssider) */
export const openCount = (deptId) => list().filter((x) => !x.done && (!deptId || x.dept === deptId)).length;

const sortOpen = (a, b) => (b.prio ? 1 : 0) - (a.prio ? 1 : 0) || (a.due || '9999').localeCompare(b.due || '9999') || (a.created || '').localeCompare(b.created || '');

// ---------- siden ----------
/** Tegner handlelista i root. c = { me, house, deps, go, root, toWish(prefill), onWish(savedRow) } */
export async function render(c) {
  ctx = c;
  await S.init(c.house.id);
  draw();
}
function filtered(all) {
  const q = f.q.trim().toLowerCase();
  return all.filter((x) => (!f.dept || x.dept === f.dept) && (!q || [x.title, x.note, x.store, x.who].some((v) => (v || '').toLowerCase().includes(q))));
}
function draw() {
  const root = ctx.root; if (!root || !root.isConnected) return;
  const all = filtered(list());
  const open = all.filter((x) => !x.done).sort(sortOpen);
  const cut = new Date(Date.now() - 30 * 864e5).toISOString();
  const done = all.filter((x) => x.done && (x.doneAt || x.updated || '') >= cut).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const groups = f.group === 'ingen' ? [['', open]] : groupBy(open, f.group === 'butikk' ? (x) => (x.store || '').trim() || 'Uten butikk' : (x) => { const d = deptOf(ctx, x.dept); return d ? api.prettyDept(d.name) : 'Uten avdeling'; });
  const sum = open.reduce((s, x) => s + (num(x.price) || 0), 0);
  root.innerHTML = `<div class="sh">
    <form class="sh-quick" id="sh-quick" autocomplete="off"><input type="text" id="sh-qt" maxlength="200" placeholder="Legg til på handlelista … (Enter)"><button type="submit" class="btn">Legg til</button></form>
    <div class="pu-filters sh-filters mf-fold">
      <input type="search" class="mf-keep" id="sh-q" placeholder="Søk i handlelista" value="${esc(f.q)}">
      <select id="sh-dept"><option value="">Alle avdelinger</option>${deps(ctx).map((d) => `<option value="${d.id}" ${f.dept === d.id ? 'selected' : ''}>${esc(api.prettyDept(d.name))}</option>`).join('')}</select>
      <select id="sh-group">${[['ingen', 'Ingen gruppering'], ['butikk', 'Per butikk'], ['avdeling', 'Per avdeling']].map(([v, l]) => `<option value="${v}" ${f.group === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div class="row pu-actions"><span class="muted">${open.length} ${open.length === 1 ? 'ting' : 'ting'} å handle${sum ? ` · ca. ${kr(sum)}` : ''}</span><span class="spacer"></span>
      <button type="button" class="btn" id="sh-copy" data-mob-more="Kopier handlelista">Kopier</button>
      <button type="button" class="btn" id="sh-print" data-mob-more="Skriv ut handlelista">Skriv ut</button></div>
    ${open.length ? groups.map(([g, l]) => `${g ? `<h3 class="sh-gh">${esc(g)} <small class="muted">${l.length}</small></h3>` : ''}<div class="sh-list">${l.map(row).join('')}</div>`).join('')
      : `<p class="muted sh-empty">${list().some((x) => !x.done) ? 'Ingenting passer filteret.' : 'Handlelista er tom. Skriv noe i feltet over, eller trykk «+ Legg til».'}</p>`}
    ${done.length ? `<details class="sh-done"><summary>Handlet siste 30 dager (${done.length})</summary><div class="sh-list">${done.map(row).join('')}</div></details>` : ''}
  </div>`;
  bind();
}
function groupBy(l, key) {
  const m = new Map(); l.forEach((x) => { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
  return [...m.entries()].sort((a, b) => (/^Uten /.test(a[0]) ? 1 : 0) - (/^Uten /.test(b[0]) ? 1 : 0) || a[0].localeCompare(b[0], 'nb'));
}
function row(x) {
  const d = deptOf(ctx, x.dept);
  const meta = [
    d && f.group !== 'avdeling' ? `<span class="sh-dep" style="--dc:${S.deptColor(d.id, ctx.deps) || 'var(--secondary)'}">${esc(api.prettyDept(d.name))}</span>` : '',
    x.store && f.group !== 'butikk' ? `<span>${esc(x.store)}</span>` : '',
    x.due && !x.done ? `<span class="${x.due < today() ? 'late' : x.due === today() ? 'now' : ''}">${dueText(x.due)}</span>` : '',
    x.who ? `<span>${esc(x.who)} handler</span>` : '',
    x.price !== '' && x.price != null ? `<span>ca. ${kr(x.price)}</span>` : '',
    x.done ? `<span>handlet ${x.doneAt ? shortDate(x.doneAt.slice(0, 10)) : ''}${x.doneBy ? ` av ${esc(x.doneBy)}` : ''}</span>` : '',
  ].filter(Boolean).join('');
  return `<div class="sh-row ${x.done ? 'done' : ''}" data-id="${x.id}">
    <label class="sh-ck" title="${x.done ? 'Ikke handlet likevel' : 'Handlet'}"><input type="checkbox" ${x.done ? 'checked' : ''}><span></span></label>
    <button type="button" class="sh-m" data-open>
      <span class="sh-t">${x.prio ? WARN : ''}<b>${esc(x.title)}</b>${x.qty ? `<span class="sh-qty">${esc(x.qty)}</span>` : ''}</span>
      ${x.note ? `<small class="sh-note">${esc(x.note)}</small>` : ''}
      ${meta ? `<span class="sh-meta">${meta}</span>` : ''}</button>
    ${x.url ? `<a class="icon sh-link" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="Åpne lenken">${LINK}</a>` : ''}
    <button type="button" class="icon sh-dots" data-menu title="Mer" aria-label="Mer">⋯</button>
  </div>`;
}
function bind() {
  const root = ctx.root;
  $('#sh-quick', root).onsubmit = (e) => {
    e.preventDefault(); const inp = $('#sh-qt', root); const t = inp.value.trim(); if (!t) return;
    const m = /^(\d+(?:[.,]\d+)?\s*(?:stk|pk|kg|g|l|dl|boks|bokser|poser?|flasker?|ruller?)?)\s+(.+)$/i.exec(t);
    const tt = m ? m[2] : t;
    S.saveItem('handel', base(ctx, { title: tt[0].toLocaleUpperCase('nb') + tt.slice(1), qty: m ? m[1] : '', dept: f.dept || '' }));
    draw(); const n = $('#sh-qt', ctx.root); if (n) n.focus();
  };
  $('#sh-q', root).oninput = (e) => { f.q = e.target.value; const p = e.target.selectionStart; draw(); const q = $('#sh-q', ctx.root); q.focus(); q.setSelectionRange(p, p); };
  $('#sh-dept', root).onchange = (e) => { f.dept = e.target.value; draw(); };
  $('#sh-group', root).onchange = (e) => { f.group = e.target.value; draw(); };
  $('#sh-copy', root).onclick = () => copyText(textList(), 'Handlelista er kopiert');
  $('#sh-print', root).onclick = printList;
  $$('.sh-row', root).forEach((el) => {
    const x = S.getItem('handel', el.dataset.id); if (!x) return;
    $('input', el).onchange = (e) => { toggle(x, e.target.checked); draw(); };
    $('[data-open]', el).onclick = () => openEdit(ctx, x, draw);
    $('[data-menu]', el).onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); rowMenu(r.right - 220, r.bottom + 4, x); };
    el.oncontextmenu = (e) => { if (e.target.closest('input')) return; e.preventDefault(); rowMenu(e.clientX, e.clientY, x); };
  });
}
function toggle(x, on) {
  Object.assign(x, on ? { done: true, doneAt: new Date().toISOString(), doneBy: (ctx.me.display_name || ctx.me.email || '').split(/[\s@]/)[0] } : { done: false, doneAt: null, doneBy: null });
  S.saveItem('handel', x);
  if (on) toast('Handlet ✓');
}
const base = (c, p) => ({ id: uid(), title: '', qty: '', note: '', url: '', dept: '', store: '', price: null, due: '', who: '', prio: false, done: false, by: c.me.email, byName: meName(c), ...p });

// ---------- høyreklikk / ⋯ ----------
export function ctxMenu(x0, y0, head, items) {
  document.querySelectorAll('.cal-ctx').forEach((e) => e.remove());
  const el = document.createElement('div'); el.className = 'cal-ctx sh-ctx'; el.setAttribute('role', 'menu');
  el.innerHTML = `<div class="cal-ctx-h">${esc(head)}</div>${items.map(([l, , cls], i) => `<button type="button" role="menuitem" data-i="${i}" class="${cls || ''}">${esc(l)}</button>`).join('')}`;
  document.body.appendChild(el);
  el.style.left = `${Math.max(8, Math.min(x0, innerWidth - el.offsetWidth - 8))}px`; el.style.top = `${Math.min(y0, innerHeight - el.offsetHeight - 8)}px`;
  $$('button', el).forEach((b) => b.onclick = () => { el.remove(); items[+b.dataset.i][1](); });
  setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!el.contains(e.target)) { el.remove(); document.removeEventListener('pointerdown', off, true); } }, true), 0);
}
function rowMenu(x0, y0, x) {
  ctxMenu(x0, y0, x.title, [
    ['Rediger …', () => openEdit(ctx, x, draw)],
    [x.done ? 'Ikke handlet likevel' : 'Merk som handlet', () => { toggle(x, !x.done); draw(); }],
    ['Flytt til ønskelista', () => moveToWish(ctx, x).then(draw)],
    ['Slett', () => { if (!confirm(`Slette «${x.title}» fra handlelista?`)) return; S.deleteItem('handel', x.id); toast('Slettet'); draw(); }, 'danger-txt'],
  ]);
}

// ---------- flytt mellom lister ----------
/** Handleliste → ønskeliste (purchase_items). Returnerer den lagrede raden. */
export async function moveToWish(c, x) {
  const d = deptOf(c, x.dept);
  const p = num(x.price);
  const q = parseInt(String(x.qty || '').replace(/[^\d]/g, ''), 10);
  try {
    const saved = await api.piSave(c.house.id, {
      name: x.title.slice(0, 300), description: x.note || '', product_url: /^https?:\/\//i.test(x.url || '') ? x.url : '', image_url: x.img || '',
      quantity: q > 0 ? q : 1, priority: x.prio ? 8 : 5, price_ex: p == null ? null : Math.round((p / 1.25) * 100) / 100,
      department: d ? api.prettyDept(d.name) : '', proposed_by: x.byName || meName(c), status: 'aktiv', updated_by: meName(c),
    });
    S.deleteItem('handel', x.id);
    if (c.onWish) c.onWish(saved);
    toast('Flyttet til ønskelista');
    return saved;
  } catch (e) { console.error(e); toast('Kunne ikke flytte: ' + e.message); return null; }
}
/** Ønskeliste → handleliste. Lager handle-raden; kalleren sletter ønsket. */
export function fromWish(c, it) {
  const d = (c.deps || []).find((y) => y.name.toLocaleLowerCase('nb') === String(it.department || '').toLocaleLowerCase('nb'));
  const inc = it.price_ex == null ? null : Math.round(Number(it.price_ex) * 125) / 100;
  return S.saveItem('handel', base(c, {
    title: it.name, qty: it.quantity > 1 ? String(it.quantity) : '', note: it.description || '', url: it.product_url || '', img: it.image_url || '',
    dept: d ? d.id : '', price: inc == null ? null : Math.round(inc * (it.quantity || 1) * 100) / 100, prio: it.priority >= 8, byName: it.proposed_by || meName(c),
  }));
}

// ---------- ny / rediger ----------
/**
 * Popup for ny eller endret vare. Øverst velges Handleliste eller Ønskeliste (bare for nye);
 * velger du Ønskeliste, lukkes vinduet og c.toWish({ name, description, product_url, department }) åpner ønske-skjemaet.
 */
export async function openEdit(c, x, after, pre = {}) {
  await S.init(c.house.id);
  const isNew = !x;
  const it = x ? { ...x } : base(c, pre);
  let adv = !!(it.dept && !isNew) || !!(it.store || it.due || it.who || it.prio || (it.price != null && it.price !== ''));
  try { if (localStorage.getItem(ADV) === '1') adv = true; } catch { /* */ }
  const stores = [...new Set(list().map((y) => (y.store || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'nb'));
  const advSum = () => [deptOf(c, $('#sh-dept-e', box)?.value) && api.prettyDept(deptOf(c, $('#sh-dept-e', box).value).name), $('#sh-store', box)?.value.trim(), $('#sh-due', box)?.value && dueText($('#sh-due', box).value)].filter(Boolean).join(' · ');
  const body = `${isNew && c.toWish ? `<div class="seg sh-which" role="tablist"><button type="button" class="on" data-w="handel">Handleliste</button><button type="button" data-w="onske">Ønskeliste</button></div>
      <p class="muted sh-which-t">Handlelista er det som skal kjøpes nå. Ønskelista er det huset ønsker seg på sikt, med pris, prioritet og budsjett.</p>` : ''}
    <label>Hva skal handles?<input type="text" id="sh-t" maxlength="200" value="${esc(it.title)}" placeholder="F.eks. Kaffe, filterposer"></label>
    <div class="sh-2"><label>Antall<input type="text" id="sh-qty" maxlength="40" value="${esc(it.qty)}" placeholder="F.eks. 2 pk"></label>
      <label>Lenke<input type="url" id="sh-url" value="${esc(it.url)}" placeholder="https://"></label></div>
    <label>Beskrivelse<textarea id="sh-note" rows="2" maxlength="1000" placeholder="Merke, størrelse, hva det skal brukes til …">${esc(it.note)}</textarea></label>
    <button type="button" class="sh-advbtn" id="sh-adv" aria-expanded="${adv}"><span>${adv ? 'Skjul avanserte' : 'Vis avanserte'}</span><i class="hd-chev"></i><small class="muted" id="sh-advsum"></small></button>
    <div class="sh-adv" id="sh-advbox" ${adv ? '' : 'hidden'}>
      <div class="sh-2"><label>Avdeling<select id="sh-dept-e"><option value="">Hele huset</option>${deps(c).map((d) => `<option value="${d.id}" ${it.dept === d.id ? 'selected' : ''}>${esc(api.prettyDept(d.name))}</option>`).join('')}</select></label>
        <label>Butikk<input type="text" id="sh-store" list="sh-stores" maxlength="80" value="${esc(it.store)}" placeholder="F.eks. Rema 1000"><datalist id="sh-stores">${stores.map((s) => `<option value="${esc(s)}">`).join('')}</datalist></label></div>
      <div class="sh-2"><label>Trengs innen<input type="date" id="sh-due" value="${esc(it.due)}"></label>
        <label>Ca. pris (kr inkl. mva)<input type="text" inputmode="decimal" id="sh-price" value="${it.price == null ? '' : esc(String(it.price))}" placeholder="Totalt"></label></div>
      <label>Hvem handler?<input type="text" id="sh-who" maxlength="80" value="${esc(it.who)}" placeholder="Valgfritt"></label>
      <label class="check sh-prio"><input type="checkbox" id="sh-prio" ${it.prio ? 'checked' : ''}> ${WARN} Viktig – må handles snart</label>
    </div>
    <p class="err" id="sh-err"></p>`;
  const foot = `${isNew ? '' : '<button type="button" class="btn" id="sh-towish">Flytt til ønskelista</button>'}<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" id="sh-save">${isNew ? 'Legg på handlelista' : 'Lagre'}</button>`;
  let dirty = false;
  const p = popup({ title: isNew ? 'Ny på handlelista' : 'Rediger', body, foot, cls: 'kp-form sh-pop', dirty: () => dirty, onSave: () => save() });
  const box = p.el;
  box.addEventListener('input', () => { dirty = true; }); box.addEventListener('change', () => { dirty = true; });
  const setAdv = (on) => { adv = on; $('#sh-advbox', box).hidden = !on; $('#sh-adv', box).setAttribute('aria-expanded', on); $('#sh-adv span', box).textContent = on ? 'Skjul avanserte' : 'Vis avanserte'; $('#sh-advsum', box).textContent = on ? '' : advSum(); try { localStorage.setItem(ADV, on ? '1' : '0'); } catch { /* */ } };
  $('#sh-adv', box).onclick = () => setAdv(!adv);
  $('#sh-advsum', box).textContent = adv ? '' : advSum();
  $$('[data-w]', box).forEach((b) => b.onclick = () => {
    if (b.dataset.w !== 'onske') return;
    const d = deptOf(c, $('#sh-dept-e', box).value);
    const prefill = { name: $('#sh-t', box).value.trim(), description: $('#sh-note', box).value.trim(), product_url: $('#sh-url', box).value.trim(), department: d ? api.prettyDept(d.name) : (pre.deptName || '') };
    dirty = false; p.close(); c.toWish(prefill);
  });
  const read = () => {
    const pr = $('#sh-price', box).value.trim();
    return { title: $('#sh-t', box).value.trim(), qty: $('#sh-qty', box).value.trim(), url: $('#sh-url', box).value.trim(), note: $('#sh-note', box).value.trim(),
      dept: $('#sh-dept-e', box).value, store: $('#sh-store', box).value.trim(), due: $('#sh-due', box).value, price: pr === '' ? null : num(pr),
      who: $('#sh-who', box).value.trim(), prio: $('#sh-prio', box).checked };
  };
  function save() {
    const v = read(), err = $('#sh-err', box); err.textContent = '';
    if (!v.title) { err.textContent = 'Skriv hva som skal handles.'; $('#sh-t', box).focus(); throw new Error('mangler'); }
    if (v.url && !/^https?:\/\//i.test(v.url)) { err.textContent = 'Lenken må starte med https://'; throw new Error('lenke'); }
    if ($('#sh-price', box).value.trim() && v.price == null) { err.textContent = 'Prisen må være et tall.'; throw new Error('pris'); }
    const o = Object.assign(x || it, v);
    S.saveItem('handel', o);
    dirty = false; toast(isNew ? 'Lagt på handlelista' : 'Lagret');
    after && after(o);
  }
  $('#sh-save', box).onclick = () => { try { save(); p.close(); } catch { /* feilen vises i vinduet */ } };
  $('[data-x]', box).onclick = () => p.close();
  const tw = $('#sh-towish', box);
  if (tw) tw.onclick = async () => { try { Object.assign(x, read()); } catch { /* */ } dirty = false; p.close(); await moveToWish(c, x); after && after(); };
  $('#sh-t', box).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#sh-save', box).click(); } };
  setTimeout(() => $('#sh-t', box).focus(), 40);
  return p;
}

// ---------- eksport ----------
function textList() {
  const open = filtered(list()).filter((x) => !x.done).sort(sortOpen);
  const g = groupBy(open, (x) => (x.store || '').trim() || 'Uten butikk');
  const line = (x) => `☐ ${x.qty ? x.qty + ' ' : ''}${x.title}${x.note ? ` (${x.note})` : ''}`;
  return g.length > 1 || (g[0] && g[0][0] !== 'Uten butikk') ? g.map(([k, l]) => `${k}\n${l.map(line).join('\n')}`).join('\n\n') : open.map(line).join('\n');
}
function printList() {
  const open = filtered(list()).filter((x) => !x.done).sort(sortOpen);
  const g = groupBy(open, (x) => (x.store || '').trim() || 'Uten butikk');
  const html = `<div class="mp"><div class="mp-page sh-print"><h1>Handleliste</h1><p class="sh-pmeta">${esc(ctx.house.name || '')} · ${new Date().toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
    ${g.map(([k, l]) => `${g.length > 1 || k !== 'Uten butikk' ? `<h2>${esc(k)}</h2>` : ''}<ul>${l.map((x) => `<li><span class="b"></span><span><b>${x.qty ? esc(x.qty) + ' ' : ''}${esc(x.title)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</span></li>`).join('')}</ul>`).join('')}</div></div>`;
  printHtml(html, `Handleliste ${today()}`, `@page { size: A4; margin: 0; }
    .sh-print{padding:18mm 20mm;font-family:'Jost',Arial,sans-serif;color:#1d1d1b}.sh-print h1{margin:0;font-size:24pt}.sh-pmeta{color:#777;margin:1mm 0 6mm}
    .sh-print h2{font-size:13pt;margin:6mm 0 2mm;border-bottom:.3mm solid #ccc;padding-bottom:1mm}.sh-print ul{list-style:none;margin:0;padding:0}
    .sh-print li{display:flex;gap:4mm;align-items:flex-start;padding:2mm 0;border-bottom:.2mm dotted #ddd;font-size:12pt}
    .sh-print li .b{width:4.5mm;height:4.5mm;border:.4mm solid #555;border-radius:1mm;flex:none;margin-top:.6mm}.sh-print small{display:block;color:#666;font-size:10pt}`);
}
