// Avdelinger: eget dashbord og eget avdelingskort for hver avdeling.
//
// Ruter: #/avd/<id> (dashbord) · #/avd/<id>/kort (avdelingskort) · #/avd/<id>/<modul>[/<id>] (helside for en modul)
//        #/avd/tildel (tildel møter og besøk til avdeling/vert)
//
// Dashbordet bygges av moduler. Hvilke moduler en avdeling har, og i hvilken rekkefølge, bestemmes av admin
// eller avdelingsadmin på avdelingskortet (lagres i meet_settings: settings.depts[id]). Hver person kan i tillegg
// skjule moduler for seg selv (lagres i nettleseren).
import * as api from './api.js';
import * as S from './meetstore.js';
import * as people from './people.js';
import * as tasks from './tasks.js';
import { MEETING_TYPES } from './meetconfig.js';
import { loadPeople, daysShort, openPerson } from './persons.js';
import { $, $$, esc, toast, uid, MND, masonry } from './ui.js';
import * as kitchen from './kitchen.js';
import * as grants from './grants.js';
import * as faults from './faults.js';
import { can, dashLocked } from './perms.js';
import { deptIcon, ICONS, iconKey } from './depticons.js';
import * as SS from './somestats.js'; // SOME-STATISTIKK (tillegg, kan fjernes: se SOME.md)

const sb = () => api.client();
let ctx = null;

// ---------- moduler ----------
export const MODULES = {
  kalender: { name: 'Denne uka', desc: 'Møter og frister for avdelingen denne uka' },
  oppgaver: { name: 'Oppgaver', desc: 'Åpne oppgaver for avdelingen' },
  notater: { name: 'Notater', desc: 'Notater merket med avdelingen' },
  moter: { name: 'Møter', desc: 'Kommende møter og møtehistorikk' },
  kontakter: { name: 'Kontaktpersoner', desc: 'Kontakter merket med avdelingen' },
  personer: { name: 'Folk i avdelingen', desc: 'Ansatte og brukere som hører til avdelingen' },
  prosjekter: { name: 'Prosjekter', desc: 'Prosjekter som hører til avdelingen' },
  innkjop: { name: 'Innkjøp', desc: 'Ønsker og innkjøp for avdelingen' },
  ukesmeny: { name: 'Ukesmeny', desc: 'Planlegg ukas meny (kjøkken)' },
  oppskrifter: { name: 'Oppskrifter', desc: 'Oppskrifter med allergener, bilde og stjerner (kjøkken)' },
  soknader: { name: 'Søknader', desc: 'Søknadsprosesser med status, kontakter og logg' },
  some: { name: 'Sosiale medier', desc: 'Kanaler og hvor lenge siden siste post' },
  besok: { name: 'Besøk og no-show', desc: 'Ikke møtt til omvisning og besøksdager' },
  podcast: { name: 'Podcast og serier', desc: 'Faste prosjekter med episoder' },
  nettside: { name: 'Nettside', desc: 'Lenke til statistikk for nettsiden' },
  feil: { name: 'Feil og mangler', desc: 'Meldinger om feil og mangler i huset (QR-kode)' },
};
const DEFAULTS = {
  kjokken: ['ukesmeny', 'oppskrifter', 'innkjop', 'oppgaver', 'notater', 'moter', 'kontakter', 'personer'],
  sokolog: ['kalender', 'soknader', 'kontakter', 'moter', 'notater', 'prosjekter', 'oppgaver', 'personer'],
  nord: ['oppgaver', 'some', 'besok', 'prosjekter', 'podcast', 'nettside', 'kontakter', 'notater', 'moter', 'personer'],
  drift: ['feil', 'kalender', 'oppgaver', 'innkjop', 'kontakter', 'moter', 'notater', 'personer'],
  jobb: ['kalender', 'oppgaver', 'notater', 'moter', 'kontakter', 'personer'],
  annen: ['kalender', 'oppgaver', 'notater', 'moter', 'kontakter', 'prosjekter', 'innkjop', 'personer'],
};
/** Hvilke typer avdeling navnet passer med (en avdeling kan være flere, f.eks. «Kjøkken og drift») */
const keysOf = (name) => {
  const n = (name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const out = [];
  if (/kj.kken|kjokken|kitchen|kantine/.test(n)) out.push('kjokken');
  if (/s.kolog|sokolog/.test(n)) out.push('sokolog');
  if (/n.rd|nord/.test(n)) out.push('nord');
  if (/drift|vaktmest/.test(n)) out.push('drift');
  if (/jobb|studie|utdann/.test(n)) out.push('jobb');
  return out.length ? out : ['annen'];
};
/** Funksjonspakkene avdelingen har (velges på avdelingen fra 017; før det gjettes de fra navnet) */
export const PACKS = {
  kjokken: { name: 'Kjøkken', desc: 'Oppskrifter og ukesmeny' },
  drift: { name: 'Drift', desc: 'Feil og mangler med QR-skjema' },
  sokolog: { name: 'Søknader', desc: 'Søknadsprosesser og kontaktlogg' },
  nord: { name: 'Kommunikasjon', desc: 'Sosiale medier, besøk og no-show, podcast, nettside' },
  jobb: { name: 'Jobb og studie', desc: 'Kalender og oppgaver først' },
};
export const packsOf = (d) => (Array.isArray(d.packs) ? (d.packs.length ? d.packs.filter((k) => DEFAULTS[k]) : ['annen']) : keysOf(d.name));
const defaultsFor = (d) => { const ks = packsOf(d).length ? packsOf(d) : ['annen']; const order = []; const lists = ks.map((k) => DEFAULTS[k]); for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) for (const l of lists) if (l[i] && !order.includes(l[i])) order.push(l[i]); return order; };
const dset = (id) => { const st = S.settings(); st.depts = st.depts || {}; st.depts[id] = st.depts[id] || {}; return st.depts[id]; };
export const deptModules = (d) => { const c = (S.settings().depts || {})[d.id]; return (c && Array.isArray(c.modules) && c.modules.length ? c.modules : defaultsFor(d)).filter((k) => MODULES[k]); };
const prefKey = (d) => `hb_dept_${d.id}_${(ctx.me.email || ctx.me.id || '')}`;
const myHidden = (d) => { if (dashLocked(ctx.me)) return []; try { return JSON.parse(localStorage.getItem(prefKey(d)) || '{}').hide || []; } catch { return []; } };
const setHidden = (d, hide) => { try { localStorage.setItem(prefKey(d), JSON.stringify({ hide })); } catch { /* */ } };
const isAdmin = () => ctx.me.superadmin || (ctx.me.role === 'admin' && ctx.me.house_id === ctx.house.id);
const isDeptAdmin = (d) => isAdmin() || ((dset(d.id).admins || []).includes((ctx.me.email || '').toLowerCase()));
const isStaff = () => ctx.me.superadmin || ctx.me.role !== 'medlem';

const today = () => S.ymd(new Date());
const pd = (s) => S.parseDay(s);
const dmy = (s) => { const d = pd(s); return `${d.getDate()}. ${MND[d.getMonth()].slice(0, 3)}`; };
const UKEDAG = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const meetingOf = (m, d) => (m.type === 'avd' && m.deptId === d.id) || m.assignDept === d.id;
const meetTitle = (m, deps) => { const ty = MEETING_TYPES[m.type] || {}; const dep = m.deptId && deps.find((x) => x.id === m.deptId); return m.title || (dep ? `${ty.name} – ${dep.name}` : ty.name || 'Møte'); };
const taskTitle = (t) => (t.title || '').trim() || (t.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || '(uten tittel)';

// ---------- inngang ----------
let ctx0 = null;
export async function show(c) {
  ctx0 = c; ctx = { ...c };
  ctx.root.innerHTML = '<div class="loading">Laster …</div>';
  await S.load(ctx.house.id);
  ctx.deps = await tasks.loadDeps(ctx.house.id);
  await loadPeople(ctx.house.id, true);
  const [, , id, sub, param] = (location.hash.split('?')[0] || '').split('/');
  if (id === 'tildel') return renderAssign();
  if (id === 'endre') return (await import('./deptadmin.js')).show(ctx, sub);  // endre avdelinger (017)
  const d = ctx.deps.find((x) => x.id === id);
  if (!d) { ctx.root.innerHTML = '<div class="mt"><p class="muted">Fant ikke avdelingen.</p><a href="#/">Til oversikten</a></div>'; return; }
  // FANER: avdelingsnavnet og fanene ligger fast øverst; innholdet tegnes i #dpt-body
  const tabs = deptTabs(d);
  const cur = TAB_OF[sub] || (tabs.some((t) => t[0] === sub) ? sub : 'idag');
  ctx.root.innerHTML = `<div class="mt dpt dpt-tabbed">${head(d)}
    <div class="seg dpt-tabs" role="tablist">${(() => {
      // UX 19.12: de viktigste fanene vises, resten under «Mer ▾» (valgt fane vises alltid)
      const MAIN = new Set(['idag', 'kalender', 'oppgaver', 'beskjeder', ...packsOf(d).flatMap((k) => (PACK_TABS[k] || []).map((t) => t[0]))]);
      const a = ([k, l]) => `<a href="#/avd/${d.id}${k === 'idag' ? '' : '/' + k}" class="${cur === k ? 'on' : ''}">${esc(l)}</a>`;
      const vis = tabs.filter(([k]) => MAIN.has(k) || k === cur), more = tabs.filter(([k]) => !MAIN.has(k) && k !== cur);
      return vis.map(a).join('') + (more.length ? `<details class="dpt-more"><summary>Mer ▾</summary><div class="dpt-more-pop">${more.map(([k, l]) => `<a href="#/avd/${d.id}/${k}">${esc(l)}</a>`).join('')}</div></details>` : '');
    })()}</div>
    <label class="dpt-tsel"><span>Viser</span><select aria-label="Velg fane i ${esc(d.name)}">${tabs.map(([k, l]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <div id="dpt-body" class="dpt-body"></div></div>`;
  // UX 20.12: på mobil er fanene en nedtrekksliste («Viser: Oppgaver ▾») i stedet for tre linjer med faner
  { const sel = $('.dpt-tsel select', ctx.root); if (sel) sel.onchange = () => { location.hash = `#/avd/${d.id}${sel.value === 'idag' ? '' : '/' + sel.value}`; }; }
  ctx.root = $('#dpt-body');
  const hc = { ...ctx, dept: d, back: `#/avd/${d.id}`, isStaff: isStaff() };
  if (sub === 'kort') return renderCard(d);
  if (sub === 'oppskrifter') return kitchen.renderRecipes(hc, param);
  if (sub === 'oppskrift') return kitchen.renderRecipe(hc, param);
  if (sub === 'ukesmeny') return kitchen.renderMenu(hc, param);
  if (sub === 'soknader') return grants.renderList(hc, (location.hash.split('?')[1] || ''));
  if (sub === 'soknadsmaler') return grants.renderTemplates(hc);
  if (sub === 'soknad') return grants.renderGrant(hc, param);
  if (sub === 'feil') return faults.renderList(hc);
  if (sub === 'rom') return faults.renderRooms(hc);
  if (sub === 'oversikt') return renderDash(d); // den gamle modul-oversikten (brukes ikke i fanene lenger)
  if (TABS[sub]) return TABS[sub](d, hc);
  return renderToday(d, hc);
}

// ---------- faner ----------
// I dag først, så sidene fra funksjonspakkene, så det alle avdelinger har.
const PACK_TABS = {
  kjokken: [['ukesmeny', 'Ukesmeny'], ['oppskrifter', 'Oppskrifter']],
  drift: [['feil', 'Feil og mangler']],
  nord: [['some', 'SoMe og idébank'], ['besok', 'Besøk og no-show']],
  sokolog: [['soknader', 'Søknader']],
  jobb: [['laring', 'Læreplaner og MinPlan']],
};
const COMMON_TABS = [['kalender', 'Kalender'], ['oppgaver', 'Oppgaver'], ['faste', 'Faste oppgaver'], ['beskjeder', 'Beskjeder'], ['kontakter', 'Kontakter'], ['prosjekter', 'Prosjekter'], ['notater', 'Notater'], ['regnskap', 'Regnskap'], ['kort', 'Om avdelingen']];
const TAB_OF = { oppskrift: 'oppskrifter', soknad: 'soknader', soknadsmaler: 'soknader', rom: 'feil' };
function deptTabs(d) {
  const out = [['idag', 'I dag']];
  packsOf(d).forEach((k) => (PACK_TABS[k] || []).forEach((t) => { if (!out.some((x) => x[0] === t[0])) out.push(t); }));
  return [...out, ...COMMON_TABS];
}
const fullHc = (d) => ({ ...ctx, dept: d, back: `#/avd/${d.id}`, isStaff: isStaff(), full: true });
/** Kort med tittel, valgfri knapp og innhold som tegnes av fn(body, act) */
async function cards(list) {
  ctx.root.innerHTML = `<div class="dt-grid">${list.map((c, i) => `<section class="mt-card dd-mod dt-c${c.wide ? ' wide' : ''}${c.big ? ' big' : ''}" id="dtc-${i}"><div class="dd-h"><h2>${esc(c.title)}</h2>${c.sub ? `<small class="muted">${esc(c.sub)}</small>` : ''}<span class="spacer"></span><span class="dd-act"></span></div><div class="dd-b"><div class="muted">Laster …</div></div></section>`).join('')}</div>`;
  for (let i = 0; i < list.length; i++) {
    const sec = $(`#dtc-${i}`), body = $('.dd-b', sec), act = $('.dd-act', sec);
    try { await list[i].fn(body, act); } catch (e) { console.error(list[i].title, e); body.innerHTML = `<p class="muted">Kunne ikke vise dette: ${esc(e.message || e)}</p>`; }
  }
  masonry($('.dt-grid', ctx.root));  // murstein (js/ui.js)
}

const cur = { d: null };
/** Viser bare de n første radene i en snutt (resten ligger i fanen) */
function trimList(b, n) { const rows = [...b.querySelectorAll('.dd-task, .dd-row, .wm-r')]; rows.slice(n).forEach((r) => r.remove()); }

// ---------- I dag ----------
async function renderToday(d, hc) {
  cur.d = d;
  const packs = packsOf(d);
  const tday = today(), now = new Date();
  const L = [];
  const tasksCard = { title: 'Oppgaver', fn: async (b, a) => { await RENDER.oppgaver(hc, b, a); trimList(b, 5); } };
  if (packs.includes('kjokken')) L.push({ title: 'Dagens rett', big: true, fn: (b) => todayDish(hc, b) });
  if (packs.includes('nord')) {
    L.push({ title: 'SoMe-aktivitet', fn: (b, a) => RENDER.some(hc, b, a) });
    L.push(tasksCard);
    L.push({ title: 'Faste oppgaver', fn: async (b, a) => { const R = await import('./routines.js'); R.render(b, hc, packs, { compact: true }); a.innerHTML = `<a class="btn sm" href="#/avd/${d.id}/faste">Alle</a>`; } });
    L.push({ title: 'Besøk og no-show', fn: (b, a) => RENDER.besok(hc, b, a) });
  }
  if (packs.includes('drift')) {
    L.push({ title: 'Feil og mangler', fn: (b, a) => faults.modFaults(hc, b, a) });
    L.push({ title: 'Telefonbok for drift', fn: (b) => phoneBook(hc, b) });
  }
  if (packs.includes('sokolog')) {
    L.push({ title: 'Søknader', fn: (b, a) => grants.modGrants(hc, b, a) });
    if (isStaff()) L.push({ title: 'Bør kontaktes', fn: async (b) => { const D = await import('./dialog.js'); b.innerHTML = D.dueHtml(6) + more('#/kontakter/folg-opp', 'Følg opp'); D.bindDue(b, hc, () => renderToday(d, hc)); } });
    L.push({ title: 'Budsjett', sub: 'forhåndsvisning', fn: (b) => budget(b) });
  }
  if (packs.includes('jobb')) L.push({ title: 'Læring', fn: (b) => learnSnip(hc, b) });
  if (!packs.includes('nord')) { const R = await import('./routines.js'); if (R.routinesOf(d, packs).length) L.push({ title: 'Faste oppgaver', fn: (b, a) => { R.render(b, hc, packs, { compact: true }); a.innerHTML = `<a class="btn sm" href="#/avd/${d.id}/faste">Alle</a>`; } }); }
  L.push({ title: `I dag, ${UKEDAG[now.getDay()]} ${now.getDate()}. ${MND[now.getMonth()]}`, fn: (b) => todayCal(hc, b, tday) });
  L.push({ title: 'Beskjeder', fn: async (b) => (await import('./deptmsg.js')).render(b, hc, { limit: 3, more: `#/avd/${d.id}/beskjeder` }) });
  if (!L.includes(tasksCard)) L.push(tasksCard);
  await cards(L);
}
/** Dagens rett med «Start planlegging» (oppskriften: handleliste og fremgangsmåte) */
async function todayDish(hc, b) {
  const d = hc.dept, t = today();
  const m = S.getItem('menu', 'm' + S.ymd((() => { const x = pd(t); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; })()));
  const e = m && m.days && m.days[t];
  const r = e && e.recipeId && S.getItem('recipe', e.recipeId);
  const name = (r && r.title) || (e && e.text) || '';
  if (!name) { b.innerHTML = `<div class="dt-dish none"><p class="muted">Ingen rett er planlagt i dag.</p><a class="btn primary or" href="#/avd/${d.id}/ukesmeny">Planlegg ukesmenyen</a></div>`; return; }
  let img = ''; if (r && r.image) { try { img = (await api.projectImageUrls([r.image]))[r.image] || ''; } catch { /* */ } }
  b.innerHTML = `<div class="dt-dish">${img ? `<img src="${img}" alt="">` : '<span class="dt-noimg" aria-hidden="true">🍽</span>'}
    <div><h3>${esc(name)}</h3>${r ? `<small class="muted">${esc([r.time, r.portions ? r.portions + ' porsjoner' : ''].filter(Boolean).join(' · '))}</small>` : '<small class="muted">Ikke koblet til en oppskrift</small>'}
      <div class="dt-acts">${r ? `<a class="btn primary or" href="#/avd/${d.id}/oppskrift/${r.id}">Start planlegging</a>` : `<a class="btn primary or" href="#/avd/${d.id}/oppskrifter">Lag oppskrift</a>`}<a class="btn" href="#/avd/${d.id}/ukesmeny">Ukesmenyen</a></div>
      <small class="muted">I oppskriften lager du handleliste, ser fremgangsmåten og legger inn bilde når maten er laget.</small></div></div>`;
}
/** Møter og frister i dag for avdelingen */
function todayCal(hc, b, t) {
  const d = hc.dept;
  const ms = S.listMeetings().filter((m) => meetingOf(m, d) && m.date === t).sort((a, x) => (a.time || '').localeCompare(x.time || ''));
  const ts = S.listTasks().filter((x) => !x.done && x.due === t && tasks.taskInDept(x, d));
  b.innerHTML = `${ms.map((m) => `<a class="dd-it mt" href="#/moter/m/${m.id}${m.status === 'done' ? '' : '/plan'}">${esc(m.time || '')} ${esc(meetTitle(m, hc.deps))}</a>`).join('')}
    ${ts.map((x) => `<span class="dd-it tk">Frist i dag: ${esc(taskTitle(x))}</span>`).join('')}
    ${!ms.length && !ts.length ? '<p class="muted">Ingen møter eller frister i dag.</p>' : ''}${more(`#/avd/${d.id}/kalender`, 'Hele uka')}`;
}
/** Telefonbok: kontakter merket med avdelingen som har telefonnummer */
function phoneBook(hc, b) {
  const list = S.listContacts().filter((c) => (c.depts || []).includes(hc.dept.id) && c.phone).sort((a, x) => (a.name || '').localeCompare(x.name || '', 'nb'));
  b.innerHTML = list.map((c) => `<a class="dt-tel" href="tel:${esc(c.phone.replace(/\s/g, ''))}"><span><b>${esc(c.name)}</b><small class="muted">${esc(c.org || '')}</small></span><span class="dt-num">${esc(c.phone)}</span></a>`).join('') || '<p class="muted">Ingen kontakter med telefonnummer er merket med avdelingen. Kryss av avdelingen på kontakten.</p>';
  b.insertAdjacentHTML('beforeend', more(`#/avd/${hc.dept.id}/kontakter`, 'Alle kontakter'));
}
/** Budsjett – forhåndsvisning med oppdiktede tall, til vi vet hva daglig leder vil se */
function budget(b) {
  const rows = [['Lønn og drift', 1840000, 1712000], ['Aktiviteter og arrangement', 120000, 96500], ['Kjøkken og mat', 210000, 201300], ['Innkjøp og utstyr', 85000, 61200]];
  const kr = (n) => n.toLocaleString('nb-NO') + ' kr';
  b.innerHTML = `<div class="dt-demo">Forhåndsvisning med oppdiktede tall. Hva som skal vises, bestemmer daglig leder.</div>
    <table class="dt-bud"><thead><tr><th>Post</th><th>Budsjett</th><th>Brukt</th><th></th></tr></thead><tbody>${rows.map(([n, bu, br]) => { const p = Math.round(br / bu * 100); return `<tr><td>${n}</td><td>${kr(bu)}</td><td>${kr(br)}</td><td><span class="dt-pbar ${p > 95 ? 'hi' : ''}"><i style="width:${Math.min(100, p)}%"></i></span><small>${p} %</small></td></tr>`; }).join('')}</tbody></table>`;
}
function learnSnip(hc, b) {
  b.innerHTML = `<div class="dt-learn"><a class="dt-link" href="https://www.udir.no/laring-og-trivsel/lareplanverket/" target="_blank" rel="noopener"><b>Læreplanverket</b><small>Udir: læreplaner og kompetansemål for alle fag</small></a>
    <a class="dt-link" href="#/avd/${hc.dept.id}/laring"><b>MinPlan</b><small>Kommer – skal avklares</small></a></div>`;
}

/** Husets Vipps (settings.vipps): nummer og eventuelt lenka fra Vipps-QR-koden. Kjøkkenet eier den. */
function vippsCard(hc, b) {
  const v = S.settings().vipps || {};
  const canEdit = hc.isStaff;
  b.innerHTML = `<div class="vp">
    <label>Vippsnummer<input id="vp-n" value="${esc(v.number || '')}" inputmode="numeric" maxlength="12" placeholder="F.eks. 123456" ${canEdit ? '' : 'disabled'}></label>
    <label>Navn i Vipps (valgfritt)<input id="vp-name" value="${esc(v.name || '')}" maxlength="60" placeholder="F.eks. Fontenehuset Sarpsborg" ${canEdit ? '' : 'disabled'}></label>
    <label>Lenke fra Vipps-QR-koden (valgfritt)<input id="vp-l" type="url" value="${esc(v.link || '')}" placeholder="https://qr.vipps.no/…" ${canEdit ? '' : 'disabled'}><small class="muted">Lim inn lenka som ligger i husets Vipps-QR (fra Vipps-portalen, eller skann QR-koden med mobilen og kopier lenka). Da får påmeldingslista en QR-kode som åpner Vipps. Uten lenke vises bare nummeret.</small></label>
    ${canEdit ? '<button class="btn primary or" id="vp-save">Lagre</button>' : ''}</div>`;
  const sv = $('#vp-save', b); if (sv) sv.onclick = () => {
    const n = $('#vp-n', b).value.replace(/\s+/g, ''), l = $('#vp-l', b).value.trim();
    if (n && !/^\d{4,8}$/.test(n)) { toast('Vippsnummeret skal være 4–8 siffer'); return; }
    if (l && !/^https:\/\//.test(l)) { toast('Lenken må starte med https://'); return; }
    const st = S.settings(); st.vipps = { number: n, name: $('#vp-name', b).value.trim(), link: l }; S.saveSettings(); toast('Vipps er lagret');
  };
}
// ---------- fanene alle har ----------
const TABS = {
  async kalender(d) { const hc = fullHc(d); await cards([{ title: 'Denne uka', wide: true, fn: (b) => RENDER.kalender(hc, b) }, { title: 'Møter', wide: true, fn: (b, a) => RENDER.moter(hc, b, a) }]); },
  async oppgaver(d) { const hc = fullHc(d); await cards([{ title: 'Oppgaver', wide: true, fn: (b, a) => RENDER.oppgaver(hc, b, a) }]); },
  async beskjeder(d) { const hc = fullHc(d); await cards([{ title: 'Beskjeder', wide: true, fn: async (b) => (await import('./deptmsg.js')).render(b, hc) }]); },
  async kontakter(d) { const hc = fullHc(d); await cards([{ title: 'Kontakter', wide: true, fn: (b, a) => contactsFull(hc, b, a) }]); },
  async prosjekter(d) { const hc = fullHc(d); await cards([{ title: 'Prosjekter', wide: true, fn: (b, a) => RENDER.prosjekter(hc, b, a) }]); },
  async notater(d) { const hc = fullHc(d); await cards([{ title: 'Notater', wide: true, fn: (b, a) => RENDER.notater(hc, b, a) }]); },
  async regnskap(d) {
    const hc = fullHc(d);
    const L = [{ title: 'Innkjøp', sub: 'i år', wide: true, fn: (b) => spending(hc, b) }, { title: 'Ønsker som venter', fn: (b, a) => RENDER.innkjop(hc, b, a) }, { title: 'Budsjett', sub: 'forhåndsvisning', fn: (b) => budget(b) }];
    if (packsOf(d).includes('kjokken')) L.splice(1, 0, { title: 'Husets Vipps', sub: 'brukes på påmeldingslister for arrangementer', fn: (b) => vippsCard(hc, b) });
    await cards(L);
  },
  // Nørds
  async some(d) {
    const hc = fullHc(d);
    await cards([{ title: 'Sosiale medier', fn: (b, a) => RENDER.some(hc, b, a) }, { title: 'Nettside', fn: (b, a) => RENDER.nettside(hc, b, a) }, { title: 'Idébank', wide: true, fn: async (b) => (await import('./ideas.js')).render(b, hc) }, { title: 'Podcast og serier', wide: true, fn: (b, a) => RENDER.podcast(hc, b, a) }]);
  },
  async faste(d) { const hc = fullHc(d); await cards([{ title: 'Faste oppgaver', sub: 'kryss av når det er gjort – trykk på navnet for å gå dit jobben gjøres', wide: true, fn: async (b) => (await import('./routines.js')).render(b, hc, packsOf(d)) }]); },
  async besok(d) { const hc = fullHc(d); await cards([{ title: 'Besøk og no-show', wide: true, fn: (b, a) => RENDER.besok(hc, b, a) }]); },
  // Jobb og studie
  async laring(d) {
    const hc = fullHc(d);
    await cards([{ title: 'Læreplaner og kompetansemål', fn: (b) => learnSnip(hc, b) },
      { title: 'MinPlan', sub: 'forhåndsvisning', fn: (b) => { b.innerHTML = '<div class="dt-demo">MinPlan skal bli medlemmets egen plan, digital og tilgjengelig hjemmefra. Hva som skal være her, avklares. Det skal bygges med samtykke og innsyn for medlemmet, i tråd med planen mot 1.0.</div>'; } }]);
  },
};
/** Kontakter for avdelingen, med «dager siden kontakt» og rask logg (↻) for ansatte */
async function contactsFull(hc, b) {
  const d = hc.dept, staff = isStaff();
  const D = staff ? await import('./dialog.js') : null;
  const draw = () => {
    const list = S.listContacts().filter((c) => (c.depts || []).includes(d.id)).sort((a, x) => (a.name || '').localeCompare(x.name || '', 'nb'));
    b.innerHTML = list.map((c) => { const last = D ? D.lastContact('contact', c.id) : ''; const days = last ? Math.round((Date.now() - new Date(last)) / 864e5) : null;
      return `<div class="dt-ct"><button type="button" class="dt-ctn" data-open="${c.id}"><b>${esc(c.name || '')}</b><small class="muted">${esc(c.org || '')}</small></button>
        <span class="dd-links">${c.phone ? `<a href="tel:${esc(c.phone.replace(/\s/g, ''))}">${esc(c.phone)}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}</span>
        ${staff ? `<span class="dt-days${days == null ? ' none' : days > 90 ? ' old' : ''}">${days == null ? 'ingen kontakt' : days === 0 ? 'i dag' : `${days} d siden`}</span><button type="button" class="dt-upd" data-upd="${c.id}" title="Registrer kontakt">↻</button>` : ''}</div>`; }).join('')
      || '<p class="muted">Ingen kontakter er merket med avdelingen. Kryss av avdelingen på kontakten under Kontakter.</p>';
    b.insertAdjacentHTML('beforeend', more('#/kontakter', 'Alle kontakter'));
    $$('[data-open]', b).forEach((x) => x.onclick = async () => (await import('./contacts.js')).openContact(hc, x.dataset.open, draw, staff ? 'dialog' : 'info'));
    $$('[data-upd]', b).forEach((x) => x.onclick = () => quickLog(hc, S.getContact(x.dataset.upd), draw));
  };
  draw();
}
/** ↻: rask logg av kontakt (telefon, SMS, e-post, møte) med kort notat */
async function quickLog(hc, c, after) {
  const { popup } = await import('./modal.js');
  const p = popup({ title: `Kontakt med ${c.name}`, size: 's',
    body: `<div class="seg" id="ql-how">${[['telefon', 'Telefon'], ['sms', 'SMS'], ['epost', 'E-post'], ['mote', 'Møte']].map(([k, l], i) => `<button type="button" data-k="${k}" class="${i === 0 ? 'on' : ''}">${l}</button>`).join('')}</div>
      <label style="margin-top:10px">Kort notat (valgfritt)<textarea id="ql-n" rows="3" maxlength="1000" placeholder="Hva gjaldt det? Ikke skriv helseopplysninger."></textarea></label>`,
    foot: '<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Lagre</button>' });
  let how = 'telefon';
  $$('[data-k]', p.body).forEach((x) => x.onclick = () => { how = x.dataset.k; $$('[data-k]', p.body).forEach((y) => y.classList.toggle('on', y === x)); });
  $('[data-x]', p.el).onclick = () => p.forceClose();
  $('[data-ok]', p.el).onclick = () => {
    const at = new Date().toISOString();
    S.saveItem('convo', { id: uid(), type: 'logg', how: how === 'sms' ? 'annet' : how, subject: { telefon: 'Telefon', sms: 'SMS', epost: 'E-post', mote: 'Møte' }[how], note: $('#ql-n', p.body).value.trim(), contactId: c.id, contactIds: [c.id], orgId: c.orgId || null, share: 'org', msgs: [], last: at, by: hc.me.email, byName: hc.me.display_name || hc.me.email, created: S.now() });
    p.forceClose(); toast('Kontakten er registrert'); after && after();
  };
}
/** Innkjøp for avdelingen i år (kjøpt), med sum inkl. mva */
async function spending(hc, b) {
  let items = []; try { items = await api.piList(hc.house.id); } catch { b.innerHTML = '<p class="muted">Innkjøp er ikke satt opp.</p>'; return; }
  const d = hc.dept, y = String(new Date().getFullYear());
  const mine = items.filter((i) => (i.department_id ? i.department_id === d.id : i.department === d.name));
  const bought = mine.filter((i) => i.status === 'kjopt' && String(i.updated_at || i.created_at || '').startsWith(y));
  const inc = (i) => (i.price_ex == null ? 0 : Number(i.price_ex) * 1.25 * (i.quantity || 1));
  const sum = bought.reduce((s2, i) => s2 + inc(i), 0), wish = mine.filter((i) => i.status === 'aktiv').reduce((s2, i) => s2 + inc(i), 0);
  const kr = (n) => Math.round(n).toLocaleString('nb-NO') + ' kr';
  b.innerHTML = `<div class="dt-kpi"><div><small>Kjøpt i år</small><b>${kr(sum)}</b></div><div><small>Ønsker som venter</small><b>${kr(wish)}</b></div><div><small>Antall kjøp</small><b>${bought.length}</b></div></div>
    ${bought.slice(0, 10).map((i) => `<div class="dd-row"><b>${esc(i.name)}</b><small class="muted">${i.price_ex == null ? 'pris ikke satt' : kr(inc(i))}</small></div>`).join('') || '<p class="muted">Ingen kjøp registrert i år.</p>'}
    ${more('#/innkjop/onsker', 'Til ønskelista')}<small class="muted">Beløp inkl. mva. Regnskapet ellers (lønn, tilskudd) er ikke koblet til Kontor.</small>`;
}

function head(d, extra = '') {
  const col = S.deptColor(d.id, ctx.deps);
  return `<div class="dp-head" style="--dc:${col}">
    <div><div class="eyebrow">Avdeling</div><h1 class="mt-h1">${esc(d.name)}</h1>${d.subtitle ? `<p class="sub" style="margin:0">${esc(d.subtitle)}</p>` : ''}</div>
    <span class="spacer"></span>${extra}
  </div>`;
}

async function renderDash(d) {
  const hidden = new Set(myHidden(d));
  const mods = deptModules(d).filter((k) => !hidden.has(k));
  ctx.root.innerHTML = `<div class="dd-over">
    ${dashLocked(ctx.me) ? '' : '<div class="dd-tools"><button class="btn sm" id="dd-cust" title="Skjul moduler for deg selv" data-mob-more="Tilpass oversikten">Tilpass</button></div>'}
    <div class="dd-grid">${mods.map((k) => `<section class="mt-card dd-mod dd-m-${k}" id="dm-${k}"><div class="dd-h"><h2>${esc(MODULES[k].name)}</h2><span class="spacer"></span><span class="dd-act" id="dma-${k}"></span></div><div class="dd-b" id="dmb-${k}"><div class="muted">Laster …</div></div></section>`).join('') || '<p class="muted">Alle moduler er skjult. Trykk «Tilpass».</p>'}</div>
  </div>`;
  if ($('#dd-cust')) $('#dd-cust').onclick = () => customize(d);
  const hc = { ...ctx, dept: d, back: `#/avd/${d.id}`, isStaff: isStaff() };
  for (const k of mods) {
    const body = $(`#dmb-${k}`), act = $(`#dma-${k}`);
    try { await RENDER[k](hc, body, act); } catch (e) { console.error(k, e); body.innerHTML = `<p class="muted">Kunne ikke vise modulen: ${esc(e.message || e)}</p>`; }
  }
}

function customize(d) {
  const all = deptModules(d), hidden = new Set(myHidden(d));
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg';
  bg.innerHTML = `<div class="pu-modal dd-modal"><h2 style="margin-top:0">Tilpass for deg</h2><p class="muted">Skjul moduler du ikke bruker. Det gjelder bare deg. Avdelingens oppsett endres på avdelingskortet.</p>
    ${all.map((k) => `<label class="check dd-ck"><input type="checkbox" data-k="${k}" ${hidden.has(k) ? '' : 'checked'}> ${esc(MODULES[k].name)} <small class="muted">${esc(MODULES[k].desc)}</small></label>`).join('')}
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-x>Avbryt</button><button class="btn primary or" data-ok>Bruk</button></div></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  $('[data-x]', bg).onclick = close;
  $('[data-ok]', bg).onclick = () => { setHidden(d, $$('[data-k]', bg).filter((c) => !c.checked).map((c) => c.dataset.k)); close(); renderDash(d); };
}

// ---------- generelle moduler ----------
const more = (href, label = 'Se alle') => `<a class="dd-more" href="${href}">${esc(label)} ›</a>`;
export const RENDER = {
  async kalender(hc, b) {
    const d = hc.dept, mon = (() => { const x = new Date(); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; })();
    const days = [...Array(7)].map((_, i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); return S.ymd(x); });
    const ms = S.listMeetings().filter((m) => meetingOf(m, d) && days.includes(m.date));
    const ts = S.listTasks().filter((t) => !t.done && t.due && days.includes(t.due) && tasks.taskInDept(t, d));
    const menu = packsOf(d).includes('kjokken') ? kitchen.weekMenu(days) : {};
    b.innerHTML = `<div class="dd-week">${days.map((day) => {
      const dm = ms.filter((m) => m.date === day), dt = ts.filter((t) => t.due === day);
      const isT = day === today(), wk = [0, 6].includes(pd(day).getDay());
      if (wk && !dm.length && !dt.length) return '';
      return `<div class="dd-day${isT ? ' today' : ''}"><b>${UKEDAG[pd(day).getDay()]} ${pd(day).getDate()}.</b>
        ${menu[day] ? `<span class="dd-it menu">🍽 ${esc(menu[day])}</span>` : ''}
        ${dm.map((m) => `<a class="dd-it mt" href="#/moter/m/${m.id}${m.status === 'done' ? '' : '/plan'}" data-pin-kind="meeting" data-pin-id="${m.id}" data-pin-title="${esc(meetTitle(m, hc.deps))}" data-pin-dept="${hc.dept.id}">${esc(m.time || '')} ${esc(meetTitle(m, hc.deps))}</a>`).join('')}
        ${dt.map((t) => `<span class="dd-it tk">Frist: ${esc(taskTitle(t))}</span>`).join('')}
        ${!dm.length && !dt.length && !menu[day] ? '<span class="muted dd-none">–</span>' : ''}</div>`;
    }).join('')}</div>${more('#/kalender', 'Åpne kalenderen')}`;
  },
  async oppgaver(hc, b, act) {
    const d = hc.dept;
    const list = S.listTasks().filter((t) => !t.done && tasks.taskInDept(t, d) && S.inTaskList(t)).sort((a, x) => (a.due || '9').localeCompare(x.due || '9'));
    b.innerHTML = list.slice(0, hc.full ? 999 : 8).map((t) => `<label class="dd-task" data-nid="task:${t.id}" data-pin-kind="task" data-pin-id="${t.id}" data-pin-title="${esc(taskTitle(t))}" data-pin-dept="${hc.dept.id}"><input type="checkbox" data-done="${t.id}"><span>${esc(taskTitle(t))}</span>${t.due ? `<small class="${t.due < today() ? 'late' : ''}">${dmy(t.due)}</small>` : ''}</label>`).join('') || '<p class="muted">Ingen åpne oppgaver.</p>';
    b.insertAdjacentHTML('beforeend', more('#/oppgaver', list.length > 8 ? `Alle ${list.length} oppgaver` : 'Til oppgaver'));
    act.innerHTML = '<a class="btn sm" href="#/oppgaver">+ Ny</a>';
    $$('[data-done]', b).forEach((c) => c.onchange = () => { const t = S.getTask(c.dataset.done); if (!t) return; t.done = true; t.doneAt = S.now(); S.saveTask(t); toast('Oppgaven er fullført'); c.closest('.dd-task').classList.add('done'); });
  },
  async notater(hc, b, act) {
    const d = hc.dept;
    const list = S.listNotes().filter((n) => (n.depts || []).includes(d.id)).slice(0, hc.full ? 999 : 6);
    b.innerHTML = list.map((n) => `<a class="dd-row" data-nid="note:${n.id}" href="#/notater/n/${n.id}"><b>${esc(n.title || 'Uten tittel')}</b><small class="muted">${esc(n.desc || '')}</small></a>`).join('') || '<p class="muted">Ingen notater merket med avdelingen ennå.</p>';
    b.insertAdjacentHTML('beforeend', more('#/notater', 'Alle notater'));
    act.innerHTML = `<a class="btn sm" href="#/notater/n/ny?avd=${d.id}">+ Nytt notat</a>`;
  },
  async moter(hc, b, act) {
    const d = hc.dept;
    const mine = S.listMeetings().filter((m) => meetingOf(m, d));
    const up = mine.filter((m) => m.date >= today() && m.status !== 'done').sort((a, x) => (a.date + a.time).localeCompare(x.date + x.time)).slice(0, hc.full ? 50 : 3);
    const done = mine.filter((m) => m.status === 'done').sort((a, x) => x.date.localeCompare(a.date)).slice(0, hc.full ? 50 : 5);
    const row = (m) => `<a class="dd-row" href="#/moter/m/${m.id}${m.status === 'done' ? '' : '/plan'}" data-pin-kind="meeting" data-pin-id="${m.id}" data-pin-title="${esc(meetTitle(m, hc.deps))}" data-pin-dept="${hc.dept.id}"><b>${esc(meetTitle(m, hc.deps))}</b><small class="muted">${UKEDAG[pd(m.date).getDay()]} ${dmy(m.date)}${m.time ? ' kl. ' + esc(m.time) : ''}</small></a>`;
    b.innerHTML = `<h3 class="dd-sub">Kommende</h3>${up.map(row).join('') || '<p class="muted">Ingen planlagte møter.</p>'}<h3 class="dd-sub">Historikk</h3>${done.map(row).join('') || '<p class="muted">Ingen avholdte møter ennå.</p>'}`;
    act.innerHTML = '<button class="btn sm" id="dm-newmeet">+ Nytt møte</button>';
    $('#dm-newmeet').onclick = () => {
      const m = S.newMeeting('fri', today(), { title: `Møte – ${d.name}`, assignDept: d.id, blocks: [{ id: uid(), kind: 'notat', title: 'Notat' }], images: [], teamsUrl: '' });
      S.saveMeeting(m); ctx.go(`#/moter/m/${m.id}/plan`);
    };
  },
  async kontakter(hc, b) {
    const d = hc.dept;
    const list = S.listContacts().filter((c) => (c.depts || []).includes(d.id));
    b.innerHTML = list.slice(0, hc.full ? 999 : 8).map((c) => `<div class="dd-row"><b>${esc(c.name || '')}</b><small class="muted">${esc(c.org || '')}</small><span class="dd-links">${c.phone ? `<a href="tel:${esc(c.phone.replace(/\s/g, ''))}">${esc(c.phone)}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}</span></div>`).join('') || '<p class="muted">Ingen kontakter er merket med avdelingen. Kryss av avdelingen på kontakten under Kontakter.</p>';
    b.insertAdjacentHTML('beforeend', more('#/kontakter', 'Alle kontakter'));
  },
  async personer(hc, b) {
    const d = hc.dept;
    const { list } = await loadPeople(hc.house.id);
    const ps = (list || []).filter((p) => p.active && (p.department_ids || []).includes(d.id));
    const users = people.members().filter((u) => (u.department_ids || []).includes(d.id) && !ps.some((p) => p.email === (u.email || '').toLowerCase()));
    b.innerHTML = ps.map((p) => `<button type="button" class="dd-row dd-person" data-p="${p.id}"><b>${esc(p.full_name)}</b><small class="muted">${esc([p.title, p.staff_type === 'generalist' ? 'Generalist' : '', daysShort(p.workdays)].filter(Boolean).join(' · '))}</small>${p.phone_work ? `<span class="dd-links"><span>${esc(p.phone_work)}</span></span>` : ''}</button>`).join('')
      + users.map((u) => `<div class="dd-row"><b>${esc(u.display_name || u.email)}</b><small class="muted">Bruker i Kontor – mangler personkort</small></div>`).join('') || '<p class="muted">Ingen er koblet til avdelingen ennå.</p>';
    $$('[data-p]', b).forEach((x) => x.onclick = () => openPerson(hc, ps.find((p) => p.id === x.dataset.p), hc.deps, () => renderDash(d)));
    b.insertAdjacentHTML('beforeend', more('#/kontakter/ansatte', 'Alle ansatte'));
  },
  async prosjekter(hc, b, act) {
    const d = hc.dept;
    const list = S.listProjects().filter((p) => p.dept === d.id && p.status !== 'ferdig');
    b.innerHTML = list.map((p) => `<a class="dd-row" href="#/prosjekter/p/${p.id}"><b>${esc(p.title || 'Uten navn')}</b><small class="muted">${esc(p.desc || '')}</small></a>`).join('') || '<p class="muted">Ingen prosjekter. Velg avdeling øverst i et prosjekt for å koble det hit.</p>';
    b.insertAdjacentHTML('beforeend', more('#/prosjekter', 'Alle prosjekter'));
    act.innerHTML = '<button class="btn sm" id="dp-newp">+ Nytt</button>';
    $('#dp-newp').onclick = () => { const p = S.saveProject({ id: uid(), title: '', desc: '', type: 'vanlig', status: 'arbeid', unit: 'Episode', dept: d.id, doc: [{ id: uid(), t: 'tekst', html: '' }], contacts: [], images: [], episodes: [], by: ctx.me.email }); ctx.go(`#/prosjekter/p/${p.id}`); };
  },
  async innkjop(hc, b, act) {
    const d = hc.dept;
    let items = [];
    try { items = (await api.piList(hc.house.id)).filter((i) => i.department === d.name && i.status === 'aktiv'); } catch { b.innerHTML = '<p class="muted">Innkjøp er ikke satt opp.</p>'; return; }
    items.sort((a, x) => (x.priority || 0) - (a.priority || 0));
    b.innerHTML = items.slice(0, hc.full ? 999 : 6).map((i) => `<div class="dd-row"><b>${esc(i.name)}</b><small class="muted">Prioritet ${i.priority}${i.quantity > 1 ? ` · ${i.quantity} stk` : ''}</small></div>`).join('') || '<p class="muted">Ingen aktive ønsker for avdelingen.</p>';
    b.insertAdjacentHTML('beforeend', more('#/innkjop/onsker', items.length > 6 ? `Alle ${items.length}` : 'Til ønskelista'));
    act.innerHTML = '<button class="btn sm" id="dp-newpu">+ Legg til</button>';
    $('#dp-newpu').onclick = () => { try { sessionStorage.setItem('hb_pu_new_dept', d.name); } catch { /* */ } ctx.go('#/innkjop/onsker'); };
  },
  async podcast(hc, b, act) {
    const d = hc.dept;
    const list = S.listProjects().filter((p) => p.type === 'fast' && p.status !== 'ferdig' && (p.dept === d.id || /podcast|pod/i.test(p.title || '')));
    b.innerHTML = list.map((p) => { const eps = (p.episodes || []); const next = eps.filter((e) => e.status !== 'publisert' && e.status !== 'ferdig').length; return `<a class="dd-row" href="#/prosjekter/p/${p.id}"><b>${esc(p.title || 'Uten navn')}</b><small class="muted">${eps.length} ${esc(p.unit || 'episoder')}${next ? ` · ${next} under arbeid` : ''}</small></a>`; }).join('') || '<p class="muted">Ingen podcast eller serie ennå.</p>';
    act.innerHTML = '<button class="btn sm" id="dp-newpod">+ Ny serie</button>';
    $('#dp-newpod').onclick = () => { const p = S.saveProject({ id: uid(), title: 'Podcast', desc: '', type: 'fast', unit: 'Episode', status: 'fast', dept: d.id, doc: [{ id: uid(), t: 'tekst', html: '' }], contacts: [], images: [], episodes: [], by: ctx.me.email }); ctx.go(`#/prosjekter/p/${p.id}`); };
  },
  async some(hc, b, act) {
    const d = hc.dept, cfg = dset(d.id); cfg.some = cfg.some || [];
    let ss = { stats: {}, daily: {} };  // SOME-STATISTIKK (tillegg, js/somestats.js)
    const draw = () => {
      const age = (x) => { const l = SS.lastPost(x, ss.stats[x.id]); return l ? Math.round((pd(today()) - pd(l)) / 864e5) : null; };
      b.innerHTML = `<div class="ss-list">${cfg.some.map((x, i) => { const a = age(x), st = ss.stats[x.id], auto = SS.isAuto(x), live = auto && st && st.last_post;
        const lk = (inner, cls) => x.url ? `<a class="${cls}" href="${esc(x.url)}" target="_blank" rel="noopener" title="Åpne ${esc(x.name)}">${inner}</a>` : `<span class="${cls}">${inner}</span>`;
        const conn = SS.needsLogin(x) && isAdmin() && ss.status ? (((ss.status[SS.platformOf(x)] || {}).connected) ? (hc.full ? `<button class="linkbtn ss-dis" data-dis="${SS.platformOf(x)}">Koble fra ${esc(SS.platformName(x))}</button>` : '') : `<button class="btn sm ss-con" data-con="${SS.platformOf(x)}">Koble til ${esc(SS.platformName(x))}</button>`) : '';
        return `<div class="ss-row ${a == null ? '' : a <= 3 ? 'ok' : a <= 7 ? 'warn' : 'late'}" data-i="${i}" ${hc.isStaff ? 'draggable="true"' : ''}>
          ${hc.isStaff ? '<span class="ss-grip" title="Dra for å flytte" aria-hidden="true">⋮⋮</span>' : ''}
          ${lk(SS.iconHtml(x, 32), 'ss-icl')}<div class="ss-main">${lk(`<b>${esc(x.name)}</b>`, 'ss-name')}
            ${auto && !(conn && st && /ikke koblet til/i.test(st.error || '') && st.followers == null) ? SS.statsLine(x, st, ss.daily[x.id]) : ''}${conn}${hc.full ? SS.latestHtml(st) : ''}</div>
          <span class="ss-age" title="${a == null ? 'Ingen post registrert' : `Siste post for ${a} dager siden`}">${a == null ? '–' : `${a} d`}</span>
          ${hc.isStaff ? `${live ? '' : `<button class="icon ss-post" data-post="${i}" title="Postet i dag" aria-label="Postet i dag">✓</button>`}<button class="icon ss-rm" data-rm="${i}" title="Fjern kanalen" aria-label="Fjern">×</button>` : ''}
        </div>`; }).join('') || '<p class="muted">Legg til kanalene dere bruker (Facebook, Instagram, TikTok …).</p>'}</div>`;
      if (hc.full) b.insertAdjacentHTML('beforeend', '<p class="muted dd-note">Tallene hentes automatisk hver time for kanaler som er koblet til. Snapchat og andre registreres med ✓ (postet i dag). Dra i ⋮⋮ for å endre rekkefølgen.</p>');
      $$('[data-con]', b).forEach((x) => x.onclick = () => SS.connect(hc.house.id, x.dataset.con));
      $$('[data-dis]', b).forEach((x) => x.onclick = async () => { if (!confirm('Koble fra kontoen? Tallene slutter å komme til den kobles til igjen.')) return; await SS.disconnect(hc.house.id, x.dataset.dis); await reload(); });
      $$('[data-post]', b).forEach((x) => x.onclick = () => { cfg.some[+x.dataset.post].last = today(); S.saveSettings(); toast('Registrert: postet i dag'); draw(); });
      $$('[data-rm]', b).forEach((x) => x.onclick = () => { if (!confirm('Fjerne kanalen?')) return; cfg.some.splice(+x.dataset.rm, 1); S.saveSettings(); draw(); });
      // dra og slipp for rekkefølge
      let from = null;
      $$('.ss-row[draggable]', b).forEach((r) => {
        r.ondragstart = (e) => { from = +r.dataset.i; r.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(from)); } catch { /* */ } };
        r.ondragend = () => { r.classList.remove('drag'); $$('.ss-row', b).forEach((x) => x.classList.remove('over')); };
        r.ondragover = (e) => { e.preventDefault(); $$('.ss-row', b).forEach((x) => x.classList.toggle('over', x === r)); };
        r.ondrop = (e) => { e.preventDefault(); const to = +r.dataset.i; if (from == null || from === to) return; const [m] = cfg.some.splice(from, 1); cfg.some.splice(to, 0, m); S.saveSettings(); draw(); };
      });
    };
    draw();
    const reload = async () => {
      const [l, st] = await Promise.all([SS.load(hc.house.id).catch(() => ss), cfg.some.some(SS.needsLogin) && isAdmin() ? SS.status(hc.house.id).catch(() => null) : null]);
      ss = { ...l, status: st }; draw();
    };
    if (cfg.some.some(SS.isAuto)) reload();
    if (hc.isStaff) {
      act.innerHTML = `${cfg.some.some(SS.isAuto) ? '<button class="btn sm" id="dd-ssref" title="Hent nye tall nå">↻</button> ' : ''}<button class="btn sm" id="dd-addsome">+ Kanal</button>`;
      const ref = $('#dd-ssref'); if (ref) ref.onclick = async () => { ref.disabled = true; const r = await SS.refresh(hc.house.id); ref.disabled = false; if (r.error) toast(r.error); else if (r.skipped) toast('Tallene er nettopp hentet'); await reload(); };
      $('#dd-addsome').onclick = () => SS.addChannel(async (c) => {
        cfg.some.push(c); S.saveSettings(); draw();
        if (SS.isAuto(c)) { await S.flushSaves(); setTimeout(async () => { const r = await SS.refresh(hc.house.id); if (r.error) toast(r.error); await reload(); }, 1200); }
      });
    }
  },
  async besok(hc, b) {
    if (!sb()) { b.innerHTML = '<p class="muted">Krever kalenderen.</p>'; return; }
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const { data, error } = await sb().from(hc.me && hc.me.role === 'medlem' ? 'cal_events_pub' : 'cal_events').select('kind, auto_kind, attendance, starts_at').eq('house_id', hc.house.id).gte('starts_at', since).lt('starts_at', new Date().toISOString());
    if (error) { b.innerHTML = '<p class="muted">Krever kalenderen med besøk (migrasjon 013).</p>'; return; }
    const rows = data || [];
    const kinds = [['omvisning', 'Omvisning'], ['provedag1', '1. besøksdag'], ['provedag2', '2. besøksdag']];
    const k = (r) => { const x = r.kind || r.auto_kind; return x === 'provedag' ? 'provedag1' : x; };
    b.innerHTML = `<div class="dd-funnel">${kinds.map(([key, l]) => { const all = rows.filter((r) => k(r) === key), no = all.filter((r) => r.attendance === 'ikke').length; return `<div><b>${no}</b><span>ikke møtt</span><small>${esc(l)} · av ${all.length}</small></div>`; }).join('')}</div><p class="muted dd-note">Siste 30 dager.</p>${more('#/kalender/ikke-mott', 'Til lista «Ikke møtt»')}${more('#/kalender/besokende', 'Besøkende og statistikk')}`;
  },
  async nettside(hc, b, act) {
    const d = hc.dept, cfg = dset(d.id);
    const draw = () => {
      b.innerHTML = cfg.web ? `${/plausible\.io\/share|lookerstudio|datastudio/.test(cfg.web) ? `<iframe class="dd-web" src="${esc(cfg.web)}" loading="lazy" title="Statistikk for nettsiden"></iframe>` : ''}<p><a class="btn" href="${esc(cfg.web)}" target="_blank" rel="noopener">Åpne statistikken</a></p>`
        : '<p class="muted">Legg inn lenken til statistikken for nettsiden (f.eks. en delt Plausible- eller Looker Studio-rapport). Delte rapporter vises rett her.</p>';
    };
    draw();
    if (hc.isStaff) {
      act.innerHTML = '<button class="btn sm" id="dd-web">Lenke</button>';
      $('#dd-web').onclick = () => { const u = (prompt('Lenke til statistikken:', cfg.web || '') || '').trim(); if (u && !/^https:\/\//.test(u)) return toast('Lenken må starte med https://'); cfg.web = u; S.saveSettings(); draw(); };
    }
  },
  ukesmeny: (hc, b, act) => kitchen.modMenu(hc, b, act),
  oppskrifter: (hc, b, act) => kitchen.modRecipes(hc, b, act),
  soknader: (hc, b, act) => grants.modGrants(hc, b, act),
  feil: (hc, b, act) => faults.modFaults(hc, b, act),
};

// ---------- avdelingskort ----------
async function renderCard(d) {
  const cfg = dset(d.id);
  const mods = deptModules(d);
  const { list } = await loadPeople(ctx.house.id);
  const ps = (list || []).filter((p) => (p.department_ids || []).includes(d.id));
  const users = people.members().filter((u) => (u.department_ids || []).includes(d.id));
  const canEdit = isDeptAdmin(d);
  sb() && sb().rpc('log_view', { h: ctx.house.id, ent: 'avdelingskort', eid: d.id, lbl: d.name }).then(() => null, () => null);
  const order = [...mods, ...Object.keys(MODULES).filter((k) => !mods.includes(k))];
  ctx.root.innerHTML = `<div class="dd-card">
    ${can(ctx.me, 'avdelinger') ? `<div class="dd-tools"><a class="btn sm" href="#/avd/endre/${d.id}">Endre avdelingen</a></div>` : ''}
    <div class="dd-cols">
      <section class="mt-card"><h2>Folk</h2>
        ${ps.map((p) => `<div class="dd-row"><b>${esc(p.full_name)}</b><small class="muted">${esc([p.title, p.staff_type === 'generalist' ? 'Generalist' : 'Avdeling', p.project_position ? 'Prosjektstilling' : '', daysShort(p.workdays)].filter(Boolean).join(' · '))}</small></div>`).join('') || '<p class="muted">Ingen personkort er koblet hit. Kryss av avdelingen på personkortet (Kontakter › Ansatte).</p>'}
        <h3 class="dd-sub">Brukere i Kontor</h3>${users.map((u) => `<div class="dd-row"><b>${esc(u.display_name || u.email)}</b><small class="muted">${esc(u.email)}</small></div>`).join('') || '<p class="muted">Ingen.</p>'}
      </section>
      <section class="mt-card"><h2>Avdelingsadmin</h2>
        <p class="muted">Avdelingsadmin kan bestemme hvilke moduler avdelingen har. Admin i huset kan alltid.</p>
        <div id="dc-admins">${(cfg.admins || []).map((e) => `<span class="inv-chip user">${esc((people.members().find((u) => (u.email || '').toLowerCase() === e) || {}).display_name || e)}${isAdmin() ? `<button type="button" data-rma="${esc(e)}" aria-label="Fjern">×</button>` : ''}</span>`).join(' ') || '<span class="muted">Ingen valgt</span>'}</div>
        ${isAdmin() ? `<select id="dc-adda"><option value="">+ Legg til avdelingsadmin …</option>${people.members().filter((u) => u.email && !(cfg.admins || []).includes(u.email.toLowerCase())).map((u) => `<option value="${esc(u.email.toLowerCase())}">${esc(u.display_name || u.email)}</option>`).join('')}</select>` : ''}
      </section>
    </div>
    <section class="mt-card dc-look"><h2>Utseende</h2>
      <div class="dc-prev">${deptIcon(d, 's', { size: 44, deps: ctx.deps })}${deptIcon(d, 'o', { size: 44, deps: ctx.deps })}<span class="muted">Ikonet brukes i sidemenyen.</span></div>
      ${canEdit ? `<div class="dc-lrow"><label class="dc-col">Farge<input type="color" id="dc-col" value="${S.deptColor(d.id, ctx.deps)}"></label>
        <div class="dc-icons" role="radiogroup" aria-label="Ikon">${Object.entries(ICONS).map(([k, v]) => `<button type="button" class="dc-ic${iconKey(d) === k ? ' on' : ''}" data-ic="${k}" title="${esc(v.name)}" aria-label="${esc(v.name)}">${deptIcon(d, 's', { key: k, size: 26, deps: ctx.deps })}</button>`).join('')}</div></div>` : ''}
    </section>
    <section class="mt-card"><h2>Dashbordet for avdelingen</h2>
      <p class="muted">Velg moduler og rekkefølge. Dette er standarden for alle i avdelingen – hver person kan skjule moduler for seg selv med «Tilpass».</p>
      <div class="dc-mods">${order.map((k) => `<div class="dc-mod" data-k="${k}"><label class="check"><input type="checkbox" ${mods.includes(k) ? 'checked' : ''} ${canEdit ? '' : 'disabled'}> <b>${esc(MODULES[k].name)}</b> <small class="muted">${esc(MODULES[k].desc)}</small></label>${canEdit ? '<span class="dc-ord"><button type="button" class="icon" data-up aria-label="Flytt opp">↑</button><button type="button" class="icon" data-down aria-label="Flytt ned">↓</button></span>' : ''}</div>`).join('')}</div>
      ${canEdit ? '<div class="cal-acts"><button class="btn" id="dc-reset">Tilbake til standard</button><span class="spacer"></span><button class="btn primary or" id="dc-save">Lagre dashbordet</button></div>' : ''}
    </section>
    ${packsOf(d).includes('drift') && isAdmin() ? `<section class="mt-card"><h2>Feil og mangler</h2><p><a class="btn" href="#/avd/${d.id}/rom">Rom og QR-kode</a></p></section>` : ''}
  </div>`;
  // utseende: farge og ikon lagres for huset, menyen og siden tegnes på nytt
  const relook = async () => { S.saveSettings(); (await import('./shell.js')).refresh(); show({ ...ctx0 }); };
  const ci = $('#dc-col'); if (ci) ci.onchange = () => { const st = S.settings(); st.deptColors = { ...(st.deptColors || {}), [d.id]: ci.value }; relook(); };
  $$('[data-ic]').forEach((bt) => bt.onclick = () => { const st = S.settings(); st.deptIcons = { ...(st.deptIcons || {}), [d.id]: bt.dataset.ic }; relook(); });
  const box = $('.dc-mods');
  $$('[data-up],[data-down]', box).forEach((bt) => bt.onclick = () => { const row = bt.closest('.dc-mod'); if (bt.hasAttribute('data-up') && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling); if (bt.hasAttribute('data-down') && row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row); });
  const sv = $('#dc-save'); if (sv) sv.onclick = () => { cfg.modules = $$('.dc-mod', box).filter((r) => $('input', r).checked).map((r) => r.dataset.k); S.saveSettings(); toast('Dashbordet er lagret for avdelingen'); ctx.go(`#/avd/${d.id}`); };
  const rs = $('#dc-reset'); if (rs) rs.onclick = () => { delete cfg.modules; S.saveSettings(); renderCard(d); };
  const ad = $('#dc-adda'); if (ad) ad.onchange = () => { cfg.admins = [...(cfg.admins || []), ad.value]; S.saveSettings(); renderCard(d); };
  $$('[data-rma]').forEach((bt) => bt.onclick = () => { cfg.admins = (cfg.admins || []).filter((e) => e !== bt.dataset.rma); S.saveSettings(); renderCard(d); });
}

// ---------- tildel møter og besøk ----------
async function renderAssign() {
  const deps = ctx.deps;
  const until = S.ymd(new Date(Date.now() + 60 * 864e5));
  const meets = S.listMeetings().filter((m) => ['fri', 'teams'].includes(m.type) && !m.assignDept && m.status !== 'done' && m.date >= today() && m.date <= until).sort((a, x) => (a.date + a.time).localeCompare(x.date + x.time));
  let visits = [];
  if (sb()) {
    const { data } = await sb().from(ctx.me && ctx.me.role === 'medlem' ? 'cal_events_pub' : 'cal_events').select('id, title, starts_at, kind, auto_kind, host').eq('house_id', ctx.house.id).gte('starts_at', new Date().toISOString()).eq('host', '').order('starts_at');
    visits = (data || []).filter((e) => ['omvisning', 'provedag', 'provedag1', 'provedag2'].includes(e.kind || e.auto_kind));
  }
  const staffNames = people.members().map((u) => u.display_name).filter(Boolean);
  ctx.root.innerHTML = `<div class="mt dpt">
    <div class="eyebrow">Avdelinger</div><h1 class="mt-h1">Tildel møter og besøk</h1>
    <p class="muted">Møter uten avdeling og besøk uten vert de neste 60 dagene. Velg, så lagres det med en gang.</p>
    <section class="mt-card"><h2>Møter uten avdeling <span class="muted">${meets.length}</span></h2>
      ${meets.map((m) => `<div class="as-row"><span><b>${esc(meetTitle(m, deps))}</b><small class="muted">${UKEDAG[pd(m.date).getDay()]} ${dmy(m.date)} ${esc(m.time || '')}</small></span>
        <select data-m="${m.id}"><option value="">Velg avdeling …</option>${deps.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></div>`).join('') || '<p class="muted">Alle møter er tildelt.</p>'}
    </section>
    <section class="mt-card"><h2>Besøk uten vert <span class="muted">${visits.length}</span></h2>
      ${visits.map((v) => `<div class="as-row"><span><b>${esc(v.title)}</b><small class="muted">${new Date(v.starts_at).toLocaleString('nb-NO', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span>
        <select data-v="${v.id}"><option value="">Velg vert …</option>${staffNames.map((n) => `<option>${esc(n)}</option>`).join('')}</select></div>`).join('') || '<p class="muted">Alle besøk har vert (eller kalenderen er ikke satt opp).</p>'}
    </section>
  </div>`;
  $$('[data-m]').forEach((s) => s.onchange = () => { const m = S.getMeeting(s.dataset.m); if (!m || !s.value) return; m.assignDept = s.value; S.saveMeeting(m); toast(`Tildelt ${deps.find((d) => d.id === s.value).name}`); s.closest('.as-row').classList.add('done'); });
  $$('[data-v]').forEach((s) => s.onchange = async () => { if (!s.value) return; const { error } = await sb().from('cal_events').update({ host: s.value }).eq('id', s.dataset.v); if (error) return toast(error.message); toast(`${s.value} er vert`); s.closest('.as-row').classList.add('done'); });
}
