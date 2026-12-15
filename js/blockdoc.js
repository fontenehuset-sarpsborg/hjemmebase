// Felles dokument-system for møter: en sak er en rekke elementer (Diskusjon, Resultat, Oppgave …).
// Hold musen mellom to linjer for «+», eller skriv / i teksten for hurtigsøk. Samme utseende som i referatet.
// Endrer du skrivingen her (eller i richtext.js), gjelder det alle møtetypene.
import { createEditor, htmlToPlain, sanitize } from './richtext.js';
import { pillInput } from './pills.js';
import { esc, uid } from './ui.js';
import { popup } from './modal.js';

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
  delmal:    { label: 'Delmål',     kind: 'checklist', hint: 'Sjekkliste med fremdrift',       ph: 'Delmål …',                    alias: ['delmål', 'delmal', 'sjekkliste', 'steg', 'punkter'] },
  sporsmal:  { label: 'Spørsmål',   kind: 'tema',   hint: 'Velg et spørsmål til diskusjon',    ph: 'Hva svarte folk?',            alias: ['spm', 'sporsmal', 'spørsmål', 'question'] },
};
export const newElement = (t, extra = {}) => {
  const k = ELEMENTS[t].kind;
  const e = { id: uid(), t, html: '' };
  if (k === 'people') e.names = [];
  if (k === 'task') Object.assign(e, { title: '', names: [], due: '' });
  if (k === 'tema') e.title = '';
  if (k === 'checklist') e.items = [{ id: uid(), text: '', done: false }];
  return Object.assign(e, extra);
};
export const elementHasContent = (e) => !!(htmlToPlain(e.html || '').trim() || (e.title || '').trim() || (e.names || []).length || e.due || (e.items || []).some((x) => (x.text || '').trim()));
/** Alle delmål i et dokument (alle delmål-seksjoner samlet) */
export const checklistItems = (els) => (els || []).filter((e) => e.t === 'delmal').flatMap((e) => (e.items || []).filter((x) => (x.text || '').trim()));
const fmtShort = (d) => { const x = new Date(d + 'T12:00:00'); return `${['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'][x.getDay()]} ${x.getDate()}.${x.getMonth() + 1}.`; };

// ---------- visning (samme klasser i editor og referat) ----------
const fmtDue = (d) => { if (!d) return ''; const [y, m, dd] = d.split('-'); return `${+dd}.${+m}.${y}`; };
/** Les-bare HTML for ett element (referat, utvidet visning) */
export function elementHtml(e) {
  const def = ELEMENTS[e.t] || ELEMENTS.tekst;
  const body = sanitize(e.html || '');
  if (e.t === 'delmal') {
    const it = (e.items || []).filter((x) => (x.text || '').trim());
    return `<div class="el el-delmal"><div class="el-lab">Delmål ${it.length ? `<span class="el-sub">${it.filter((x) => x.done).length} av ${it.length}</span>` : ''}</div>
      <ul class="cl-read">${it.map((x) => `<li class="${x.done ? 'done' : ''}"><span class="cl-box">${x.done ? '✓' : ''}</span>${esc(x.text)}${x.due ? ` <small>${esc(fmtShort(x.due))}</small>` : ''}</li>`).join('')}</ul></div>`;
  }
  if (e.t === 'sporsmal') return `<div class="el el-sporsmal"><div class="el-lab">Spørsmål</div><div class="el-tt">${esc(e.title || '')}</div><div class="el-tx">${body}</div></div>`;
  if (def.kind === 'tema') return `<div class="el el-tema"><div class="el-tt">${esc(e.title || '')}</div><div class="el-tx">${body}</div></div>`;
  if (def.kind === 'people') return `<div class="el el-ansvarlig"><div class="el-lab">Ansvarlig</div><div class="el-names">${(e.names || []).map((n) => `<span class="el-pill">${esc(n)}</span>`).join('')}</div>${body ? `<div class="el-tx">${body}</div>` : ''}</div>`;
  if (def.kind === 'task') return `<div class="el el-oppgave"><div class="el-lab">Oppgave${e.due ? `<span class="el-due">Frist ${fmtDue(e.due)}</span>` : ''}</div><div class="el-tt">${esc(e.title || '')}</div>${body ? `<div class="el-tx">${body}</div>` : ''}${(e.names || []).length ? `<div class="el-names">${e.names.map((n) => `<span class="el-pill">${esc(n)}</span>`).join('')}</div>` : ''}</div>`;
  if (e.t === 'tekst') return `<div class="el el-tekst">${body}</div>`;
  return `<div class="el el-${e.t}"><div class="el-lab">${def.label}</div><div class="el-tx">${body}</div></div>`;
}

/** Hele dokumentet som ren tekst (til «Kopier alt»), uten å endre noe */
export function docToText(els) {
  return (els || []).map((e) => {
    const def = ELEMENTS[e.t] || ELEMENTS.tekst;
    const tx = htmlToPlain(e.html || '').trim();
    if (e.t === 'delmal') { const it = (e.items || []).filter((x) => (x.text || '').trim()); return it.length ? `Delmål:\n${it.map((x) => `${x.done ? '[x]' : '[ ]'} ${x.text}`).join('\n')}` : ''; }
    if (def.kind === 'tema') return [e.title || '', tx].filter(Boolean).join('\n');
    if (def.kind === 'people') return [`Ansvarlig: ${(e.names || []).join(', ')}`, tx].filter(Boolean).join('\n');
    if (def.kind === 'task') return [`Oppgave: ${e.title || ''}${e.due ? ` (frist ${fmtShort(e.due)})` : ''}${(e.names || []).length ? ` – ${e.names.join(', ')}` : ''}`, tx].filter(Boolean).join('\n');
    if (e.t === 'tekst') return tx;
    return tx ? `${def.label}: ${tx}` : '';
  }).filter((x) => x.trim()).join('\n\n');
}
/** Hele dokumentet som HTML (beholder fet, lister osv. når det limes inn i Word/e-post) */
export const docToHtml = (els) => (els || []).map(elementHtml).join('');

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
  const e0 = (box) => box.querySelector(box.classList.contains('el-sporsmal') && box.querySelector('.el-title-in').value ? '.rt-area' : 'input.el-title-in, .rt-area, .cl-in, .pill-in');
  const plus = opts.plus !== false;
  const box0 = (def) => def.kind === 'rich' || def.kind === 'tema' || def.kind === 'people';
  const ins = (i, last) => (plus ? `<div class="bd-ins ${last ? 'last' : ''}" data-at="${i}"><button type="button" tabindex="-1" class="bd-plus" title="Legg til element (eller skriv / i teksten)">+</button>${last ? '<span class="bd-hint">Legg til · eller skriv <kbd>/</kbd></span><button type="button" tabindex="-1" class="bd-help" title="Hva kan jeg skrive med /?" aria-label="Hjelp til /-kommandoer">?</button>' : ''}</div>` : '<div class="bd-gap"></div>');

  // eldre tekst med flere avsnitt i samme felt deles opp, så man kan sette inn mellom dem
  if (opts.paragraphs !== false) {
    for (let i = 0; i < els.length; i++) {
      const e = els[i];
      if (e.t !== 'tekst' || !e.html) continue;
      const d = document.createElement('div'); d.innerHTML = e.html;
      const parts = []; let cur = '';
      [...d.childNodes].forEach((n) => {
        if (n.nodeType === 1 && /^(P|DIV|UL|OL|H2)$/.test(n.tagName)) { if (htmlToPlain(cur).trim()) parts.push(cur); cur = ''; parts.push(/^(P|DIV)$/.test(n.tagName) ? n.innerHTML : n.outerHTML); }
        else cur += n.nodeType === 1 ? n.outerHTML : esc(n.textContent);
      });
      if (htmlToPlain(cur).trim()) parts.push(cur);
      const keep = parts.filter((x) => htmlToPlain(x).trim());
      if (keep.length < 2) continue;
      e.html = keep[0];
      els.splice(i + 1, 0, ...keep.slice(1).map((h) => newElement('tekst', { html: h })));
      i += keep.length - 1;
    }
  }

  function render() {
    host.classList.add('bd');
    host.innerHTML = els.map((e, i) => {
      const def = ELEMENTS[e.t] || ELEMENTS.tekst;
      const lab = e.t === 'tekst' ? '' : `<div class="el-lab">${def.label}</div>`;
      return `${ins(i)}<div class="bd-el el el-${e.t}" data-id="${e.id}">
        ${e.fixed ? '' : `<button type="button" tabindex="-1" class="bd-x" title="Fjern ${esc(def.label.toLowerCase())}">×</button>`}
        ${plus && box0(def) ? '<button type="button" tabindex="-1" class="bd-help bd-help-in" title="Hva kan jeg skrive med /?" aria-label="Hjelp til /-kommandoer">?</button>' : ''}
        ${def.kind === 'rich' ? `${lab}<div class="el-tx bd-rt"></div>` : ''}
        ${e.t === 'sporsmal' ? `<div class="el-lab">Spørsmål</div><input type="text" class="el-title-in el-tt" placeholder="Spørsmål" value="${esc(e.title || '')}"><div class="el-tx bd-rt"></div>`
          : def.kind === 'tema' ? `<input type="text" class="el-title-in el-tt" placeholder="Tema" value="${esc(e.title || '')}"><div class="el-tx bd-rt"></div>` : ''}
        ${def.kind === 'people' ? `${lab}<div class="el-names bd-pills"></div><div class="el-tx bd-rt"></div>` : ''}
        ${def.kind === 'checklist' ? `<div class="el-lab">Delmål <span class="el-sub cl-count"></span></div><div class="cl-host"></div>` : ''}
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
        if (opts.paragraphs !== false) bindParagraphs(ed, e);
      }
      const clHost = box.querySelector('.cl-host');
      if (clHost) checklist(clHost, e, box);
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
      const open = (ev) => { ev.stopPropagation(); openMenu({ rect: row.querySelector('.bd-plus').getBoundingClientRect(), types, defs, search: true, onPick: (t) => insertAt(at, t) }); };
      row.querySelector('.bd-plus').onclick = open;
      if (!row.classList.contains('last')) row.onclick = open;
      const hint = row.querySelector('.bd-hint');
      if (hint) hint.onclick = () => row.querySelector('.bd-plus').click();
    });
  }

  // ----- sjekkliste (delmål): Enter/Tab = nytt punkt, tomt punkt forsvinner når man går ut av det -----
  function checklist(host, e, box) {
    e.items = e.items && e.items.length ? e.items : [{ id: uid(), text: '', done: false }];
    const count = () => { const it = e.items.filter((x) => x.text.trim()); const c = box.querySelector('.cl-count'); if (c) c.textContent = it.length ? `${it.filter((x) => x.done).length} av ${it.length}` : ''; };
    const draw = (focusI) => {
      host.innerHTML = e.items.map((x, i) => `<div class="cl-item ${x.done ? 'done' : ''}" data-i="${i}">
          <label class="tk-check small cl-check"><input type="checkbox" ${x.done ? 'checked' : ''}><span></span></label>
          <input type="text" class="cl-in" value="${esc(x.text)}" placeholder="${i === 0 ? 'Første delmål …' : 'Delmål …'}">
          ${opts.pickDate ? `<button type="button" tabindex="-1" class="cl-due ${x.due ? 'set' : ''}" title="${x.due ? 'Endre frist' : 'Legg til frist'}"><i class="cl-clock"></i>${x.due ? `<span>${esc(fmtShort(x.due))}</span>` : ''}</button>` : ''}
          <button type="button" tabindex="-1" class="cl-x" title="Fjern">×</button></div>`).join('') + '<button type="button" class="cl-add" tabindex="-1">+ Delmål</button>';
      count();
      host.querySelectorAll('.cl-item').forEach((row) => {
        const i = +row.dataset.i, x = e.items[i];
        const cb = row.querySelector('input[type=checkbox]');
        cb.onchange = () => {
          x.done = cb.checked; row.classList.toggle('done', x.done);
          if (x.done) { row.classList.remove('cl-pop'); void row.offsetWidth; row.classList.add('cl-pop'); }
          count(); changed(); if (opts.onChecklist) opts.onChecklist(e, x);
        };
        const inp = row.querySelector('.cl-in');
        inp.oninput = () => {
          if (/^\s*[-*•]\s/.test(inp.value)) inp.value = inp.value.replace(/^\s*[-*•]\s/, '');   // «* » foran er unødvendig her
          x.text = inp.value; count(); changed();
        };
        inp.onkeydown = (ev) => {
          if (ev.key === 'Enter' || (ev.key === 'Tab' && !ev.shiftKey)) {
            ev.preventDefault();
            if (inp.value.trim()) { e.items.splice(i + 1, 0, { id: uid(), text: '', done: false }); draw(i + 1); changed(); }
            else if (ev.key === 'Enter' && i === e.items.length - 1) {
              // tomt siste punkt + Enter: ut av listen og videre med vanlig tekst under
              if (e.items.length > 1) e.items.splice(i, 1);
              const k = els.indexOf(e), nxt = els[k + 1];
              if (nxt && nxt.t === 'tekst') { render(); focusEl(nxt.id); } else insertAt(k + 1, 'tekst');
              changed();
            } else if (e.items.length > 1) { e.items.splice(i, 1); draw(); changed(); const nx = host.querySelector('.cl-add'); if (nx) nx.focus(); }
          } else if (ev.key === 'Backspace' && !inp.value && e.items.length > 1) { ev.preventDefault(); e.items.splice(i, 1); draw(Math.max(0, i - 1)); changed(); }
        };
        inp.onblur = () => setTimeout(() => {
          if (!inp.isConnected || x.text.trim() || row.contains(document.activeElement) || e.items.length < 2) return;
          const k = e.items.indexOf(x); if (k >= 0) { e.items.splice(k, 1); draw(); changed(); }
        }, 150);
        const du = row.querySelector('.cl-due');
        if (du) du.onclick = (ev) => { ev.stopPropagation(); opts.pickDate(du, x, () => { draw(); changed(); }); };
        row.querySelector('.cl-x').onclick = () => {
          if (e.items.length === 1) { x.text = ''; x.done = false; delete x.due; } else e.items.splice(i, 1);
          draw(); changed();
        };
      });
      host.querySelector('.cl-add').onclick = () => { e.items.push({ id: uid(), text: '', done: false }); draw(e.items.length - 1); changed(); };
      if (focusI != null) { const el = host.querySelectorAll('.cl-in')[focusI]; if (el) el.focus(); }
    };
    // lim inn flere linjer («* Lag en plan» osv.) = flere delmål
    host.addEventListener('paste', (ev) => {
      const inp = ev.target.closest && ev.target.closest('.cl-in'); if (!inp) return;
      const lines = (ev.clipboardData.getData('text/plain') || '').split(/\r?\n/).map((l) => l.replace(/^\s*([-*•·]|\d+[.)]|\[[ x]\])\s*/i, '').trim()).filter(Boolean);
      if (lines.length < 2) return;
      ev.preventDefault();
      const i = +inp.closest('.cl-item').dataset.i;
      const cur = e.items[i]; const rest = lines.slice(cur.text.trim() ? 0 : 1);
      if (!cur.text.trim()) cur.text = lines[0];
      e.items.splice(i + 1, 0, ...rest.map((t) => ({ id: uid(), text: t, done: false })));
      draw(i + rest.length); changed();
    });
    draw();
  }

  // ----- avsnitt: Enter deler teksten i et nytt avsnitt (eget element), Shift+Enter er linjeskift i samme avsnitt -----
  const areaOf = (id) => host.querySelector(`.bd-el[data-id="${id}"] .rt-area`);
  const htmlOf = (frag) => { const d = document.createElement('div'); d.appendChild(frag); return d.innerHTML; };
  const textLen = (area) => area.textContent.length;
  function caretOffset(area) {
    const sel = window.getSelection(); if (!sel.rangeCount) return -1;
    const r = sel.getRangeAt(0); if (!area.contains(r.startContainer)) return -1;
    const pre = document.createRange(); pre.selectNodeContents(area); pre.setEnd(r.startContainer, r.startOffset);
    return pre.toString().length;
  }
  function placeCaret(area, n) {
    area.focus();
    const w = document.createTreeWalker(area, NodeFilter.SHOW_TEXT); let node, left = n;
    while ((node = w.nextNode())) { if (left <= node.length) { const r = document.createRange(); r.setStart(node, left); r.collapse(true); const s2 = window.getSelection(); s2.removeAllRanges(); s2.addRange(r); return; } left -= node.length; }
    const r = document.createRange(); r.selectNodeContents(area); r.collapse(false); const s2 = window.getSelection(); s2.removeAllRanges(); s2.addRange(r);
  }
  /** Klipper ut alt etter markøren og returnerer det som HTML (teksten før blir stående) */
  function cutAfterCaret(area) {
    const sel = window.getSelection(); if (!sel.rangeCount) return '';
    const r = sel.getRangeAt(0); if (!sel.isCollapsed) r.deleteContents();
    const after = document.createRange(); after.setStart(r.startContainer, r.startOffset); after.setEnd(area, area.childNodes.length);
    const html = htmlOf(after.extractContents());
    return htmlToPlain(html).trim() ? html.replace(/^(<br>)+/, '') : '';
  }
  function splitHere(e, area) {
    const afterHtml = cutAfterCaret(area);
    e.html = sanitize(area.innerHTML);
    const n = newElement('tekst', { html: sanitize(afterHtml) });
    els.splice(els.indexOf(e) + 1, 0, n);
    render(); changed();
    const a2 = areaOf(n.id); if (a2) placeCaret(a2, 0);
    return n;
  }
  function bindParagraphs(ed, e) {
    const area = ed.el;
    area.addEventListener('keydown', (ev) => {
      if (ev.defaultPrevented || ev.isComposing || (menu && menu.area === area)) return;
      const sel = window.getSelection();
      const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
      const inList = !!(node && node.closest('li') && area.contains(node.closest('li')));
      const i = els.indexOf(e), prev = els[i - 1], next = els[i + 1];
      if (ev.key === 'Enter' && !ev.shiftKey && !inList) { ev.preventDefault(); splitHere(e, area); return; }
      const off = caretOffset(area), len = textLen(area);
      if (e.t !== 'tekst') return;  // andre elementer (forslag, resultat …): Enter over gir nytt tekstavsnitt under, resten er vanlig
      if (ev.key === 'Backspace' && sel.isCollapsed && off === 0 && prev && prev.t === 'tekst' && !inList) {
        // slå sammen med avsnittet over
        ev.preventDefault();
        const pa = areaOf(prev.id); const at = pa ? textLen(pa) : 0;
        prev.html = sanitize((prev.html || '') + (htmlToPlain(e.html || '').trim() ? e.html : ''));
        els.splice(i, 1); render(); changed();
        const a2 = areaOf(prev.id); if (a2) placeCaret(a2, at);
        return;
      }
      if ((ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') && sel.isCollapsed && off === 0 && prev && prev.t === 'tekst') { ev.preventDefault(); const a2 = areaOf(prev.id); if (a2) placeCaret(a2, textLen(a2)); return; }
      if ((ev.key === 'ArrowDown' || ev.key === 'ArrowRight') && sel.isCollapsed && off === len && next && next.t === 'tekst') { ev.preventDefault(); const a2 = areaOf(next.id); if (a2) placeCaret(a2, 0); }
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
        // midt i et avsnitt: teksten etter markøren blir et eget avsnitt under det nye elementet
        if (e.t === 'tekst' && opts.paragraphs !== false && !cmds[t]) {
          const afterHtml = cutAfterCaret(area);
          e.html = sanitize(area.innerHTML);
          if (afterHtml) els.splice(idx + 1, 0, newElement('tekst', { html: sanitize(afterHtml) }));
        }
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

  // (?) ved «Legg til» og i tekstfeltene: hvilke /-kommandoer som finnes i akkurat dette dokumentet
  function showHelp() {
    const rows = types.map((t) => { const d = defs[t]; if (!d) return '';
      const al = (d.alias || []).filter((a) => a !== d.label.toLowerCase()).slice(0, 3);
      return `<tr><td><kbd>/${esc(d.label.toLowerCase().split(' ')[0])}</kbd></td><td><b>${esc(d.label)}</b><small>${esc(d.hint || '')}</small></td><td class="muted">${al.map((a) => '/' + esc(a)).join(' · ')}</td></tr>`; }).join('');
    const hp = popup({ title: 'Skriv / for å legge til', cls: 'bd-helppop', body: `<p class="muted" style="margin:0 0 10px">Skriv <kbd>/</kbd> og starten av et ord i et tekstfelt, så kommer lista. Enter velger. I et element (f.eks. Forslag) gir Enter et nytt tekstavsnitt under; Shift+Enter er linjeskift i samme element.</p>
      <table class="bd-helpt"><tbody>${rows}</tbody></table>`, foot: '<span class="spacer"></span><button type="button" class="btn" data-x>Lukk</button>' });
    hp.el.querySelector('[data-x]').onclick = () => hp.close();
  }
  host.addEventListener('click', (ev) => { if (ev.target.closest('.bd-help')) { ev.preventDefault(); ev.stopPropagation(); showHelp(); } });

  render();
  return { render, focusEl, insertAt, add: (t, extra) => insertAt(els.length, t, extra) };
}
