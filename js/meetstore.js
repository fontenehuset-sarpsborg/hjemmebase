// Lager for møter, innsendte saker og oppgaver.
// TESTVERSJON: alt lagres i denne nettleseren (localStorage). Når oppsettet sitter, byttes innmaten ut med
// Supabase-tabeller – resten av koden bruker bare funksjonene her.
import { MEETING_TYPES, DEPT_COLORS } from './meetconfig.js';
import { STANDARDS, GENERAL_QUESTIONS, sectionOf, EN_SHORT, SECTIONS_EN } from './standards.js';
import { uid } from './ui.js';
import { htmlToPlain } from './richtext.js';

let houseId = null;
let db = null;
const KEY = () => `hb_meet_${houseId}`;
export function init(h) {
  if (houseId === h && db) return;
  houseId = h;
  try { db = JSON.parse(localStorage.getItem(KEY()) || 'null'); } catch { db = null; }
  db = { meetings: [], inbox: [], tasks: [], settings: {}, trash: [], ...(db || {}) };
  db.settings = { deptColors: {}, std: {}, general: null, specific: {}, ...(db.settings || {}) };
}
function persist() { try { localStorage.setItem(KEY(), JSON.stringify(db)); } catch (e) { console.error(e); } }
export const now = () => new Date().toISOString();

// ---------- datoer ----------
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const minutes = (t) => { const [h, m] = (t || '0:0').split(':').map(Number); return h * 60 + m; };

// ---------- møter ----------
export const listMeetings = () => [...db.meetings].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
export const getMeeting = (id) => db.meetings.find((m) => m.id === id) || null;
export function saveMeeting(m) {
  m.updated = now();
  const i = db.meetings.findIndex((x) => x.id === m.id);
  if (i < 0) db.meetings.push(m); else db.meetings[i] = m;
  persist();
  return m;
}
/** Sletting flytter møtet til papirkurven (kan gjenopprettes av admin) */
export function deleteMeeting(id, by, opts = {}) {
  const m = getMeeting(id);
  if (!m) return;
  db.meetings = db.meetings.filter((x) => x.id !== id);
  db.trash.push({ ...m, deletedAt: now(), deletedBy: by || '', ...(opts.cancelled ? { cancelled: true } : {}) });
  persist();
}
export const listTrash = () => [...db.trash].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
export function restoreMeeting(id) {
  const m = db.trash.find((x) => x.id === id);
  if (!m) return null;
  db.trash = db.trash.filter((x) => x.id !== id);
  const { deletedAt, deletedBy, cancelled, ...back } = m;
  void deletedAt; void deletedBy; void cancelled;
  db.meetings.push(back);
  persist();
  return back;
}
export function purgeMeeting(id) { db.trash = db.trash.filter((x) => x.id !== id); persist(); }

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
  db.meetings.push(m); persist();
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
    db.meetings.push(newMeeting(type, ymd(d)));
    made = true;
  }
  if (made) persist();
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
  return parts.filter(Boolean).join('\n');
}
export const wordCount = (t) => (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;

// ---------- innsendte saker ----------
export const listInbox = () => [...db.inbox].sort((a, b) => a.created.localeCompare(b.created));
export function addInbox({ title, desc, from }) { const it = { id: uid(), title, desc: desc || '', from: from || '', created: now(), snoozedFor: null }; db.inbox.push(it); persist(); return it; }
export function updateInbox(id, patch) { const it = db.inbox.find((x) => x.id === id); if (it) Object.assign(it, patch); persist(); }
export function deleteInbox(id) { db.inbox = db.inbox.filter((x) => x.id !== id); persist(); }

// ---------- oppgaver ----------
export const listTasks = () => [...db.tasks];
export const getTask = (id) => db.tasks.find((t) => t.id === id) || null;
export function saveTask(t) {
  t.updated = now();
  const i = db.tasks.findIndex((x) => x.id === t.id);
  if (i < 0) db.tasks.push({ created: now(), ...t }); else db.tasks[i] = t;
  persist();
  return t;
}
export function deleteTask(id) { db.tasks = db.tasks.filter((t) => t.id !== id); persist(); }
export const isOverdue = (t) => !t.done && t.due && t.due < ymd(new Date());
export const overdueCount = () => (db ? db.tasks.filter(isOverdue).length : 0);

/** Oppgave-element i et møte -> oppgave i listen (samme id, oppdateres begge veier ved åpning) */
export function syncTaskFromElement(meeting, label, el) {
  if (!el.taskId) el.taskId = 't' + el.id;
  const prev = getTask(el.taskId);
  const t = { ...(prev || {}), id: el.taskId, title: el.title || '', html: el.html || '', who: el.names || [], due: el.due || '',
    done: prev ? prev.done : false, source: { meetingId: meeting.id, type: meeting.type, date: meeting.date, label } };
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
export function saveSettings() { persist(); }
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
  const add = (key) => { let n = 0; (d[key] || []).forEach((x) => { if (x && x.id && !db[key].some((y) => y.id === x.id)) { db[key].push(x); n++; } }); return n; };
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
  persist();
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
export function ignoreMissing(key) { db.settings.ignoredMissing = [...new Set([...(db.settings.ignoredMissing || []), key])]; persist(); }
export function unignoreAllMissing() { db.settings.ignoredMissing = []; persist(); }
export const ignoredMissingCount = () => (db.settings.ignoredMissing || []).length;
