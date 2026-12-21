// Lager for møter, innsendte saker og oppgaver.
// Lagres i databasen (tabellene meet_items og meet_settings), så alle i huset ser det samme på alle enheter.
// Er tabellene ikke på plass ennå, lagres alt i nettleseren som før («lokal modus»).
// Første gang databasen er tilgjengelig, lastes det som ligger i denne nettleseren opp automatisk.
import { MEETING_TYPES, DEPT_COLORS } from './meetconfig.js';
import { STANDARDS, GENERAL_QUESTIONS, sectionOf, EN_SHORT, SECTIONS_EN } from './standards.js';
import { uid, toast } from './ui.js';
import * as api from './api.js';
import { htmlToPlain } from './richtext.js';

let houseId = null;
let db = null;
let mode = 'db';                 // 'db' eller 'local'
const inflight = new Set();      // lagringer som ikke er ferdige
const KEY = () => `hb_meet_${houseId}`;
const KINDS = { meeting: 'meetings', task: 'tasks', inbox: 'inbox', trash: 'trash', note: 'notes', contact: 'contacts', project: 'projects', recipe: 'recipes', menu: 'menus', grant: 'grants', org: 'orgs', contact_p: 'contactsP', convo: 'convos', avtale: 'avtaler', beskjed: 'beskjeder', ide: 'ideer', arr: 'arrangementer', arr_p: 'arrDeltakere', handel: 'handel' };  // handel: HANDLELISTE (027)
const empty = () => ({ meetings: [], inbox: [], tasks: [], settings: {}, trash: [], notes: [], contacts: [], projects: [], recipes: [], menus: [], grants: [], orgs: [], contactsP: [], convos: [], avtaler: [], beskjeder: [], ideer: [], arrangementer: [], arrDeltakere: [], handel: [] });
const normSettings = (st) => ({ deptColors: {}, std: {}, general: null, specific: {}, ...(st || {}) });
function readLocal(h) { try { return JSON.parse(localStorage.getItem(`hb_meet_${h}`) || 'null'); } catch { return null; } }
export const storageMode = () => mode;

/** Hent alt for huset. Kalles ved hver sidevisning, så endringer fra andre enheter kommer med. */
export async function load(h) {
  await flushSaves();
  houseId = h;
  try {
    const [rows, st] = await Promise.all([api.msList(h), api.msSettings(h)]);
    const next = empty();
    rows.forEach((r) => { const k = KINDS[r.kind]; if (k) next[k].push(r.data); });
    next.settings = normSettings(st);
    db = next; mode = 'db';
    await uploadLocal(st == null);
  } catch (e) {
    // tabellene finnes ikke ennå (eller ingen nett): bruk nettleseren
    console.warn('Møter i lokal modus:', e.message || e);
    mode = 'local';
    db = { ...empty(), ...(readLocal(h) || {}) }; db.notes = db.notes || []; db.contacts = db.contacts || []; db.projects = db.projects || []; db.recipes = db.recipes || []; db.menus = db.menus || []; db.grants = db.grants || []; db.orgs = db.orgs || []; db.contactsP = []; db.convos = []; db.avtaler = db.avtaler || []; db.beskjeder = db.beskjeder || []; db.ideer = db.ideer || []; db.arrangementer = db.arrangementer || []; db.arrDeltakere = []; db.handel = db.handel || [];
    db.settings = normSettings(db.settings);
  }
  return db;
}
/** For steder som ikke kan vente: hent bare hvis vi ikke har noe for huset */
export function init(h) { if (houseId === h && db) return Promise.resolve(db); return load(h); }

/** Det som ligger i denne nettleseren fra testperioden lastes opp én gang */
async function uploadLocal(noServerSettings) {
  const flag = `hb_meet_${houseId}_lastet_opp`;
  if (localStorage.getItem(flag)) return;
  const local = readLocal(houseId);
  if (!local) { localStorage.setItem(flag, '1'); return; }
  let n = 0;
  for (const [kind, key] of Object.entries(KINDS)) {
    for (const item of local[key] || []) {
      if (!item || !item.id || db[key].some((x) => x.id === item.id)) continue;
      db[key].push(item); await api.msUpsert(houseId, kind, item.id, item); n++;
    }
  }
  if (local.settings && (noServerSettings || Object.keys(local.settings.std || {}).length)) {
    const ls = normSettings(local.settings);
    const merged = normSettings({ ...ls, ...db.settings, std: { ...ls.std, ...db.settings.std }, deptColors: { ...ls.deptColors, ...db.settings.deptColors },
      specific: { ...ls.specific, ...db.settings.specific }, stdIntro: db.settings.stdIntro || ls.stdIntro, general: db.settings.general || ls.general,
      ignoredMissing: [...new Set([...(ls.ignoredMissing || []), ...(db.settings.ignoredMissing || [])])] });
    db.settings = merged; await api.msSaveSettings(houseId, merged);
  }
  localStorage.setItem(flag, '1');
  if (n) toast(`${n} møter og oppgaver fra denne nettleseren er flyttet til databasen`);
}

// ---------- lagring ----------
function track(p) {
  inflight.add(p);
  p.catch((e) => { console.error(e); toast(/kind_check|check constraint/i.test(e.message || '') ? 'Denne delen er ikke satt opp i databasen ennå – kjør den nyeste SQL-filen i Supabase' : 'Kunne ikke lagre – sjekk nettet og prøv igjen'); }).finally(() => inflight.delete(p));
}
// skjermede kontaktopplysninger (contact_p) og lagrede samtaler (convo) lagres aldri i nettleseren
function saveLocal() { try { localStorage.setItem(KEY(), JSON.stringify({ ...db, contactsP: [], convos: [], arrDeltakere: [], avtaler: [] })); } catch (e) { console.error(e); } }
// Skriving samles: mange endringer på samme møte i løpet av et halvt sekund blir én lagring
const timers = new Map();
function put(kind, obj) {
  if (mode === 'local') return saveLocal();
  const k = kind + ':' + obj.id; const h = houseId;
  clearTimeout((timers.get(k) || {}).t);
  const run = () => { timers.delete(k); track(api.msUpsert(h, kind, obj.id, JSON.parse(JSON.stringify(obj)))); };
  timers.set(k, { t: setTimeout(run, 500), run });
}
function del(kind, id) {
  if (mode === 'local') return saveLocal();
  const k = kind + ':' + id; const p = timers.get(k); if (p) { clearTimeout(p.t); timers.delete(k); }
  track(api.msDelete(houseId, kind, id));
}
/** Lagre alt som venter nå (før sidebytte og når fanen lukkes) */
export function flushSaves() { [...timers.values()].forEach((x) => { clearTimeout(x.t); x.run(); }); return Promise.allSettled([...inflight]); }
window.addEventListener('pagehide', () => flushSaves());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSaves(); });
function putSettings() { if (mode === 'local') return saveLocal(); track(api.msSaveSettings(houseId, db.settings)); }
export const pendingSaves = () => inflight.size + timers.size;
export const now = () => new Date().toISOString();

// ---------- datoer ----------
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const minutes = (t) => { const [h, m] = (t || '0:0').split(':').map(Number); return h * 60 + m; };

// ---------- møter ----------
export const listMeetings = () => [...db.meetings].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
export const getMeeting = (id) => db.meetings.find((m) => m.id === id) || null;
// Lyttere på møteendringer, brukes av tillegg (Kalender legger møtene i Outlook). KALENDER
const meetingListeners = [];
export const onMeetingChange = (f) => { if (!meetingListeners.includes(f)) meetingListeners.push(f); };
const emitMeeting = (m, gone = false) => meetingListeners.forEach((f) => { try { f(m, gone); } catch (e) { console.warn(e); } });

export function saveMeeting(m) {
  m.updated = now();
  const i = db.meetings.findIndex((x) => x.id === m.id);
  if (i < 0) db.meetings.push(m); else db.meetings[i] = m;
  put('meeting', m);
  emitMeeting(m);
  return m;
}
/** Sletting flytter møtet til papirkurven (kan gjenopprettes av admin) */
export function deleteMeeting(id, by, opts = {}) {
  const m = getMeeting(id);
  if (!m) return;
  db.meetings = db.meetings.filter((x) => x.id !== id);
  const t = { ...m, deletedAt: now(), deletedBy: by || '', ...(opts.cancelled ? { cancelled: true } : {}) };
  db.trash.push(t);
  put('trash', t); del('meeting', id);
  emitMeeting(m, true);
}
/** Fjern et møte helt (brukes for tomme møter som aldri ble tatt i bruk) */
export function dropMeeting(id) { const m = getMeeting(id); db.meetings = db.meetings.filter((x) => x.id !== id); del('meeting', id); if (m) emitMeeting(m, true); }
export const listTrash = () => [...db.trash].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
export function restoreMeeting(id) {
  const m = db.trash.find((x) => x.id === id);
  if (!m) return null;
  db.trash = db.trash.filter((x) => x.id !== id);
  const { deletedAt, deletedBy, cancelled, ...back } = m;
  void deletedAt; void deletedBy; void cancelled;
  db.meetings.push(back);
  put('meeting', back); del('trash', id); emitMeeting(back);
  return back;
}
export function purgeMeeting(id) { db.trash = db.trash.filter((x) => x.id !== id); del('trash', id); }

export function newMeeting(type, date, extra = {}) {
  const T = MEETING_TYPES[type];
  return {
    id: uid(), type, date, time: T.time, duration: T.duration, status: 'plan',
    preparedBy: '', chair: '', minutes: '', present: [],
    startedAt: null, endedAt: null,
    prev: null, orient: [], saker: [], kultur: [], tldr: {}, breaks: [],
    stds: [],
    created: now(), updated: now(), ...extra,
  };
}
/** Neste dato for en ukedag (i dag teller hvis møtet ikke er over) */
export function nextDate(type) {
  const T = MEETING_TYPES[type], today = new Date();
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const add = (T.weekday - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + add);
  if (add === 0 && today.getHours() * 60 + today.getMinutes() > minutes(T.time) + T.duration) d.setDate(d.getDate() + 7);
  return d;
}
/** Avdelingsmøte: finn neste planlagte for avdelingen, eller lag et (bare når det finnes en sak) */
export function deptMeeting(deptId) {
  const open = upcoming().find((m) => m.type === 'avd' && m.deptId === deptId);
  if (open) return open;
  const d = nextDate('avd');
  while (db.meetings.some((m) => m.type === 'avd' && m.deptId === deptId && m.date === ymd(d))) d.setDate(d.getDate() + 7);
  const m = newMeeting('avd', ymd(d), { deptId });
  db.meetings.push(m); put('meeting', m);
  return m;
}

/** Nytt møte av en fast type på neste ledige ukedag */
export function addMeeting(type) {
  const d = nextDate(type);
  while (db.meetings.some((m) => m.type === type && m.date === ymd(d))) d.setDate(d.getDate() + 7);
  const m = newMeeting(type, ymd(d));
  db.meetings.push(m); put('meeting', m);
  return m;
}
/** Sørg for at neste møte av hver fast type finnes (husmøte mandag, standardmøte onsdag …) */
export function ensureUpcoming() {
  const today = new Date();
  let made = false;
  for (const [type, T] of Object.entries(MEETING_TYPES)) {
    if (!T.auto) continue;
    const open = db.meetings.some((m) => m.type === type && m.status !== 'done' && m.date >= ymd(today));
    if (open) continue;
    // neste ukedag; i dag teller hvis møtet ikke er over ennå
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const add = (T.weekday - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + add);
    const over = add === 0 && today.getHours() * 60 + today.getMinutes() > minutes(T.time) + T.duration;
    if (over) d.setDate(d.getDate() + 7);
    // ikke lag et møte for en dag der det allerede er holdt ett
    // ikke lag et møte for en dag der det allerede er holdt (eller kansellert) ett
    const taken = (x) => db.meetings.some((m) => m.type === type && m.date === x) || db.trash.some((m) => m.cancelled && m.type === type && m.date === x);
    while (taken(ymd(d))) d.setDate(d.getDate() + 7);
    const nm = newMeeting(type, ymd(d));
    db.meetings.push(nm); put('meeting', nm);
  }
}
export const upcoming = () => listMeetings().filter((m) => m.status !== 'done');
export const lastDone = (type, beforeDate, deptId) => listMeetings().filter((m) => m.type === type && m.status === 'done' && (!beforeDate || m.date < beforeDate) && (!deptId || m.deptId === deptId)).pop() || null;
export const nextOf = (type) => upcoming().find((m) => m.type === type) || null;

/** Saker fra et møte, i referat-rekkefølge: planlagte, så de som kom til underveis */
export const sakerInOrder = (m) => [...(m.saker || []).filter((s) => !s.adhoc), ...(m.saker || []).filter((s) => s.adhoc)];

/** «Forrige ukes saker»: hentes fra siste ferdige møte, så lenge ingen har endret dem for hånd */
export function refreshPrev(m) {
  if (m.prev && !m.prev.auto) return m.prev;
  const last = lastDone(m.type, m.date, m.deptId);
  if (!last) { m.prev = m.prev || { auto: true, src: null, summary: '', items: [] }; return m.prev; }
  m.prev = {
    auto: true, src: last.id, srcDate: last.date, summary: (m.prev && m.prev.summary) || '',
    items: sakerInOrder(last).filter((s) => (s.title || '').trim()).map((s) => ({ id: uid(), title: s.title, tldr: (last.tldr || {})[s.id] || '', adhoc: !!s.adhoc })),
  };
  return m.prev;
}

/** Alt som står i et møte som ren tekst (søk og ordtelling) */
export function meetingText(m) {
  const parts = [];
  const els = (list) => (list || []).forEach((e) => parts.push(e.title || '', (e.names || []).join(' '), htmlToPlain(e.html || '')));
  (m.orient || []).forEach((o) => { parts.push(o.who || ''); els(o.doc); });
  (m.saker || []).forEach((s) => { parts.push(s.title || '', htmlToPlain(s.desc || '')); els(s.doc); });
  (m.kultur || []).forEach((k) => { parts.push(k.title || '', htmlToPlain(k.desc || '')); els(k.doc); });
  (m.stds || []).forEach((b) => els(b.doc));
  // frie møter og Teams-møter
  if (m.title) parts.push(m.title);
  (m.blocks || []).forEach((b) => { parts.push(b.title || ''); els(b.doc); (b.items || []).forEach((s) => { parts.push(s.title || '', s.who || '', s.topic || '', s.text || '', htmlToPlain(s.desc || '')); els(s.doc); }); });
  if (m.transcript) (m.transcript.entries || []).forEach((x) => parts.push(x.text || ''));
  return parts.filter(Boolean).join('\n');
}
export const wordCount = (t) => (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;

// ---------- innsendte saker ----------
export const listInbox = () => [...db.inbox].sort((a, b) => a.created.localeCompare(b.created));
export function addInbox({ title, desc, from, target }) { const it = { id: uid(), title, desc: desc || '', from: from || '', created: now(), snoozedFor: null, target: target || { type: 'hus' } }; db.inbox.push(it); put('inbox', it); return it; }
export function updateInbox(id, patch) { const it = db.inbox.find((x) => x.id === id); if (it) { Object.assign(it, patch); put('inbox', it); } }
export function deleteInbox(id) { db.inbox = db.inbox.filter((x) => x.id !== id); del('inbox', id); }
/** Innsendte saker for et bestemt møte (husmøte, en avdeling, eller ønsker om standard) */
export const inboxFor = (m) => listInbox().filter((x) => {
  const t = x.target || { type: 'hus' };
  if (m.type === 'avd') return t.type === 'avd' && t.deptId === m.deptId;
  return t.type === m.type;
});

// ---------- oppgaver ----------
export const listTasks = () => [...db.tasks];
export const getTask = (id) => db.tasks.find((t) => t.id === id) || null;
let ME = '';
/** Hvem som er logget inn (brukes til «laget av» på nye oppgaver, så egne ting ikke gir varsel) */
export const setMe = (email) => { ME = String(email || '').toLowerCase(); };
export function saveTask(t) {
  t.updated = now();
  const i = db.tasks.findIndex((x) => x.id === t.id);
  if (i < 0) { t = { created: now(), by: ME, ...t }; db.tasks.push(t); } else db.tasks[i] = t;
  put('task', t);
  saved('task', t);  // PUSHVARSLER
  return t;
}
// PUSHVARSLER (tillegg): andre moduler kan lytte på lagringer (js/push.js)
const listeners = [];
export const onSaved = (fn) => listeners.push(fn);
function saved(kind, o) { listeners.forEach((fn) => { try { fn(kind, o); } catch (e) { console.warn(e); } }); }
export function deleteTask(id) { db.tasks = db.tasks.filter((t) => t.id !== id); del('task', id); }
export const isOverdue = (t) => !t.done && t.due && t.due < ymd(new Date());
export const overdueCount = () => (db ? db.tasks.filter((t) => inTaskList(t) && isOverdue(t)).length : 0);
/** Hører oppgaven hjemme i den felles oppgavelisten? Ikke hvis den er «kun i prosjektet» eller i et drømmeprosjekt. */
export function inTaskList(t, { drom = false } = {}) {
  if (!t.project) return true;
  if (t.local) return false;
  const p = getProject(t.project.id);
  if (!p) return true;
  if (p.status === 'drom') return drom;
  if (t.project.phase && !phaseOpen(p, t.project.phase)) return false;   // fasen er ikke åpnet ennå
  return true;
}
/** Er fasen åpen? Ja hvis den er slått på, eller alle oppgavene i fasene før er ferdige. */
export function phaseOpen(p, phaseId) {
  const ph = p.phases || [], i = ph.findIndex((x) => x.id === phaseId);
  if (i <= 0) return true;
  if (ph[i].open) return true;
  const before = new Set(ph.slice(0, i).map((x) => x.id));
  return !db.tasks.some((t) => t.project && t.project.id === p.id && before.has(t.project.phase) && !t.done);
}

/** Oppgave-element i et møte -> oppgave i listen (samme id, oppdateres begge veier ved åpning) */
export function syncTaskFromElement(meeting, label, el) {
  if (!el.taskId) el.taskId = 't' + el.id;
  const prev = getTask(el.taskId);
  const t = { ...(prev || {}), id: el.taskId, title: el.title || '', html: el.html || '', who: el.names || [], due: el.due || '',
    done: el.done != null ? !!el.done : prev ? prev.done : false, ...(el.done && !(prev && prev.done) ? { doneAt: now() } : {}), source: { meetingId: meeting.id, type: meeting.type, date: meeting.date, label } };
  if (!(t.title || '').trim() && !prev) return;  // ikke lag tomme oppgaver
  saveTask(t);
}
/** Hent endringer gjort under Oppgaver tilbake inn i møtet (tittel, ansvarlig, frist) */
export function pullTask(el) {
  const t = el.taskId && getTask(el.taskId);
  if (!t) return;
  el.title = t.title; el.names = t.who || []; el.due = t.due || ''; el.done = !!t.done;
}

// ---------- innstillinger: avdelingsfarger og standarder ----------
export const settings = () => db.settings;
export function saveSettings() { putSettings(); }
export function deptColor(deptId, deps) {
  if (db.settings.deptColors[deptId]) return db.settings.deptColors[deptId];
  const i = Math.max(0, (deps || []).findIndex((d) => d.id === deptId));
  return DEPT_COLORS[i % DEPT_COLORS.length];
}
/** Standardene med eventuell innlimt offisiell tekst og egne spørsmål */
export function getStandards() {
  return STANDARDS.map((s) => {
    const o = db.settings.std[s.n] || {};
    const sec = sectionOf(s.n);
    return { n: s.n, section: sec, sectionEn: SECTIONS_EN[sec] || sec, kort: o.kort || s.kort, kortEn: o.kortEn || EN_SHORT[s.n], text: o.text || '', textEn: o.en || '', q: db.settings.specific[s.n] || s.q };
  });
}
export const getStandard = (n) => getStandards().find((s) => s.n === +n) || null;
export const generalQuestions = () => db.settings.general || GENERAL_QUESTIONS;
/** Tekst til arkiv/visning: offisiell tekst hvis limt inn, ellers enkel forklaring */
export const stdLabel = (s, chars) => { const t = (s.text || `${s.section} – offisiell tekst mangler`).replace(/\s+/g, ' ').trim(); return chars && t.length > chars ? t.slice(0, chars).replace(/\s+\S*$/, '') + ' …' : t; };
/** Alle gangene en standard er diskutert i ferdige møter (nyeste først) */
export function stdHistory(n, exceptMeetingId) {
  const out = [];
  listMeetings().filter((m) => m.status === 'done' && m.id !== exceptMeetingId).forEach((m) => (m.stds || []).forEach((b) => { if (b.n === +n) out.push({ m, b }); }));
  return out.reverse();
}
export function lastDiscussed(n) { const h = stdHistory(n); return h.length ? h[0].m.date : null; }

// ---------- eksport / import (sikkerhetskopi og innlasting av gamle referater) ----------
export const exportAll = () => JSON.stringify({ kontor: 'moter', version: 1, exported: now(), ...db }, null, 1);
/** Legg til møter, oppgaver og innsendte saker fra en fil. Eksisterende id-er overskrives ikke. */
export function importData(json) {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  const kindOf = { meetings: 'meeting', tasks: 'task', inbox: 'inbox', trash: 'trash' };
  const add = (key) => { let n = 0; (d[key] || []).forEach((x) => { if (x && x.id && !db[key].some((y) => y.id === x.id)) { db[key].push(x); put(kindOf[key], x); n++; } }); return n; };
  db.trash = db.trash || [];
  const r = { meetings: add('meetings'), tasks: add('tasks'), inbox: add('inbox'), trash: add('trash'), std: 0 };
  // offisiell standardtekst (norsk/engelsk) kan følge med en importfil
  const replace = !!(d.settings && d.settings.replaceStd);
  if (d.settings && d.settings.stdIntro) db.settings.stdIntro = d.settings.stdIntro;
  Object.entries((d.settings && d.settings.std) || {}).forEach(([n, v]) => {
    const cur = db.settings.std[n] || {};
    const next = { ...cur };
    if (v.text && (replace || !cur.text)) next.text = v.text;
    if (v.en && (replace || !cur.en)) next.en = v.en;
    if (next.text !== cur.text || next.en !== cur.en) { db.settings.std[n] = next; r.std++; }
  });
  putSettings();
  return r;
}

// ---------- manglende møter (hull i ukerytmen) ----------
export function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  return Math.ceil(((t - new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 864e5 + 1) / 7);
}
/** Uker uten møte mellom ferdige møter av samme type (husmøte, standardmøte) */
export function missingSlots(type) {
  const ign = new Set(db.settings.ignoredMissing || []);
  const all = db.meetings.filter((m) => m.type === type);
  const done = all.filter((m) => m.status === 'done').map((m) => m.date).sort();
  if (done.length < 2) return [];
  const times = [...all, ...db.trash.filter((m) => m.cancelled && m.type === type)].map((m) => parseDay(m.date).getTime());
  const near = (t) => times.some((x) => Math.abs(x - t) <= 3 * 864e5);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const out = [];
  done.forEach((d, i) => {
    const a = parseDay(d), b = done[i + 1] ? parseDay(done[i + 1]) : today;
    const t = new Date(a);
    for (;;) {
      t.setDate(t.getDate() + 7);
      if (t.getTime() > b.getTime() - 4 * 864e5) break;
      const key = `${type}:${ymd(t)}`;
      if (!near(t.getTime()) && !ign.has(key)) out.push({ type, date: ymd(t), key, week: isoWeek(t), after: d, before: done[i + 1] || null });
    }
  });
  return out;
}
export function ignoreMissing(key) { db.settings.ignoredMissing = [...new Set([...(db.settings.ignoredMissing || []), key])]; putSettings(); }
export function unignoreAllMissing() { db.settings.ignoredMissing = []; putSettings(); }
export const ignoredMissingCount = () => (db.settings.ignoredMissing || []).length;

// ---------- notater ----------
export const DEFAULT_FOLDER = { id: 'diverse', name: 'Diverse' };
export function noteFolders() {
  const f = db.settings.noteFolders || [];
  return f.some((x) => x.id === 'diverse') ? f : [DEFAULT_FOLDER, ...f];
}
export function addNoteFolder(name) {
  const f = { id: uid(), name: name.trim() };
  db.settings.noteFolders = [...noteFolders(), f]; putSettings();
  return f;
}
export function renameNoteFolder(id, name) { db.settings.noteFolders = noteFolders().map((x) => (x.id === id ? { ...x, name: name.trim() } : x)); putSettings(); }
/** Sletter mappen; notatene flyttes til «Diverse» */
export function deleteNoteFolder(id) {
  if (id === 'diverse') return;
  db.notes.filter((n) => n.folder === id).forEach((n) => { n.folder = 'diverse'; put('note', n); });
  db.settings.noteFolders = noteFolders().filter((x) => x.id !== id); putSettings();
}
export const listNotes = () => [...(db.notes || [])].sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
export const getNote = (id) => (db.notes || []).find((n) => n.id === id) || null;
export function newNote(folder, by) {
  const n = { id: uid(), title: '', desc: '', doc: [], people: [], depts: [], folder: folder || 'diverse', created: now(), updated: now(), by: by || '' };
  db.notes.push(n); put('note', n);
  return n;
}
export function saveNote(n) {
  n.updated = now();
  const i = db.notes.findIndex((x) => x.id === n.id);
  if (i < 0) db.notes.push(n); else db.notes[i] = n;
  put('note', n);
}
export function deleteNote(id) { db.notes = db.notes.filter((n) => n.id !== id); del('note', id); }

// ---------- kontakter ----------
export const listContacts = () => [...(db.contacts || [])].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb'));
export const getContact = (id) => (db.contacts || []).find((c) => c.id === id) || null;
export function saveContact(c) {
  c.updated = now();
  if (!c.created) c.created = now();
  const i = db.contacts.findIndex((x) => x.id === c.id);
  if (i < 0) db.contacts.push(c); else db.contacts[i] = c;
  put('contact', c); return c;
}
export function deleteContact(id) {
  db.contacts = db.contacts.filter((c) => c.id !== id); del('contact', id);
  db.projects.filter((p) => (p.contacts || []).includes(id)).forEach((p) => { p.contacts = p.contacts.filter((x) => x !== id); put('project', p); });
}

// ---------- avdelingsdata: oppskrifter, ukesmenyer, søknader ----------
const keyOf = (kind) => KINDS[kind];
export const ready = () => !!db;
export const listItems = (kind) => [...((db && db[keyOf(kind)]) || [])].sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
export const getItem = (kind, id) => ((db && db[keyOf(kind)]) || []).find((x) => x.id === id) || null;
export function saveItem(kind, o) {
  if (!o.id) o.id = uid();
  o.updated = now(); if (!o.created) o.created = now();
  const arr = db[keyOf(kind)]; const i = arr.findIndex((x) => x.id === o.id);
  if (i < 0) arr.push(o); else arr[i] = o;
  put(kind, o); saved(kind, o); return o;  // PUSHVARSLER: saved()
}
export function deleteItem(kind, id) { db[keyOf(kind)] = db[keyOf(kind)].filter((x) => x.id !== id); del(kind, id); }

// ---------- prosjekter ----------
export const listProjects = () => [...(db.projects || [])].sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
export const getProject = (id) => (db && db.projects || []).find((p) => p.id === id) || null;
export function saveProject(p) {
  p.updated = now();
  if (!p.created) p.created = now();
  const i = db.projects.findIndex((x) => x.id === p.id);
  if (i < 0) db.projects.push(p); else db.projects[i] = p;
  put('project', p); return p;
}
export function deleteProject(id) {
  db.projects = db.projects.filter((p) => p.id !== id); del('project', id);
  db.tasks.filter((t) => t.project && t.project.id === id).forEach((t) => { delete t.project; delete t.local; saveTask(t); });
}
export const projectTasks = (id, epId) => db.tasks.filter((t) => t.project && t.project.id === id && (epId === undefined || (t.project.ep || '') === (epId || '')));
