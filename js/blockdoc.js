// Felles dokument-system for møter: en sak er en rekke elementer (Diskusjon, Resultat, Oppgave …).
// Hold musen mellom to linjer for «+», eller skriv / i teksten for hurtigsøk. Samme utseende som i referatet.
// Endrer du skrivingen her (eller i richtext.js), gjelder det alle møtetypene.
import { createEditor, htmlToPlain, sanitize } from './richtext.js';
import { pillInput } from './pills.js';
import { esc, uid } from './ui.js';

// ---------- elementtyper ----------
// kind: rich = tekstfelt · people = navn + tekst · task = oppgave · tema = tittel + tekst
export const ELEMENTS = {
  tekst:     { label: 'Tekst',      kind: 'rich',   hint: 'Vanlig avsnitt',                    ph: 'Skriv …',                    alias: ['avsnitt', 'notat'] },
  diskusjon: { label: 'Diskusjon',  kind: 'rich',   hint: 'Hva ble sagt',                      ph: 'Hva ble sagt? Skriv / for flere elementer', alias: ['disk', 'sagt'] },
  forslag:   { label: 'Forslag',    kind: 'rich',   hint: 'Et forslag som ble lagt fram',      ph: 'Hva ble foreslått?',         alias: ['idé', 'ide'] },
  resultat:  { label: 'Resultat',   kind: 'rich',   hint: 'Hva ble bestemt',                   ph: 'Hva ble vi enige om?',       alias: ['vedtak', 'bestemt', 'konklusjon'] },
  kommentar: { label: 'Kommentar',  kind: 'rich',   hint: 'En kort merknad',                   ph: 'Kommentar …',                alias: ['merknad', 'notis'] },
  ansvarlig: { label: 'Ansvarlig',  kind: 'people', hint: 'Hvem følger opp',                   ph: 'Hva skal følges opp? (valgfritt)', alias: ['ansvar', 'hvem', 'oppfølging'] },
  oppgave:   { label: 'Oppgave',    kind: 'task',   hint: 'Lages også under Oppgaver, med frist', ph: 'Beskrivelse (valgfritt)',  alias: ['todo', 'gjøremål', 'frist'] },
  tema:      { label: 'Tema',       kind: 'tema',   hint: 'Tema med tekst ved siden av',       ph: 'Skriv hva som ble sagt …',   alias: ['punkt', 'orientering'] },
  forstaelse: { label: 'Vår felles forståelse', kind: 'rich', hint: 'Hva vi ble enige om at standarden betyr for oss', ph: 'Slik forstår vi standarden …', alias: ['felles', 'forståelse', 'forstaelse', 'oppsummering'] },
  enkelt:    { label: 'Enkelt forklart', kind: 'rich', hint: 'Legger inn en enkel forklaring av standarden', ph: 'Enkel forklaring …', alias: ['enkelt', 'forklart', 'enkelt-forklart', 'forklaring'] },
  sporsmal:  { label: 'Spørsmål',   kind: 'tema',   hint: 'Velg et spørsmål til diskusjon',    ph: 'Hva svarte folk?',            alias: ['spm', 'sporsmal', 'spørsmål', 'question'] },
};
export const newElement = (t, extra = {}) => {
  const k = ELEMENTS[t].kind;
  const e = { id: uid(), t, html: '' };
  if (k === 'people') e.names = [];
  if (k === 'task') Object.assign(e, { title: '', names: [], due: '' });
  if (k === 'tema') e.title = '';
  return Object.assign(e, extra);
};
export const elementHasContent = (e) => !!(htmlToPlain(e.html || '').trim() || (e.title || '').trim() || (e.names || []).length || e.due);

// ---------- visning (samme klasser i editor og referat) ----------
const fmtDue = (d) => { if (!d) return ''; const [y, m, dd] = d.split('-'); return `${+dd}.${+m}.${y}`; };
/** Les-bare HTML for ett element (referat, utvidet visning) */
export function elementHtml(e) {
  const def = ELEMENTS[e.t] || ELEMENTS.tekst;
  const body = sanitize(e.html || '');
  if (e.t === 'sporsmal') return `<div class="el el-sporsmal"><div class="el-lab">Spørsmål</div><div class="el-tt">${esc(e.title || '')}</div><div class="el-tx">${body}</div></div>`;
  if (def.kind === 'tema') return `<div class="el el-tema"><div class="el-tt">${esc(e.title || '')}</div><div class="el-tx">${body}</div></div>`;
  if (def.kind === 'people') return `<div class="el el-ansvarlig"><div class="el-lab">Ansvarlig</div><div class="el-names">${(e.names || []).map((n) => `<span class="el-pill">${esc(n)}</span>`).join('')}</div>${body ? `<div class="el-tx">${body}</div>` : ''}</div>`;
  if (def.kind === 'task') return `<div class="el el-oppgave"><div class="el-lab">Oppgave${e.due ? `<span class="el-due">Frist ${fmtDue(e.due)}</span>` : ''}</div><div class="el-tt">${esc(e.title || '')}</div>${body ? `<div class="el-tx">${body}</div>` : ''}${(e.names || []).length ? `<div class="el-names">${e.names.map((n) => `<span class="el-pill">${esc(n)}</span>`).join('')}</div>` : ''}</div>`;
  if (e.t === 'tekst') return `<div class="el el-tekst">${body}</div>`;
  return `<div class="el el-${e.t}"><div class="el-lab">${def.label}</div><div class="el-tx">${body}</div></div>`;
}

// ---------- meny (+ og /) ----------
let menu = null;
function closeMenu() { if (menu) { menu.el.remove(); menu = null; } }
function matches(types, q, defs = ELEMENTS) {
  q = (q || '').toLowerCase();
  const list = types.filter((t) => defs[t]).map((t) => ({ t, alias: [], ...defs[t] }));
  if (!q) return list;
  const score = (x) => (x.label.toLowerCase().startsWith(q) ? 0 : x.alias.some((a) => a.startsWith(q)) ? 1 : x.label.toLowerCase().includes(q) ? 2 : 9);
  return list.filter((x) => score(x) < 9).sort((a, b) => score(a) - score(b));
}
function openMenu({ rect, types, search, query = '', onPick, defs = ELEMENTS }) {
  closeMenu();
  const el = document.createElement('div');
  el.className = 'bd-menu';
  document.body.appendChild(el);
  menu = { el, types, query, sel: 0, onPick, search, defs };
  el.innerHTML = `${search ? '<input type="text" class="bd-search" placeholder="Søk … (f.eks. res)">' : ''}<div class="bd-items"></div>`;
  const top = Math.min(rect.bottom + 6, window.innerHeight - 330);
  el.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 270)) + 'px';
  el.style.top = Math.max(8, top) + 'px';
  drawMenu();
  if (search) {
    const s = el.querySelector('.bd-search');
    s.focus();
    s.addEventListener('input', () => { menu.query = s.value; menu.sel = 0; drawMenu(); });
    s.addEventListener('keydown', (e) => menuKey(e));
  }
  setTimeout(() => document.addEventListener('mousedown', outside), 0);
}
function outside(e) { if (menu && !menu.el.contains(e.target)) { closeMenu(); document.removeEventListener('mousedown', outside); } }
function drawMenu() {
  const list = matches(menu.types, menu.query, menu.defs);
  menu.list = list;
  if (menu.sel >= list.length) menu.sel = Math.max(0, list.length - 1);
  menu.el.querySelector('.bd-items').innerHTML = list.length ? list.map((x, i) => `<button type="button" class="bd-item ${i === menu.sel ? 'sel' : ''}" data-t="${x.t}">
      <span class="bd-sw el-sw-${x.t} ${x.cmd ? 'bd-cmd' : ''}">${x.icon || ''}</span><span><b>${esc(x.label)}</b><small>${esc(x.hint)}</small></span></button>`).join('')
    : '<div class="bd-none">Ingen treff – trykk Esc</div>';
  menu.el.querySelectorAll('.bd-item').forEach((b) => {
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => pick(b.dataset.t);
  });
}
function pick(t) { const m = menu; closeMenu(); document.removeEventListener('mousedown', outside); if (m && t) m.onPick(t); }
/** true hvis tasten ble brukt av menyen */
function menuKey(e) {
  if (!menu) return false;
  const n = (menu.list || []).length;
  if (e.key === 'ArrowDown') { menu.sel = (menu.sel + 1) % Math.max(1, n); drawMenu(); }
  else if (e.key === 'ArrowUp') { menu.sel = (menu.sel - 1 + n) % Math.max(1, n); drawMenu(); }
  else if (e.key === 'Enter' || e.key === 'Tab') { if (!n) { closeMenu(); return false; } pick(menu.list[menu.sel].t); }
  else if (e.key === 'Escape') closeMenu();
  else return false;
  e.preventDefault(); e.stopPropagation();
  return true;
}

// Tekst rett før markøren i samme linje: «/res» -> 'res'
function slashQuery(area) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) return null;
  const r = sel.getRangeAt(0);
  if (!area.contains(r.startContainer)) return null;
  const node = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
  let scope = node.closest('li,p,div');
  if (!scope || !area.contains(scope)) scope = area;
  const pre = document.createRange();
  pre.selectNodeContents(scope);
  pre.setEnd(r.startContainer, r.startOffset);
  const m = pre.toString().replace(/ /g, ' ').match(/(?:^|\s)\/([^\s/]{0,20})$/);
  return m ? m[1] : null;
}
function caretRect(area) {
  const sel = window.getSelection();
  if (sel.rangeCount) {
    const r = sel.getRangeAt(0).cloneRange();
    const rects = r.getClientRects();
    if (rects.length) return rects[rects.length - 1];
  }
  return area.getBoundingClientRect();
}

// ---------- editor ----------
/**
 * createDoc(host, els, opts) – els er en liste som endres direkte.
 * opts: { types: [...] (lov å legge til), onChange(), names(): string[], onTask(el), onTaskRemove(el), empty: 'diskusjon' }
 */
export function createDoc(host, els, opts = {}) {
  // opts.commands: egne /-kommandoer som ikke er elementer, f.eks. { delmal: { label, hint, alias, icon, run() } }
  const cmds = Object.fromEntries(Object.entries(opts.commands || {}).map(([k, v]) => [k, { cmd: true, alias: [], ...v }]));
  const defs = { ...ELEMENTS, ...cmds };
  const types = [...(opts.types || Object.keys(ELEMENTS)), ...Object.keys(cmds)];
  const changed = () => opts.onChange && opts.onChange();
  const insertAt = (i, t, extra) => {
    if (cmds[t]) { cmds[t].run(i); return; }
    if (t === 'sporsmal' && opts.onQuestion && !extra) { opts.onQuestion((q) => insertAt(i, t, { title: q })); return; }
    if (!extra && opts.prefill && opts.prefill[t]) extra = opts.prefill[t]();
    const e = newElement(t, extra || {});
    els.splice(i, 0, e);
    if (t === 'oppgave' && opts.onTask) opts.onTask(e);
    render(); changed();
    focusEl(e.id);
  };
  const focusEl = (id) => {
    const box = host.querySelector(`.bd-el[data-id="${id}"]`);
    if (!box) return;
    const f = e0(box);
    if (f) { f.focus(); box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  };
  // første felt å skrive i: spørsmål går rett til svaret
  const e0 = (box) => box.querySelector(box.classList.contains('el-sporsmal') && box.querySelector('.el-title-in').value ? '.rt-area' : 'input.el-title-in, .rt-area, .pill-in');
  const plus = opts.plus !== false;
  const ins = (i, last) => (plus ? `<div class="bd-ins ${last ? 'last' : ''}" data-at="${i}"><button type="button" tabindex="-1" class="bd-plus" title="Legg til element (eller skriv / i teksten)">+</button>${last ? '<span class="bd-hint">Legg til · eller skriv <kbd>/</kbd></span>' : ''}</div>` : '<div class="bd-gap"></div>');

  function render() {
    host.classList.add('bd');
    host.innerHTML = els.map((e, i) => {
      const def = ELEMENTS[e.t] || ELEMENTS.tekst;
      const lab = e.t === 'tekst' ? '' : `<div class="el-lab">${def.label}</div>`;
      return `${ins(i)}<div class="bd-el el el-${e.t}" data-id="${e.id}">
        ${e.fixed ? '' : `<button type="button" tabindex="-1" class="bd-x" title="Fjern ${esc(def.label.toLowerCase())}">×</button>`}
        ${def.kind === 'rich' ? `${lab}<div class="el-tx bd-rt"></div>` : ''}
        ${e.t === 'sporsmal' ? `<div class="el-lab">Spørsmål</div><input type="text" class="el-title-in el-tt" placeholder="Spørsmål" value="${esc(e.title || '')}"><div class="el-tx bd-rt"></div>`
          : def.kind === 'tema' ? `<input type="text" class="el-title-in el-tt" placeholder="Tema" value="${esc(e.title || '')}"><div class="el-tx bd-rt"></div>` : ''}
        ${def.kind === 'people' ? `${lab}<div class="el-names bd-pills"></div><div class="el-tx bd-rt"></div>` : ''}
        ${def.kind === 'task' ? `<div class="el-lab"><label class="tk-check small el-done" title="Marker som ferdig"><input type="checkbox" ${e.done ? 'checked' : ''}><span></span></label>Oppgave <span class="el-sub">– vises også under Oppgaver</span></div>
          <input type="text" class="el-title-in el-tt" placeholder="Hva skal gjøres?" value="${esc(e.title || '')}">
          <div class="el-tx bd-rt"></div>
          <div class="el-taskrow"><span class="el-k">Ansvarlig</span><div class="bd-pills"></div><span class="el-k">Frist</span><input type="date" class="el-due-in" value="${esc(e.due || '')}"></div>` : ''}
      </div>`;
    }).join('') + ins(els.length, true);

    host.querySelectorAll('.bd-el').forEach((box) => {
      const e = els.find((x) => x.id === box.dataset.id);
      const def = ELEMENTS[e.t] || ELEMENTS.tekst;
      const rtHost = box.querySelector('.bd-rt');
      if (rtHost) {
        const ed = createEditor(rtHost, e.html || '', e.ph || def.ph, (html) => { e.html = html; if (def.kind === 'task' && opts.onTask) opts.onTask(e); changed(); }, { bar: false });
        bindSlash(ed, e);
      }
      const ti = box.querySelector('.el-title-in');
      if (ti) ti.oninput = () => { e.title = ti.value; if (def.kind === 'task' && opts.onTask) opts.onTask(e); changed(); };
      const pl = box.querySelector('.bd-pills');
      if (pl) pillInput(pl, e.names || [], (n) => { e.names = n; if (def.kind === 'task' && opts.onTask) opts.onTask(e); changed(); }, { placeholder: 'Navn eller avdeling', suggest: opts.names });
      const dn = box.querySelector('.el-done input');
      if (box && e.done) box.classList.add('tk-completed');
      if (dn) dn.onchange = () => {
        e.done = dn.checked; if (opts.onTask) opts.onTask(e); changed();
        box.classList.remove('tk-completed');
        if (e.done) { box.classList.add('tk-completing'); setTimeout(() => { box.classList.remove('tk-completing'); box.classList.add('tk-completed'); }, 650); }
      };
      const du = box.querySelector('.el-due-in');
      if (du) du.onchange = () => { e.due = du.value; if (opts.onTask) opts.onTask(e); changed(); };
      const x = box.querySelector('.bd-x');
      if (x) x.onclick = () => {
        if (elementHasContent(e) && !confirm(`Fjerne «${def.label}»${e.t === 'oppgave' ? ' (oppgaven slettes også fra Oppgaver)' : ''}?`)) return;
        els.splice(els.indexOf(e), 1);
        if (e.t === 'oppgave' && opts.onTaskRemove) opts.onTaskRemove(e);
        render(); changed();
      };
    });
    host.querySelectorAll('.bd-ins').forEach((row) => {
      if (!row.querySelector('.bd-plus')) return;
      const at = +row.dataset.at;
      row.querySelector('.bd-plus').onclick = (ev) => openMenu({ rect: ev.currentTarget.getBoundingClientRect(), types, defs, search: true, onPick: (t) => insertAt(at, t) });
      const hint = row.querySelector('.bd-hint');
      if (hint) hint.onclick = () => row.querySelector('.bd-plus').click();
    });
  }

  function bindSlash(ed, e) {
    const area = ed.el;
    const update = () => {
      const q = slashQuery(area);
      if (q == null) { if (menu && menu.area === area) closeMenu(); return; }
      if (menu && menu.area === area) { menu.query = q; menu.sel = 0; drawMenu(); return; }
      openMenu({ rect: caretRect(area), types, defs, search: false, query: q, onPick: (t) => {
        // fjern «/søk» fra teksten
        const len = (slashQuery(area) ?? q).length + 1;
        area.focus();
        const sel = window.getSelection();
        for (let i = 0; i < len; i++) sel.modify('extend', 'backward', 'character');
        document.execCommand('delete');
        ed.changed();
        const idx = els.indexOf(e);
        const emptyText = e.t === 'tekst' && !htmlToPlain(e.html || '').trim() && !cmds[t] && els.length > 1;
        if (emptyText) els.splice(idx, 1);
        insertAt(emptyText ? idx : idx + 1, t);
      } });
      menu.area = area;
    };
    area.addEventListener('input', update);
    area.addEventListener('keydown', (ev) => { if (menu && menu.area === area) menuKey(ev); }, true);
    area.addEventListener('blur', () => setTimeout(() => { if (menu && menu.area === area && !menu.el.matches(':hover')) closeMenu(); }, 150));
  }

  render();
  return { render, focusEl, insertAt, add: (t, extra) => insertAt(els.length, t, extra) };
}
