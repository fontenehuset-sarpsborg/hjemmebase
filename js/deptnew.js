// NYTT I AVDELINGEN: varselprikk i sidemenyen når en avdeling er tagget i noe nytt
// (beskjed til avdelingen, oppgave der avdelingen er ansvarlig, notat som hører til avdelingen).
// Varselet forsvinner når saken har vært synlig på skjermen (alt som har data-nid="<type>:<id>").
// Det som er sett, huskes i nettleseren per bruker. Første gang regnes bare ting som kommer etterpå.
import * as S from './meetstore.js';

let me = null, deps = [];
const low = (s) => String(s || '').toLowerCase().trim();
const KEY = () => `hb_dnew_${low(me && me.email)}`;
function state() {
  let st = null;
  try { st = JSON.parse(localStorage.getItem(KEY()) || 'null'); } catch { /* */ }
  if (!st || !st.since) { st = { since: new Date().toISOString(), seen: [] }; save(st); }
  return st;
}
function save(st) { try { st.seen = st.seen.slice(-800); localStorage.setItem(KEY(), JSON.stringify(st)); } catch { /* */ } }

/** Alt nytt som tagger avdelingen d, som ikke er laget av meg og ikke er sett: [{ nid, at }] */
export function newFor(d) {
  if (!me || !S.ready()) return [];
  const st = state(), seen = new Set(st.seen), mine = low(me.email), myName = low(me.display_name);
  const fresh = (nid, at, by) => at && at > st.since && !seen.has(nid) && low(by) !== mine && !(myName && low(by) === myName);
  const out = [];
  S.listItems('beskjed').forEach((m) => { if ((m.depts || []).includes(d.id) && !m.done && fresh(`beskjed:${m.id}`, m.at, m.by)) out.push(`beskjed:${m.id}`); });
  S.listTasks().forEach((t) => { if (!t.done && (t.dept === d.id || (t.who || []).some((w) => low(w) === low(d.name))) && fresh(`task:${t.id}`, t.created, t.by)) out.push(`task:${t.id}`); });
  S.listNotes().forEach((n) => { if ((n.depts || []).includes(d.id) && fresh(`note:${n.id}`, n.created, n.by)) out.push(`note:${n.id}`); });
  return out;
}
export const counts = () => Object.fromEntries(deps.map((d) => [d.id, newFor(d).length]));
export const isNew = (nid) => { if (!me) return false; return deps.some((d) => newFor(d).includes(nid)); };

let pending = new Set(), tmr = null;
function markSeen(nid) {
  pending.add(nid);
  clearTimeout(tmr);
  tmr = setTimeout(() => { const st = state(); st.seen.push(...pending); pending = new Set(); save(st); window.dispatchEvent(new Event('hb:dnew')); }, 600);
}
// alt med data-nid som har vært minst halvveis synlig i et øyeblikk, regnes som sett
const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((ents) => {
  ents.forEach((e) => { if (e.isIntersecting) { const el = e.target; setTimeout(() => { if (el.isConnected) markSeen(el.dataset.nid); }, 800); io.unobserve(el); } });
}, { threshold: 0.5 }) : null;
function scan(root = document) {
  if (!io || !me) return;
  root.querySelectorAll('[data-nid]:not([data-nobs])').forEach((el) => { el.dataset.nobs = '1'; if (isNew(el.dataset.nid)) { el.classList.add('is-new'); io.observe(el); } });
}

/** Startes én gang etter innlogging; deps oppdateres når menyen tegnes */
export function init(m, d) {
  me = m; deps = d || [];
  if (window.__hbDnew) return; window.__hbDnew = 1;
  const main = document.getElementById('main') || document.body;
  new MutationObserver(() => { clearTimeout(init.t); init.t = setTimeout(() => scan(main), 120); }).observe(main, { childList: true, subtree: true });
  scan(main);
}
export const setDeps = (d) => { deps = d || []; };
