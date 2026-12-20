// Mitt dashbord (018): personlig oppsett av widgets. Første versjon før designpiloten – rutenettet med
// dra og slipp kommer i designrunden; her endres rekkefølge og størrelse med knapper.
import * as S from './meetstore.js';
import * as api from './api.js';
import * as W from './widgets.js';
import { dashLocked } from './perms.js';
import { $, $$, esc, toast, masonry } from './ui.js';

let wc = null, items = [], all = {}, editMode = false;
const SIZES = { s: 'Liten', m: 'Middels', l: 'Bred' };
const UKE = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const greet = () => { const h = new Date().getHours(); return h < 10 ? 'God morgen' : h < 17 ? 'God dag' : 'God kveld'; };
const firstName = () => String(wc.me.display_name || '').trim().split(/\s+/)[0];
const dayLine = () => { const d = new Date(); const t = `${UKE[d.getDay()]} ${d.getDate()}. ${MND[d.getMonth()]}`; return t[0].toUpperCase() + t.slice(1); };
const isAdm = () => wc.me.superadmin || (wc.me.role === 'admin' && wc.me.house_id === wc.house.id);

export async function show(c) {
  // ENKEL FORSIDE (UX 19.12): medlemmer og fellesbrukere får store knapper i stedet for dashbordet (js/start.js)
  if (!c.full) { try { const st = await import('./start.js'); if (await st.wanted(c)) return st.show(c); } catch (e) { console.warn(e); } }
  wc = { ...c };
  wc.root.innerHTML = '<div class="loading">Laster …</div>';
  await S.load(wc.house.id);
  wc.deps = await api.listDepartments(wc.house.id).catch(() => []);
  all = { ...W.WIDGETS, ...(await W.deptWidgets()) };
  items = dashLocked(wc.me) ? W.defaultLayout(wc.me, wc.house) : (await W.loadLayout(wc.me, wc.house)) || W.defaultLayout(wc.me, wc.house);
  editMode = false;
  simpleOk = /^medlem/.test(wc.me.role || '') && !wc.me.superadmin; try { simpleOk = simpleOk || (await import('./deptmsg.js')).isShared(wc.me); } catch { /* */ }
  draw();
}

let simpleOk = false;  // medlem eller fellesbruker: knapp tilbake til den enkle forsiden
async function draw() {
  const locked = dashLocked(wc.me);
  wc.root.innerHTML = `<div class="mt wgd${editMode ? ' editing' : ''}">
    <div class="dp-head wgd-head"><div><div class="eyebrow">${esc(greet())}</div><h1 class="mt-h1">${esc(firstName() ? `Hei, ${firstName()}` : 'Hjem')}</h1>
      <p class="sub" style="margin:0">${esc(dayLine())} · ${esc(wc.house.name)}${locked ? ' · dashbordet er låst' : editMode ? ' · dra kortene eller bruk ↑ ↓ for å flytte' : ''}</p></div>
      <span class="spacer"></span>
      ${simpleOk ? '<button class="btn" id="wd-simple">Enkel forside</button>' : ''}
      ${locked ? '' : editMode ? `${isAdm() ? '<button class="btn" id="wd-std">Bruk for alle …</button>' : ''}<button class="btn" id="wd-reset">Tilbakestill min forside</button><button class="btn" id="wd-add">+ Legg til</button><button class="btn primary or" id="wd-done">Ferdig</button>` : '<button class="btn" id="wd-edit">Endre forsiden</button>'}
    </div>
    <div class="wg-grid" id="wg-grid"></div>
  </div>`;
  const grid = $('#wg-grid');
  for (const [i, it] of items.entries()) {
    await W.mount(wc, it, all, grid);
    const sec = grid.lastElementChild;
    if (editMode && sec && sec.dataset.wid === it.id) {
      const w = all[it.id];
      sec.draggable = true; sec.dataset.i = i;
      sec.insertAdjacentHTML('beforeend', '<span class="wg-rs" title="Dra for å endre størrelse" aria-hidden="true"></span>');
      sec.insertAdjacentHTML('afterbegin', `<div class="wg-edit"><span class="wg-grip" title="Dra for å flytte">⠿</span><span class="seg">${w.sizes.map((s) => `<button type="button" data-sz="${s}" data-i="${i}" class="${(it.size || w.sizes[0]) === s ? 'on' : ''}">${SIZES[s]}</button>`).join('')}</span><span class="spacer"></span>
        <button type="button" class="icon wg-mv" data-mv="-1" data-i="${i}" aria-label="Flytt «${esc(w.title)}» opp" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" class="icon wg-mv" data-mv="1" data-i="${i}" aria-label="Flytt «${esc(w.title)}» ned" ${i === items.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="icon dd-del" data-rm="${i}" aria-label="Fjern «${esc(w.title)}»">×</button></div>`);
    }
  }
  if (!items.length) grid.innerHTML = '<p class="muted">Ingen widgets. Trykk «Endre» og «+ Legg til».</p>';
  if (editMode) bindDrag(grid); else masonry(grid, 700);  // murstein når man ikke flytter kort
  const persist = async () => { if (!(await W.saveLayout(wc.me, wc.house, items))) toast('Lagret på denne enheten. Kjør migrasjon 018 for å lagre på tvers av PC og mobil.'); };
  $$('[data-sz]').forEach((b) => b.onclick = () => { items[+b.dataset.i].size = b.dataset.sz; persist(); draw(); });
  $$('[data-mv]').forEach((b) => b.onclick = () => { const i = +b.dataset.i, j = i + +b.dataset.mv; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; persist(); draw(); });
  $$('[data-rm]').forEach((b) => b.onclick = () => { items.splice(+b.dataset.rm, 1); persist(); draw(); });
  const e = $('#wd-edit'); if (e) e.onclick = () => { editMode = true; draw(); };
  const sm = $('#wd-simple'); if (sm) sm.onclick = async () => { const st = await import('./start.js'); st.setChoice(wc, 'enkel'); st.show(wc); };
  const d = $('#wd-done'); if (d) d.onclick = () => { editMode = false; draw(); };
  const r = $('#wd-reset'); if (r) r.onclick = () => { items = W.defaultLayout(wc.me, wc.house); persist(); draw(); };
  const a = $('#wd-add'); if (a) a.onclick = addDialog;
  const st = $('#wd-std'); if (st) st.onclick = stdDialog;
}

function addDialog() {
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg';
  const okW = ([, w]) => !w.soon && (!w.admin || isAdm(wc.me, wc.house));
  const hus = Object.entries(all).filter(([, w]) => w.scope === 'hus').filter(okW), avd = Object.entries(all).filter(([, w]) => w.scope === 'avd').filter(okW);
  bg.innerHTML = `<div class="pu-modal da-modal da-wide"><h2 style="margin-top:0">Legg til på forsiden</h2>
    <h3 class="da-h3">For hele huset</h3><div class="wg-pick">${hus.map(([id, w]) => `<button type="button" class="wg-opt" data-add="${id}"><b>${esc(w.title)}</b><small class="muted">${esc(w.desc || '')}</small></button>`).join('')}</div>
    <h3 class="da-h3">Fra en avdeling</h3><label class="da-f">Avdeling<select id="wa-dept">${wc.deps.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>
    <div class="wg-pick">${avd.map(([id, w]) => `<button type="button" class="wg-opt" data-add="${id}" data-avd="1"><b>${esc(w.title)}</b><small class="muted">${esc(w.desc || '')}</small></button>`).join('')}</div>
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-x>Lukk</button></div></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  $('[data-x]', bg).onclick = close;
  $$('[data-add]', bg).forEach((b) => b.onclick = () => {
    const w = all[b.dataset.add];
    items.push({ id: b.dataset.add, size: w.sizes.includes('m') ? 'm' : w.sizes[0], ...(b.dataset.avd ? { dept: $('#wa-dept', bg).value } : {}) });
    W.saveLayout(wc.me, wc.house, items); close(); draw(); toast(`«${w.title}» er lagt til`);
  });
}
function stdDialog() {
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg';
  bg.innerHTML = `<div class="pu-modal da-modal"><h2 style="margin-top:0">Gjør oppsettet til standard</h2>
    <p>Standarden brukes av alle som ikke har laget sitt eget oppsett, og når noen trykker «Tilbake til standard». Låste kontoer (som resepsjonen) får alltid standarden.</p>
    <div class="cal-acts"><button class="btn" data-x>Avbryt</button><span class="spacer"></span><button class="btn" data-k="admin">Standard for admin</button><button class="btn primary or" data-k="alle">Standard for alle</button></div></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  $('[data-x]', bg).onclick = close;
  $$('[data-k]', bg).forEach((b) => b.onclick = () => { const st = S.settings(); st.dashDefaults = { ...(st.dashDefaults || {}), [b.dataset.k]: JSON.parse(JSON.stringify(items)) }; S.saveSettings(); close(); toast('Standarden er lagret'); });
}

// ---------- dra for å flytte, dra i hjørnet for å endre størrelse ----------
function bindDrag(grid) {
  let from = null;
  const save = () => { W.saveLayout(wc.me, wc.house, items); draw(); };
  $$('.wg[data-i]', grid).forEach((sec) => {
    sec.addEventListener('dragstart', (e) => { if (e.target.closest('.wg-rs, button, select, input')) { e.preventDefault(); return; } from = +sec.dataset.i; sec.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(from)); } catch { /* */ } });
    sec.addEventListener('dragend', () => { sec.classList.remove('dragging'); $$('.wg.drop-before, .wg.drop-after', grid).forEach((x) => x.classList.remove('drop-before', 'drop-after')); });
    sec.addEventListener('dragover', (e) => {
      if (from === null) return; e.preventDefault();
      const r = sec.getBoundingClientRect(), after = (e.clientX - r.left) > r.width / 2;
      $$('.wg.drop-before, .wg.drop-after', grid).forEach((x) => x.classList.remove('drop-before', 'drop-after'));
      if (+sec.dataset.i !== from) sec.classList.add(after ? 'drop-after' : 'drop-before');
    });
    sec.addEventListener('drop', (e) => {
      e.preventDefault(); if (from === null) return;
      const to = +sec.dataset.i, after = sec.classList.contains('drop-after');
      if (to !== from) { const [it] = items.splice(from, 1); let j = to + (after ? 1 : 0); if (from < j) j--; items.splice(j, 0, it); }
      from = null; save();
    });
    // størrelse: dra i hjørnet; bredden rundes til liten (1/4), middels (2/4) eller bred (hele raden)
    const rs = $('.wg-rs', sec); if (!rs) return;
    rs.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); rs.setPointerCapture(e.pointerId);
      const i = +sec.dataset.i, w = all[items[i].id], startW = sec.getBoundingClientRect().width, x0 = e.clientX;
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length, cw = grid.getBoundingClientRect().width / cols;
      let size = items[i].size;
      const move = (ev) => {
        const span = Math.max(1, Math.min(cols, Math.round((startW + ev.clientX - x0) / cw)));
        const want = span >= cols ? 'l' : span >= 2 ? 'm' : 's';
        const ok = w.sizes.includes(want) ? want : w.sizes.reduce((b, z) => (Math.abs('sml'.indexOf(z) - 'sml'.indexOf(want)) < Math.abs('sml'.indexOf(b) - 'sml'.indexOf(want)) ? z : b), w.sizes[0]);
        if (ok !== size) { sec.classList.remove('wg-' + size); size = ok; sec.classList.add('wg-' + size); }
      };
      const up = () => { rs.removeEventListener('pointermove', move); rs.removeEventListener('pointerup', up); if (size !== items[i].size) { items[i].size = size; save(); } };
      rs.addEventListener('pointermove', move); rs.addEventListener('pointerup', up);
    });
  });
}
