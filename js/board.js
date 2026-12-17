// «Sett på tavla» (018): legg en oppgave, et møte, en kalenderhendelse eller en søknad på tavla en gitt dag,
// med valgfritt klokkeslett og prioritet. Lagres i board_pins.
//
// Høyreklikk (PC) eller langt trykk (mobil) på alt som har data-pin-kind / data-pin-id / data-pin-title
// gir menyen «Sett på tavla». Tillegget kan fjernes: slett denne filen, linjen merket TAVLE i app.js og tabellen board_pins.
import * as api from './api.js';
import { $, esc, toast } from './ui.js';

const sb = () => api.client();
let ctx = null;
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const canPin = () => ctx && ctx.me && (ctx.me.superadmin || ctx.me.role !== 'medlem');

export const KIND_LABEL = { task: 'Oppgave', meeting: 'Møte', event: 'Avtale', grant: 'Søknad', free: 'Lapp' };

// ---------- data ----------
export async function pinsFor(houseId, from, to) {
  const { data, error } = await sb().from('board_pins').select('*').eq('house_id', houseId).gte('day', from).lte('day', to || from).order('prio', { ascending: false }).order('at_time', { ascending: true, nullsFirst: false });
  if (error) { if (!/board_pins/.test(error.message || '')) console.warn('tavle', error.message); return []; }
  return (data || []).sort((a, b) => (b.prio - a.prio) || (a.at_time || '99').localeCompare(b.at_time || '99') || a.title.localeCompare(b.title));
}
export async function pinsForRef(houseId, kind, id) {
  const { data } = await sb().from('board_pins').select('*').eq('house_id', houseId).eq('ref_kind', kind).eq('ref_id', id).gte('day', ymd(new Date()));
  return data || [];
}
/** Flytt en lapp til en annen dag og/eller avdeling (dra og slipp på tavla) */
export async function movePin(id, patch) { const { error } = await sb().from('board_pins').update(patch).eq('id', id); if (error) throw error; }
export async function unpin(id) { const { error } = await sb().from('board_pins').delete().eq('id', id); if (error) throw error; }

// ---------- dialog ----------
/** ref: { kind, id, title, dept } */
export function pinDialog(ref, after) {
  if (!canPin()) return toast('Midlertidige medlemmer kan ikke sette ting på tavla');
  document.querySelectorAll('.bp-bg').forEach((e) => e.remove());
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg bp-bg';
  const tomorrow = new Date(Date.now() + 864e5);
  bg.innerHTML = `<div class="pu-modal bp-modal" role="dialog" aria-label="Sett på tavla">
    <h2>Sett på tavla</h2>
    <p class="bp-what"><span class="bp-kind">${esc(KIND_LABEL[ref.kind] || '')}</span>${esc(ref.title)}</p>
    <label class="bp-f">Dag<input type="date" id="bp-day" value="${ymd(new Date())}"></label>
    <div class="bp-quick"><button type="button" class="btn sm" data-d="${ymd(new Date())}">I dag</button><button type="button" class="btn sm" data-d="${ymd(tomorrow)}">I morgen</button></div>
    <label class="bp-tog"><span><b>Sett tid</b><small class="muted">Vises med klokkeslett på tavla</small></span><span class="pa-sw"><input type="checkbox" id="bp-timeon"><i></i></span></label>
    <input type="time" id="bp-time" value="10:00" hidden>
    <label class="bp-tog"><span><b>Prioritet</b><small class="muted">Vises med varseltrekant på tavla og i kalenderen</small></span><span class="pa-sw"><input type="checkbox" id="bp-prio"><i></i></span></label>
    <div class="cal-acts"><span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Sett på tavla</button></div>
  </div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  $('[data-x]', bg).onclick = close;
  bg.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { $('#bp-day', bg).value = b.dataset.d; });
  $('#bp-timeon', bg).onchange = (e) => { $('#bp-time', bg).hidden = !e.target.checked; if (e.target.checked) $('#bp-time', bg).focus(); };
  $('[data-ok]', bg).onclick = async () => {
    const day = $('#bp-day', bg).value; if (!day) return toast('Velg en dag');
    const row = { house_id: ctx.house.id, ref_kind: ref.kind, ref_id: String(ref.id || ''), title: String(ref.title || '').slice(0, 200) || 'Uten tittel', dept_id: ref.dept || null, day,
      at_time: $('#bp-timeon', bg).checked ? $('#bp-time', bg).value || null : null, prio: $('#bp-prio', bg).checked };
    const { error } = await sb().from('board_pins').insert(row);
    if (error) return toast(/board_pins/.test(error.message) ? 'Tavla krever migrasjon 018_widgets_tavle_bedrifter.sql' : error.message);
    close(); toast(day === ymd(new Date()) ? 'Satt på tavla i dag' : 'Satt på tavla'); after && after();
  };
  $('#bp-day', bg).focus();
}

// ---------- meny ved høyreklikk / langt trykk ----------
function menu(x, y, ref) {
  document.querySelectorAll('.bp-ctx').forEach((e) => e.remove());
  const el = document.createElement('div'); el.className = 'cal-ctx bp-ctx'; el.setAttribute('role', 'menu');
  el.innerHTML = `<div class="cal-ctx-h">${esc(ref.title)}</div><button type="button" role="menuitem" data-a="pin">Sett på tavla …</button>`;
  document.body.appendChild(el);
  el.style.left = Math.min(x, window.innerWidth - el.offsetWidth - 8) + 'px';
  el.style.top = Math.min(y, window.innerHeight - el.offsetHeight - 8) + 'px';
  $('[data-a="pin"]', el).onclick = () => { el.remove(); pinDialog(ref); };
  setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!el.contains(e.target)) { el.remove(); document.removeEventListener('pointerdown', off); } }), 0);
}
const refOf = (t) => ({ kind: t.dataset.pinKind, id: t.dataset.pinId || '', title: t.dataset.pinTitle || t.textContent.trim().slice(0, 120), dept: t.dataset.pinDept || null });

export function init(c) {
  ctx = c;
  if (window.__hbPin) return; window.__hbPin = 1;
  document.addEventListener('contextmenu', (e) => {
    if (e.defaultPrevented || !canPin()) return;
    const t = e.target.closest && e.target.closest('[data-pin-kind]');
    if (!t || e.target.closest('input, textarea, [contenteditable="true"]')) return;
    e.preventDefault(); menu(e.clientX, e.clientY, refOf(t));
  });
  let lt = null, startXY = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !canPin()) return;
    const t = e.target.closest && e.target.closest('[data-pin-kind]'); if (!t) return;
    startXY = [e.clientX, e.clientY];
    lt = setTimeout(() => { t.dataset.lp = '1'; menu(e.clientX, e.clientY, refOf(t)); }, 600);
  });
  const stop = (e) => { if (lt && (e.type !== 'pointermove' || Math.hypot(e.clientX - startXY[0], e.clientY - startXY[1]) > 8)) { clearTimeout(lt); lt = null; } };
  ['pointerup', 'pointercancel', 'pointermove'].forEach((ev) => document.addEventListener(ev, stop));
  document.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('[data-lp]'); if (t) { e.preventDefault(); e.stopImmediatePropagation(); delete t.dataset.lp; } }, true);
}
export const setCtx = (c) => { ctx = c; };

// ---------- visning (tavla, dagsplan, dashbord) ----------
const WARN = '<svg class="bp-warn" viewBox="0 0 24 24" aria-label="Prioritet"><path d="M12 3 2 21h20L12 3z" fill="currentColor"/><path d="M12 10v5M12 18v.01" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>';
export function pinsHtml(pins, { deps = [], removable = false, empty = '' } = {}) {
  if (!pins.length) return empty ? `<p class="muted bp-empty">${esc(empty)}</p>` : '';
  return `<div class="bp-list">${pins.map((p) => {
    const d = p.dept_id && deps.find((x) => x.id === p.dept_id);
    return `<div class="bp-row${p.prio ? ' prio' : ''}" data-pin="${p.id}">${p.prio ? WARN : '<span class="bp-dot"></span>'}<span class="bp-t">${p.at_time ? esc(p.at_time) : ''}</span>
      <span class="bp-ti">${esc(p.title)}<small>${esc([KIND_LABEL[p.ref_kind], d && d.name].filter(Boolean).join(' · '))}</small></span>
      ${removable ? `<button type="button" class="icon bp-rm" data-unpin="${p.id}" title="Ta av tavla" aria-label="Ta av tavla">×</button>` : ''}</div>`;
  }).join('')}</div>`;
}
export function bindUnpin(root, after) {
  root.querySelectorAll('[data-unpin]').forEach((b) => b.onclick = async (e) => { e.stopPropagation(); try { await unpin(b.dataset.unpin); toast('Tatt av tavla'); after && after(); } catch (er) { toast(er.message); } });
}
