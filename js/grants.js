// Søknader (Søkologene): søknadsprosesser med status, frist, beløp, kontaktpersoner, interne notater og kontaktlogg.
// Data i møtelageret (meet_items: grant).
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid, MND } from './ui.js';

export const STATUS = {
  ide: { l: 'Idé', c: '#9a948c' }, arbeid: { l: 'Under arbeid', c: '#c98a12' }, sendt: { l: 'Sendt', c: '#2c4f9e' },
  innvilget: { l: 'Innvilget', c: '#2f7d4f' }, delvis: { l: 'Delvis innvilget', c: '#5E9C3A' }, avslatt: { l: 'Avslått', c: '#b3261e' }, rapport: { l: 'Rapport levert', c: '#6b655d' },
};
const OPEN = ['ide', 'arbeid', 'sendt'];
const LOGTYPES = ['Telefon', 'E-post', 'Møte', 'Brev', 'Annet'];
const kr = (n) => (n || n === 0 ? `${Number(n).toLocaleString('nb-NO')} kr` : '–');
const dmy = (s) => { if (!s) return ''; const d = S.parseDay(s); return `${d.getDate()}. ${MND[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`; };
const left = (s) => { if (!s) return ''; const n = Math.round((S.parseDay(s) - S.parseDay(S.ymd(new Date()))) / 864e5); return n < 0 ? `${-n} d over` : n === 0 ? 'i dag' : `${n} d igjen`; };
const badge = (st) => { const x = STATUS[st] || STATUS.ide; return `<span class="gr-st" style="--gc:${x.c}">${esc(x.l)}</span>`; };
const mine = (hc) => S.listItems('grant').filter((g) => !g.dept || g.dept === hc.dept.id);

function newGrant(hc) {
  const g = S.saveItem('grant', { id: uid(), title: '', funder: '', status: 'ide', amountApplied: null, amountGranted: null, deadline: '', decision: '', link: '', contacts: [], notes: '', log: [], dept: hc.dept.id, by: hc.me.display_name || hc.me.email });
  hc.go(`#/avd/${hc.dept.id}/soknad/${g.id}`);
}

export async function modGrants(hc, b, act) {
  const all = mine(hc), open = all.filter((g) => OPEN.includes(g.status)).sort((a, x) => (a.deadline || '9').localeCompare(x.deadline || '9'));
  const y = String(new Date().getFullYear());
  const granted = all.filter((g) => ['innvilget', 'delvis', 'rapport'].includes(g.status) && (g.decision || g.updated || '').startsWith(y)).reduce((s, g) => s + (+g.amountGranted || 0), 0);
  b.innerHTML = `<div class="gr-sum"><div><b>${open.length}</b><span>åpne</span></div><div><b>${all.filter((g) => g.status === 'sendt').length}</b><span>venter svar</span></div><div><b>${kr(granted)}</b><span>innvilget i ${y}</span></div></div>
    ${open.slice(0, 5).map((g) => `<a class="dd-row" href="#/avd/${hc.dept.id}/soknad/${g.id}"><b>${esc(g.title || 'Uten navn')}</b><small class="muted">${badge(g.status)} ${esc(g.funder || '')}${g.deadline ? ` · frist ${dmy(g.deadline)} (${left(g.deadline)})` : ''}</small></a>`).join('') || '<p class="muted">Ingen åpne søknader.</p>'}
    <a class="dd-more" href="#/avd/${hc.dept.id}/soknader">Alle søknader ›</a>`;
  act.innerHTML = '<button class="btn sm" id="gr-new">+ Ny</button>';
  $('#gr-new').onclick = () => newGrant(hc);
}

export async function renderList(hc) {
  let f = { st: 'apne', q: '' };
  const draw = () => {
    const q = f.q.toLowerCase();
    const list = mine(hc).filter((g) => (f.st === 'alle' || (f.st === 'apne' ? OPEN.includes(g.status) : g.status === f.st)) && (!q || [g.title, g.funder, g.notes].join(' ').toLowerCase().includes(q)))
      .sort((a, x) => (a.deadline || '9999').localeCompare(x.deadline || '9999'));
    const sum = (k) => list.reduce((s, g) => s + (+g[k] || 0), 0);
    hc.root.innerHTML = `<div class="mt dpt gr">
      <a class="back" href="${hc.back}">‹ ${esc(hc.dept.name)}</a>
      <div class="dp-head"><div><div class="eyebrow">${esc(hc.dept.name)}</div><h1 class="mt-h1">Søknader</h1></div><span class="spacer"></span><button class="btn primary or" id="gr-new">+ Ny søknad</button></div>
      <div class="gr-filter"><div class="seg">${[['apne', 'Åpne'], ...Object.entries(STATUS).map(([k, v]) => [k, v.l]), ['alle', 'Alle']].map(([k, l]) => `<button type="button" data-st="${k}" class="${f.st === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
        <input id="gr-q" placeholder="Søk" value="${esc(f.q)}"></div>
      <div class="mt-card gr-table">
        <div class="gr-tr gr-th"><span>Søknad</span><span>Status</span><span>Frist</span><span>Søkt</span><span>Innvilget</span></div>
        ${list.map((g) => `<a class="gr-tr" href="#/avd/${hc.dept.id}/soknad/${g.id}"><span><b>${esc(g.title || 'Uten navn')}</b><small class="muted">${esc(g.funder || '')}</small></span><span>${badge(g.status)}</span><span>${g.deadline ? `${dmy(g.deadline)}<small class="muted ${OPEN.includes(g.status) && g.deadline < S.ymd(new Date()) ? 'late' : ''}">${OPEN.includes(g.status) ? left(g.deadline) : ''}</small>` : '–'}</span><span>${kr(g.amountApplied)}</span><span>${kr(g.amountGranted)}</span></a>`).join('') || '<p class="muted" style="padding:12px">Ingen søknader her.</p>'}
        ${list.length ? `<div class="gr-tr gr-tot"><span>Sum (${list.length})</span><span></span><span></span><span>${kr(sum('amountApplied'))}</span><span>${kr(sum('amountGranted'))}</span></div>` : ''}
      </div>
    </div>`;
    $$('[data-st]').forEach((x) => x.onclick = () => { f.st = x.dataset.st; draw(); });
    const qi = $('#gr-q'); qi.oninput = () => { f.q = qi.value; const p = qi.selectionStart; draw(); const n = $('#gr-q'); n.focus(); n.setSelectionRange(p, p); };
    $('#gr-new').onclick = () => newGrant(hc);
  };
  draw();
}

export async function renderGrant(hc, id) {
  const g = S.getItem('grant', id);
  if (!g) { hc.root.innerHTML = `<div class="mt"><p class="muted">Fant ikke søknaden.</p><a href="${hc.back}">Tilbake</a></div>`; return; }
  g.log = g.log || []; g.contacts = g.contacts || [];
  let saveT = null;
  const touch = () => { clearTimeout(saveT); $('#gr-saved').textContent = 'Lagrer …'; saveT = setTimeout(() => { S.saveItem('grant', g); $('#gr-saved').textContent = 'Lagret'; }, 500); };
  const contacts = S.listContacts();
  const draw = () => {
    hc.root.innerHTML = `<div class="mt dpt gr gr-one">
      <div class="row"><a class="back" href="#/avd/${hc.dept.id}/soknader" style="margin:0">‹ Søknader</a><span class="spacer"></span><span class="muted" id="gr-saved">Lagres automatisk</span></div>
      <section class="mt-card nt-head">
        <input id="g-title" class="nt-title" value="${esc(g.title || '')}" placeholder="Hva søker vi om?" maxlength="160">
        <div class="gr-fields">
          <label>Giver / fond<input id="g-funder" value="${esc(g.funder || '')}" placeholder="F.eks. Stiftelsen Dam" maxlength="120"></label>
          <label>Status<select id="g-status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${g.status === k ? 'selected' : ''}>${esc(v.l)}</option>`).join('')}</select></label>
          <label>Søknadsfrist<input id="g-deadline" type="date" value="${esc(g.deadline || '')}"></label>
          <label>Svar / vedtak<input id="g-decision" type="date" value="${esc(g.decision || '')}"></label>
          <label>Beløp søkt (kr)<input id="g-applied" type="number" min="0" step="1000" value="${g.amountApplied ?? ''}"></label>
          <label>Beløp innvilget (kr)<input id="g-granted" type="number" min="0" step="1000" value="${g.amountGranted ?? ''}"></label>
          <label class="wide">Lenke (utlysning eller søknadsportal)<input id="g-link" type="url" value="${esc(g.link || '')}" placeholder="https://"></label>
        </div>
      </section>
      <div class="rk-two">
        <section class="mt-card"><h2>Interne notater</h2><textarea id="g-notes" rows="8" maxlength="6000" placeholder="Hva er viktig for giveren? Hva mangler? Hvem skriver hva?">${esc(g.notes || '')}</textarea>
          <h2 style="margin-top:16px">Kontaktpersoner</h2>
          <div class="gr-cons">${g.contacts.map((cid) => { const c = contacts.find((x) => x.id === cid); return c ? `<div class="dd-row"><b>${esc(c.name)}</b><small class="muted">${esc(c.org || '')}</small><span class="dd-links">${c.phone ? `<a href="tel:${esc(c.phone.replace(/\s/g, ''))}">${esc(c.phone)}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}</span><button class="icon dd-del" data-rmc="${cid}" aria-label="Fjern">×</button></div>` : ''; }).join('') || '<p class="muted">Ingen koblet.</p>'}</div>
          <select id="g-addc"><option value="">+ Koble kontakt fra Kontakter …</option>${contacts.filter((c) => !g.contacts.includes(c.id)).map((c) => `<option value="${c.id}">${esc(c.name)}${c.org ? ` – ${esc(c.org)}` : ''}</option>`).join('')}</select>
          <p class="muted dd-note">E-posthistorikk fra Outlook med disse kontaktene krever ekstra tilgang i Microsoft (lesing av e-post). Det står på planen – til da logges kontakten her.</p>
        </section>
        <section class="mt-card"><h2>Kontaktlogg</h2>
          <div class="gr-logadd"><select id="g-lt">${LOGTYPES.map((t) => `<option>${t}</option>`).join('')}</select><input id="g-ld" type="date" value="${S.ymd(new Date())}"><input id="g-lx" placeholder="Hva skjedde? F.eks. Ringte og avklarte budsjettet" maxlength="400"><button class="btn sm primary" id="g-ladd">Logg</button></div>
          <div class="gr-log">${[...g.log].sort((a, x) => (x.date || '').localeCompare(a.date || '')).map((l) => `<div class="gr-lrow"><span class="gr-lt">${esc(l.type)}</span><span class="muted">${dmy(l.date)}</span><span>${esc(l.text)}</span><small class="muted">${esc(l.by || '')}</small></div>`).join('') || '<p class="muted">Ingenting logget ennå.</p>'}</div>
        </section>
      </div>
      ${hc.isStaff ? '<p><button class="btn danger sm" id="g-del">Slett søknaden</button></p>' : ''}
    </div>`;
    const bind = (sel, k, numeric) => { const el = $(sel); el.oninput = el.onchange = () => { g[k] = numeric ? (el.value === '' ? null : +el.value) : el.value; touch(); }; };
    bind('#g-title', 'title'); bind('#g-funder', 'funder'); bind('#g-deadline', 'deadline'); bind('#g-decision', 'decision'); bind('#g-applied', 'amountApplied', true); bind('#g-granted', 'amountGranted', true); bind('#g-link', 'link'); bind('#g-notes', 'notes');
    $('#g-status').onchange = (e) => { g.status = e.target.value; if (['innvilget', 'delvis', 'avslatt'].includes(g.status) && !g.decision) g.decision = S.ymd(new Date()); clearTimeout(saveT); S.saveItem('grant', g); draw(); };
    $('#g-addc').onchange = (e) => { if (!e.target.value) return; g.contacts.push(e.target.value); clearTimeout(saveT); S.saveItem('grant', g); draw(); };
    $$('[data-rmc]').forEach((x) => x.onclick = () => { g.contacts = g.contacts.filter((c) => c !== x.dataset.rmc); S.saveItem('grant', g); draw(); });
    const add = () => { const text = $('#g-lx').value.trim(); if (!text) return $('#g-lx').focus(); g.log.push({ id: uid(), type: $('#g-lt').value, date: $('#g-ld').value || S.ymd(new Date()), text, by: hc.me.display_name || hc.me.email }); clearTimeout(saveT); S.saveItem('grant', g); draw(); };
    $('#g-ladd').onclick = add; $('#g-lx').onkeydown = (e) => { if (e.key === 'Enter') add(); };
    const del = $('#g-del'); if (del) del.onclick = () => { if (!confirm(`Slette «${g.title || 'søknaden'}»?`)) return; S.deleteItem('grant', g.id); toast('Slettet'); hc.go(`#/avd/${hc.dept.id}/soknader`); };
  };
  draw();
}
