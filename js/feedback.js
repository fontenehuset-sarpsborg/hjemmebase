// Tilbakemeldingsverktøy (midlertidig): flytende lyspære. Trykk på den, trykk på noe på skjermen, skriv hva som skal endres.
// Alt lagres i tabellen «feedback» med side, seksjon, element og et lite bilde av området, så Claude vet hvor og hva.
import * as api from './api.js';
import { esc, toast } from './ui.js';

const POS = 'hb_fb_pos', QUEUE = 'hb_fb_queue';
const BULB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1v.1h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3z"/></svg>';
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
let me = null, house = null, badge = null, hl = null, hint = null, pop = null;
let picking = false, open = 0;

// ---------- montering ----------
export function mount(ctx) {
  me = ctx.me; house = ctx.house;
  if (badge) return refreshCount();
  badge = document.createElement('button');
  badge.id = 'fb-badge'; badge.type = 'button'; badge.title = 'Tilbakemelding: trykk, og trykk så på det du vil endre';
  badge.setAttribute('aria-label', 'Gi tilbakemelding');
  badge.innerHTML = `<span class="fb-ic">${BULB}</span><span class="fb-count hidden"></span>`;
  document.body.appendChild(badge);
  place(loadPos());
  drag();
  window.addEventListener('resize', () => place(currentPos()));
  flushQueue().then(refreshCount);
}
export function unmount() { stopPick(); closePop(); if (badge) badge.remove(); badge = null; }
async function refreshCount() {
  let unseen = 0;
  try {
    const all = await api.listFeedback();
    open = all.filter((f) => f.status !== 'løst').length;
    const seen = localStorage.getItem('hb_fb_seen') || '';
    unseen = all.filter((f) => f.status !== 'løst' && (f.created_at || '') > seen).length;
  } catch (_) { open = localQueue().length; }
  window.dispatchEvent(new CustomEvent('hb:fb', { detail: { unseen, open } }));   // merket på profilknappen
  const c = badge && badge.querySelector('.fb-count');
  if (c) { c.textContent = open; c.classList.toggle('hidden', !open); }
}

// ---------- flytting (klikk og dra) ----------
const loadPos = () => { try { return JSON.parse(localStorage.getItem(POS)) || null; } catch { return null; } };
const currentPos = () => ({ x: badge.offsetLeft, y: badge.offsetTop });
function place(p) {
  const s = 54, m = 10;
  const x = p ? p.x : window.innerWidth - s - 22, y = p ? p.y : window.innerHeight - s - 96;
  badge.style.left = Math.max(m, Math.min(window.innerWidth - s - m, x)) + 'px';
  badge.style.top = Math.max(m, Math.min(window.innerHeight - s - m, y)) + 'px';
}
function drag() {
  let start = null, moved = false;
  badge.addEventListener('pointerdown', (e) => {
    start = { x: e.clientX, y: e.clientY, bx: badge.offsetLeft, by: badge.offsetTop }; moved = false;
    badge.setPointerCapture(e.pointerId);
  });
  badge.addEventListener('pointermove', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    moved = true; badge.classList.add('dragging');
    place({ x: start.bx + dx, y: start.by + dy });
  });
  badge.addEventListener('pointerup', () => {
    if (!start) return;
    badge.classList.remove('dragging');
    if (moved) { try { localStorage.setItem(POS, JSON.stringify(currentPos())); } catch (_) { /* */ } }
    else if (picking) stopPick(); else startPick();
    start = null;
  });
  badge.addEventListener('click', (e) => e.preventDefault());
}

// ---------- velg element ----------
const ours = (el) => !!(el && el.closest && el.closest('#fb-badge, #fb-hl, #fb-hint, #fb-pop'));
function startPick() {
  closePop();
  picking = true;
  document.body.classList.add('fb-picking');
  badge.querySelector('.fb-ic').innerHTML = X;
  hint = document.createElement('div'); hint.id = 'fb-hint';
  hint.innerHTML = 'Trykk på det du vil endre <span>Esc eller × avbryter</span>';
  document.body.appendChild(hint);
  hl = document.createElement('div'); hl.id = 'fb-hl'; document.body.appendChild(hl);
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('pointerdown', block, true);
  document.addEventListener('mousedown', block, true);
  document.addEventListener('click', onPick, true);
  document.addEventListener('keydown', onKey, true);
}
function stopPick(keepHl) {
  if (!picking) return;
  picking = false;
  document.body.classList.remove('fb-picking');
  if (badge) badge.querySelector('.fb-ic').innerHTML = BULB;
  if (hint) hint.remove(); hint = null;
  if (hl && !keepHl) { hl.remove(); hl = null; }
  document.removeEventListener('mousemove', onMove, true);
  document.removeEventListener('pointerdown', block, true);
  document.removeEventListener('mousedown', block, true);
  document.removeEventListener('click', onPick, true);
  document.removeEventListener('keydown', onKey, true);
}
const meaningful = (el) => el.closest('button, a, input, textarea, select, [contenteditable="true"], .pill, .mchip, label, .el, .sak-n, .std-badge') || el;
function mark(el) {
  if (!hl || !el) return;
  const r = el.getBoundingClientRect();
  Object.assign(hl.style, { left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px', display: 'block' });
}
function onMove(e) { const el = document.elementFromPoint(e.clientX, e.clientY); if (el && !ours(el)) mark(meaningful(el)); }
function block(e) { if (ours(e.target)) return; e.preventDefault(); e.stopPropagation(); }
function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); stopPick(); } }
function onPick(e) {
  if (ours(e.target)) return;
  e.preventDefault(); e.stopPropagation();
  const el = meaningful(e.target);
  mark(el);
  stopPick(true);
  openPop(el);
}

// ---------- beskrivelse av stedet ----------
function selector(el) {
  const parts = [];
  for (let n = el, i = 0; n && n.nodeType === 1 && n.id !== 'main' && i < 6; n = n.parentElement, i++) {
    let s = n.tagName.toLowerCase();
    if (n.id) { parts.unshift(`${s}#${n.id}`); break; }
    const cls = [...n.classList].filter((c) => !/^(on|open|focus|hidden|active)$/.test(c)).slice(0, 2);
    if (cls.length) s += '.' + cls.join('.');
    parts.unshift(s);
  }
  return parts.join(' > ');
}
const clip = (s, n) => { s = (s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
function describe(el) {
  const main = document.querySelector('#main');
  const modal = el.closest('.mt-modal');
  const scopeRoot = modal || main;
  const page = clip((scopeRoot.querySelector('h1, .mt-h1, .ms-title b, .mm-box h2') || {}).innerText, 80);
  const eyebrow = clip((main.querySelector('.eyebrow') || {}).innerText, 60);
  const sec = el.closest('.live-sec, .mt-card, section, .card, .mm-box, .bk-page, .mp-page, .mt-sticky, #side');
  const secTitle = sec ? clip((sec.querySelector('.sec-head h2, h2, h3, .bk-num, .mp-h2') || {}).innerText, 60) : '';
  const item = el.closest('.live-item, .sak-plan, .tl-row, .mcard, .tk, .std-card, .std-row, .in-row, .prev-row, .or-row, .arch-row, .dash-row');
  let itemTitle = '';
  if (item) {
    const t = item.querySelector('.li-title, .sak-t, .kul-t, .pv-t, .or-who');
    itemTitle = clip(t ? t.value : (item.querySelector('.mc-t b, .tk-title, .std-kort, .sr-t, .nm') || item.querySelector('b') || {}).innerText, 80);
  }
  const bd = el.closest('.bd-el');
  const elType = bd ? (bd.className.match(/el-(\w+)/) || [])[1] : '';
  const r = el.getBoundingClientRect();
  const crumbs = [page || eyebrow, secTitle, itemTitle, elType && `element: ${elType}`].filter(Boolean);
  return {
    context: { page, eyebrow, section: secTitle, item: itemTitle, elementType: elType, modal: !!modal, crumbs: crumbs.join(' › '),
      viewport: `${window.innerWidth}×${window.innerHeight}`, mobile: window.innerWidth < 700, scrollY: Math.round(window.scrollY), title: document.title },
    element: {
      tag: el.tagName.toLowerCase(), text: clip(el.innerText || el.value || el.placeholder || el.getAttribute('aria-label') || el.title, 200),
      placeholder: el.placeholder || '', selector: selector(el), classes: [...el.classList].join(' '),
      rect: { x: Math.round(r.left), y: Math.round(r.top + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) },
    },
  };
}

// ---------- bilde av området ----------
const loadScript = (src) => new Promise((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) return res();
  const s = document.createElement('script'); s.src = src; s.onload = () => res(); s.onerror = rej; document.head.appendChild(s);
});
async function snapshot(el) {
  try {
    await loadScript('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js');
    const r = el.getBoundingClientRect();
    const pad = 70;
    const w = Math.min(Math.max(r.width + pad * 2, 360), 1100), h = Math.min(Math.max(r.height + pad * 2, 200), 700);
    const x = Math.max(0, r.left + window.scrollX + r.width / 2 - w / 2), y = Math.max(0, r.top + window.scrollY + r.height / 2 - h / 2);
    const c = await window.html2canvas(document.body, { x, y, width: w, height: h, scale: 1, logging: false, useCORS: true, backgroundColor: '#f6f5f2',
      ignoreElements: (n) => ours(n) || n.id === 'toast' });
    const g = c.getContext('2d');
    g.strokeStyle = '#EE7134'; g.lineWidth = 3;
    g.strokeRect(r.left + window.scrollX - x - 4, r.top + window.scrollY - y - 4, r.width + 8, r.height + 8);
    return c.toDataURL('image/jpeg', 0.6);
  } catch (e) { console.warn('Bilde feilet', e); return null; }
}

// ---------- skrivefelt ----------
function closePop() { if (pop) pop.remove(); pop = null; if (hl) { hl.remove(); hl = null; } }
function openPop(el) {
  const d = describe(el);
  const shotP = snapshot(el);
  pop = document.createElement('div');
  pop.id = 'fb-pop';
  pop.innerHTML = `<div class="fb-h"><span class="fb-dot">${BULB}</span><b>Tilbakemelding</b><button type="button" class="fb-x" aria-label="Lukk">×</button></div>
    <div class="fb-where">${esc(d.context.crumbs || location.hash)}</div>
    ${d.element.text ? `<div class="fb-quote">«${esc(clip(d.element.text, 120))}»</div>` : ''}
    <textarea id="fb-text" rows="4" placeholder="Hva ønsker du å endre? Vær gjerne konkret."></textarea>
    <div class="fb-scope"><span>Gjelder</span>
      <button type="button" data-s="her">Bare her</button><button type="button" data-s="alle">Alle lignende steder</button><button type="button" data-s="usikker" class="on">Usikker</button></div>
    <div class="fb-btns"><a href="#/tilbakemeldinger" class="fb-all">Se alle${open ? ` (${open})` : ''}</a><span class="fb-sp"></span><button type="button" class="fb-cancel">Avbryt</button><button type="button" class="fb-save">Lagre</button></div>`;
  document.body.appendChild(pop);
  // plassering: ved elementet på PC, som ark nederst på mobil
  if (window.innerWidth >= 700) {
    const r = el.getBoundingClientRect();
    const ph = pop.offsetHeight, pw = pop.offsetWidth;
    let top = r.bottom + 10; if (top + ph > window.innerHeight - 10) top = Math.max(10, r.top - ph - 10);
    pop.style.left = Math.max(10, Math.min(window.innerWidth - pw - 10, r.left)) + 'px';
    pop.style.top = top + 'px';
  } else pop.classList.add('sheet');
  let scope = 'usikker';
  pop.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { scope = b.dataset.s; pop.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('on', x === b)); });
  const ta = pop.querySelector('#fb-text');
  setTimeout(() => ta.focus(), 30);
  pop.querySelector('.fb-x').onclick = closePop;
  pop.querySelector('.fb-cancel').onclick = closePop;
  pop.querySelector('.fb-all').onclick = () => closePop();
  const save = async () => {
    const text = ta.value.trim();
    if (!text) { ta.focus(); return; }
    const btn = pop.querySelector('.fb-save'); btn.disabled = true; btn.textContent = 'Lagrer …';
    const row = { status: 'ny', user_name: me.display_name || me.email, house_id: house ? house.id : null, scope, text, route: location.hash || '#/', context: d.context, element: d.element, shot: await shotP };
    closePop();
    try { await api.addFeedback(row); toast('Takk! Tilbakemeldingen er lagret 💡'); }
    catch (e) { console.warn(e); queue(row); toast('Lagret i nettleseren – sendes når databasen er klar'); }
    refreshCount();
  };
  pop.querySelector('.fb-save').onclick = save;
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); if (e.key === 'Escape') closePop(); });
}

// ---------- kø hvis tabellen ikke finnes ennå ----------
const localQueue = () => { try { return JSON.parse(localStorage.getItem(QUEUE) || '[]'); } catch { return []; } };
function queue(row) { const q = localQueue(); q.push({ ...row, created_at: new Date().toISOString(), id: 'lokal-' + Date.now() }); try { localStorage.setItem(QUEUE, JSON.stringify(q)); } catch (_) { /* fullt */ } }
async function flushQueue() {
  const q = localQueue(); if (!q.length) return;
  const rest = [];
  for (const r of q) { const { id, ...row } = r; try { await api.addFeedback(row); } catch (_) { rest.push(r); } }
  try { localStorage.setItem(QUEUE, JSON.stringify(rest)); } catch (_) { /* */ }
}

// ---------- oversikt: #/tilbakemeldinger ----------
let filter = 'apne';
const picked = new Set();
const REPLY = '\n\n---\nSvar med én kort linje per tilbakemelding: ✅ enkel og utført · ⚠️ utført, men se over · 🛑 ikke gjort, trenger mer info.';
const ADVICE = 'Ikke gjør endringer ennå. Gi meg råd og forslag på disse tilbakemeldingene: hva du tenker er lurt, hva som er uklart, og hvordan du ville løst dem.\n\n';
export function toMarkdown(list) {
  return list.map((f, i) => [
    `### ${i + 1}. ${(f.status || 'ny').toUpperCase()} · ${new Date(f.created_at).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' })} · id ${f.id}`,
    `- **Ønske:** ${f.text}`,
    `- **Gjelder:** ${f.scope === 'her' ? 'bare her' : f.scope === 'alle' ? 'alle lignende steder' : 'usikker'}`,
    `- **Hvor:** ${f.route} — ${(f.context && f.context.crumbs) || ''}`,
    `- **Element:** <${f.element && f.element.tag}> «${(f.element && f.element.text) || ''}» \`${(f.element && f.element.selector) || ''}\``,
    `- **Skjerm:** ${(f.context && f.context.viewport) || ''}${f.context && f.context.mobile ? ' (mobil)' : ''}${f.context && f.context.modal ? ' · i popup' : ''}`,
    f.answer ? `- **Svar/spørsmål:** ${f.answer}` : '',
  ].filter(Boolean).join('\n')).join('\n\n');
}
export async function showPage(ctx) {
  try { localStorage.setItem('hb_fb_seen', new Date().toISOString()); } catch { /* */ }
  window.dispatchEvent(new CustomEvent('hb:fb', { detail: { unseen: 0, open } }));
  const root = ctx.root;
  root.innerHTML = '<div class="loading">Laster …</div>';
  let all = [];
  try { all = await api.listFeedback(); }
  catch (e) {
    root.innerHTML = `<div class="mt"><h1 class="mt-h1">Tilbakemeldinger</h1><div class="mt-card"><p>Tabellen for tilbakemeldinger finnes ikke ennå. Kjør <code>supabase/migrations/003_tilbakemeldinger.sql</code> i Supabase › SQL Editor.</p>
      ${localQueue().length ? `<p>${localQueue().length} tilbakemeldinger ligger lagret i denne nettleseren og sendes automatisk når tabellen er på plass.</p>` : ''}</div></div>`;
    return;
  }
  const list = all.filter((f) => (filter === 'apne' ? f.status !== 'løst' : filter === 'loste' ? f.status === 'løst' : true));
  root.innerHTML = `<div class="mt">
    <div class="row"><div><div class="eyebrow">Huset <span class="test-tag">midlertidig</span></div><h1 class="mt-h1">Tilbakemeldinger</h1></div><span class="spacer"></span>
</div>
    <p class="muted">Kryss av tilbakemeldingene du vil sende, og velg hva som skal skje med dem i linja som dukker opp.</p>
    <div class="chips">${[['apne', 'Åpne'], ['loste', 'Løste'], ['alle', 'Alle']].map(([k, l]) => `<button type="button" class="chip-btn ${filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    <div class="fb-bar"></div>
    <div class="fb-list">${list.map((f) => `<div class="fb-item ${f.status === 'løst' ? 'done' : ''} ${picked.has(f.id) ? 'picked' : ''}" data-id="${f.id}">
        <label class="fb-pick" title="Velg"><input type="checkbox" ${picked.has(f.id) ? 'checked' : ''}></label>
        ${f.shot ? `<img class="fb-shot" src="${f.shot}" alt="Utsnitt">` : '<div class="fb-shot none">Ingen bilde</div>'}
        <div class="fb-main">
          <div class="fb-meta"><span class="mchip ${f.status === 'løst' ? 'done' : f.status === 'spørsmål' ? 'or' : 'plan'}">${esc(f.status)}</span>
            <span class="mchip">${f.scope === 'her' ? 'Bare her' : f.scope === 'alle' ? 'Alle lignende' : 'Usikker'}</span>
            <span class="muted">${new Date(f.created_at).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' })}${f.context && f.context.mobile ? ' · mobil' : ''}</span></div>
          <div class="fb-text">${esc(f.text)}</div>
          <a class="fb-route" href="${esc(f.route || '#/')}">${esc((f.context && f.context.crumbs) || f.route)}</a>
          ${f.answer ? `<div class="fb-answer"><b>Claude:</b> ${esc(f.answer)}</div>` : ''}
          <div class="fb-acts"><button class="btn" data-done>${f.status === 'løst' ? 'Åpne igjen' : 'Marker løst'}</button><button class="btn" data-del>Slett</button></div>
        </div></div>`).join('') || '<div class="card empty">Ingen tilbakemeldinger her.</div>'}</div>
  </div>`;
  root.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { filter = b.dataset.f; showPage(ctx); });
  // valg som ikke lenger finnes i lista tas bort
  [...picked].forEach((id) => { if (!all.some((f) => f.id === id)) picked.delete(id); });
  const sel = () => all.filter((f) => picked.has(f.id));
  const copy = async (md, msg) => { try { await navigator.clipboard.writeText(md); toast(msg); } catch (_) { prompt('Kopier teksten:', md); } };
  // valg oppdaterer bare linja og avkrysningene – siden lastes ikke på nytt
  const bar = root.querySelector('.fb-bar');
  const drawBar = () => {
    bar.classList.toggle('on', picked.size > 0);
    bar.innerHTML = `<label class="fb-all"><input type="checkbox" id="fb-all" ${list.length && list.every((f) => picked.has(f.id)) ? 'checked' : ''}> ${picked.size ? `<b>${picked.size} valgt</b>` : 'Velg alle'}</label>
      ${picked.size ? `<span class="spacer"></span>
        <button class="btn primary or" id="fb-copy">Kopier ${picked.size} til Claude</button>
        <button class="btn" id="fb-advice">Spør Claude om råd</button>
        <button class="btn" id="fb-done">Merk gjort</button>
        <button class="btn danger-txt" id="fb-delsel">Slett</button>` : ''}`;
    bindBar();
  };
  const syncItems = () => root.querySelectorAll('.fb-item').forEach((it) => { const on = picked.has(it.dataset.id); it.classList.toggle('picked', on); it.querySelector('.fb-pick input').checked = on; });
  const bindBar = () => {
  root.querySelector('#fb-all').onchange = (e) => { list.forEach((f) => (e.target.checked ? picked.add(f.id) : picked.delete(f.id))); syncItems(); drawBar(); };
  const q = (id) => root.querySelector(id);
  if (q('#fb-copy')) q('#fb-copy').onclick = () => copy(`Tilbakemeldinger fra Kontor (${picked.size}):\n\n${toMarkdown(sel())}${REPLY}`, 'Kopiert – lim inn i chatten med Claude');
  if (q('#fb-advice')) q('#fb-advice').onclick = () => copy(`${ADVICE}Tilbakemeldinger fra Kontor (${picked.size}):\n\n${toMarkdown(sel())}`, 'Kopiert – lim inn i chatten, så får du råd uten at noe endres');
  if (q('#fb-done')) q('#fb-done').onclick = async () => { for (const f of sel()) await api.updateFeedback(f.id, { status: 'løst' }); toast(`${picked.size} merket som gjort`); picked.clear(); refreshCount(); showPage(ctx); };
  if (q('#fb-delsel')) q('#fb-delsel').onclick = async () => { if (!confirm(`Slette ${picked.size} tilbakemeldinger?`)) return; for (const f of sel()) await api.deleteFeedback(f.id); picked.clear(); refreshCount(); showPage(ctx); };
  };
  drawBar();
  root.querySelectorAll('.fb-item').forEach((it) => {
    const f = all.find((x) => x.id === it.dataset.id);
    it.querySelector('.fb-pick input').onchange = (e) => { if (e.target.checked) picked.add(f.id); else picked.delete(f.id); it.classList.toggle('picked', e.target.checked); drawBar(); };
    it.querySelector('[data-done]').onclick = async () => { await api.updateFeedback(f.id, { status: f.status === 'løst' ? 'ny' : 'løst' }); refreshCount(); showPage(ctx); };
    it.querySelector('[data-del]').onclick = async () => { if (!confirm('Slette tilbakemeldingen?')) return; await api.deleteFeedback(f.id); refreshCount(); showPage(ctx); };
    const img = it.querySelector('img.fb-shot');
    if (img) img.onclick = () => window.open().document.write(`<img src="${f.shot}" style="max-width:100%">`);
  });
}

// For Claude (via nettleserverktøy): await window.kontorFeedback.list() gir åpne tilbakemeldinger som tekst
window.kontorFeedback = {
  list: async (all = false) => { const l = await api.listFeedback(); return toMarkdown(all ? l : l.filter((f) => f.status !== 'løst')); },
  raw: async () => (await api.listFeedback()).map(({ shot, ...f }) => ({ ...f, hasShot: !!shot })),
  shot: async (id) => ((await api.listFeedback()).find((f) => f.id === id) || {}).shot || null,
  answer: async (id, text, status = 'spørsmål') => api.updateFeedback(id, { answer: text, status }),
  resolve: async (id, text) => api.updateFeedback(id, { status: 'løst', ...(text ? { answer: text } : {}) }),
};
