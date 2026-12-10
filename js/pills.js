// Navn som piller: skriv et navn, trykk Tab, Enter, komma eller + for å legge til. Backspace i tomt felt fjerner siste.
import { esc } from './ui.js';

let listN = 0;
/**
 * pillInput(host, names, onChange, { placeholder, suggest: () => string[], onDuplicate(name) })
 * Returnerer { set(names), focus() }.
 */
export function pillInput(host, names, onChange, opts = {}) {
  let list = [...(names || [])];
  const id = 'pl' + (++listN);
  host.classList.add('pills');
  const draw = () => {
    const sug = [...new Set((opts.suggest ? opts.suggest() : []).filter((n) => n && !list.includes(n)))];
    host.innerHTML = list.map((n, i) => `<span class="pill">${esc(n)}<button type="button" tabindex="-1" data-rm="${i}" title="Fjern" aria-label="Fjern ${esc(n)}">×</button></span>`).join('') +
      `<input type="text" class="pill-in" list="${id}" placeholder="${esc(list.length ? (opts.more || '') : (opts.placeholder || 'Legg til navn'))}" size="12">` +
      `<button type="button" tabindex="-1" class="pill-add" title="Legg til (Tab)" aria-label="Legg til">+</button>` +
      `<datalist id="${id}">${sug.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`;
    const inp = host.querySelector('.pill-in');
    // Tomt felt etter navnene gjemmes når man går ut av det, så «+» står rett etter siste navn
    const collapse = () => host.classList.toggle('pl-collapsed', !!list.length && !inp.value.trim() && document.activeElement !== inp);
    const expand = () => { host.classList.remove('pl-collapsed'); inp.focus(); };
    inp.addEventListener('focus', () => host.classList.remove('pl-collapsed'));
    inp.addEventListener('blur', () => setTimeout(() => { if (inp.isConnected) collapse(); }, 120));
    collapse();
    host.onmousedown = (e) => { if (e.target === host) { e.preventDefault(); expand(); } };
    const add = () => {
      const v = inp.value.trim().replace(/,$/, '');
      if (!v) return false;
      if (list.some((n) => n.toLowerCase() === v.toLowerCase())) {
        if (opts.onDuplicate) opts.onDuplicate(v);
        inp.select();
        return true;
      }
      list.push(v); onChange([...list]);
      draw(); host.querySelector('.pill-in').focus();
      return true;
    };
    inp.addEventListener('keydown', (e) => {
      if ((e.key === 'Tab' && !e.shiftKey) || e.key === 'Enter' || e.key === ',') {
        if (inp.value.trim()) { e.preventDefault(); add(); }
        else if (e.key === 'Enter') e.preventDefault();
      } else if (e.key === 'Backspace' && !inp.value && list.length) {
        list.pop(); onChange([...list]); draw(); host.querySelector('.pill-in').focus();
      }
    });
    inp.addEventListener('change', () => { if (inp.value && sug.includes(inp.value.trim())) add(); });
    host.querySelector('.pill-add').onclick = () => { if (!add()) expand(); };
    host.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { list.splice(+b.dataset.rm, 1); onChange([...list]); draw(); });
  };
  draw();
  return { set(n) { list = [...n]; draw(); }, focus() { host.querySelector('.pill-in').focus(); } };
}
