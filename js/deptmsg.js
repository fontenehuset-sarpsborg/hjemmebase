// BESKJEDER (022): Kontors meldingssystem. En beskjed legges til én avdeling (eller flere) og vises
// på egen side (#/beskjeder, menypunkt under Notater; Ctrl/⌘+klikk = ny i popup), i avdelingens
// fane Beskjeder og på «I dag». Nye beskjeder skrives alltid i en popup («Legg igjen en beskjed»). Signaturen er fornavnet ditt («– Kari»). På fellesbrukere
// (f.eks. kontor@…) er signaturen tom og må fylles ut, så vi vet hvem som skrev.
// Data: meet_items kind 'beskjed' { id, depts: [id], text, sign, by, at, done }
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid } from './ui.js';
import { popup } from './modal.js';
import * as api from './api.js';

const low = (s) => String(s || '').toLowerCase();
/** Fellesbrukere: kontor@ og andre som admin har lagt inn i innstillingene (settings.sharedAccounts) */
export function isShared(me) {
  const e = low(me && me.email);
  return /^kontor@/.test(e) || (S.settings().sharedAccounts || []).map(low).includes(e);
}
const firstName = (me) => String((me && (me.display_name || '')) || '').trim().split(/\s+/)[0] || '';
export const forDept = (id) => S.listItems('beskjed').filter((m) => (m.depts || []).includes(id)).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
const ago = (iso) => {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return 'nå'; if (m < 60) return `${m} min siden`; const h = Math.round(m / 60); if (h < 24) return `${h} t siden`;
  const d = Math.round(h / 24); if (d === 1) return 'i går'; if (d < 7) return `${d} dager siden`;
  const x = new Date(iso); return `${x.getDate()}.${x.getMonth() + 1}.${String(x.getFullYear()).slice(2)}`;
};

const deptName = (deps, id) => { const d = (deps || []).find((x) => x.id === id); return d ? api.prettyDept(d.name) : ''; };
const card = (m, me, deps, showDept) => {
  const admin = me.superadmin || me.role === 'admin';
  return `<div class="bm-c${m.done ? ' done' : ''}" data-nid="beskjed:${m.id}">${showDept ? `<div class="bm-to">Til ${esc((m.depts || []).map((id) => deptName(deps, id)).filter(Boolean).join(', ') || 'huset')}</div>` : ''}<p>${esc(m.text).replace(/\n/g, '<br>')}</p>
    <div class="bm-meta"><b>– ${esc(m.sign || '')}</b><small>${esc(ago(m.at))}</small><span class="spacer"></span>
      <button type="button" class="bm-x" data-bm-done="${m.id}" title="${m.done ? 'Angre' : 'Merk som gjort'}">${m.done ? 'Angre' : 'Gjort'}</button>
      ${(low(m.by) === low(me.email) && !isShared(me)) || admin ? `<button type="button" class="bm-x" data-bm-del="${m.id}" title="Slett">Slett</button>` : ''}</div></div>`;
};
const bindCards = (host, draw) => {
  $$('[data-bm-done]', host).forEach((b) => b.onclick = () => { const m = S.getItem('beskjed', b.dataset.bmDone); if (!m) return; m.done = !m.done; S.saveItem('beskjed', m); draw(); if (m.done) toast('Merket som gjort', { label: 'Angre', run: () => { m.done = false; S.saveItem('beskjed', m); draw(); } }); });
  $$('[data-bm-del]', host).forEach((b) => b.onclick = () => { if (!confirm('Slette beskjeden?')) return; S.deleteItem('beskjed', b.dataset.bmDel); draw(); });
};

/** Feilmelding rett under et felt (UX 19.12): rød kant + tekst, forsvinner når man skriver */
export function fieldErr(input, msg) {
  if (!input) return;
  const host = input.closest('label') || input.parentElement;
  let e = host.querySelector(':scope > .f-err'); if (!e) { e = document.createElement('span'); e.className = 'f-err'; host.appendChild(e); }
  e.textContent = msg; input.classList.add('bad'); input.setAttribute('aria-invalid', 'true'); input.focus();
  input.addEventListener('input', () => { e.remove(); input.classList.remove('bad'); input.removeAttribute('aria-invalid'); }, { once: true });
}
/** Popup: «Legg igjen en beskjed». deptId = forhåndsvalgt avdeling. ctx: { me, deps } */
export function openNew(ctx, deptId, after) {
  const me = ctx.me, shared = isShared(me), deps = (ctx.deps || []).filter((d) => !d.archived);
  const sel = new Set(deptId ? [deptId] : []);
  const p = popup({ title: 'Legg igjen en beskjed', size: 'm', cls: 'kp-form',
    body: `<span class="bo-lbl" id="bmn-to">Til hvem? <small class="muted">(velg én eller flere)</small></span><div class="bm-pick" role="group" aria-labelledby="bmn-to">${deps.map((d) => `<button type="button" class="bm-dp${sel.has(d.id) ? ' on' : ''}" data-dp="${d.id}" aria-pressed="${sel.has(d.id)}"><b>${esc(api.prettyDept(d.name))}</b>${d.subtitle ? `<small>${esc(d.subtitle)}</small>` : ''}</button>`).join('')}</div><p class="bm-err" id="bmn-err" hidden>Velg hvem beskjeden skal til.</p>
      <label>Beskjed<textarea id="bmn-t" rows="6" maxlength="1000" placeholder="Hva skal de vite?"></textarea></label>
      <label class="bm-sign2">Signatur<span class="bm-sw"><span>–</span><input id="bmn-s" value="${shared ? '' : esc(firstName(me))}" placeholder="${shared ? 'Navnet ditt (må fylles ut)' : 'Navn'}" maxlength="40"></span></label>
      ${shared ? '<small class="muted">Du er logget inn på en fellesbruker – skriv navnet ditt, så vi vet hvem beskjeden er fra.</small>' : ''}`,
    dirty: () => !!$('#bmn-t', p.body).value.trim(),
    foot: '<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Legg igjen</button>' });
  $$('[data-dp]', p.body).forEach((b) => b.onclick = () => { const id = b.dataset.dp; if (sel.has(id)) sel.delete(id); else sel.add(id); b.classList.toggle('on', sel.has(id)); b.setAttribute('aria-pressed', String(sel.has(id))); if (sel.size) { $('#bmn-err', p.body).hidden = true; $('.bm-pick', p.body).classList.remove('bad'); } });
  const send = () => {
    const text = $('#bmn-t', p.body).value.trim(), sign = $('#bmn-s', p.body).value.trim();
    if (!sel.size) { $('#bmn-err', p.body).hidden = false; const pk = $('.bm-pick', p.body); pk.classList.add('bad'); pk.scrollIntoView({ block: 'nearest' }); ($('[data-dp]', p.body) || {}).focus && $('[data-dp]', p.body).focus(); return; }  // feilen vises ved valget, ikke som boble nederst
    if (!text) { fieldErr($('#bmn-t', p.body), 'Skriv beskjeden her.'); return; }
    if (!sign) { fieldErr($('#bmn-s', p.body), 'Skriv navnet ditt, så vi vet hvem beskjeden er fra.'); return; }
    S.saveItem('beskjed', { id: uid(), depts: [...sel], text, sign, by: me.email, at: new Date().toISOString(), done: false });
    p.forceClose(); toast('Beskjeden er lagt igjen'); after && after();
  };
  $('[data-x]', p.el).onclick = () => p.forceClose();
  $('[data-ok]', p.el).onclick = send;
  $('#bmn-t', p.body).onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } };
  setTimeout(() => $('#bmn-t', p.body).focus(), 50);
}

/** Egen side: alle beskjeder, filter per avdeling (#/beskjeder/<avd-id>) */
export async function showPage(ctx, sub) {
  await S.load(ctx.house.id);
  const deps = (ctx.deps || []).filter((d) => !d.archived);
  let f = sub && deps.some((d) => d.id === sub) ? sub : '';
  const draw = () => {
    const all = S.listItems('beskjed').filter((m) => !f || (m.depts || []).includes(f)).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    const open = all.filter((m) => !m.done), done = all.filter((m) => m.done);
    ctx.root.innerHTML = `<div class="mt bm-page">
      <div class="row" style="align-items:flex-end"><div><div class="eyebrow">Kommunikasjon</div><h1 class="mt-h1">Beskjeder</h1></div><span class="spacer"></span><button class="btn primary or" id="bm-new" data-mob-more="Legg igjen en beskjed">+ Legg igjen en beskjed</button></div>
      <p class="sub">Beskjeder til avdelingene. De vises også på avdelingenes side og under «I dag». Merk «Gjort» når beskjeden er tatt hånd om.</p>
      <div class="seg bm-filter mf-fold"><button type="button" data-f="" class="${f ? '' : 'on'}">Alle</button>${deps.map((d) => `<button type="button" data-f="${d.id}" class="${f === d.id ? 'on' : ''}">${esc(api.prettyDept(d.name))}</button>`).join('')}</div>
      <div class="bm-list bm-grid">${open.map((m) => card(m, ctx.me, deps, true)).join('') || '<div class="card empty">Ingen åpne beskjeder.</div>'}</div>
      ${done.length ? `<details class="bm-done"><summary>Gjort (${done.length})</summary><div class="bm-grid">${done.map((m) => card(m, ctx.me, deps, true)).join('')}</div></details>` : ''}
    </div>`;
    $('#bm-new').onclick = () => openNew(ctx, f || null, draw);
    $$('[data-f]', ctx.root).forEach((b) => b.onclick = () => { f = b.dataset.f; history.replaceState(null, '', `#/beskjeder${f ? '/' + f : ''}`); draw(); });
    bindCards(ctx.root, draw);
  };
  draw();
}

/**
 * Tegner beskjedene for avdelingen. opt.limit = vis bare de nyeste (snutt på «I dag»), opt.more = lenke til fanen.
 */
export function render(host, hc, opt = {}) {
  const d = hc.dept, me = hc.me;
  const draw = () => {
    const all = forDept(d.id);
    const open = all.filter((m) => !m.done), done = all.filter((m) => m.done);
    const list = opt.limit ? open.slice(0, opt.limit) : open;
    host.innerHTML = `<div class="bm">
      <button type="button" class="btn sm bm-add">+ Legg igjen en beskjed</button>
      <div class="bm-list">${list.map((m) => card(m, me, hc.deps)).join('') || '<p class="muted bm-empty">Ingen beskjeder ennå.</p>'}</div>
      ${opt.limit && open.length > opt.limit ? `<a class="dd-more" href="${opt.more}">Alle ${open.length} beskjeder ›</a>` : opt.limit && opt.more ? `<a class="dd-more" href="${opt.more}">Til beskjedene ›</a>` : ''}
      ${!opt.limit && done.length ? `<details class="bm-done"><summary>Gjort (${done.length})</summary>${done.map((m) => card(m, me, hc.deps)).join('')}</details>` : ''}
    </div>`;
    $('.bm-add', host).onclick = () => openNew({ me, deps: hc.deps }, d.id, draw);
    bindCards(host, draw);
  };
  draw();
}
