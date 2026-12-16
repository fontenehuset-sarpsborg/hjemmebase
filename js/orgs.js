// Bedrifter (018): egne kort for bedrifter, kommuner og organisasjoner, med kontaktpersonene under seg.
// Data i møtelageret (meet_items: org). Kontaktpersoner er vanlige kontakter med c.orgId.
// Kortet åpnes som et vindu med faner (Oversikt · Kontaktpersoner · Dialog · Avtaler · Notater). Dialog og avtaler: js/dialog.js (020).
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid } from './ui.js';
import * as X from './xtabs.js'; // egne faner med fritekst («+»)

let ctx = null;
const norm = (s) => String(s || '').split(/\s[–-]\s/)[0].trim().toLowerCase();
export const listOrgs = () => S.listItems('org').sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
export const orgOf = (c) => (c.orgId ? S.getItem('org', c.orgId) : null);
/** Kontaktpersonene: koblet med id, og (som forslag) kontakter med samme firmanavn */
export function peopleOf(o) {
  const all = S.listContacts();
  const linked = all.filter((c) => c.orgId === o.id);
  const guess = all.filter((c) => !c.orgId && c.type !== 'privat' && c.org && norm(c.org) === norm(o.name));
  return { linked, guess };
}
/** Bedrifter som kan lages fra kontaktene (firmanavn uten kort) */
function missingFromContacts() {
  const have = new Set(listOrgs().map((o) => norm(o.name)));
  const names = {};
  S.listContacts().filter((c) => c.type !== 'privat' && c.org && !c.orgId).forEach((c) => { const k = norm(c.org); if (!have.has(k)) (names[k] = names[k] || { name: c.org.split(/\s[–-]\s/)[0].trim(), n: 0 }).n++; });
  return Object.values(names);
}

export async function renderOrgs(c, host) {
  ctx = c;
  let q = '';
  const draw = () => {
    const t = q.trim().toLowerCase();
    const list = listOrgs().filter((o) => !t || [o.name, o.orgnr, o.phone, o.email, o.note].join(' ').toLowerCase().includes(t));
    const miss = missingFromContacts();
    host.innerHTML = `<div class="tk-filter ct-filter"><label class="tk-search"><svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" id="og-q" placeholder="Søk i bedrifter" value="${esc(q)}" autocomplete="off"></label><span class="spacer"></span><button class="primary or" id="og-new">+ Ny bedrift</button></div>
      ${miss.length ? `<div class="ct-alert og-miss"><b>${miss.length} firmanavn i kontaktene har ikke bedriftskort</b> (${esc(miss.slice(0, 4).map((m) => m.name).join(', '))}${miss.length > 4 ? ' …' : ''}). <button type="button" class="link-add" id="og-make">Lag bedriftskort og koble kontaktene</button></div>` : ''}
      <section class="og-list">${list.map((o) => { const p = peopleOf(o); return `<button type="button" class="og-row" data-org="${o.id}"><span class="og-av">${esc((o.name || '?').slice(0, 1).toUpperCase())}</span><span class="og-main"><b>${esc(o.name || 'Uten navn')}</b><small class="muted">${esc([o.phone, o.email, o.web].filter(Boolean).join(' · '))}</small></span><span class="og-n">${p.linked.length} kontakt${p.linked.length === 1 ? '' : 'er'}</span></button>`; }).join('') || `<div class="card empty">${listOrgs().length ? 'Ingen bedrifter passer.' : 'Ingen bedrifter ennå.'}</div>`}</section>`;
    const qi = $('#og-q', host); qi.oninput = () => { q = qi.value; const p = qi.selectionStart; draw(); const n = $('#og-q', host); n.focus(); n.setSelectionRange(p, p); };
    $('#og-new', host).onclick = () => { const o = S.saveItem('org', { id: uid(), name: '', orgnr: '', phone: '', email: '', web: '', address: '', note: '', depts: [], created: S.now(), by: ctx.me.email }); openOrg(ctx, o.id, draw, true); };
    $$('[data-org]', host).forEach((b) => b.onclick = () => openOrg(ctx, b.dataset.org, draw));
    const mk = $('#og-make', host); if (mk) mk.onclick = () => {
      let n = 0, k = 0;
      missingFromContacts().forEach((m) => { S.saveItem('org', { id: uid(), name: m.name, orgnr: '', phone: '', email: '', web: '', address: '', note: '', depts: [], created: S.now(), by: ctx.me.email }); n++; });
      listOrgs().forEach((o) => peopleOf(o).guess.forEach((c) => { S.saveContact({ ...c, orgId: o.id }); k++; }));
      toast(`${n} bedriftskort laget, ${k} kontakter koblet`); draw();
    };
  };
  draw();
}

/** Bedriftskortet som vindu med faner */
export function openOrg(c, id, after, isNew = false, startTab = 'oversikt') {
  ctx = c;
  const o = S.getItem('org', id); if (!o) return;
  const staff = !!(ctx.me && (ctx.me.superadmin || ctx.me.role !== 'medlem'));
  let tab = startTab;
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg pc-bg';
  bg.innerHTML = '<div class="pu-modal pc-modal og-modal" role="dialog"></div>';
  document.body.appendChild(bg);
  const box = bg.firstElementChild;
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); if (isNew && !(o.name || '').trim()) S.deleteItem('org', o.id); after && after(); };
  const onKey = (e) => { if (e.key === 'Escape' && !box.querySelector('.og-addp:focus-within')) close(); };
  document.addEventListener('keydown', onKey);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  const save = () => { S.saveItem('org', o); const s = $('#og-saved', box); if (s) s.textContent = 'Lagret'; };
  let t0 = null; const touch = () => { clearTimeout(t0); t0 = setTimeout(save, 400); };
  let D = null; import('./dialog.js').then((m) => { D = m; }).catch(() => null);
  const dueMark = () => { if (!D) return ''; const s = D.ruleState('org', o); return s.state === 'late' ? ' <i class="ctp-warn">!</i>' : ''; };
  const draw = () => {
    const p = peopleOf(o);
    box.innerHTML = `<div class="pc-head"><span class="pc-av big og-av">${esc((o.name || '+').slice(0, 1).toUpperCase())}</span><div><h2>${esc(o.name || 'Ny bedrift')}</h2><span class="muted" id="og-saved">${isNew ? 'Ny' : 'Bedrift'}</span></div><button class="icon pc-x" data-close aria-label="Lukk">×</button></div>
      <div class="pc-tabs" role="tablist">${[['oversikt', 'Oversikt'], ['folk', `Kontaktpersoner${p.linked.length ? ` (${p.linked.length})` : ''}`], ...(staff ? [['dialog', `Dialog${dueMark()}`], ['avtaler', 'Avtaler']] : []), ['notater', 'Notater']].map(([k, l]) => `<button type="button" data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}${X.tabsHtml(o, tab)}</div>
      ${X.panelHtml(o, tab)}
      ${tab === 'oversikt' ? `<div class="pc-form">
        <label class="wide">Navn<input data-f="name" value="${esc(o.name)}" maxlength="120" placeholder="F.eks. NAV Sarpsborg"></label>
        <label>Org.nr.<input data-f="orgnr" value="${esc(o.orgnr || '')}" maxlength="20" inputmode="numeric"></label>
        <label>Telefon<input data-f="phone" type="tel" value="${esc(o.phone || '')}" maxlength="30"></label>
        <label>E-post<input data-f="email" type="email" value="${esc(o.email || '')}" maxlength="160"></label>
        <label>Nettside<input data-f="web" type="url" value="${esc(o.web || '')}" maxlength="200" placeholder="https://"></label>
        <label class="wide">Adresse<input data-f="address" value="${esc(o.address || '')}" maxlength="200"></label>
        <div class="wide pc-deps"><span class="pc-lab">Avdeling</span><div class="pc-chips">${(ctx.deps || []).map((d) => `<label class="pc-chip"><input type="checkbox" data-dep="${d.id}" ${(o.depts || []).includes(d.id) ? 'checked' : ''}><span>${esc(d.name)}</span></label>`).join('')}</div></div>
      </div>` : ''}
      ${tab === 'folk' ? `<div class="og-people">
        ${p.linked.map((c) => `<div class="og-p"><b>${esc(c.name)}</b><small class="muted">${esc((c.org || '').split(/\s[–-]\s/)[1] || '')}</small><span class="og-pl">${c.phone ? `<a href="tel:${esc(c.phone.replace(/\s+/g, ''))}">${esc(c.phone)}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}</span><button class="icon dd-del" data-unlink="${c.id}" title="Ta bort fra bedriften">×</button></div>`).join('') || '<p class="muted">Ingen kontaktpersoner ennå.</p>'}
        ${p.guess.length ? `<div class="og-guess"><b>Samme firmanavn:</b> ${p.guess.map((c) => `<button type="button" class="btn sm" data-link="${c.id}">+ ${esc(c.name)}</button>`).join(' ')}</div>` : ''}
        <div class="og-addp"><input id="op-n" placeholder="Navn" maxlength="120"><input id="op-r" placeholder="Rolle, f.eks. veileder" maxlength="80"><input id="op-p" type="tel" placeholder="Telefon" maxlength="30"><input id="op-e" type="email" placeholder="E-post" maxlength="160"><button class="btn sm primary" id="op-add">Legg til</button></div>
        <p class="muted dd-note">Kontaktpersoner i bedrifter kan lagres uten samtykke så lenge de bare brukes til samarbeidet.</p></div>` : ''}
      ${tab === 'dialog' || tab === 'avtaler' ? '<div class="og-dyn"></div>' : ''}
      ${tab === 'notater' ? `<textarea class="gr-big" data-f="note" rows="10" maxlength="6000" placeholder="Hva samarbeider vi om? Avtaler, priser, hvem som kjenner dem. Ikke skriv helseopplysninger eller hvem som er medlem.">${esc(o.note || '')}</textarea>` : ''}
      <div class="cal-acts pc-acts">${ctx.me.role !== 'medlem' ? '<button class="btn danger-txt" id="og-del">Slett bedriften</button>' : ''}<span class="spacer"></span><button class="btn primary or" data-close>Ferdig</button></div>`;
    $$('[data-close]', box).forEach((b) => b.onclick = () => { save(); close(); });
    $$('[data-tab]', box).forEach((b) => b.onclick = () => { save(); tab = b.dataset.tab; draw(); });
    $$('[data-f]', box).forEach((i) => i.oninput = () => { o[i.dataset.f] = i.value; if (i.dataset.f === 'name') $('h2', box).textContent = i.value || 'Ny bedrift'; touch(); });
    $$('[data-dep]', box).forEach((i) => i.onchange = () => { o.depts = $$('[data-dep]', box).filter((x) => x.checked).map((x) => x.dataset.dep); touch(); });
    $$('[data-link]', box).forEach((b) => b.onclick = () => { const c = S.getContact(b.dataset.link); S.saveContact({ ...c, orgId: o.id }); draw(); });
    $$('[data-unlink]', box).forEach((b) => b.onclick = () => { const c = { ...S.getContact(b.dataset.unlink) }; delete c.orgId; S.saveContact(c); draw(); });
    const add = $('#op-add', box); if (add) add.onclick = () => {
      const name = $('#op-n', box).value.trim(); if (!name) return $('#op-n', box).focus();
      const role = $('#op-r', box).value.trim(), email = $('#op-e', box).value.trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('E-postadressen ser ikke riktig ut');
      S.saveContact({ id: uid(), type: 'bedrift', name, org: (o.name || '') + (role ? ` – ${role}` : ''), orgId: o.id, phone: $('#op-p', box).value.trim(), email, comment: '', depts: o.depts || [], created: S.now(), by: ctx.me.email });
      draw(); $('#op-n', box).focus();
    };
    const del = $('#og-del', box); if (del) del.onclick = () => {
      const n = peopleOf(o).linked.length;
      if (!confirm(`Slette ${o.name || 'bedriften'}?${n ? ` De ${n} kontaktpersonene blir liggende i Kontakter.` : ''}`)) return;
      peopleOf(o).linked.forEach((c) => { const x = { ...c }; delete x.orgId; S.saveContact(x); });
      S.deleteItem('org', o.id); isNew = false; bg.remove(); document.removeEventListener('keydown', onKey); toast('Bedriften er slettet'); after && after();
    };
    X.bind(box, o, tab, (t) => { tab = t || 'oversikt'; draw(); }, touch);
    if (isNew && tab === 'oversikt') $('[data-f="name"]', box).focus();
    // DIALOG (020): samtaler, regel for kontakt og avtaler
    const dyn = $('.og-dyn', box);
    if (dyn) import('./dialog.js').then((D) => { if (tab === 'dialog') D.renderDialog(dyn, { kind: 'org', item: o }, ctx, () => { save(); const t = $('[data-tab="dialog"]', box); if (t) t.innerHTML = `Dialog${dueMark()}`; }); else D.renderAvtaler(dyn, o, ctx); });
  };
  draw();
}
