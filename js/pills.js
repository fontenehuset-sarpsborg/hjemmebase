// Navn som piller: skriv et navn, trykk Tab, Enter, komma eller + for å legge til. Backspace i tomt felt fjerner siste.
// Forslag vises først når man skriver (ingen lang liste). Personer med bruker i Kontor kommer øverst og er mørkeblå,
// så det er tydelig hvem som får varsel – også når flere har samme fornavn.
import { esc } from './ui.js';
import * as people from './people.js';

const norm = (s) => String(s || '').trim().toLowerCase();
/** Brukeren som navnet hører til (helt navn, eller fornavn hvis bare én bruker har det) */
export function userFor(name) {
  const k = norm(name); if (!k) return null;
  const ms = people.members();
  const exact = ms.find((m) => norm(m.display_name) === k || norm(m.email) === k);
  if (exact) return exact;
  const first = ms.filter((m) => norm(m.display_name).split(/\s+/)[0] === k);
  return first.length === 1 ? first[0] : null;
}
const ICON = '<svg class="pl-u" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';
export const pillHtml = (n, rm) => {
  const u = userFor(n);
  return `<span class="pill ${u ? 'pill-user' : ''}" title="${u ? esc(`${u.display_name} – bruker i Kontor (${u.email})`) : 'Ikke bruker i Kontor – får ikke varsel'}">${u ? ICON : ''}${esc(n)}${rm != null ? `<button type="button" tabindex="-1" data-rm="${rm}" title="Fjern" aria-label="Fjern ${esc(n)}">×</button>` : ''}</span>`;
};

let pop = null;
const closePop = () => { if (pop) { pop.remove(); pop = null; } };

/**
 * pillInput(host, names, onChange, { placeholder, suggest: () => string[], onDuplicate(name) })
 * Returnerer { set(names), focus() }.
 */
export function pillInput(host, names, onChange, opts = {}) {
  let list = [...(names || [])];
  host.classList.add('pills');
  const refocus = () => { host.classList.remove('pl-collapsed'); const i = host.querySelector('.pill-in'); if (i) i.focus(); };
  const draw = () => {
    host.innerHTML = list.map((n, i) => pillHtml(n, i)).join('') +
      `<input type="text" class="pill-in" placeholder="${esc(list.length ? (opts.more || '') : (opts.placeholder || 'Legg til navn'))}" size="12" autocomplete="off">` +
      '<button type="button" tabindex="-1" class="pill-add" title="Legg til (Tab)" aria-label="Legg til">+</button>';
    const inp = host.querySelector('.pill-in');
    let hits = [], sel = -1;
    // Tomt felt etter navnene gjemmes når man går ut av det, så «+» står rett etter siste navn
    const collapse = () => host.classList.toggle('pl-collapsed', !!list.length && !inp.value.trim() && document.activeElement !== inp);
    const expand = () => { host.classList.remove('pl-collapsed'); inp.focus(); };
    inp.addEventListener('focus', () => host.classList.remove('pl-collapsed'));
    inp.addEventListener('blur', () => setTimeout(() => { if (!inp.isConnected) return; collapse(); if (!(pop && pop.matches(':hover'))) closePop(); }, 150));
    collapse();
    host.onmousedown = (e) => { if (e.target === host) { e.preventDefault(); expand(); } };
    const addName = (v) => {
      v = (v || '').trim().replace(/,$/, '');
      if (!v) return false;
      if (list.some((n) => norm(n) === norm(v))) { if (opts.onDuplicate) opts.onDuplicate(v); inp.select(); return true; }
      list.push(v); onChange([...list]); closePop();
      draw(); refocus();
      return true;
    };
    // ----- forslag mens man skriver -----
    const suggest = () => {
      const q = norm(inp.value);
      if (!q) { hits = []; closePop(); return; }
      const has = (n) => list.some((x) => norm(x) === norm(n));
      const users = people.members().filter((m) => !has(m.display_name) && (norm(m.display_name).split(/\s+/).some((w) => w.startsWith(q)) || norm(m.display_name).startsWith(q) || norm(m.email).startsWith(q)));
      const userNames = new Set(users.map((m) => norm(m.display_name)));
      const others = [...new Set((opts.suggest ? opts.suggest() : []).filter((n) => n && !has(n) && !userFor(n) && !userNames.has(norm(n)) && norm(n).split(/\s+/).some((w) => w.startsWith(q))))];
      hits = [...users.slice(0, 6).map((m) => ({ name: m.display_name, user: m })), ...others.slice(0, Math.max(0, 6 - users.length)).map((n) => ({ name: n }))];
      sel = hits.length ? 0 : -1;
      paint();
    };
    const paint = () => {
      if (!hits.length) { closePop(); return; }
      if (!pop) { pop = document.createElement('div'); pop.className = 'pl-pop'; document.body.appendChild(pop); }
      const dup = (m) => people.members().filter((x) => norm(x.display_name).split(/\s+/)[0] === norm(m.display_name).split(/\s+/)[0]).length > 1;
      pop.innerHTML = hits.map((h, i) => `<button type="button" class="pl-opt ${h.user ? 'u' : ''} ${i === sel ? 'on' : ''}" data-i="${i}">${h.user ? ICON : '<span class="pl-dot"></span>'}<span><b>${esc(h.name)}</b>${h.user ? `<small>Bruker${dup(h.user) ? ` · ${esc(h.user.email)}` : ''} – får varsel</small>` : '<small>Ikke bruker</small>'}</span></button>`).join('') +
        `<div class="pl-foot">${inp.value.trim() && !hits.some((h) => norm(h.name) === norm(inp.value)) ? `<kbd>Esc</kbd> og Tab for å legge til «${esc(inp.value.trim())}» som skrevet` : ''}</div>`;
      const r = inp.getBoundingClientRect();
      pop.style.left = Math.min(r.left + window.scrollX, window.scrollX + window.innerWidth - 300) + 'px';
      pop.style.top = (r.bottom + window.scrollY + 4) + 'px';
      pop.querySelectorAll('.pl-opt').forEach((b) => { b.onmousedown = (e) => { e.preventDefault(); addName(hits[+b.dataset.i].name); }; });
    };
    inp.addEventListener('input', suggest);
    inp.addEventListener('keydown', (e) => {
      if (pop && hits.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; paint(); return; }
      if (e.key === 'Escape' && pop) { e.preventDefault(); e.stopPropagation(); hits = []; closePop(); return; }
      if ((e.key === 'Tab' && !e.shiftKey) || e.key === 'Enter' || e.key === ',') {
        if (inp.value.trim()) { e.preventDefault(); addName(pop && sel >= 0 && hits[sel] && e.key !== ',' ? hits[sel].name : inp.value); }
        else if (e.key === 'Enter') e.preventDefault();
      } else if (e.key === 'Backspace' && !inp.value && list.length) {
        list.pop(); onChange([...list]); draw(); refocus();
      }
    });
    host.querySelector('.pill-add').onclick = () => { if (!addName(pop && sel >= 0 && hits[sel] ? hits[sel].name : inp.value)) expand(); };
    host.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { list.splice(+b.dataset.rm, 1); onChange([...list]); draw(); });
  };
  draw();
  return { set(n) { list = [...n]; draw(); }, focus() { host.querySelector('.pill-in').focus(); } };
}
