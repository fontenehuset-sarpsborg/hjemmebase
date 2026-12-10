// Enkel tekstbehandler for avdelingsblokkene: fet, kursiv, understrek, farge, punktliste og nummerert liste.
// Lagrer ryddig HTML (bare tillatte tagger) og kan gjøre den om til tekst for Canva og til elementer for PDF-rapporten.

export const COLORS = [
  ['#000000', 'Svart'], ['#EE7134', 'Oransje'], ['#C62828', 'Rød'], ['#2F7D32', 'Grønn'], ['#1F5F8B', 'Blå'], ['#777777', 'Grå'],
];
const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'SPAN', 'FONT', 'UL', 'OL', 'LI', 'BR', 'P', 'DIV', 'H2']);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const colorOk = (c) => /^(#[0-9a-f]{3,8}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\))$/i.test((c || '').trim());

/** Fjern alt som ikke er tillatt (lim inn fra Word, skript o.l.) */
export function sanitize(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html || '';
  const clean = (node) => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) continue;
      if (ch.nodeType !== 1) { ch.remove(); continue; }
      let el = ch;
      if (!ALLOWED.has(el.tagName)) {
        clean(el);
        el.replaceWith(...el.childNodes);
        continue;
      }
      if (el.tagName === 'FONT') { // gammel farge-tagg -> span
        const span = document.createElement('span');
        if (colorOk(el.getAttribute('color'))) span.style.color = el.getAttribute('color');
        span.append(...el.childNodes); el.replaceWith(span); el = span;
      }
      const color = el.style && el.style.color;
      const weight = el.style && el.style.fontWeight;
      [...el.attributes].forEach((a) => el.removeAttribute(a.name));
      if (el.tagName === 'SPAN') {
        if (color && colorOk(color)) el.style.color = color;
        if (weight && (weight === 'bold' || +weight >= 600)) el.style.fontWeight = '800';
        if (!el.getAttribute('style')) { clean(el); el.replaceWith(...el.childNodes); continue; }
      }
      clean(el);
    }
  };
  clean(tpl.content);
  return tpl.innerHTML.replace(/(<br>\s*)+$/i, '').trim();
}

/** Gammel ren tekst (fra før verktøylinjen) -> HTML */
export function textToHtml(text, type) {
  const lines = (text || '').replace(/\r/g, '').split('\n');
  if (type === 'tekst' || !type) {
    const paras = (text || '').trim().split(/\n\s*\n/).filter((p) => p.trim());
    return paras.map((p) => `<p>${md(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
  }
  const tag = type === 'nummerert' ? 'ol' : 'ul';
  let html = '', depth = 0;
  for (const raw of lines.filter((l) => l.trim())) {
    const m = raw.match(/^(\s*)(-+|[◦○])?/);
    const dashes = m[2] ? (m[2][0] === '-' ? m[2].length : 1) : 0;
    const level = Math.min(3, 1 + Math.max(dashes, Math.floor(m[1].length / 2)));
    const t = raw.replace(/^\s*(-+|[•*·▪◦○–]|\d+[.)])?\s*/, '').trim();
    while (depth < level) { html += depth === 0 ? `<${tag}>` : '<ul>'; depth++; }
    while (depth > level) { html += depth === 1 ? `</${tag}>` : '</ul>'; depth--; }
    html += `<li>${md(t)}</li>`;
  }
  while (depth > 0) { html += depth === 1 ? `</${tag}>` : '</ul>'; depth--; }
  return html;
}
const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>');

/** HTML for en blokk (ny eller gammel) */
export const blockHtml = (b) => (b.html != null ? b.html : textToHtml(b.text, b.type));

/** Ren tekst (for «har noe innhold», søk og Canva) */
export function htmlToPlain(html, { bullets = true } = {}) {
  const tpl = document.createElement('template');
  tpl.innerHTML = sanitize(html);
  const out = [];
  const inline = (n) => [...n.childNodes].filter((c) => !(c.nodeType === 1 && /^(UL|OL)$/.test(c.tagName)))
    .map((c) => (c.nodeType === 1 && c.tagName === 'BR' ? '\n' : c.textContent)).join('').trim();
  const list = (el, level) => {
    let n = 0;
    for (const ch of el.children) {
      if (ch.tagName === 'LI') {
        n++;
        const pre = !bullets ? '' : level > 1 ? '   '.repeat(level - 1) + '◦ ' : el.tagName === 'OL' ? `${n}. ` : '• ';
        const t = inline(ch); if (t) out.push(pre + t);
        [...ch.children].filter((c) => /^(UL|OL)$/.test(c.tagName)).forEach((c) => list(c, level + 1));
      } else if (/^(UL|OL)$/.test(ch.tagName)) list(ch, level + 1);
    }
  };
  const walk = (node) => {
    let buf = '';
    const flush = () => { if (buf.trim()) out.push(buf.trim()); buf = ''; };
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) buf += ch.textContent;
      else if (/^(UL|OL)$/.test(ch.tagName)) { flush(); list(ch, 1); }
      else if (/^(P|DIV)$/.test(ch.tagName)) { flush(); if (ch.querySelector('ul,ol,p,div')) walk(ch); else { const t = inline(ch); if (t) out.push(t); } }
      else if (ch.tagName === 'BR') { buf += '\n'; }
      else buf += ch.textContent;
    }
    flush();
  };
  walk(tpl.content);
  return out.join('\n').replace(/\u00a0/g, ' ');
}

/** Elementer til PDF-rapporten: [{k:'p', html} | {k:'li', html, level, n}] */
export function htmlToItems(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = sanitize(html);
  const items = [];
  const inlineHtml = (n) => {
    const c = n.cloneNode(true);
    c.querySelectorAll('ul,ol').forEach((x) => x.remove());
    return c.innerHTML.replace(/(<br>\s*)+$/i, '').trim();
  };
  const list = (el, level) => {
    let n = 0;
    for (const ch of el.children) {
      if (ch.tagName === 'LI') {
        n++;
        const h = inlineHtml(ch);
        if (h) items.push({ k: 'li', html: h, level: Math.min(3, level), n: el.tagName === 'OL' && level === 1 ? n : null });
        [...ch.children].filter((c) => /^(UL|OL)$/.test(c.tagName)).forEach((c) => list(c, level + 1));
      } else if (/^(UL|OL)$/.test(ch.tagName)) list(ch, level + 1);
    }
  };
  const walk = (node) => {
    let buf = '';
    const flush = () => { const t = buf.replace(/^(<br>\s*)+|(<br>\s*)+$/gi, '').trim(); if (t) items.push({ k: 'p', html: t }); buf = ''; };
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) buf += esc(ch.textContent);
      else if (/^(UL|OL)$/.test(ch.tagName)) { flush(); list(ch, 1); }
      else if (/^(P|DIV)$/.test(ch.tagName)) { flush(); if (ch.querySelector('ul,ol,p,div')) walk(ch); else { const h = inlineHtml(ch); if (h) items.push({ k: 'p', html: h }); } }
      else buf += ch.outerHTML;
    }
    flush();
  };
  walk(tpl.content);
  return items;
}

// ---------- selve editoren ----------
const ICONS = {
  ul: '<svg viewBox="0 0 24 24"><circle cx="5" cy="7" r="1.6"/><circle cx="5" cy="12" r="1.6"/><circle cx="5" cy="17" r="1.6"/><path d="M9 7h11M9 12h11M9 17h11"/></svg>',
  ol: '<svg viewBox="0 0 24 24"><path d="M4 5h1.5v4M3.8 9h3.2M3.6 14.2c.4-.8 1.2-1.2 2-1 1.4.4 1 1.9 0 2.6L3.6 18h3.4M10 7h10M10 12h10M10 17h10"/></svg>',
  out: '<svg viewBox="0 0 24 24"><path d="M20 6H10M20 12h-8M20 18H10M7 9l-3 3 3 3"/></svg>',
  in: '<svg viewBox="0 0 24 24"><path d="M20 6H10M20 12h-8M20 18H10M4 9l3 3-3 3"/></svg>',
};

// Feltet som sist hadde fokus – brukes av en delt verktøylinje (møter: én linje for mange felt)
let lastArea = null;
export const activeArea = () => lastArea;

export function toolbarHtml() {
  return `<div class="rt-bar" role="toolbar" aria-label="Formatering">
      <button type="button" tabindex="-1" data-cmd="formatBlock" data-val="h2" class="rt-h2" title="Overskrift">H2</button>
      <button type="button" tabindex="-1" data-cmd="formatBlock" data-val="p" class="rt-p" title="Vanlig tekst (paragraf)">¶</button>
      <span class="rt-sep"></span>
      <button type="button" tabindex="-1" data-cmd="bold" title="Fet (Ctrl+B)"><b>B</b></button>
      <button type="button" tabindex="-1" data-cmd="italic" title="Kursiv (Ctrl+I)"><i>I</i></button>
      <button type="button" tabindex="-1" data-cmd="underline" title="Understrek (Ctrl+U)"><u>U</u></button>
      <span class="rt-sep"></span>
      <span class="rt-color"><button type="button" tabindex="-1" data-rtcolor="1" title="Tekstfarge"><span class="rt-a">A</span><span class="rt-swatch"></span></button>
        <span class="rt-pop">${COLORS.map(([c, n]) => `<button type="button" tabindex="-1" data-color="${c}" title="${n}" style="background:${c}"></button>`).join('')}</span></span>
      <span class="rt-sep"></span>
      <button type="button" tabindex="-1" data-cmd="insertUnorderedList" title="Punktliste">${ICONS.ul}</button>
      <button type="button" tabindex="-1" data-cmd="insertOrderedList" title="Nummerert liste">${ICONS.ol}</button>
      <button type="button" tabindex="-1" data-cmd="outdent" title="Mindre innrykk (Shift+Tab)">${ICONS.out}</button>
      <button type="button" tabindex="-1" data-cmd="indent" title="Underpunkt (Tab)">${ICONS.in}</button>
    </div>`;
}

/** Koble knappene i en verktøylinje til feltet getArea() gir (eget felt eller sist aktive). */
export function bindToolbar(bar, getArea) {
  let lastColor = '#EE7134';
  bar.querySelector('.rt-swatch').style.background = lastColor;
  const exec = (cmd, val) => {
    const area = getArea();
    if (!area || !area.isConnected) return;
    if (document.activeElement !== area) area.focus();
    document.execCommand('styleWithCSS', false, cmd === 'foreColor');
    document.execCommand(cmd, false, val);
    area.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const refresh = () => {
    const area = getArea();
    bar.querySelectorAll('[data-cmd]').forEach((b) => {
      let on = false;
      try { on = b.dataset.val ? String(document.queryCommandValue('formatBlock')).toLowerCase() === b.dataset.val : document.queryCommandState(b.dataset.cmd); } catch (_) { /* */ }
      b.classList.toggle('on', !!on && !!area && document.activeElement === area);
    });
  };
  bar.querySelectorAll('[data-cmd]').forEach((b) => {
    b.onmousedown = (e) => e.preventDefault(); // behold markeringen
    b.onclick = () => exec(b.dataset.cmd, b.dataset.val ? `<${b.dataset.val}>` : undefined);
  });
  const pop = bar.querySelector('.rt-pop');
  const cbtn = bar.querySelector('[data-rtcolor]');
  cbtn.onmousedown = (e) => e.preventDefault();
  cbtn.onclick = () => pop.classList.toggle('open');
  bar.querySelectorAll('[data-color]').forEach((b) => {
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => { lastColor = b.dataset.color; bar.querySelector('.rt-swatch').style.background = lastColor; pop.classList.remove('open'); exec('foreColor', lastColor); };
  });
  document.addEventListener('click', (e) => { if (!bar.contains(e.target)) pop.classList.remove('open'); });
  document.addEventListener('selectionchange', refresh);
  return { refresh };
}

/** «- » eller «* » først på en linje blir punktliste, «1. » blir nummerert liste (som i andre skriveprogram) */
function autoList(area, e) {
  if (e.inputType !== 'insertText' || e.data !== ' ') return false;
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) return false;
  const node = sel.anchorNode;
  if (!node || node.nodeType !== 3 || !area.contains(node)) return false;
  const el = node.parentElement;
  if (!el || el.closest('li')) return false;
  const isBlock = (n) => n && n.nodeType === 1 && /^(DIV|P|UL|OL|H2)$/.test(n.nodeName);
  // linja: et eget blokk-element, eller tekst rett i feltet mellom to <br>/blokker
  let block = el.closest('div:not(.rt-area), p, h2');
  if (block && !area.contains(block)) block = null;
  const r = document.createRange();
  let first = node;
  if (block) r.setStart(block, 0);
  else {
    while (first.previousSibling && first.previousSibling.nodeName !== 'BR' && !isBlock(first.previousSibling)) first = first.previousSibling;
    r.setStartBefore(first);
  }
  r.setEnd(node, sel.anchorOffset);
  const m = r.toString().replace(/\u00a0/g, ' ').match(/^\s*([-*•]|1[.)])\s$/);
  if (!m) return false;
  r.deleteContents();
  const list = document.createElement(m[1].startsWith('1') ? 'ol' : 'ul');
  const li = document.createElement('li');
  list.appendChild(li);
  if (block) {
    while (block.firstChild) li.appendChild(block.firstChild);
    block.replaceWith(list);
  } else {
    // start på nytt fra linjestart (noen noder kan være tomme etter slettingen)
    let start = r.startContainer.nodeType === 3 ? r.startContainer : (r.startContainer.childNodes[r.startOffset] || null);
    if (start && start.parentNode !== area) start = first.parentNode === area ? first : start;
    const nodes = [];
    for (let n = start; n && n.nodeName !== 'BR' && !isBlock(n); n = n.nextSibling) nodes.push(n);
    const after = nodes.length ? nodes[nodes.length - 1].nextSibling : start;
    area.insertBefore(list, nodes[0] || after || null);
    nodes.forEach((n) => li.appendChild(n));
    if (list.nextSibling && list.nextSibling.nodeName === 'BR') list.nextSibling.remove();
  }
  if (!li.textContent.length) li.innerHTML = '<br>';
  const c = document.createRange();
  const t = [...li.childNodes].find((n) => n.nodeType === 3);
  if (t) c.setStart(t, 0); else c.setStart(li, 0);
  c.collapse(true); sel.removeAllRanges(); sel.addRange(c);
  area.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

/** Delt verktøylinje som virker på feltet som sist hadde fokus */
export function mountSharedToolbar(host) {
  host.innerHTML = toolbarHtml();
  const bar = host.querySelector('.rt-bar');
  bar.classList.add('shared');
  return bindToolbar(bar, () => lastArea);
}

/**
 * Lag en editor i `host`. onChange(html, plain) kalles ved endringer.
 * opts.bar = false gir et felt uten egen verktøylinje (bruk mountSharedToolbar).
 * Returnerer { el, changed }.
 */
export function createEditor(host, html, placeholder, onChange, opts = {}) {
  const withBar = opts.bar !== false;
  host.innerHTML = `${withBar ? toolbarHtml() : ''}<div class="rt-area" contenteditable="true" data-ph="${esc(placeholder)}"></div>`;
  if (!withBar) host.classList.add('rt-nobar');
  const area = host.querySelector('.rt-area');
  area.innerHTML = sanitize(html);
  const changed = () => { const h = sanitize(area.innerHTML); onChange(h, htmlToPlain(h, { bullets: false })); };
  if (withBar) bindToolbar(host.querySelector('.rt-bar'), () => area);

  area.addEventListener('input', (e) => { if (autoList(area, e)) return; changed(); });
  area.addEventListener('focus', () => { lastArea = area; host.classList.add('focus'); });
  area.addEventListener('blur', () => { host.classList.remove('focus'); });
  area.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.defaultPrevented) {
      const sel = window.getSelection();
      const inList = !!(sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement).closest('li'));
      if (inList) {
        e.preventDefault();
        document.execCommand(e.shiftKey ? 'outdent' : 'indent');
        changed();
      }
    }
  });
  // Lim inn som ren tekst (unngår rot fra Word/e-post), men gjør linjer som starter med - eller • om til punkter
  area.addEventListener('paste', (e) => {
    e.preventDefault();
    const t = (e.clipboardData || window.clipboardData).getData('text/plain') || '';
    const lines = t.replace(/\r/g, '').split('\n');
    const bulletish = lines.filter((l) => l.trim()).length > 1 && lines.filter((l) => l.trim()).every((l) => /^\s*([-•*·▪◦○–]|\d+[.)])\s+/.test(l));
    if (bulletish) {
      const numbered = lines.filter((l) => l.trim()).every((l) => /^\s*\d+[.)]\s+/.test(l));
      document.execCommand('insertHTML', false, textToHtml(t, numbered ? 'nummerert' : 'liste'));
    } else {
      document.execCommand('insertText', false, t);
    }
    changed();
  });
  return { el: area, changed };
}
