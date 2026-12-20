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
const monday = () => { const x = new Date(); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const myName = (wc) => (wc.me.display_name || '').trim();
const norm = (s) => String(s || '').trim().toLowerCase();
const isMine = (wc, t) => { const n = norm(myName(wc)); return !!n && (t.who || []).some((w) => norm(w) === n || norm(w) === n.split(/\s+/)[0]); };
const myDeps = (wc) => { const me = people.members().find((m) => norm(m.email) === norm(wc.me.email)); return ((me && me.department_ids) || []).map((id) => wc.deps.find((d) => d.id === id)).filter(Boolean); };
const taskRows = (list) => (list.length ? tasks.dashRows(list) : '<p class="muted">Ingen.</p>');
const bindTasks = (wc, body, redraw) => tasks.bindDash(body, redraw, wc);
const meetTitle = (m, deps) => { const ty = MEETING_TYPES[m.type] || {}; const dep = m.deptId && deps.find((x) => x.id === m.deptId); return m.title || (dep ? `${ty.name} – ${dep.name}` : ty.name || 'Møte'); };

export const WIDGETS = {
  'kalender-uke': {
    title: 'Kalenderen denne uka', sizes: ['m', 'l'], scope: 'hus', desc: 'Avtaler, møter og besøk mandag–fredag, for hele huset eller én avdeling',
    async render(wc, b, act) {
      // piler for å bla i uker; «I dag» går tilbake til denne uka
      let off = 0, from = monday(), items = [], cal = null;
      const load = async () => {
        from = monday(); if (new Date().getDay() % 6 === 0) from.setDate(from.getDate() + 7);  // i helgen: uka som kommer
        from.setDate(from.getDate() + off * 7);
        const to = new Date(from); to.setDate(to.getDate() + 5);
        items = (await cal.itemsBetween(wc, from, to)).filter((x) => x.kind !== 'frist');
      };
      try { cal = await import('./calendar.js'); await load(); } catch (e) { b.innerHTML = '<p class="muted">Kalenderen er ikke satt opp.</p>'; return; }
      const weekNo = (d) => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const dn = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dn); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y) / 864e5 + 1) / 7); };
      const own = myDeps(wc), key = `hb_wg_cal_${wc.me.email || ''}`;
      let scope = localStorage.getItem(key) || 'hus';
      if (scope !== 'hus' && !wc.deps.some((d) => d.id === scope)) scope = 'hus';
      const pick = (own[0] || wc.deps[0] || {}).id;
      // «Kun min avd.» følger hovedavdelingen fra headeren
      let mainId = null; try { const md = (await import('./shell.js')).mainDept(); mainId = md && md.id; } catch { /* */ }
      const mine = () => mainId || pick;
      if (scope !== 'hus') scope = mine();
      // hvem hører til avdelingen: brukere og personkort med avdelingen
      let staff = []; try { staff = (await (await import('./persons.js')).loadPeople(wc.house.id)).list || []; } catch { /* */ }
      const emailsOf = (id) => new Set([...people.members().filter((m) => (m.department_ids || []).includes(id)).map((m) => norm(m.email)), ...staff.filter((p) => (p.department_ids || []).includes(id)).map((p) => norm(p.email))].filter(Boolean));
      const inDept = (it, id, em) => {
        if (it.src === 'mote') { const m = S.listMeetings().find((x) => x.id === it.id); return !!m && (m.deptId === id || m.assignDept === id); }
        const r = it.row || {};
        return Object.keys(r.refs || {}).some((e) => em.has(norm(e))) || (r.attendees || []).some((a) => em.has(norm(a.email)));
      };
      const draw = () => {
        const em = scope === 'hus' ? null : emailsOf(scope);
        const list = em ? items.filter((it) => inDept(it, scope, em)) : items;
        const days = [...Array(5)].map((_, i) => { const x = new Date(from); x.setDate(from.getDate() + i); return x; });
        const cur = scope !== 'hus' ? scope : mine(), curD = wc.deps.find((d) => d.id === cur);
        const h2 = b.closest('.wg') && b.closest('.wg').querySelector('.dd-h h2');
        if (h2) { const fri = new Date(from); fri.setDate(fri.getDate() + 4); h2.textContent = off === 0 ? (new Date().getDay() % 6 === 0 ? 'Kalenderen neste uke' : 'Kalenderen denne uka') : `Uke ${weekNo(from)} · ${from.getDate()}.–${fri.getDate()}. ${MND[fri.getMonth()].slice(0, 3)}`; }
        const navH = `<span class="wg-wnav"><button type="button" class="wg-wb" data-w="-1" aria-label="Forrige uke" title="Forrige uke">‹</button>${off ? '<button type="button" class="wg-wb wg-today" data-w="0">I dag</button>' : ''}<button type="button" class="wg-wb" data-w="1" aria-label="Neste uke" title="Neste uke">›</button></span>`;
        act.innerHTML = navH + (wc.deps.length ? `<label class="wg-only${scope !== 'hus' ? ' on' : ''}" title="${esc(curD ? 'Bare ' + curD.name : '')}"><span class="wg-onlyl">Kun min avd.</span><span class="pa-sw"><input type="checkbox" class="wg-onlycb" ${scope !== 'hus' ? 'checked' : ''}><i></i></span></label>` : '');
        act.querySelectorAll('[data-w]').forEach((x) => x.onclick = async () => { off = x.dataset.w === '0' ? 0 : off + +x.dataset.w; b.style.opacity = '.5'; try { await load(); } finally { b.style.opacity = ''; } draw(); });
        b.innerHTML = `<div class="wg-cal">${days.map((d) => {
          const k = S.ymd(d), di = list.filter((it) => S.ymd(it.start) === k || (it.allDay && it.start <= d && it.end > d));
          const tm = (it) => (it.allDay ? '' : String(it.start.getHours()).padStart(2, '0') + ':' + String(it.start.getMinutes()).padStart(2, '0'));
          return `<div class="wg-col${k === today() ? ' today' : k < today() ? ' past' : ''}"><a class="wg-ch" href="#/kalender/dag/${k}"><span>${UKEDAG[d.getDay()]}</span><b>${d.getDate()}</b></a>
            <div class="wg-evs">${di.slice(0, 6).map((it) => `<a class="wg-e${it.allDay ? ' ad' : ''}" href="#/kalender/dag/${k}" style="--kc:${esc(cal.KINDS[it.kind].c || '#999')}" title="${esc(tm(it) + ' ' + it.title)}">${tm(it) ? `<time>${tm(it)}</time>` : ''}<span>${esc(it.title)}</span></a>`).join('')}${di.length > 6 ? `<a class="wg-more" href="#/kalender/dag/${k}">+${di.length - 6} til</a>` : ''}${!di.length && k >= today() ? '<span class="wg-none">Ingenting avtalt</span>' : ''}</div></div>`;
        }).join('')}</div>${more('#/kalender', 'Åpne kalenderen')}`;
        const cb = act.querySelector('.wg-onlycb'); if (cb) cb.onchange = () => { scope = cb.checked ? mine() : 'hus'; localStorage.setItem(key, scope); draw(); };
      };
      draw();
    },
  },
  rapport: {
    title: 'Månedsrapporten', sizes: ['s', 'm'], scope: 'hus', desc: 'Hvor langt rapporten har kommet, og fristene',
    async render(wc, b) {
      const { addMonth, thisMonth, ymLabel } = await import('./ui.js');
      const hasText = (bl) => (bl || []).some((x) => !x.skip && (x.text || '').trim());
      const load = async (ym) => {
        const [all, secs, num] = await Promise.all([api.listDepartmentsAll(wc.house.id).catch(() => api.listDepartments(wc.house.id)), api.getMonth(wc.house.id, ym).catch(() => ({})), api.getNumbers(wc.house.id, ym).catch(() => null)]);
        const deps = api.monthDepartments(all, ym, secs);
        return [{ n: 'Statistikk', href: '#/rapport/statistikk', done: !!(num && num.data && num.data.done), wip: !!num }, ...deps.map((d) => ({ n: d.name, href: `#/rapport/avd/${d.id}`, done: !!(secs[d.id] && secs[d.id].done), wip: !!(secs[d.id] && hasText(secs[d.id].blocks)) }))];
      };
      let ym = addMonth(thisMonth(), -1), rows = await load(ym);
      if (rows.every((x) => x.done)) { ym = thisMonth(); rows = await load(ym); }
      const done = rows.filter((x) => x.done).length, pct = Math.round((done / rows.length) * 100);
      const t0 = new Date(); t0.setHours(0, 0, 0, 0);
      const dTxt = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 4), dRep = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 6);
      const left = (d) => Math.round((d - t0) / 864e5);
      const dl = done === rows.length ? 'Ferdig' : left(dTxt) >= 0 ? `Tekstfrist ${dTxt.getDate()}. ${MND[dTxt.getMonth()].slice(0, 3)} (${left(dTxt) === 0 ? 'i dag' : left(dTxt) + (left(dTxt) === 1 ? ' dag' : ' dager')})` : left(dRep) >= 0 ? `Ferdig innen ${dRep.getDate()}. ${MND[dRep.getMonth()].slice(0, 3)} (${left(dRep) === 0 ? 'i dag' : left(dRep) + (left(dRep) === 1 ? ' dag' : ' dager')})` : `${-left(dRep)} ${-left(dRep) === 1 ? 'dag' : 'dager'} over fristen`;
      b.innerHTML = `<div class="wg-rp"><div class="wg-rph"><b>${esc(ymLabel(ym))}</b><span class="${done === rows.length ? 'ok' : left(dRep) < 0 ? 'late' : ''}">${esc(dl)}</span></div>
        <div class="progress-bar"><i style="width:${pct}%"></i></div><small class="muted">${done} av ${rows.length} ferdig</small>
        <div class="wg-rpl">${rows.map((x) => `<a href="${x.href}" class="wg-rpr"><span class="dot-st ${x.done ? 'done' : x.wip ? 'wip' : ''}"></span>${esc(x.n)}<small>${x.done ? 'Ferdig' : x.wip ? 'Påbegynt' : 'Ikke startet'}</small></a>`).join('')}</div></div>${more('#/rapport', 'Til månedsrapporten')}`;
      b.querySelectorAll('a[href^="#/rapport"]').forEach((a) => a.addEventListener('click', () => { try { localStorage.setItem('hb_ym', ym); } catch { /* */ } }));
    },
  },
  nokkeltall: {
    title: 'Nøkkeltall', sizes: ['s', 'm'], scope: 'hus', desc: 'Medlemmer, oppmøte, omvisninger og lunsj forrige måned',
    async render(wc, b) {
      const { addMonth, thisMonth, ymLabel } = await import('./ui.js');
      const st = await import('./stats.js');
      const ym = addMonth(thisMonth(), -1);
      const [cur, prev] = await Promise.all([api.getNumbers(wc.house.id, ym).catch(() => null), api.getNumbers(wc.house.id, addMonth(ym, -1)).catch(() => null)]);
      const pv = prev && prev.data ? (prev.data.final || st.finalValues(prev.data, null)) : null;
      const kv = cur && cur.data ? (cur.data.final || st.finalValues({ ...st.emptyData(), ...cur.data }, pv)) : {};
      const F = Object.fromEntries(st.FIELDS.map((f) => [f.k, f]));
      const k = (key, label) => { const v = kv[key] ?? null, p = pv ? pv[key] : null, dec = (F[key] || {}).dec || 0; const fmt = (x) => (x == null ? '–' : Number(x).toLocaleString('nb-NO', { minimumFractionDigits: dec, maximumFractionDigits: dec })); const d = v != null && p != null ? Math.round((v - p) * 10 ** dec) / 10 ** dec : null; return `<div class="kpi"><span class="muted">${label}</span><b>${fmt(v)}</b>${d ? `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲ +' : '▼ '}${fmt(d)}</span>` : ''}</div>`; };
      b.innerHTML = `<p class="wg-sub">${esc(ymLabel(ym))}</p><div class="kpis">${k('medlemmer', 'Medlemmer')}${k('snitt_total', 'Oppmøtesnitt')}${k('omvisninger', 'Omvisninger')}${k('lunsj', 'Lunsj')}</div>${more('#/rapport/utvikling', 'Utvikling')}`;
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
    title: 'Over fristen', sizes: ['s', 'm'], scope: 'hus', desc: 'Oppgaver med frist som har gått ut',
    render(wc, b) { const draw = () => { const l = S.listTasks().filter((t) => !t.done && t.due && t.due < today() && S.inTaskList(t)).sort((a, x) => a.due.localeCompare(x.due)); b.innerHTML = (l.length ? tasks.dashRows(l.slice(0, 8)) : '<p class="muted">Ingen utløpte oppgaver.</p>') + more('#/oppgaver', 'Til oppgaver'); bindTasks(wc, b, draw); }; draw(); },
  },
  'min-avdeling-oppgaver': {
    title: 'Oppgaver i avdelingen min', sizes: ['s', 'm'], scope: 'hus', desc: 'Åpne oppgaver for hovedavdelingen din',
    render(wc, b) { const d = myDeps(wc)[0]; if (!d) { b.innerHTML = '<p class="muted">Du er ikke koblet til en avdeling ennå.</p>'; return; } const draw = () => { const l = S.listTasks().filter((t) => !t.done && tasks.taskInDept(t, d) && S.inTaskList(t)).sort((a, x) => (a.due || '9').localeCompare(x.due || '9')); b.innerHTML = `<p class="wg-sub">${esc(d.name)}</p>${taskRows(l.slice(0, 8))}${more(`#/avd/${d.id}`, `Til ${d.name}`)}`; bindTasks(wc, b, draw); }; draw(); },
  },
  'moter-kommende': {
    title: 'Kommende møter', sizes: ['s', 'm'], scope: 'hus', desc: 'Fellesmøter og møter for avdelingene dine',
    async render(wc, b) {
      const FM = await import('./freemeet.js').catch(() => null);
      try { S.ensureUpcoming(); } catch { /* */ }   // neste husmøte og standardmøte finnes alltid
      const mine = new Set(myDeps(wc).map((d) => d.id));
      const l = S.listMeetings().filter((m) => m.date >= today() && m.status !== 'done' && (m.type === 'hus' || m.type === 'standard' || !mine.size || mine.has(m.deptId) || mine.has(m.assignDept) || ['fri', 'teams'].includes(m.type))).slice(0, 8);
      const snip = (m) => {
        if (['fri', 'teams'].includes(m.type) && FM) return (m.status === 'live' ? 'pågår nå · ' : '') + FM.cardInfo(m);
        const n = (m.saker || []).filter((x) => !x.adhoc).length + (S.inboxFor ? S.inboxFor(m).length : 0);
        const std = (m.stds || []).map((x) => (x && typeof x === 'object' ? x.n : x)).filter(Boolean);
        const bits = [n ? `${n} sak${n === 1 ? '' : 'er'}` : '', m.type === 'standard' ? (std.length ? `standard ${std.join(', ')}` : 'ingen standard valgt') : '', m.status === 'live' ? 'pågår nå' : ''].filter(Boolean);
        const txt = String(m.desc || m.purpose || m.minutes || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        return bits.join(' · ') || (txt ? txt.split(' ').slice(0, 10).join(' ') + (txt.split(' ').length > 10 ? ' …' : '') : 'Ingen saker ennå');
      };
      const draw = () => {
        b.innerHTML = l.map((m) => {
          const d = pd(m.date), isToday = m.date === today();
          return `<div class="wm" data-m="${m.id}" data-pin-kind="meeting" data-pin-id="${m.id}" data-pin-title="${esc(meetTitle(m, wc.deps))}">
            <a class="wm-h" href="#/moter/m/${m.id}${m.status === 'live' ? '' : '/plan'}"><span class="wm-d${isToday ? ' today' : ''}"><b>${d.getDate()}</b>${MND[d.getMonth()].slice(0, 3)}</span><span class="wm-t"><b>${esc(meetTitle(m, wc.deps))}</b><small>${isToday ? 'I dag' : UKEDAG[d.getDay()]}${m.time ? ' kl. ' + esc(m.time) : ''} · ${esc(snip(m))}</small></span></a>
            <button type="button" class="wm-k" aria-label="Valg for møtet" title="Valg"><i></i><i></i><i></i></button>
          </div>`;
        }).join('') || '<p class="muted">Ingen planlagte møter.</p>';
        b.insertAdjacentHTML('beforeend', more('#/moter', 'Til møter'));
        b.querySelectorAll('.wm-k').forEach((k) => k.onclick = (e) => {
          e.preventDefault(); e.stopPropagation();
          document.querySelectorAll('.wm-pop').forEach((x) => x.remove());
          const row = k.closest('.wm'), m = l.find((x) => x.id === row.dataset.m), isToday = m.date === today();
          const pop = document.createElement('div'); pop.className = 'hd-pop wm-pop'; pop.setAttribute('role', 'menu');
          pop.innerHTML = `<a class="hp-i" href="#/moter/m/${m.id}/plan">Åpne planen</a>${isToday ? `<a class="hp-i" href="#/moter/m/${m.id}">Start møtet</a>` : ''}<a class="hp-i" href="#/sak/${wc.house.id}">Meld inn sak</a><div class="hp-sep"></div><button type="button" class="hp-i" data-pin>Sett på tavla …</button>`;
          document.body.appendChild(pop);
          const r = k.getBoundingClientRect(); pop.style.top = (r.bottom + 4) + 'px'; pop.style.left = Math.max(8, r.right - pop.offsetWidth) + 'px';
          pop.querySelector('[data-pin]').onclick = async () => { pop.remove(); (await import('./board.js')).pinDialog({ kind: 'meeting', id: m.id, title: meetTitle(m, wc.deps) }); };
          pop.addEventListener('click', (ev) => { if (ev.target.closest('a')) pop.remove(); });
          setTimeout(() => document.addEventListener('pointerdown', function off(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('pointerdown', off); } }), 0);
        });
      };
      draw();
    },
  },
  snarveier: {
    title: 'Avdelingene mine', sizes: ['s', 'm'], scope: 'hus', desc: 'Snarveier til avdelingene du hører til',
    render(wc, b) { const ds = myDeps(wc).length ? myDeps(wc) : wc.deps; b.innerHTML = `<div class="wg-short">${ds.map((d) => `<a href="#/avd/${d.id}">${esc(d.name)}</a>`).join('') || '<span class="muted">Ingen avdelinger.</span>'}</div>`; },
  },
  'tavla-i-dag': {
    title: 'På tavla i dag', sizes: ['s', 'm'], scope: 'hus', desc: 'Det som står på tavla i dag: påminnelser, husplan og bursdager',
    async render(wc, b) { const tv = await import('./tavla.js'); b.innerHTML = (await tv.todayHtml(wc)) + more('#/tavla', 'Se hele tavla'); },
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
  // DIALOG (020)
  'bor-kontaktes': {
    title: 'Bør kontaktes', sizes: ['s', 'm'], scope: 'hus', admin: true, desc: 'Bedrifter og personer med «Hold kontakt» som snart eller allerede skulle vært kontaktet (bare for ledere)',
    async render(wc, b) { if (!isAdm(wc.me, wc.house)) { b.innerHTML = '<p class="muted">Bare for administratorer.</p>'; return; } const D = await import('./dialog.js'); const draw = () => { b.innerHTML = D.dueHtml(6) + more('#/kontakter/folg-opp', 'Alle som bør følges opp'); D.bindDue(b, { me: wc.me, house: wc.house, deps: wc.deps }, draw); }; draw(); },
  },
  'neste-samtale': {
    title: 'Neste å snakke med', sizes: ['s', 'm'], scope: 'hus', soon: true, desc: 'Kommer når medlemsrollen og samtykke er på plass',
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
  { id: 'kalender-uke', size: 'l' }, { id: 'moter-kommende', size: 'm' }, { id: 'mine-oppgaver', size: 'm' }, { id: 'rapport', size: 'm' }, { id: 'tavla-i-dag', size: 'm' },
];
export const DEFAULT_ADMIN = [
  // UX 20.12: «I dag på huset» øverst ved siden av kalenderen – det er det daglig leder ser etter først
  { id: 'kalender-uke', size: 'l' }, { id: 'tavla-i-dag', size: 'm' }, { id: 'moter-kommende', size: 'm' }, { id: 'mine-oppgaver', size: 'm' }, { id: 'rapport', size: 's' }, { id: 'nokkeltall', size: 's' },
  { id: 'forfalte-oppgaver', size: 'm' }, { id: 'soknader-frist', size: 'm' }, { id: 'soknad-steg', size: 's' }, { id: 'bor-kontaktes', size: 's' },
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
