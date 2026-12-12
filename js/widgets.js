// Widgets (018): byggeklossene i dashbordene. En widget har ingen egne data – den henter fra modulene
// (oppgaver, møter, kalender, søknader, tavla …). Samme widgets brukes på avdelingssidene og på det personlige dashbordet.
//
// En widget: { title, sizes: ['s','m','l'], scope: 'hus' | 'avd', desc, render(wc, body, act) }
//   wc = { me, house, deps, go, dept (for avdelingswidgets), size }
// Oppsettet er en liste: [{ id, size, dept? }]. Personlig oppsett lagres i user_prefs ('dash'),
// standarden i meet_settings (settings.dashDefaults: { alle, admin }). «Lås dashbordet» hindrer endring.
import * as S from './meetstore.js';
import * as api from './api.js';
import * as tasks from './tasks.js';
import * as people from './people.js';
import { MEETING_TYPES } from './meetconfig.js';
import { $, esc, MND } from './ui.js';

const sb = () => api.client();
const today = () => S.ymd(new Date());
const pd = (s) => S.parseDay(s);
const dm = (s) => { const d = pd(s); return `${d.getDate()}. ${MND[d.getMonth()].slice(0, 3)}`; };
const UKEDAG = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const more = (href, label) => `<a class="dd-more" href="${href}">${esc(label)} ›</a>`;
// i helgen vises uka som kommer
const monday = () => { const x = new Date(); x.setHours(0, 0, 0, 0); const wd = x.getDay(); x.setDate(x.getDate() + (wd === 6 ? 2 : wd === 0 ? 1 : -(wd - 1))); return x; };
const myName = (wc) => (wc.me.display_name || '').trim();
const norm = (s) => String(s || '').trim().toLowerCase();
const isMine = (wc, t) => { const n = norm(myName(wc)); return !!n && (t.who || []).some((w) => norm(w) === n || norm(w) === n.split(/\s+/)[0]); };
const myDeps = (wc) => { const me = people.members().find((m) => norm(m.email) === norm(wc.me.email)); return ((me && me.department_ids) || []).map((id) => wc.deps.find((d) => d.id === id)).filter(Boolean); };
const taskRows = (list) => (list.length ? tasks.dashRows(list) : '<p class="muted">Ingen.</p>');
const bindTasks = (wc, body, redraw) => tasks.bindDash(body, redraw, wc);
const meetTitle = (m, deps) => { const ty = MEETING_TYPES[m.type] || {}; const dep = m.deptId && deps.find((x) => x.id === m.deptId); return m.title || (dep ? `${ty.name} – ${dep.name}` : ty.name || 'Møte'); };

export const WIDGETS = {
  'kalender-uke': {
    title: 'Kalenderen denne uka', titleWeekend: 'Kalenderen neste uke', sizes: ['m', 'l'], scope: 'hus', desc: 'Avtaler, møter og besøk mandag–fredag',
    async render(wc, b) {
      const from = monday(), to = new Date(from); to.setDate(to.getDate() + 5);
      let items = [];
      let cal = null;
      try { cal = await import('./calendar.js'); items = (await cal.itemsBetween(wc, from, to)).filter((x) => x.kind !== 'frist'); } catch (e) { b.innerHTML = '<p class="muted">Kalenderen er ikke satt opp.</p>'; return; }
      const days = [...Array(5)].map((_, i) => { const x = new Date(from); x.setDate(from.getDate() + i); return x; });
      b.innerHTML = `<div class="wg-week">${days.map((d) => {
        const key = S.ymd(d), di = items.filter((it) => S.ymd(it.start) === key || (it.allDay && it.start <= d && it.end > d));
        return `<div class="wg-day${key === today() ? ' today' : ''}"><b>${UKEDAG[d.getDay()]} ${d.getDate()}.</b>${di.slice(0, 6).map((it) => `<a class="wg-ev" href="#/kalender/dag/${key}" style="--kc:${esc(cal.KINDS[it.kind].c || '#999')}"><span>${it.allDay ? '' : String(it.start.getHours()).padStart(2, '0') + ':' + String(it.start.getMinutes()).padStart(2, '0')}</span>${esc(it.title)}</a>`).join('') || '<span class="muted">–</span>'}${di.length > 6 ? `<a class="muted" href="#/kalender/dag/${key}">+${di.length - 6}</a>` : ''}</div>`;
      }).join('')}</div>${more('#/kalender', 'Åpne kalenderen')}`;
    },
  },
  'mine-oppgaver': {
    title: 'Mine oppgaver', sizes: ['s', 'm'], scope: 'hus', desc: 'Oppgaver der du står som ansvarlig',
    render(wc, b) { const draw = () => { const l = S.listTasks().filter((t) => !t.done && S.inTaskList(t) && isMine(wc, t)).sort((a, x) => (a.due || '9').localeCompare(x.due || '9')); b.innerHTML = (myName(wc) ? taskRows(l.slice(0, 8)) : '<p class="muted">Sett navnet ditt under Folk og tilgang, så vises oppgavene dine her.</p>') + more('#/oppgaver', `Alle oppgaver${l.length > 8 ? ` (${l.length})` : ''}`); bindTasks(wc, b, draw); }; draw(); },
  },
  'alle-oppgaver': {
    title: 'Alle åpne oppgaver', sizes: ['m', 'l'], scope: 'hus', desc: 'Hele husets åpne oppgaver, nærmeste frist først',
    render(wc, b) { const draw = () => { const l = tasks.openForDash(); b.innerHTML = taskRows(l.slice(0, 10)) + more('#/oppgaver', `Til oppgaver (${l.length})`); bindTasks(wc, b, draw); }; draw(); },
  },
  'forfalte-oppgaver': {
    title: 'Utløpt og ikke gjort', sizes: ['s', 'm'], scope: 'hus', desc: 'Oppgaver med frist som har gått ut',
    render(wc, b) { const draw = () => { const l = S.listTasks().filter((t) => !t.done && t.due && t.due < today() && S.inTaskList(t)).sort((a, x) => a.due.localeCompare(x.due)); b.innerHTML = (l.length ? tasks.dashRows(l.slice(0, 8)) : '<p class="muted">Ingen utløpte oppgaver.</p>') + more('#/oppgaver', 'Til oppgaver'); bindTasks(wc, b, draw); }; draw(); },
  },
  'min-avdeling-oppgaver': {
    title: 'Oppgaver i avdelingen min', sizes: ['s', 'm'], scope: 'hus', desc: 'Åpne oppgaver for hovedavdelingen din',
    render(wc, b) { const d = myDeps(wc)[0]; if (!d) { b.innerHTML = '<p class="muted">Du er ikke koblet til en avdeling ennå.</p>'; return; } const draw = () => { const l = S.listTasks().filter((t) => !t.done && tasks.taskInDept(t, d) && S.inTaskList(t)).sort((a, x) => (a.due || '9').localeCompare(x.due || '9')); b.innerHTML = `<p class="wg-sub">${esc(d.name)}</p>${taskRows(l.slice(0, 8))}${more(`#/avd/${d.id}`, `Til ${d.name}`)}`; bindTasks(wc, b, draw); }; draw(); },
  },
  'moter-kommende': {
    title: 'Kommende møter', sizes: ['s', 'm'], scope: 'hus', desc: 'Fellesmøter og møter for avdelingene dine',
    render(wc, b) {
      const mine = new Set(myDeps(wc).map((d) => d.id));
      const l = S.listMeetings().filter((m) => m.date >= today() && m.status !== 'done' && (m.type === 'hus' || m.type === 'standard' || mine.has(m.deptId) || mine.has(m.assignDept) || !mine.size)).slice(0, 7);
      b.innerHTML = l.map((m) => `<a class="dd-row" href="#/moter/m/${m.id}/plan" data-pin-kind="meeting" data-pin-id="${m.id}" data-pin-title="${esc(meetTitle(m, wc.deps))}"><b>${esc(meetTitle(m, wc.deps))}</b><small class="muted">${UKEDAG[pd(m.date).getDay()]} ${dm(m.date)}${m.time ? ' kl. ' + esc(m.time) : ''}</small></a>`).join('') || '<p class="muted">Ingen planlagte møter.</p>';
      b.insertAdjacentHTML('beforeend', more('#/moter', 'Til møter'));
    },
  },
  snarveier: {
    title: 'Avdelingene mine', sizes: ['s', 'm'], scope: 'hus', desc: 'Snarveier til avdelingene du hører til',
    render(wc, b) { const ds = myDeps(wc).length ? myDeps(wc) : wc.deps; b.innerHTML = `<div class="wg-short">${ds.map((d) => `<a href="#/avd/${d.id}">${esc(d.name)}</a>`).join('') || '<span class="muted">Ingen avdelinger.</span>'}</div>`; },
  },
  'tavla-i-dag': {
    title: 'På tavla i dag', sizes: ['s', 'm'], scope: 'hus', desc: 'Det som er satt på tavla i dag',
    async render(wc, b) { const bd = await import('./board.js'); bd.setCtx(wc); const pins = await bd.pinsFor(wc.house.id, today()); b.innerHTML = bd.pinsHtml(pins, { deps: wc.deps, empty: 'Ingenting satt på tavla i dag. Høyreklikk en oppgave eller et møte for å sette det på.' }) + more('#/kalender/tavle', 'Tavlevisning'); },
  },
  'soknader-frist': {
    title: 'Søknader – nærmeste frist', sizes: ['s', 'm', 'l'], scope: 'hus', desc: 'Åpne søknader i hele huset, med filter',
    async render(wc, b) {
      const g = await import('./grants.js');
      let f = 'apne';
      const draw = () => {
        const all = g.allApps(null), list = all.filter((x) => (f === 'apne' ? ['ide', 'arbeid', 'sendt', 'venter'].includes(x.status) : f === 'venter' ? ['sendt', 'venter'].includes(x.status) : true)).sort((a, x) => (a.deadline || '9').localeCompare(x.deadline || '9'));
        b.innerHTML = `<div class="seg wg-seg">${[['apne', 'Åpne'], ['venter', 'Venter svar'], ['alle', 'Alle']].map(([k, l]) => `<button type="button" data-wf="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>
          ${list.slice(0, 8).map((x) => `<a class="dd-row" href="#/avd/${x.dept}/soknad/${x.id}" data-pin-kind="grant" data-pin-id="${x.id}" data-pin-title="${esc(x.title || x.funder || 'Søknad')}"><b>${esc(x.title || 'Uten navn')}</b><small class="muted">${esc(g.STATUS[x.status] ? g.STATUS[x.status].l : '')}${x.funder ? ' · ' + esc(x.funder) : ''}${x.deadline ? ` · frist ${dm(x.deadline)}` : ''}</small></a>`).join('') || '<p class="muted">Ingen søknader her.</p>'}`;
        b.querySelectorAll('[data-wf]').forEach((x) => x.onclick = () => { f = x.dataset.wf; draw(); });
      };
      draw();
    },
  },
  'soknad-steg': {
    title: 'Søknadssteg', sizes: ['s', 'm'], scope: 'hus', desc: 'Neste steg i hver åpen søknad',
    async render(wc, b) {
      const g = await import('./grants.js');
      const l = g.nextSteps(null).sort((a, x) => (a.t.due || '9').localeCompare(x.t.due || '9'));
      b.innerHTML = l.slice(0, 8).map((x) => `<a class="dd-row" href="#/avd/${x.g.dept}/soknad/${x.g.id}" data-pin-kind="task" data-pin-id="${x.t.id}" data-pin-title="${esc(x.t.title)}"><b>${esc(x.t.title)}</b><small class="muted ${x.t.due && x.t.due < today() ? 'late' : ''}">${esc(x.g.title || x.g.funder || '')}${x.t.due ? ' · ' + dm(x.t.due) : ''}</small></a>`).join('') || '<p class="muted">Ingen åpne steg.</p>';
    },
  },
  'neste-samtale': {
    title: 'Neste å snakke med', sizes: ['s', 'm'], scope: 'hus', desc: 'Kommer når medlemsrollen og samtykke er på plass',
    render(wc, b) { b.innerHTML = '<p class="muted">Her kommer en oversikt over hvem det er lenge siden noen har snakket med – bare for medlemmer som selv har sagt ja, og med innsyn for dem. Det krever medlemsrollen og samtykke fra MOT-1.0 først.</p>'; },
  },
};

/** Avdelingsmodulene som widgets (avd.<modul>), brukt med en valgt avdeling */
export async function deptWidgets() {
  const dept = await import('./dept.js');
  const out = {};
  for (const [k, m] of Object.entries(dept.MODULES)) out[`avd.${k}`] = { title: m.name, sizes: ['s', 'm', 'l'], scope: 'avd', desc: m.desc, render: (wc, b, act) => dept.RENDER[k]({ ...wc, dept: wc.dept, back: `#/avd/${wc.dept.id}`, isStaff: wc.me.superadmin || wc.me.role !== 'medlem' }, b, act || document.createElement('span')) };
  return out;
}

// ---------- oppsett ----------
export const DEFAULT_LAYOUT = [
  { id: 'kalender-uke', size: 'l' }, { id: 'min-avdeling-oppgaver', size: 'm' }, { id: 'moter-kommende', size: 'm' }, { id: 'tavla-i-dag', size: 's' }, { id: 'snarveier', size: 's' },
];
export const DEFAULT_ADMIN = [
  { id: 'kalender-uke', size: 'l' }, { id: 'mine-oppgaver', size: 'm' }, { id: 'forfalte-oppgaver', size: 'm' }, { id: 'moter-kommende', size: 'm' }, { id: 'soknader-frist', size: 'm' },
  { id: 'soknad-steg', size: 's' }, { id: 'alle-oppgaver', size: 'm' }, { id: 'neste-samtale', size: 's' }, { id: 'snarveier', size: 's' },
];
const isAdm = (me, house) => me.superadmin || (me.role === 'admin' && me.house_id === house.id);
export function defaultLayout(me, house) {
  const d = (S.settings().dashDefaults || {});
  const l = isAdm(me, house) ? d.admin || DEFAULT_ADMIN : d.alle || DEFAULT_LAYOUT;
  return JSON.parse(JSON.stringify(l));
}
const lsKey = (house, me) => `hb_pref_${house.id}_${me.email || ''}_dash`;
export async function loadLayout(me, house) {
  try {
    const { data, error } = await sb().from('user_prefs').select('data').eq('house_id', house.id).eq('key', 'dash').maybeSingle();
    if (!error && data && Array.isArray(data.data.items)) return data.data.items;
  } catch { /* tabellen finnes ikke ennå */ }
  try { const l = JSON.parse(localStorage.getItem(lsKey(house, me)) || 'null'); if (Array.isArray(l)) return l; } catch { /* */ }
  return null;
}
export async function saveLayout(me, house, items) {
  try { localStorage.setItem(lsKey(house, me), JSON.stringify(items)); } catch { /* */ }
  const { error } = await sb().from('user_prefs').upsert({ house_id: house.id, key: 'dash', data: { items }, updated_at: new Date().toISOString() }, { onConflict: 'user_id,house_id,key' });
  return !error;
}

/** Tegner ett widget-kort inn i host */
export async function mount(wc, item, all, host) {
  const w = all[item.id]; if (!w) return;
  const dept = item.dept && wc.deps.find((d) => d.id === item.dept);
  if (w.scope === 'avd' && !dept) return;
  const sec = document.createElement('section');
  sec.className = `mt-card wg wg-${item.size || w.sizes[0]}`; sec.dataset.wid = item.id;
  sec.innerHTML = `<div class="dd-h"><h2>${esc(w.titleWeekend && [0, 6].includes(new Date().getDay()) ? w.titleWeekend : w.title)}${dept ? ` <small class="muted">${esc(dept.name)}</small>` : ''}</h2><span class="spacer"></span><span class="dd-act"></span></div><div class="dd-b"><div class="muted">Laster …</div></div>`;
  host.appendChild(sec);
  try { await w.render({ ...wc, dept, size: item.size }, $('.dd-b', sec), $('.dd-act', sec)); } catch (e) { console.error(item.id, e); $('.dd-b', sec).innerHTML = `<p class="muted">Kunne ikke vise: ${esc(e.message || e)}</p>`; }
}
