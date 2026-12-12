// Personkort for ansatte (tabellene people og people_private, se 016).
// Private felt (privat telefon og e-post) ses og endres bare av ansatte – ikke av midlertidige medlemmer.
// Hver gang et kort åpnes, logges det (log_view). Endringer logges av databasen. Admin ser loggen nederst på kortet.
import * as api from './api.js';
import * as people from './people.js';
import { $, $$, esc, toast } from './ui.js';
import { PERMS, permOf, can } from './perms.js';
import { guard } from './modal.js';

const sb = () => api.client();
const WD = [[1, 'Man'], [2, 'Tir'], [3, 'Ons'], [4, 'Tor'], [5, 'Fre'], [6, 'Lør'], [0, 'Søn']];
let cache = { house: null, list: null, missing: false };

export const isStaffRole = (me) => !!me && (me.superadmin || me.role !== 'medlem');
const isAdmin = (ctx) => ctx.me.superadmin || (ctx.me.role === 'admin' && ctx.me.house_id === ctx.house.id);

export async function loadPeople(houseId, force = false) {
  if (!force && cache.house === houseId && cache.list) return cache;
  if (!sb()) return { list: [], missing: true };
  const { data, error } = await sb().from('people').select('*').eq('house_id', houseId).order('full_name');
  cache = { house: houseId, list: error ? [] : data || [], missing: !!(error && /people|schema cache|does not exist/i.test(error.message || '')) };
  return cache;
}
export const personByEmail = (email) => (cache.list || []).find((p) => p.email && p.email === (email || '').toLowerCase()) || null;
export const daysShort = (w) => { const d = (w && w.days) || []; return WD.filter(([n]) => d.includes(n)).map(([, l]) => l.slice(0, 2)).join(' ') || '–'; };
const missingNote = '<p class="warn-local">Personkort krever <code>016_personer_tilgang_avdelinger.sql</code> (se CLAUDE.md / plan for i kveld).</p>';

function modal(html, cls = '', save = null) {
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg pc-bg';
  bg.innerHTML = `<div class="pu-modal pc-modal ${cls}" role="dialog">${html}</div>`;
  document.body.appendChild(bg);
  const box = bg.firstElementChild;
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  // X, Esc, Avbryt og klikk utenfor spør først hvis noe er endret
  const g = guard(box, { save: save ? () => save(box) : null });
  const tryClose = () => g.check(close);
  const onKey = (e) => { if (e.key === 'Escape') { const a = box.querySelector('.kp-ask'); if (a) a.remove(); else tryClose(); } };
  document.addEventListener('keydown', onKey);
  let down = false;
  bg.addEventListener('mousedown', (e) => { down = e.target === bg; });
  bg.addEventListener('click', (e) => { if (e.target === bg && down) tryClose(); });
  return { el: box, close, tryClose, guard: g };
}

/** Liste over ansatte (fanen «Ansatte» under Kontakter) */
export async function renderStaff(ctx, host, deps) {
  const { list, missing } = await loadPeople(ctx.house.id, true);
  if (missing) { host.innerHTML = missingNote; return; }
  const staff = isStaffRole(ctx.me);
  const users = people.members().filter((u) => u.email && !list.some((p) => p.email === u.email.toLowerCase()));
  let q = '';
  const depName = (id) => (deps.find((d) => d.id === id) || {}).name || '';
  const draw = () => {
    const f = q.toLowerCase();
    const rows = list.filter((p) => !f || [p.full_name, p.title, p.email, p.phone_work, ...(p.department_ids || []).map(depName)].join(' ').toLowerCase().includes(f));
    host.innerHTML = `<div class="pc-bar"><input class="pc-q" placeholder="Søk etter navn, avdeling eller nummer" value="${esc(q)}">${staff ? '<button class="btn primary or" id="pc-new">+ Nytt personkort</button>' : ''}</div>
      <div class="pc-list">${rows.map((p) => `<button type="button" class="pc-row${p.active ? '' : ' off'}" data-p="${p.id}">
        <span class="pc-av">${esc(initials(p.full_name))}</span>
        <span class="pc-main"><b>${esc(p.full_name)}</b><small>${esc([p.title, (p.department_ids || []).map(depName).filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</small></span>
        <span class="pc-tags"><i class="pc-tag ${p.staff_type}">${p.staff_type === 'generalist' ? 'Generalist' : 'Avdeling'}</i>${p.project_position ? '<i class="pc-tag proj">Prosjekt</i>' : ''}</span>
        <span class="pc-days" title="Arbeidsdager">${esc(daysShort(p.workdays))}</span>
        <span class="pc-ph">${esc(p.phone_work || '')}</span></button>`).join('') || `<p class="muted">${list.length ? 'Ingen treff.' : 'Ingen personkort ennå.'}</p>`}</div>
      ${staff && users.length ? `<section class="pc-users"><h3>Brukere i Kontor uten personkort</h3><p class="muted">Hver e-post bør kobles til et personkort.</p>
        ${users.map((u) => `<div class="pc-urow"><span><b>${esc(u.display_name || u.email)}</b> <small class="muted">${esc(u.email)}</small></span><button class="btn sm" data-mk="${esc(u.email)}">Lag personkort</button></div>`).join('')}</section>` : ''}`;
    const qi = $('.pc-q', host); qi.oninput = () => { q = qi.value; const pos = qi.selectionStart; draw(); const n = $('.pc-q', host); n.focus(); n.setSelectionRange(pos, pos); };
    $$('[data-p]', host).forEach((b) => b.onclick = () => openPerson(ctx, list.find((p) => p.id === b.dataset.p), deps, () => renderStaff(ctx, host, deps)));
    const nb = $('#pc-new', host); if (nb) nb.onclick = () => openPerson(ctx, null, deps, () => renderStaff(ctx, host, deps));
    $$('[data-mk]', host).forEach((b) => b.onclick = () => {
      const u = people.members().find((x) => (x.email || '').toLowerCase() === b.dataset.mk);
      openPerson(ctx, { full_name: (u && u.display_name) || '', email: b.dataset.mk, department_ids: (u && u.department_ids) || [] }, deps, () => renderStaff(ctx, host, deps));
    });
  };
  draw();
}
const initials = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');

/** Personkortet: vis og endre. p = rad fra people, et utkast ({ full_name, email }) eller null for nytt. */
export async function openPerson(ctx, p, deps, onDone) {
  const isNew = !p || !p.id;
  const staff = isStaffRole(ctx.me);
  const x = { full_name: '', email: '', phone_work: '', title: '', department_ids: [], staff_type: 'avdeling', project_position: false, project_note: '', workdays: { days: [1, 2, 3, 4, 5], note: '' }, active: true, ...(p || {}) };
  let priv = { phone_private: '', email_private: '' };
  if (!isNew) {
    sb().rpc('log_view', { h: ctx.house.id, ent: 'personkort', eid: x.id, lbl: x.full_name }).then(() => null, () => null);
    if (staff) { const r = await sb().from('people_private').select('*').eq('person_id', x.id).maybeSingle(); if (r.data) priv = r.data; }
  }
  const edit = staff;
  const m = modal(`
    <div class="pc-head"><span class="pc-av big">${esc(initials(x.full_name) || '+')}</span><div><h2>${esc(x.full_name || 'Nytt personkort')}</h2><span class="muted">${x.title ? esc(x.title) : 'Ansatt'}</span></div><button class="icon pc-x" data-close aria-label="Lukk">×</button></div>
    ${!isNew && isAdmin(ctx) && x.email ? '<div class="pc-tabs" role="tablist"><button type="button" class="on" data-tab="kort">Personkort</button><button type="button" data-tab="tilgang">Tilgang</button></div><div class="pc-tilgang" hidden></div>' : ''}
    <div class="pc-form">
      <label class="wide">Fullt navn<input id="pf-name" value="${esc(x.full_name)}" maxlength="120" ${edit ? '' : 'readonly'}></label>
      <label>Stilling / rolle<input id="pf-title" value="${esc(x.title)}" maxlength="120" placeholder="F.eks. Daglig leder" ${edit ? '' : 'readonly'}></label>
      <label>Type<select id="pf-type" ${edit ? '' : 'disabled'}><option value="avdeling" ${x.staff_type === 'avdeling' ? 'selected' : ''}>Avdelingsmedarbeider</option><option value="generalist" ${x.staff_type === 'generalist' ? 'selected' : ''}>Generalist</option></select></label>
      <label>Telefon jobb<input id="pf-pw" type="tel" value="${esc(x.phone_work)}" maxlength="30" ${edit ? '' : 'readonly'}></label>
      <label>E-post jobb <small class="muted">(innlogging i Kontor)</small><input id="pf-ew" type="email" value="${esc(x.email)}" maxlength="160" ${edit ? '' : 'readonly'}></label>
      ${staff ? `<label>Telefon privat<input id="pf-pp" type="tel" value="${esc(priv.phone_private)}" maxlength="30"></label>
      <label>E-post privat<input id="pf-ep" type="email" value="${esc(priv.email_private)}" maxlength="160"></label>
      <p class="muted wide pc-privnote">Private felt ses bare av ansatte – ikke av medlemmer med midlertidig tilgang.</p>` : ''}
      <div class="wide pc-deps"><span class="pc-lab">Avdeling${x.staff_type === 'generalist' ? 'er' : ''}</span>
        <div class="pc-chips">${deps.map((d) => `<label class="pc-chip"><input type="checkbox" data-dep="${d.id}" ${(x.department_ids || []).includes(d.id) ? 'checked' : ''} ${edit ? '' : 'disabled'}><span>${esc(d.name)}</span></label>`).join('')}</div></div>
      <div class="wide pc-row2">
        <label class="check"><input type="checkbox" id="pf-proj" ${x.project_position ? 'checked' : ''} ${edit ? '' : 'disabled'}> Prosjektstilling</label>
        <input id="pf-projn" value="${esc(x.project_note)}" maxlength="300" placeholder="Hvilket prosjekt, og hvor lenge?" ${x.project_position ? '' : 'hidden'} ${edit ? '' : 'readonly'}>
      </div>
      <div class="wide pc-row2"><span class="pc-lab">Arbeidsdager</span><button type="button" class="btn sm" id="pf-days" ${edit ? '' : 'disabled'}>${esc(daysShort(x.workdays))}${x.workdays && x.workdays.note ? ` · ${esc(x.workdays.note)}` : ''}</button>
        <label class="check pc-act"><input type="checkbox" id="pf-active" ${x.active ? 'checked' : ''} ${edit ? '' : 'disabled'}> Aktiv</label></div>
    </div>
    ${!isNew && can(ctx.me, 'se_logg') ? '<details class="pc-log"><summary>Logg for dette kortet</summary><div id="pf-log" class="muted">Laster …</div></details>' : ''}
    <div class="cal-acts pc-acts">${!isNew && isAdmin(ctx) && can(ctx.me, 'slette') ? '<button class="btn danger" id="pf-del" title="Når noen slutter: fjern heller haken for Aktiv, så blir historikken liggende">Slett kortet</button>' : ''}<span class="spacer"></span><button class="btn" data-close>${edit ? 'Avbryt' : 'Lukk'}</button>${edit ? '<button class="btn primary or" id="pf-save">Lagre</button>' : ''}</div>`, '', (box) => { const b = $('#pf-save', box); if (b) b.click(); });
  $$('[data-close]', m.el).forEach((b) => b.onclick = m.tryClose);
  // Tilgang-fanen (bare admin): rolle og tilganger for brukeren med samme jobb-e-post
  const tabs = $$('[data-tab]', m.el);
  if (tabs.length) {
    const host = $('.pc-tilgang', m.el), kort = [$('.pc-form', m.el), $('.pc-log', m.el), $('.pc-acts', m.el)].filter(Boolean);
    let loaded = false;
    tabs.forEach((t) => t.onclick = async () => {
      tabs.forEach((b) => b.classList.toggle('on', b === t));
      const acc = t.dataset.tab === 'tilgang';
      host.hidden = !acc; kort.forEach((e) => { e.hidden = acc; });
      if (acc && !loaded) { loaded = true; await accessPanel(ctx, host, x.email, m.close); }
    });
  }
  const proj = $('#pf-proj', m.el); proj.onchange = () => { $('#pf-projn', m.el).hidden = !proj.checked; };
  $('#pf-days', m.el).onclick = () => daysPopup(x.workdays, (w) => { x.workdays = w; $('#pf-days', m.el).textContent = daysShort(w) + (w.note ? ` · ${w.note}` : ''); });
  const logHost = $('#pf-log', m.el);
  if (logHost) {
    const { data } = await sb().from('audit_log').select('*').eq('house_id', ctx.house.id).in('entity', ['personkort', 'personkort-privat']).eq('entity_id', x.id).order('at', { ascending: false }).limit(60);
    logHost.innerHTML = (data || []).map((l) => `<div class="pc-lrow"><span>${esc(new Date(l.at).toLocaleString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}</span><b>${esc(l.user_name || '–')}</b><span>${esc(l.action)}${l.entity === 'personkort-privat' ? ' (private felt)' : ''}${l.fields && l.fields.length && l.action === 'endret' ? ': ' + esc(l.fields.map(fieldName).join(', ')) : ''}</span></div>`).join('') || 'Ingen hendelser.';
  }
  const del = $('#pf-del', m.el);
  if (del) del.onclick = async () => {
    if (!confirm(`Slette personkortet til ${x.full_name}? Det kan ikke angres. Loggen beholdes.`)) return;
    const { error } = await sb().from('people').delete().eq('id', x.id);
    if (error) return toast(error.message);
    toast('Personkortet er slettet'); m.close(); cache.list = null; onDone && onDone();
  };
  const sv = $('#pf-save', m.el);
  if (sv) sv.onclick = async () => {
    const row = {
      full_name: $('#pf-name', m.el).value.trim(), title: $('#pf-title', m.el).value.trim(), staff_type: $('#pf-type', m.el).value,
      phone_work: $('#pf-pw', m.el).value.trim(), email: $('#pf-ew', m.el).value.trim().toLowerCase(),
      department_ids: $$('[data-dep]', m.el).filter((c) => c.checked).map((c) => c.dataset.dep),
      project_position: proj.checked, project_note: proj.checked ? $('#pf-projn', m.el).value.trim() : '',
      workdays: x.workdays, active: $('#pf-active', m.el).checked, updated_at: new Date().toISOString(),
    };
    if (row.full_name.length < 2) { $('#pf-name', m.el).focus(); return toast('Skriv fullt navn'); }
    if (row.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) return toast('Sjekk jobb-e-posten');
    sv.disabled = true;
    const q = isNew ? sb().from('people').insert({ ...row, house_id: ctx.house.id }).select('id').single() : sb().from('people').update(row).eq('id', x.id).select('id').single();
    const { data, error } = await q;
    if (error) { sv.disabled = false; return toast(/people_house_email|duplicate/.test(error.message) ? 'Det finnes allerede et personkort med den e-posten' : 'Kunne ikke lagre: ' + error.message); }
    const pp = { phone_private: $('#pf-pp', m.el).value.trim(), email_private: $('#pf-ep', m.el).value.trim().toLowerCase() };
    if (pp.phone_private !== (priv.phone_private || '') || pp.email_private !== (priv.email_private || '')) {
      const r = await sb().from('people_private').upsert({ person_id: data.id, house_id: ctx.house.id, ...pp, updated_at: new Date().toISOString() });
      if (r.error) toast('Private felt ble ikke lagret: ' + r.error.message);
    }
    toast('Personkortet er lagret'); m.close(); cache.list = null; onDone && onDone();
  };
}
const FIELDS = { full_name: 'navn', title: 'stilling', staff_type: 'type', phone_work: 'telefon jobb', email: 'e-post jobb', department_ids: 'avdeling', project_position: 'prosjektstilling', project_note: 'prosjekt', workdays: 'arbeidsdager', active: 'aktiv', phone_private: 'telefon privat', email_private: 'e-post privat' };
const fieldName = (f) => FIELDS[f] || f;

function daysPopup(w, onSave) {
  const cur = { days: [...((w && w.days) || [])], note: (w && w.note) || '' };
  const m = modal(`<div class="pc-head"><b>Arbeidsdager</b><button class="icon pc-x" data-close aria-label="Lukk">×</button></div>
    <div class="pc-wd">${WD.map(([n, l]) => `<button type="button" data-d="${n}" class="${cur.days.includes(n) ? 'on' : ''}">${l}</button>`).join('')}</div>
    <label class="cal-f">Merknad<input id="wd-note" value="${esc(cur.note)}" maxlength="120" placeholder="F.eks. 80 %, fri annenhver fredag"></label>
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-close>Avbryt</button><button class="btn primary or" id="wd-ok">Bruk</button></div>`, 'pc-small');
  $$('[data-close]', m.el).forEach((b) => b.onclick = m.close);
  $$('[data-d]', m.el).forEach((b) => b.onclick = () => { const n = +b.dataset.d; cur.days = cur.days.includes(n) ? cur.days.filter((x) => x !== n) : [...cur.days, n]; b.classList.toggle('on'); });
  $('#wd-ok', m.el).onclick = () => { cur.note = $('#wd-note', m.el).value.trim(); onSave(cur); m.close(); };
}

// ---------- tilganger per bruker (017) ----------
const ROLE = { admin: 'Admin', member: 'Bruker', medlem: 'Medlem (midlertidig)' };
/** Viser og lagrer tilganger for brukeren med denne e-posten. Brukes i Tilgang-fanen og fra Brukere-siden. */
export async function accessPanel(ctx, host, email, onClose) {
  host.innerHTML = '<p class="muted">Laster …</p>';
  const { members } = await api.listMembersWithDepts(ctx.house.id);
  const mem = (members || []).find((u) => (u.email || '').toLowerCase() === (email || '').toLowerCase());
  if (!mem) { host.innerHTML = `<p class="muted">${esc(email)} har ikke logget inn i Kontor ennå. Inviter under Brukere, så kan du gi tilganger her etterpå.</p>`; return; }
  if (!('permissions' in mem)) { host.innerHTML = '<p class="warn-local">Tilganger krever migrasjon 017_avdelinger_og_tilganger.sql.</p>'; return; }
  const role = String(mem.role);
  const own = mem.permissions || {};
  host.innerHTML = `<div class="pa">
    <p class="pa-role"><b>${esc(mem.display_name || mem.email)}</b> · ${esc(ROLE[role] || role)}${mem.expires_at ? ` til ${esc(new Date(mem.expires_at).toLocaleDateString('nb-NO'))}` : ''} <small class="muted">Rolle og sluttdato endres under Brukere.</small></p>
    ${PERMS.map((p) => {
      const never = p.never && p.never(role), def = p.def(role), on = permOf(mem, p.key);
      return `<label class="pa-row ${never ? 'off' : ''}"><span class="pa-txt"><b>${esc(p.label)}</b><small class="muted">${esc(p.desc)}</small>
        <small class="pa-def">${never ? 'Aldri for midlertidige medlemmer' : typeof own[p.key] === 'boolean' && own[p.key] !== def ? `Endret fra standard (${def ? 'på' : 'av'})` : `Standard for ${esc((ROLE[role] || role).toLowerCase())}`}</small></span>
        <span class="pa-sw"><input type="checkbox" data-perm="${p.key}" ${on ? 'checked' : ''} ${never ? 'disabled' : ''}><i></i></span></label>`;
    }).join('')}
    <div class="cal-acts"><button type="button" class="btn" id="pa-reset">Tilbake til standard</button><span class="spacer"></span>${onClose ? '<button type="button" class="btn" id="pa-close">Lukk</button>' : ''}<button type="button" class="btn primary or" id="pa-save">Lagre tilganger</button></div>
  </div>`;
  const save = async (perms) => {
    try { await api.setPermissions(ctx.house.id, mem.user_id, perms); toast('Tilgangene er lagret'); await accessPanel(ctx, host, email, onClose); }
    catch (e) { toast(e.message || String(e)); }
  };
  $('#pa-save', host).onclick = () => {
    const perms = {};
    $$('[data-perm]', host).forEach((c) => { const p = PERMS.find((x) => x.key === c.dataset.perm); if (!c.disabled && c.checked !== p.def(role)) perms[p.key] = c.checked; });
    save(perms);
  };
  $('#pa-reset', host).onclick = () => save({});
  const cl = $('#pa-close', host); if (cl) cl.onclick = onClose;
}
export function openAccess(ctx, email) {
  const m = modal(`<div class="pc-head"><span class="pc-av big">${esc(initials(email) || '?')}</span><div><h2>Tilganger</h2><span class="muted">${esc(email)}</span></div><button class="icon pc-x" data-close aria-label="Lukk">×</button></div><div class="pc-tilgang"></div>`);
  $$('[data-close]', m.el).forEach((b) => b.onclick = m.close);
  accessPanel(ctx, $('.pc-tilgang', m.el), email, m.close);
}
