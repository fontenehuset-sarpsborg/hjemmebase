// Møter (testversjon): oversikt, planlegging, holde møtet, avslutning med TLDR og referat.
// Husmøte er første møtetype. Skriving skjer i det felles dokument-systemet (blockdoc.js).
import * as S from './meetstore.js';
import * as P from './meetprint.js';
import * as tasks from './tasks.js';
import { MEETING_TYPES, SETTINGS } from './meetconfig.js';
import { createDoc, newElement, elementHtml } from './blockdoc.js';
import { createEditor, mountSharedToolbar, textToHtml, htmlToPlain } from './richtext.js';
import { pillInput } from './pills.js';
import { $, $$, esc, uid, toast, MND } from './ui.js';

let ctx = null;          // { me, house, root, go, logo, houseName }
let m = null;            // møtet som vises
let saveT = null, tick = null, prevT = null;

const UKEDAG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const T = (mm) => MEETING_TYPES[mm.type];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const SVG = {
  back: '<svg class="ico" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  print: '<svg class="ico" viewBox="0 0 24 24"><path d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v7H7z"/></svg>',
  dl: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
  play: '<svg class="ico" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>',
  edit: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  mail: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
  trash: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  up: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  later: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  chev: '<svg class="ico chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
};

// ---------- inngang ----------
export async function show(c) {
  ctx = c;
  clearInterval(tick); clearTimeout(saveT);
  S.init(ctx.house.id);
  S.ensureUpcoming();
  await tasks.loadDeps(ctx.house.id);
  const parts = (location.hash || '').replace(/^#\/?/, '').split('/'); // moter / m / id / view
  if (parts[1] === 'meld') return renderSubmit();
  if (parts[1] === 'm' && parts[2]) {
    m = S.getMeeting(parts[2]);
    if (!m) { toast('Fant ikke møtet'); return ctx.go('#/moter'); }
    if (T(m).soon) return renderSoon();
    const view = parts[3] || (m.status === 'plan' ? 'plan' : m.status === 'live' ? 'live' : 'referat');
    if (view === 'plan') return renderPlan();
    if (view === 'live' || view === 'rediger') return renderLive(view === 'rediger');
    return renderReferat();
  }
  renderOverview();
}
const goto = (id, view) => ctx.go(`#/moter/m/${id}${view ? '/' + view : ''}`);

// ---------- lagring ----------
function setSaved(t) { $$('.mt-saved').forEach((el) => { el.textContent = t; }); }
function touch() {
  setSaved('Lagrer …');
  clearTimeout(saveT);
  saveT = setTimeout(() => { S.saveMeeting(m); setSaved('Lagret'); }, 500);
}
export function flush() { if (saveT && m) { clearTimeout(saveT); saveT = null; S.saveMeeting(m); } clearInterval(tick); }

// ---------- felles ----------
function names() { return [...new Set([...(m ? m.present || [] : []), ...tasks.nameSuggestions()])]; }
function ensureDocs(mm) {
  (mm.orient || []).forEach((o) => { if (!o.doc) o.doc = [newElement('tema', { title: o.topic || '' })]; });
  (mm.saker || []).forEach((s) => { if (!s.doc) s.doc = [newElement('diskusjon', { fixed: true }), newElement('resultat', { fixed: true })]; });
  (mm.kultur || []).forEach((k) => { if (!k.doc) k.doc = [newElement('diskusjon', { fixed: true, ph: 'Hva kom fram? Skriv / for flere elementer' })]; });
}
function pullTasks(mm) {
  const all = [...(mm.orient || []), ...(mm.saker || []), ...(mm.kultur || [])].flatMap((x) => x.doc || []);
  all.filter((e) => e.t === 'oppgave').forEach(S.pullTask);
}
function docOpts(label) {
  return {
    types: T(m).elements,
    names,
    onChange: touch,
    onTask: (el) => S.syncTaskFromElement(m, typeof label === 'function' ? label() : label, el),
    onTaskRemove: (el) => { if (el.taskId) S.deleteTask(el.taskId); },
  };
}
function meetCard(mm, compact) {
  const d = S.parseDay(mm.date);
  const TT = T(mm);
  const st = mm.status === 'live' ? '<span class="mchip live">Pågår</span>' : mm.status === 'done' ? '<span class="mchip done">Ferdig</span>' : TT.soon ? '<span class="mchip">Kommer</span>' : '<span class="mchip plan">Planlegges</span>';
  const counts = mm.status !== 'done' && !TT.soon ? `<span class="muted">${(mm.saker || []).filter((s) => !s.adhoc).length} saker</span>` : '';
  const btns = TT.soon ? '<span class="muted">Bygges etter husmøtet</span>'
    : mm.status === 'done' ? `<a class="btn" href="#/moter/m/${mm.id}">Referat</a>`
    : `<a class="btn" href="#/moter/m/${mm.id}/plan">Planlegg</a>
       <button type="button" class="btn" data-agenda="${mm.id}" title="Last ned saksliste som PDF">${SVG.dl} Saksliste</button>
       <button type="button" class="btn primary or" data-start="${mm.id}">${SVG.play} ${mm.status === 'live' ? 'Fortsett' : 'Hold møtet'}</button>`;
  return `<div class="mcard ${compact ? 'compact' : ''}"><span class="cal"><b>${d.getDate()}</b>${MND[d.getMonth()].slice(0, 3)}</span>
    <div class="mc-main"><div class="mc-t"><b>${esc(TT.name)}</b>${st}</div><span class="muted">${cap(UKEDAG[d.getDay()])} kl. ${esc(mm.time)} ${counts}</span></div>
    <div class="mc-btns">${btns}</div></div>`;
}
/** Knappene i møtekort (brukes også på dashbordet) */
export function bindMeetCards(scope, c) {
  if (c) { ctx = { ...(ctx || {}), ...c }; S.init(c.house.id); }
  $$('[data-start]', scope).forEach((b) => b.onclick = () => startMeeting(S.getMeeting(b.dataset.start)));
  $$('[data-agenda]', scope).forEach((b) => b.onclick = () => downloadAgenda(S.getMeeting(b.dataset.agenda), b));
}
export function upcomingCards(c) {
  S.init(c.house.id); S.ensureUpcoming();
  return S.upcoming().slice(0, 4).map((mm) => meetCard(mm, true)).join('');
}
function startMeeting(mm) {
  if (!mm.startedAt) mm.startedAt = S.now();
  mm.status = 'live';
  S.refreshPrev(mm); ensureDocs(mm);
  S.saveMeeting(mm);
  ctx.go(`#/moter/m/${mm.id}/live`);
}
async function downloadAgenda(mm, btn) {
  S.refreshPrev(mm);
  const html = P.agendaHtml(mm, ctx);
  const old = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Lager PDF …'; }
  try { await P.downloadHtmlPdf(html, P.pdfName(mm, 'saksliste')); }
  catch (e) { console.error(e); toast('PDF feilet – åpner utskrift i stedet'); P.printHtml(html, P.pdfName(mm, 'saksliste')); }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } }
}

// ---------- oversikt ----------
function renderOverview() {
  const up = S.upcoming();
  const inbox = S.listInbox();
  const done = S.listMeetings().filter((x) => x.status === 'done').reverse();
  ctx.root.innerHTML = `<div class="mt">
    <div class="eyebrow">Møter <span class="test-tag">test – lagres bare i denne nettleseren</span></div>
    <h1 class="mt-h1">Møter</h1>
    <section class="mt-sec"><div class="row"><h2>Kommende</h2></div>
      <div class="mlist">${up.map((x) => meetCard(x)).join('') || '<p class="muted">Ingen planlagte møter.</p>'}</div></section>
    <section class="mt-sec"><div class="row"><h2>Innsendte saker</h2><span class="spacer"></span><a class="btn" href="#/moter/meld">+ Meld inn sak</a></div>
      <p class="muted">${inbox.length ? `${inbox.length} sak${inbox.length > 1 ? 'er' : ''} venter. De dukker opp når du planlegger neste husmøte.` : 'Ingen saker venter.'} QR-kode til innsending kommer når møtene kobles til databasen.</p></section>
    <section class="mt-sec"><div class="row"><h2>Arkiv</h2><span class="spacer"></span><input type="search" id="arch-q" placeholder="Søk i referater …" class="mt-search"></div>
      <div id="arch">${archive(done, '')}</div></section>
  </div>`;
  bindMeetCards(ctx.root);
  $('#arch-q').oninput = (e) => { $('#arch').innerHTML = archive(done, e.target.value); };
}
function archive(list, q) {
  q = q.trim().toLowerCase();
  const hits = list.map((x) => {
    if (!q) return { x };
    const text = (S.meetingText(x) + '\n' + Object.values(x.tldr || {}).join('\n')).toLowerCase();
    const i = text.indexOf(q);
    if (i < 0) return null;
    const raw = (S.meetingText(x) + '\n' + Object.values(x.tldr || {}).join('\n'));
    return { x, snip: raw.slice(Math.max(0, i - 40), i + q.length + 60).replace(/\s+/g, ' ') };
  }).filter(Boolean);
  if (!list.length) return '<p class="muted">Ingen ferdige møter ennå.</p>';
  if (!hits.length) return '<p class="muted">Ingen treff.</p>';
  return hits.map(({ x, snip }) => {
    const n = (x.saker || []).length;
    return `<a class="arch-row" href="#/moter/m/${x.id}"><b>${esc(T(x).name)}</b><span>${esc(P.fmtLong(x.date))}</span><span class="muted">${n} saker · ${P.referatStats(x).words} ord</span>
      ${snip ? `<span class="snip">…${esc(snip)}…</span>` : ''}</a>`;
  }).join('');
}

// ---------- meld inn sak ----------
function renderSubmit() {
  ctx.root.innerHTML = `<div class="mt narrow-mt">
    <a class="back" href="#/moter">‹ Møter</a>
    <div class="eyebrow">Husmøte</div><h1 class="mt-h1">Meld inn en sak</h1>
    <p class="sub">Saken tas med når neste husmøte planlegges.</p>
    <div class="mt-card">
      <label>Hva gjelder saken?<input type="text" id="sb-t" placeholder="Kort tittel"></label>
      <label>Fortell litt mer (valgfritt)<textarea id="sb-d" rows="5"></textarea></label>
      <label>Ditt navn (valgfritt)<input type="text" id="sb-f"></label>
      <button class="primary or wide" id="sb-go">Send inn</button>
    </div></div>`;
  $('#sb-go').onclick = () => {
    const t = $('#sb-t').value.trim();
    if (!t) { toast('Skriv en tittel'); return; }
    S.addInbox({ title: t, desc: $('#sb-d').value.trim(), from: $('#sb-f').value.trim() });
    ctx.root.querySelector('.mt-card').innerHTML = '<h2>Takk! 🙌</h2><p>Saken er sendt inn.</p><a class="btn" href="#/moter/meld" id="sb-again">Meld inn en til</a>';
    $('#sb-again').onclick = (e) => { e.preventDefault(); renderSubmit(); };
  };
}
function renderSoon() {
  ctx.root.innerHTML = `<div class="mt"><a class="back" href="#/moter">‹ Møter</a><h1 class="mt-h1">${esc(T(m).name)}</h1>
    <div class="mt-card"><p>${esc(T(m).name)} ${esc(P.fmtLong(m.date))} kl. ${esc(m.time)} er satt opp automatisk.</p><p class="muted">Selve møteverktøyet for denne møtetypen bygges etter husmøtet, på det samme grunnlaget.</p></div></div>`;
}

// ---------- planlegging ----------
function renderPlan() {
  S.refreshPrev(m);
  const inbox = S.listInbox();
  const fresh = inbox.filter((x) => x.snoozedFor !== m.id);
  const snoozed = inbox.filter((x) => x.snoozedFor === m.id);
  const saker = (m.saker || []).filter((s) => !s.adhoc);
  ctx.root.innerHTML = `<div class="mt mt-plan">
    <a class="back" href="#/moter">‹ Møter</a>
    <section class="mt-card mt-top">
      <div class="row"><div><div class="eyebrow">Planlegging</div><h1 class="mt-h1">${esc(T(m).name)}</h1><div class="muted">${esc(cap(P.fmtLong(m.date)))}</div></div>
        <span class="spacer"></span>${m.status === 'live' ? '<span class="mchip live">Pågår</span>' : '<span class="mchip plan">Planlegges</span>'}<span class="mt-saved muted">Lagres automatisk</span></div>
      <div class="mt-fields">
        <label>Dato<input type="date" id="p-date" value="${esc(m.date)}"></label>
        <label>Starttid<input type="time" id="p-time" value="${esc(m.time)}"></label>
        <label>Varighet (min)<input type="number" id="p-dur" min="5" step="5" value="${esc(m.duration)}"></label>
        <label>Forberedt av<input type="text" id="p-by" value="${esc(m.preparedBy || ctx.me.display_name || '')}" placeholder="Navn"></label>
      </div>
    </section>
    <div class="mt-tools"><div id="p-bar"></div><span class="muted">Verktøylinjen virker i feltet du står i</span></div>

    <section class="mt-card">
      <div class="sec-h"><span class="sec-n">1</span><div><h2>Forrige ukes saker</h2><p class="muted">${m.prev.src ? `Hentet fra referatet ${esc(P.fmtLong(m.prev.srcDate, false))}. Se at de ser greie ut.` : 'Ingen tidligere husmøte i Kontor ennå – legg til for hånd ved behov.'}${m.prev.auto ? '' : ' <span class="mchip">Endret for hånd</span>'}</p></div>
        <span class="spacer"></span><span class="mchip">${m.prev.items.length} saker</span></div>
      <div class="prev-list">${m.prev.items.map((p, i) => `<div class="prev-row" data-i="${i}">
          <input type="text" class="pv-t" value="${esc(p.title)}" placeholder="Sak">
          <input type="text" class="pv-l" value="${esc(p.tldr)}" maxlength="${SETTINGS.tldrMax}" placeholder="TLDR – hva ble bestemt / hva skjedde?">
          <button type="button" class="icon" data-rmprev="${i}" title="Fjern">${SVG.trash}</button></div>`).join('')}</div>
      <button type="button" class="add-row" id="add-prev">+ Legg til sak</button>
    </section>

    <section class="mt-card">
      <div class="sec-h"><span class="sec-n">2</span><div><h2>Orientering</h2><p class="muted">Hvem skal orientere, og om hva?</p></div></div>
      <div class="or-list">${(m.orient || []).map((o, i) => `<div class="or-row" data-i="${i}">
        <input type="text" class="or-who" value="${esc(o.who || '')}" placeholder="Hvem (f.eks. AK, Kjøkkenet)">
        <input type="text" class="or-topic" value="${esc(o.topic || '')}" placeholder="Tema (valgfritt)">
        <button type="button" class="icon" data-rmor="${i}" title="Fjern">${SVG.trash}</button></div>`).join('')}</div>
      <button type="button" class="add-row" id="add-or">+ Legg til orientør</button>
    </section>

    <section class="mt-card">
      <div class="sec-h"><span class="sec-n">3</span><div><h2>Saker</h2><p class="muted">Formuler sakene på forhånd, så slipper møtet å synse.</p></div><span class="spacer"></span><span class="mchip">${saker.length} saker</span></div>
      ${fresh.length ? `<div class="inbox"><div class="inbox-h">Innsendte saker <span class="mchip or">${fresh.length} nye</span><span class="spacer"></span><a href="#/moter/meld" class="muted">+ Meld inn</a></div>
        ${fresh.map((x) => `<div class="in-row" data-id="${x.id}"><div class="in-main"><b>${esc(x.title)}</b>${x.desc ? `<span>${esc(x.desc)}</span>` : ''}<small class="muted">${x.from ? esc(x.from) + ' · ' : ''}${new Date(x.created).toLocaleDateString('nb-NO')}${x.snoozedFor ? ' · utsatt fra et tidligere møte' : ''}</small></div>
          <div class="in-btns"><button type="button" class="btn primary or" data-inadd>+ Legg til</button><button type="button" class="btn" data-insnooze title="Ta med til møtet etter dette">${SVG.later} Utsett</button><button type="button" class="icon" data-indel title="Slett">${SVG.trash}</button></div></div>`).join('')}</div>` : ''}
      ${snoozed.length ? `<details class="snoozed"><summary>${snoozed.length} utsatt til neste møte</summary>${snoozed.map((x) => `<div class="in-row small" data-id="${x.id}"><div class="in-main"><b>${esc(x.title)}</b></div><button type="button" class="btn" data-inundo>Angre</button></div>`).join('')}</details>` : ''}
      <div class="sak-list">${saker.map((s, i) => `<div class="sak-plan" data-id="${s.id}">
          <div class="sak-ph"><span class="sak-n">Sak ${i + 1}</span><input type="text" class="sak-t" value="${esc(s.title)}" placeholder="Tittel på saken">
            <button type="button" class="icon" data-mv="-1" title="Flytt opp" ${i ? '' : 'disabled'}>${SVG.up}</button><button type="button" class="icon" data-mv="1" title="Flytt ned" ${i < saker.length - 1 ? '' : 'disabled'}>${SVG.down}</button>
            <button type="button" class="icon" data-later title="Utsett til neste møte">${SVG.later}</button><button type="button" class="icon" data-rm title="Slett">${SVG.trash}</button></div>
          ${s.from ? `<div class="muted sak-from">Meldt inn av ${esc(s.from)}</div>` : ''}
          <div class="sak-desc"></div></div>`).join('')}</div>
      <button type="button" class="add-row" id="add-sak">+ Ny sak</button>
    </section>

    <section class="mt-card">
      <div class="sec-h"><span class="sec-n">4</span><div><h2>Kulturbygging</h2><p class="muted">Velg spørsmål eller tema som passer stemningen på huset denne uka.</p></div></div>
      <div class="kul-list">${(m.kultur || []).filter((k) => !k.adhoc).map((k) => `<div class="sak-plan" data-kid="${k.id}">
          <div class="sak-ph"><span class="sak-n kul">Punkt</span><input type="text" class="kul-t" value="${esc(k.title)}" placeholder="Spørsmål eller tema"><button type="button" class="icon" data-krm title="Slett">${SVG.trash}</button></div>
          <div class="kul-desc"></div></div>`).join('')}</div>
      <button type="button" class="add-row" id="add-kul">+ Legg til punkt</button>
    </section>

    <div class="mt-bottom">
      <button type="button" class="btn" id="p-print">${SVG.print} Skriv ut dagsorden</button>
      <button type="button" class="btn" id="p-pdf">${SVG.dl} Last ned PDF</button>
      <span class="spacer"></span>
      <button type="button" class="btn primary or big" id="p-start">${SVG.play} ${m.status === 'live' ? 'Fortsett møtet' : 'Hold møtet nå'}</button>
    </div>
  </div>`;
  mountSharedToolbar($('#p-bar'));
  const re = () => { S.saveMeeting(m); const y = window.scrollY; renderPlan(); window.scrollTo(0, y); };
  $('#p-date').onchange = (e) => { if (e.target.value) { m.date = e.target.value; m.prev = m.prev && m.prev.auto ? null : m.prev; re(); } };
  $('#p-time').onchange = (e) => { m.time = e.target.value || m.time; touch(); };
  $('#p-dur').oninput = (e) => { m.duration = +e.target.value || 60; touch(); };
  $('#p-by').oninput = (e) => { m.preparedBy = e.target.value; touch(); };
  if (!m.preparedBy && ctx.me.display_name) { m.preparedBy = ctx.me.display_name; touch(); }
  // forrige ukes saker
  const prevEdited = () => { m.prev.auto = false; touch(); };
  $$('.prev-row').forEach((r) => {
    const p = m.prev.items[+r.dataset.i];
    $('.pv-t', r).oninput = (e) => { p.title = e.target.value; prevEdited(); };
    $('.pv-l', r).oninput = (e) => { p.tldr = e.target.value; prevEdited(); };
  });
  $$('[data-rmprev]').forEach((b) => b.onclick = () => { m.prev.items.splice(+b.dataset.rmprev, 1); m.prev.auto = false; re(); });
  $('#add-prev').onclick = () => { m.prev.items.push({ id: uid(), title: '', tldr: '' }); m.prev.auto = false; re(); $$('.pv-t').pop().focus(); };
  // orientering
  $$('.or-row').forEach((r) => {
    const o = m.orient[+r.dataset.i];
    $('.or-who', r).oninput = (e) => { o.who = e.target.value; touch(); };
    $('.or-topic', r).oninput = (e) => { o.topic = e.target.value; if (o.doc && o.doc[0] && o.doc[0].t === 'tema' && !o.doc[0].html) o.doc[0].title = o.topic; touch(); };
  });
  $$('[data-rmor]').forEach((b) => b.onclick = () => { m.orient.splice(+b.dataset.rmor, 1); re(); });
  $('#add-or').onclick = () => { m.orient.push({ id: uid(), who: '', topic: '' }); re(); $$('.or-who').pop().focus(); };
  // innsendte
  $$('.in-row').forEach((r) => {
    const it = S.listInbox().find((x) => x.id === r.dataset.id);
    const a = $('[data-inadd]', r), z = $('[data-insnooze]', r), d = $('[data-indel]', r), u = $('[data-inundo]', r);
    if (a) a.onclick = () => { m.saker.push({ id: uid(), title: it.title, desc: it.desc ? textToHtml(it.desc, 'tekst') : '', from: it.from, inboxId: it.id }); S.deleteInbox(it.id); re(); toast('Lagt til som sak'); };
    if (z) z.onclick = () => { S.updateInbox(it.id, { snoozedFor: m.id }); re(); toast('Utsatt til møtet etter dette'); };
    if (d) d.onclick = () => { if (confirm(`Slette «${it.title}»?`)) { S.deleteInbox(it.id); re(); } };
    if (u) u.onclick = () => { S.updateInbox(it.id, { snoozedFor: null }); re(); };
  });
  // saker
  $$('.sak-plan[data-id]').forEach((r) => {
    const s = m.saker.find((x) => x.id === r.dataset.id);
    $('.sak-t', r).oninput = (e) => { s.title = e.target.value; touch(); };
    createEditor($('.sak-desc', r), s.desc || '', 'Beskrivelse – hva skal møtet ta stilling til?', (h) => { s.desc = h; touch(); }, { bar: false });
    $$('[data-mv]', r).forEach((b) => b.onclick = () => {
      const list = m.saker.filter((x) => !x.adhoc); const i = list.indexOf(s), j = i + +b.dataset.mv;
      if (j < 0 || j >= list.length) return;
      const a1 = m.saker.indexOf(list[i]), a2 = m.saker.indexOf(list[j]);
      [m.saker[a1], m.saker[a2]] = [m.saker[a2], m.saker[a1]]; re();
    });
    $('[data-later]', r).onclick = () => {
      if (!confirm(`Utsette «${s.title || 'saken'}» til neste møte?`)) return;
      const it = S.addInbox({ title: s.title || 'Sak', desc: htmlToPlain(s.desc || ''), from: s.from || '' });
      S.updateInbox(it.id, { snoozedFor: m.id });
      m.saker.splice(m.saker.indexOf(s), 1); re(); toast('Flyttet til neste møte');
    };
    $('[data-rm]', r).onclick = () => { if ((s.title || htmlToPlain(s.desc || '')).trim() && !confirm('Slette saken?')) return; m.saker.splice(m.saker.indexOf(s), 1); re(); };
  });
  $('#add-sak').onclick = () => { m.saker.push({ id: uid(), title: '', desc: '' }); re(); $$('.sak-t').pop().focus(); };
  // kulturbygging
  $$('.sak-plan[data-kid]').forEach((r) => {
    const k = m.kultur.find((x) => x.id === r.dataset.kid);
    $('.kul-t', r).oninput = (e) => { k.title = e.target.value; touch(); };
    createEditor($('.kul-desc', r), k.desc || '', 'Hvorfor dette, og hva vil vi snakke om? (valgfritt)', (h) => { k.desc = h; touch(); }, { bar: false });
    $('[data-krm]', r).onclick = () => { m.kultur.splice(m.kultur.indexOf(k), 1); re(); };
  });
  $('#add-kul').onclick = () => { m.kultur.push({ id: uid(), title: '', desc: '' }); re(); $$('.kul-t').pop().focus(); };
  // knapper
  $('#p-print').onclick = () => { S.saveMeeting(m); P.printHtml(P.agendaHtml(m, ctx), P.pdfName(m, 'dagsorden')); };
  $('#p-pdf').onclick = (e) => { S.saveMeeting(m); downloadAgenda(m, e.currentTarget); };
  $('#p-start').onclick = () => { S.saveMeeting(m); startMeeting(m); };
}

// ---------- holde møtet ----------
function renderLive(editMode) {
  S.refreshPrev(m); ensureDocs(m); pullTasks(m);
  const planned = m.saker.filter((s) => !s.adhoc);
  const adhoc = m.saker.filter((s) => s.adhoc);
  const sakHtml = (s, label) => `<div class="live-item sak-live ${s.adhoc ? 'adhoc' : ''}" data-id="${s.id}">
      <div class="li-head"><span class="sak-n ${s.adhoc ? 'adhoc' : ''}" title="${s.adhoc ? 'Tatt opp i møtet, ikke planlagt' : ''}">${label}</span>
        <input type="text" class="li-title" value="${esc(s.title)}" placeholder="Tittel på saken">
        ${s.adhoc ? `<button type="button" class="icon" data-rmsak title="Slett saken">${SVG.trash}</button>` : ''}</div>
      <div class="li-desc"></div>
      <div class="li-doc"></div></div>`;
  ctx.root.innerHTML = `<div class="mt mt-live">
    <header class="mt-sticky">
      <div class="ms-row1">
        <a class="icon ms-back" href="#/moter" title="Til møteoversikten">${SVG.back}</a>
        <div class="ms-title"><b>${esc(T(m).name)}</b><span>${esc(cap(P.fmtLong(m.date, false)))}${editMode ? ' · redigerer referatet' : ''}</span></div>
        <span class="spacer"></span><span class="mt-saved muted">Lagret</span>
        <span class="ms-timer" id="ms-timer" title="Tid brukt">${clock()}</span>
      </div>
      <div class="ms-row2">
        <span class="ms-info"><span>Dato</span><b>${P.fmtShortDate(m.date)}</b></span>
        <span class="ms-info"><span>Møtestart</span><b>${m.startedAt ? new Date(m.startedAt).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }) : '–'}</b></span>
        <span class="ms-info"><span>Tid brukt</span><b id="ms-used">${P.fmtDur(P.usedMinutes(m))}</b></span>
        <span class="ms-info"><span>Tilstede</span><b id="ms-count">${(m.present || []).length}</b></span>
        <span class="ms-sep"></span>
        <label class="ms-role">Ordstyrer<input type="text" id="ms-chair" list="ms-names" value="${esc(m.chair || '')}" placeholder="Navn"></label>
        <label class="ms-role">Referent<input type="text" id="ms-min" list="ms-names" value="${esc(m.minutes || '')}" placeholder="Navn"></label>
        <datalist id="ms-names">${names().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      </div>
      <div class="ms-row3"><span class="ms-k">Tilstede</span><div id="ms-present"></div></div>
      <div class="ms-row4" id="ms-bar"></div>
    </header>

    <section class="live-sec">
      <h2><span class="sec-n">1</span> Forrige ukes saker</h2>
      ${m.prev.items.length ? `<div class="prev-read">${m.prev.items.map((p) => `<div><b>${esc(p.title)}</b><span>${esc(p.tldr || '')}</span></div>`).join('')}</div>` : '<p class="muted">Ingen saker fra forrige møte.</p>'}
    </section>

    <section class="live-sec">
      <h2><span class="sec-n">2</span> Orientering</h2>
      <div id="or-live">${(m.orient || []).map((o) => `<div class="live-item" data-oid="${o.id}">
        <div class="li-head"><input type="text" class="li-title" value="${esc(o.who || '')}" placeholder="Hvem orienterer?"><span class="li-sub">orienterer</span><button type="button" class="icon" data-rmor title="Fjern">${SVG.trash}</button></div>
        <div class="li-doc"></div></div>`).join('')}</div>
      <button type="button" class="add-big" id="l-add-or">+ Legg til orientør</button>
    </section>

    <section class="live-sec">
      <div class="row"><h2><span class="sec-n">3</span> Saker</h2><span class="spacer"></span><button type="button" class="btn" id="l-add-sak-top">+ Ny sak i møtet</button></div>
      ${planned.map((s, i) => sakHtml(s, `Sak ${i + 1}`)).join('')}
      ${adhoc.map((s) => sakHtml(s, '(+)')).join('')}
      <button type="button" class="add-big" id="l-add-sak">+ Ny sak i møtet</button>
    </section>

    <section class="live-sec">
      <h2><span class="sec-n">4</span> Kulturbygging</h2>
      ${(m.kultur || []).map((k) => `<div class="live-item ${k.adhoc ? 'adhoc' : ''}" data-kid="${k.id}">
        <div class="li-head">${k.adhoc ? '<span class="sak-n adhoc">(+)</span>' : ''}<input type="text" class="li-title" value="${esc(k.title || '')}" placeholder="Spørsmål eller tema"><button type="button" class="icon" data-rmk title="Slett">${SVG.trash}</button></div>
        <div class="li-desc"></div><div class="li-doc"></div></div>`).join('')}
      <button type="button" class="add-big" id="l-add-kul">+ Legg til punkt</button>
    </section>

    <div class="mt-bottom"><span class="muted">Alt du skriver lagres automatisk. Hold musen mellom linjene for <b>+</b>, eller skriv <b>/</b>.</span><span class="spacer"></span>
      ${editMode ? `<button type="button" class="btn primary or big" id="l-done">Ferdig – til referatet</button>` : `<button type="button" class="btn" id="l-plan">Planlegging</button><button type="button" class="btn primary or big" id="l-finish">Fullfør møtet</button>`}</div>
  </div>`;
  mountSharedToolbar($('#ms-bar'));
  const re = () => { S.saveMeeting(m); const y = window.scrollY; renderLive(editMode); window.scrollTo(0, y); };
  // header
  pillInput($('#ms-present'), m.present || [], (n) => { m.present = n; $('#ms-count').textContent = n.length; touch(); }, { placeholder: 'Skriv navn, trykk Tab', more: 'Navn …', suggest: () => tasks.nameSuggestions() });
  $('#ms-chair').oninput = (e) => { m.chair = e.target.value; touch(); };
  $('#ms-min').oninput = (e) => { m.minutes = e.target.value; touch(); };
  if (!editMode) tick = setInterval(() => {
    const t = $('#ms-timer'); if (!t) { clearInterval(tick); return; }
    t.textContent = clock(); $('#ms-used').textContent = P.fmtDur(P.usedMinutes(m));
  }, 1000);
  // orientering
  $$('[data-oid]').forEach((box) => {
    const o = m.orient.find((x) => x.id === box.dataset.oid);
    $('.li-title', box).oninput = (e) => { o.who = e.target.value; touch(); };
    createDoc($('.li-doc', box), o.doc, docOpts(() => `Orientering: ${o.who || ''}`));
    $('[data-rmor]', box).onclick = () => { if (!confirm('Fjerne orienteringen?')) return; m.orient.splice(m.orient.indexOf(o), 1); re(); };
  });
  $('#l-add-or').onclick = () => { m.orient.push({ id: uid(), who: '', topic: '', doc: [newElement('tema')] }); re(); $$('[data-oid] .li-title').pop().focus(); };
  // saker
  $$('.sak-live').forEach((box) => {
    const s = m.saker.find((x) => x.id === box.dataset.id);
    $('.li-title', box).oninput = (e) => { s.title = e.target.value; touch(); };
    createEditor($('.li-desc', box), s.desc || '', s.adhoc ? 'Kort beskrivelse (valgfritt)' : 'Beskrivelse', (h) => { s.desc = h; touch(); }, { bar: false });
    createDoc($('.li-doc', box), s.doc, docOpts(() => s.title));
    const rm = $('[data-rmsak]', box);
    if (rm) rm.onclick = () => { if (!confirm('Slette saken?')) return; m.saker.splice(m.saker.indexOf(s), 1); re(); };
  });
  const addSak = () => {
    const s = { id: uid(), title: '', desc: '', adhoc: true, doc: [newElement('diskusjon', { fixed: true }), newElement('resultat', { fixed: true })] };
    m.saker.push(s); re();
    const el = $(`.sak-live[data-id="${s.id}"] .li-title`); el.focus(); el.scrollIntoView({ block: 'center' });
  };
  $('#l-add-sak').onclick = addSak; $('#l-add-sak-top').onclick = addSak;
  // kulturbygging
  $$('[data-kid]').forEach((box) => {
    const k = m.kultur.find((x) => x.id === box.dataset.kid);
    $('.li-title', box).oninput = (e) => { k.title = e.target.value; touch(); };
    createEditor($('.li-desc', box), k.desc || '', 'Beskrivelse', (h) => { k.desc = h; touch(); }, { bar: false });
    createDoc($('.li-doc', box), k.doc, docOpts(() => `Kulturbygging: ${k.title || ''}`));
    $('[data-rmk]', box).onclick = () => { if (!confirm('Slette punktet?')) return; m.kultur.splice(m.kultur.indexOf(k), 1); re(); };
  });
  $('#l-add-kul').onclick = () => {
    const k = { id: uid(), title: '', desc: '', adhoc: true, doc: [newElement('diskusjon', { fixed: true, ph: 'Hva kom fram? Skriv / for flere elementer' })] };
    m.kultur.push(k); re();
    const el = $(`[data-kid="${k.id}"] .li-title`); el.focus(); el.scrollIntoView({ block: 'center' });
  };
  // avslutt
  const fin = $('#l-finish');
  if (fin) fin.onclick = () => {
    if (!confirm('Fullføre møtet? Du kan fortsatt redigere alt etterpå.')) return;
    m.status = 'done'; m.endedAt = S.now(); S.saveMeeting(m); clearInterval(tick);
    S.ensureUpcoming();
    goto(m.id, 'referat');
  };
  const pl = $('#l-plan'); if (pl) pl.onclick = () => { S.saveMeeting(m); goto(m.id, 'plan'); };
  const dn = $('#l-done'); if (dn) dn.onclick = () => { S.saveMeeting(m); goto(m.id, 'referat'); };
}
function clock() {
  const s = m.startedAt ? Math.max(0, Math.floor(((m.endedAt ? new Date(m.endedAt) : new Date()) - new Date(m.startedAt)) / 1000)) : 0;
  const h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60), se = s % 60;
  return (h ? h + ':' : '') + String(mi).padStart(2, '0') + ':' + String(se).padStart(2, '0');
}

// ---------- avslutning og referat ----------
function renderReferat() {
  pullTasks(m);
  const saker = S.sakerInOrder(m);
  const planned = saker.filter((s) => !s.adhoc);
  const next = S.nextOf(m.type);
  ctx.root.innerHTML = `<div class="mt mt-ref">
    <a class="back" href="#/moter">‹ Møter</a>
    <div class="ref-head">
      <div><div class="eyebrow">Referat</div><h1 class="mt-h1">${esc(T(m).name)}</h1><div class="muted">${esc(cap(P.fmtLong(m.date)))}</div></div>
      <div class="ref-actions">
        <button type="button" class="btn" id="r-edit">${SVG.edit} Rediger møtet</button>
        <button type="button" class="btn primary or" id="r-pdf">${SVG.dl} Last ned PDF</button>
        <button type="button" class="btn" id="r-print">${SVG.print} Skriv ut referat</button>
        ${next ? `<button type="button" class="btn" id="r-next">${SVG.print} Ny saksliste</button>` : ''}
        <button type="button" class="btn" id="r-ak">${SVG.mail} Send til AK</button>
      </div>
    </div>

    <section class="mt-card">
      <div class="sec-h"><div><h2>Kort oppsummert</h2><p class="muted">Én linje per sak mens møtet er friskt i minne. Den blir «Forrige ukes saker» på neste ${esc(T(m).name.toLowerCase())}, og står på side 2 i referatet.</p></div><span class="spacer"></span><span class="mt-saved muted"></span></div>
      <div class="tl-list">${saker.length ? saker.map((s) => `<div class="tl-row" data-id="${s.id}">
          <button type="button" class="tl-toggle" title="Vis hva som ble skrevet">${SVG.chev}<span class="sak-n ${s.adhoc ? 'adhoc' : ''}">${s.adhoc ? '(+)' : 'Sak ' + (planned.indexOf(s) + 1)}</span><b>${esc(s.title || 'Sak')}</b></button>
          <div class="tl-in"><input type="text" maxlength="${SETTINGS.tldrMax}" value="${esc((m.tldr || {})[s.id] || '')}" placeholder="TLDR – hva ble bestemt?"><span class="tl-c">${((m.tldr || {})[s.id] || '').length}/${SETTINGS.tldrMax}</span></div>
          <div class="tl-body"></div></div>`).join('') : '<p class="muted">Ingen saker i dette møtet.</p>'}</div>
    </section>

    <section>
      <div class="row prev-h"><h2>Forhåndsvisning</h2><span class="muted" id="r-pages"></span><span class="spacer"></span><span class="muted">Hold musen over et avsnitt for å starte ny side der.</span></div>
      <div class="ref-preview" id="r-prev"></div>
    </section>
  </div>`;
  const preview = async () => {
    const n = await P.renderReferat($('#r-prev'), m, ctx, { editable: true, onBreak: (key) => {
      const b = new Set(m.breaks || []); if (b.has(key)) b.delete(key); else b.add(key);
      m.breaks = [...b]; S.saveMeeting(m); preview();
    } });
    $('#r-pages').textContent = `${n} sider`;
  };
  preview();
  $$('.tl-row').forEach((r) => {
    const s = m.saker.find((x) => x.id === r.dataset.id);
    const inp = $('.tl-in input', r);
    inp.oninput = () => {
      m.tldr = m.tldr || {}; m.tldr[s.id] = inp.value; $('.tl-c', r).textContent = `${inp.value.length}/${SETTINGS.tldrMax}`;
      touch(); clearTimeout(prevT); prevT = setTimeout(preview, 500);
    };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { const nx = r.nextElementSibling; if (nx) $('.tl-in input', nx).focus(); } };
    $('.tl-toggle', r).onclick = () => {
      r.classList.toggle('open');
      const body = $('.tl-body', r);
      if (r.classList.contains('open')) {
        const items = [s.desc && htmlToPlain(s.desc).trim() ? `<div class="mp-desc">${s.desc}</div>` : '', ...(s.doc || []).map((e) => elementHtml(e))].join('');
        body.innerHTML = `<div class="tl-read">${items || '<p class="muted">Ingenting skrevet.</p>'}</div>`;
      } else body.innerHTML = '';
    };
  });
  $('#r-edit').onclick = () => goto(m.id, 'rediger');
  $('#r-print').onclick = () => P.printHtml($('#r-prev').innerHTML, P.pdfName(m, 'referat'));
  $('#r-pdf').onclick = async (e) => {
    const b = e.currentTarget, old = b.innerHTML; b.disabled = true; b.textContent = 'Lager PDF …';
    try { await P.downloadPdf($$('#r-prev .mp-page'), P.pdfName(m, 'referat')); }
    catch (err) { console.error(err); toast('PDF feilet – åpner utskrift i stedet'); P.printHtml($('#r-prev').innerHTML, P.pdfName(m, 'referat')); }
    finally { b.disabled = false; b.innerHTML = old; }
  };
  const nx = $('#r-next');
  if (nx) nx.onclick = () => { S.refreshPrev(next); S.saveMeeting(next); P.printHtml(P.agendaHtml(next, ctx), P.pdfName(next, 'dagsorden')); };
  $('#r-ak').onclick = async () => {
    // e-post kan ikke legge ved filer automatisk ennå: last ned PDF-en først, så åpnes e-posten med oppsummeringen
    try { await P.downloadPdf($$('#r-prev .mp-page'), P.pdfName(m, 'referat')); } catch (err) { console.error(err); }
    const subject = `Referat ${T(m).name.toLowerCase()} ${P.fmtShortDate(m.date)}`;
    location.href = `mailto:${SETTINGS.akEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(P.referatText(m, ctx))}`;
    toast('Legg ved PDF-en som ble lastet ned');
  };
}
