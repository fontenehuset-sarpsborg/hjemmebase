// Norsk dato i alle datofelt (dd.mm.åååå), uansett språk i nettleseren.
// Hvert <input type="date"> får et tekstfelt oppå seg; det ekte feltet blir liggende under med
// verdien i ISO (åååå-mm-dd), så resten av koden leser og skriver .value som før.
// Kalenderikonet til høyre er det ekte feltet (åpner nettleserens datovelger).
// Skriv f.eks. 15.12.2026, 15.12.26, 151226, 15/12 eller 15.12 (år = i år). Pil opp/ned = én dag.
// På berøringsskjerm brukes nettleserens egen velger (den følger telefonens språk).
// Skru av for ett felt med data-nd="off". Startes fra js/app.js (start()).

const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
const pad = (n) => String(n).padStart(2, '0');
export const toNo = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${m[3]}.${m[2]}.${m[1]}` : ''; };
const valid = (y, m, d) => { const t = new Date(y, m - 1, d); return y >= 1900 && y <= 2200 && t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d; };

/** Tolker norsk skrevet dato. Gir 'åååå-mm-dd', '' for tomt eller null for ugyldig. */
export function parseNo(s) {
  s = String(s || '').trim();
  if (!s) return '';
  let d, m, y;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (r) [, y, m, d] = r.map(Number);
  else if (/^\d+$/.test(s)) {
    if (s.length === 8) { d = +s.slice(0, 2); m = +s.slice(2, 4); y = +s.slice(4); }
    else if (s.length === 6) { d = +s.slice(0, 2); m = +s.slice(2, 4); y = 2000 + +s.slice(4); }
    else if (s.length === 4) { d = +s.slice(0, 2); m = +s.slice(2, 4); y = new Date().getFullYear(); }
    else return null;
  } else {
    r = s.split(/\s*[./\-\s]\s*/).filter(Boolean);
    if (r.length < 2 || r.length > 3 || r.some((x) => !/^\d+$/.test(x))) return null;
    d = +r[0]; m = +r[1]; y = r[2] == null ? new Date().getFullYear() : r[2].length <= 2 ? 2000 + +r[2] : +r[2];
  }
  return valid(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
}

function enhance(nat) {
  if (nat.dataset.nd) return;
  nat.dataset.nd = '1';
  const wrap = document.createElement('span');
  wrap.className = 'nd';
  nat.parentNode.insertBefore(wrap, nat);
  wrap.appendChild(nat);
  const tx = document.createElement('input');
  tx.type = 'text'; tx.className = 'nd-tx'; tx.inputMode = 'numeric'; tx.autocomplete = 'off'; tx.spellcheck = false;
  tx.placeholder = 'dd.mm.åååå'; tx.setAttribute('aria-label', nat.getAttribute('aria-label') || nat.title || 'Dato (dd.mm.åååå)');
  if (nat.title) tx.title = nat.title;
  wrap.appendChild(tx);
  nat.tabIndex = -1;
  let committed = desc.get.call(nat);

  const look = () => {
    const cs = getComputedStyle(nat);
    tx.style.paddingLeft = `calc(${cs.paddingLeft} + ${cs.borderLeftWidth})`;
    tx.style.fontSize = cs.fontSize; tx.style.fontWeight = cs.fontWeight;
  };
  const mirror = () => {
    tx.disabled = nat.disabled; tx.readOnly = nat.readOnly;
    wrap.hidden = nat.hidden || nat.style.display === 'none';
  };
  const show = () => { if (document.activeElement !== tx) tx.value = toNo(desc.get.call(nat)); tx.classList.remove('bad'); };
  // kode som setter .value direkte skal også vises
  Object.defineProperty(nat, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); committed = desc.get.call(this); show(); } });
  const fire = (type) => nat.dispatchEvent(new Event(type, { bubbles: true }));
  const setIso = (iso) => { desc.set.call(nat, iso); fire('input'); };
  const commit = () => {
    const iso = parseNo(tx.value);
    if (iso == null) { tx.value = toNo(desc.get.call(nat)); tx.classList.remove('bad'); return; }
    if (desc.get.call(nat) !== iso) setIso(iso);
    tx.value = toNo(iso);
    if (committed !== iso) { committed = iso; fire('change'); }
  };

  tx.addEventListener('input', (e) => {
    e.stopPropagation();
    const iso = parseNo(tx.value);
    tx.classList.toggle('bad', iso == null);
    if (iso != null && iso !== desc.get.call(nat)) setIso(iso);
  });
  tx.addEventListener('change', (e) => { e.stopPropagation(); commit(); });
  tx.addEventListener('blur', commit);
  tx.addEventListener('focus', look);
  tx.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commit();
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey) {
      e.preventDefault();
      const cur = parseNo(tx.value) || desc.get.call(nat) || new Date().toISOString().slice(0, 10);
      const [y, m, d] = cur.split('-').map(Number); const t = new Date(y, m - 1, d + (e.key === 'ArrowUp' ? 1 : -1));
      const iso = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
      tx.value = toNo(iso); setIso(iso);
    }
  });
  // velgeren (ikonet) eller kode med hendelser
  nat.addEventListener('input', () => show());
  nat.addEventListener('change', () => { committed = desc.get.call(nat); show(); });
  nat.addEventListener('focus', () => { if (!nat.matches(':hover')) tx.focus(); });
  new MutationObserver(mirror).observe(nat, { attributes: true, attributeFilter: ['hidden', 'disabled', 'readonly', 'style'] });
  look(); mirror(); show();
}

function scan(root) {
  if (root.nodeType !== 1) return;
  if (root.matches('input[type=date]:not([data-nd])')) enhance(root);
  root.querySelectorAll('input[type=date]:not([data-nd])').forEach(enhance);
}

/** Start én gang: gjør om alle datofelt nå og senere. */
export function start() {
  if (start.on) return; start.on = true;
  if (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches) return;
  scan(document.body);
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true });
}
