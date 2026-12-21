// Popup-standarden i Kontor: formørket bakgrunn, tydelig X, Esc og klikk utenfor lukker,
// og spør før noe ulagret forsvinner. Brukes for oppgaver, person- og bedriftskort, innstillinger o.l.
//
//   const m = popup({ title, sub, body, size: 's'|'m'|'l', dirty: () => bool, onSave: async () => {} , foot })
//   m.el (innholdet), m.close(), m.setDirty(fn)
import { $, esc } from './ui.js';

let stack = [];
export function popup({ title = '', sub = '', body = '', size = 'm', dirty = null, onSave = null, foot = '', cls = '', onClose = null } = {}) {
  const back = document.activeElement;  // fokus tilbake hit når vinduet lukkes (UX 20.12)
  const bg = document.createElement('div');
  bg.className = 'kp-bg';
  bg.innerHTML = `<div class="kp kp-${size} ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header class="kp-h"><div class="kp-ht"><h2>${esc(title)}</h2>${sub ? `<span class="kp-sub">${esc(sub)}</span>` : ''}</div>
      <button type="button" class="kp-x" aria-label="Lukk" title="Lukk (Esc)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
    <div class="kp-b">${body}</div>${foot ? `<footer class="kp-f">${foot}</footer>` : ''}</div>`;
  document.body.appendChild(bg);
  document.body.classList.add('kp-open');
  requestAnimationFrame(() => bg.classList.add('in'));
  const box = bg.firstElementChild;
  let isDirty = dirty, downOut = false;
  const really = () => {
    bg.classList.remove('in'); bg.classList.add('out');
    setTimeout(() => bg.remove(), 140);
    stack = stack.filter((x) => x !== api);
    if (!stack.length) document.body.classList.remove('kp-open');
    document.removeEventListener('keydown', onKey, true);
    onClose && onClose();
    setTimeout(() => { if (back && back.isConnected && back.focus && !document.querySelector('.kp-bg:not(.out)')) back.focus({ preventScroll: true }); }, 150);
  };
  const ask = () => {
    if ($('.kp-ask', box)) return;
    const a = document.createElement('div'); a.className = 'kp-ask';
    a.innerHTML = `<div class="kp-askbox" role="alertdialog"><b>Du har endringer som ikke er lagret</b><p>Vil du lagre før du lukker?</p>
      <div class="kp-askrow"><button type="button" class="btn" data-a="back">Fortsett å redigere</button><span class="spacer"></span><button type="button" class="btn danger-txt" data-a="drop">Ikke lagre</button>${onSave ? '<button type="button" class="btn primary or" data-a="save">Lagre</button>' : ''}</div></div>`;
    box.appendChild(a);
    const f = $('[data-a="save"]', a) || $('[data-a="back"]', a); f.focus();
    $('[data-a="back"]', a).onclick = () => a.remove();
    $('[data-a="drop"]', a).onclick = really;
    const sv = $('[data-a="save"]', a); if (sv) sv.onclick = async () => { a.remove(); try { await onSave(); really(); } catch (e) { /* lagringen viser selv feil */ } };
  };
  const close = (force = false) => { if (!force && isDirty && isDirty()) return ask(); really(); };
  const onKey = (e) => {
    if (stack[stack.length - 1] !== api) return;
    if (e.key === 'Escape') { if ($('.kp-ask', box)) { $('.kp-ask', box).remove(); } else close(); e.stopPropagation(); e.preventDefault(); }
    if (e.key === 'Tab') {  // fokus blir i vinduet
      const f = [...box.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]')].filter((x) => x.offsetParent !== null);
      if (!f.length) return; const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', onKey, true);
  bg.addEventListener('mousedown', (e) => { downOut = e.target === bg; });
  bg.addEventListener('click', (e) => { if (e.target === bg && downOut) close(); });
  $('.kp-x', box).onclick = () => close();
  const api = { el: box, body: $('.kp-b', box), close, forceClose: () => close(true), setDirty: (fn) => { isDirty = fn; } };
  stack.push(api);
  return api;
}
export const anyOpen = () => stack.length > 0;

/** For eldre vinduer: spør før endringer i skjemaet forsvinner.
 *  const g = guard(boxEl, { save: () => knapp.click() }); g.check(lukk) lukker bare hvis ingenting er endret, ellers spør. */
export function guard(box, { save } = {}) {
  const vals = () => [...box.querySelectorAll('input, select, textarea')].map((i) => (i.type === 'checkbox' || i.type === 'radio' ? i.checked : i.value)).join('\u0001');
  let snap = vals();
  return {
    reset: () => { snap = vals(); },
    check(close) {
      if (vals() === snap) return close();
      if (box.querySelector('.kp-ask')) return;
      const a = document.createElement('div'); a.className = 'kp-ask';
      a.innerHTML = `<div class="kp-askbox" role="alertdialog"><b>Du har endringer som ikke er lagret</b><p>Vil du lagre før du lukker?</p>
        <div class="kp-askrow"><button type="button" class="btn" data-a="back">Fortsett å redigere</button><span class="spacer"></span><button type="button" class="btn danger-txt" data-a="drop">Ikke lagre</button>${save ? '<button type="button" class="btn primary or" data-a="save">Lagre</button>' : ''}</div></div>`;
      if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
      box.appendChild(a);
      a.querySelector('[data-a="back"]').onclick = () => a.remove();
      a.querySelector('[data-a="drop"]').onclick = () => { a.remove(); close(); };
      const sv = a.querySelector('[data-a="save"]'); if (sv) { sv.focus(); sv.onclick = () => { a.remove(); save(); }; }
    },
  };
}
