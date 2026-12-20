// Små felles hjelpere for visning.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = () => Math.random().toString(36).slice(2, 10);

export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* privat modus */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};

export function toast(msg, action = null) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  // action: { label: 'Angre', run: () => … } – knappen står i 5 sekunder (UX 19.12)
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.textContent = action.label; b.onclick = () => { t.classList.remove('show'); action.run(); }; t.append(' ', b); }
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), action ? 6000 : String(msg).length > 30 ? 4000 : 2000);
}
// toast-boksen finnes fra start, så skjermlesere får med seg første melding også
if (typeof document !== 'undefined' && document.body && !document.getElementById('toast')) { const t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }

export async function copyText(text, msg = 'Kopiert') {
  try { await navigator.clipboard.writeText(text); }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  toast(msg);
}

export const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
export const ymLabel = (ym) => { const [y, m] = ym.split('-'); const n = MND[+m - 1]; return n[0].toUpperCase() + n.slice(1) + ' ' + y; };
export const addMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const fmtTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('nb-NO', { day: '2-digit', month: '2-digit' }) + ' kl. ' + d.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });
};

// Feil vises som melding i stedet for å krasje siden
export async function safe(fn, prefix = 'Noe gikk galt') {
  try { return await fn(); } catch (e) { console.error(e); toast(`${prefix}: ${e.message || e}`); return undefined; }
}

/** Murstein: kortene legger seg tett oppunder hverandre i stedet for i rader med hull (bare på bred skjerm). */
export function masonry(grid, min = 740) {
  if (!grid || grid._mason) return; grid._mason = true;
  const ROW = 2, GAP = 14;
  const fit = () => {
    if (!grid.isConnected) { ro.disconnect(); return; }
    const on = grid.clientWidth >= min;
    grid.classList.toggle('mason', on);
    [...grid.children].forEach((c) => { c.style.gridRowEnd = on ? `span ${Math.ceil((c.getBoundingClientRect().height + GAP) / ROW)}` : ''; });
  };
  let raf = 0;
  const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
  [...grid.children].forEach((c) => ro.observe(c)); ro.observe(grid);
  fit();
}
