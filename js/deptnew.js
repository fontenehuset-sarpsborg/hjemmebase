// NYTT I AVDELINGEN: varselprikk i sidemenyen når en avdeling er tagget i noe nytt
// (beskjed til avdelingen, oppgave der avdelingen er ansvarlig, notat som hører til avdelingen).
// Varselet forsvinner når saken har vært synlig på skjermen (alt som har data-nid="<type>:<id>").
// Det som er sett, er personlig og lagres på brukeren (user_prefs 'dnew'), så det følger deg mellom
// nettlesere og enheter – og forsvinner ikke for de andre på avdelingen når én har sett det.
// Første gang regnes bare ting som kommer etterpå.
import * as S from './meetstore.js';
import * as api from './api.js';

let me = null, deps = [], house = null, remote = null;
const low = (s) => String(s || '').toLowerCase().trim();
const KEY = () => `hb_dnew_${low(me && me.email)}`;
function state() {
  let st = null;
  try { st = JSON.parse(localStorage.getItem(KEY()) || 'null'); } catch { /* */ }
  if (!st || !st.since) { st = { since: new Date().toISOString(), seen: [] }; save(st); }
  if (!Array.isArray(st.seen)) st.seen = [];
  return st;
}
function save(st, push = false) {
  try { st.seen = st.seen.slice(-800); localStorage.setItem(KEY(), JSON.stringify(st)); } catch { /* */ }
  if (push) pushRemote(st);
}
const sb = () => { try { return api.client(); } catch { return null; } };
/** Hent det som er sett fra brukeren (andre nettlesere) og slå sammen med det lokale */
export async function pull() {
  if (!sb() || !house || !me) return;
  try {
    const { data, error } = await sb().from('user_prefs').select('data').eq('house_id', house.id).eq('key', 'dnew').maybeSingle();
    if (error) return;
    const st = state(), r = (data && data.data) || null;
    if (r && r.since) {
      const merged = { since: r.since < st.since ? r.since : st.since, seen: [...new Set([...(r.seen || []), ...st.seen])] };
      const changed = merged.seen.length !== st.seen.length || merged.since !== st.since;
      save(merged, merged.seen.length !== (r.seen || []).length);
      if (changed) window.dispatchEvent(new Event('hb:dnew'));
    } else pushRemote(st);  // første gang: legg utgangspunktet på brukeren
    remote = true;
  } catch { /* uten nett: bare lokalt */ }
}
let pushT = null;
function pushRemote(st) {
  if (!sb() || !house) return;
  clearTimeout(pushT);
  pushT = setTimeout(() => { sb().from('user_prefs').upsert({ house_id: house.id, key: 'dnew', data: { since: st.since, seen: st.seen.slice(-800) }, updated_at: new Date().toISOString() }, { onConflict: 'user_id,house_id,key' }).then(() => null, () => null); }, 400);
}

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
  tmr = setTimeout(() => { const st = state(); st.seen.push(...pending); pending = new Set(); save(st, true); window.dispatchEvent(new Event('hb:dnew')); }, 600);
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
export function init(m, d, h) {
  me = m; deps = d || []; if (h) house = h;
  if (window.__hbDnew) return; window.__hbDnew = 1;
  pull();
  setInterval(() => { if (!document.hidden) pull(); }, 60e3);
  window.addEventListener('focus', () => pull());
  const main = document.getElementById('main') || document.body;
  new MutationObserver(() => { clearTimeout(init.t); init.t = setTimeout(() => scan(main), 120); }).observe(main, { childList: true, subtree: true });
  scan(main);
}
export const setDeps = (d) => { deps = d || []; };
