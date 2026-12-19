// Enkel forside for midlertidige medlemmer. UX-gjennomgang 19.12. Fellesbrukeren (kontor@) får hele forsiden, men kan velge denne.
// Store knapper for det man oftest kommer for, og «I dag på huset» under. Ansatte får det vanlige dashbordet (js/mydash.js),
// og alle kan bytte med «Vis hele forsiden» / «Enkel forside» (husket i nettleseren).
import * as api from './api.js';
import * as S from './meetstore.js';
import * as W from './widgets.js';
import { esc, toast } from './ui.js';

const KEY = (c) => `hb_start_${c.house.id}_${(c.me.email || '').toLowerCase()}`;

/** Skal denne brukeren ha den enkle forsiden? */
export async function wanted(c) {
  let pick = null; try { pick = sessionStorage.getItem(KEY(c)) || (await isSharedUser(c) ? null : localStorage.getItem(KEY(c))); } catch { /* */ }
  if (pick === 'full') return false;
  if (pick === 'enkel') return true;
  if (/^medlem/.test(c.me.role || '') && !c.me.superadmin) return true;
  return false;  // fellesbrukeren (kontor@) er en arbeidsbruker og får hele forsiden (Håkon 19.12); «Enkel forside» kan velges
}
// fellesbruker: valget gjelder bare til fanen lukkes, så neste person i resepsjonen får den enkle forsiden
const isSharedUser = async (c) => { try { return (await import('./deptmsg.js')).isShared(c.me); } catch { return false; } };
export function setChoice(c, v) { try { sessionStorage.setItem(KEY(c), v); isSharedUser(c).then((sh) => { if (!sh) localStorage.setItem(KEY(c), v); }); } catch { /* */ } }

const ICON = {
  msg: '<path d="M4 5h16v11H8l-4 4z"/>',
  board: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  sak: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.6L21 7H6"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  pin: '<path d="M5 3h10l4 4v14H5z"/><path d="M12 10v7M8.5 13.5h7"/>',
};
const ic = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

export async function show(c) {
  const root = c.root;
  root.innerHTML = '<div class="loading">Laster …</div>';
  await S.load(c.house.id);
  const deps = await api.listDepartments(c.house.id).catch(() => []);
  const wc = { ...c, deps };
  const h = new Date().getHours(), hi = h < 10 ? 'God morgen' : h < 17 ? 'Hei' : 'God kveld';
  const name = /^medlem/.test(c.me.role || '') || !c.me.display_name ? '' : String(c.me.display_name).split(/\s+/)[0];
  const day = new Date().toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' });
  const btn = (id, icon, label, sub, href) => `<${href ? `a href="${href}"` : 'button type="button"'} class="st-b" id="${id}">${ic(icon)}<span><b>${esc(label)}</b><small>${esc(sub)}</small></span></${href ? 'a' : 'button'}>`;
  root.innerHTML = `<div class="mt st">
    <div class="st-head"><h1 class="mt-h1">${esc(hi)}${name ? `, ${esc(name)}` : ''}!</h1><p class="sub">${esc(day.charAt(0).toUpperCase() + day.slice(1))} · ${esc(c.house.name)}</p></div>
    <h2 class="st-h">Hva vil du gjøre?</h2>
    <div class="st-grid">
      ${btn('st-msg', 'msg', 'Legg igjen en beskjed', 'Til én avdeling – de krysser av når det er ordnet')}
      ${btn('st-board', 'board', 'Se tavla', 'Hva skjer på huset i dag', '#/tavla')}
      ${btn('st-pin', 'pin', 'Sett noe på tavla', 'En lapp alle på huset ser, bare den dagen')}
      ${btn('st-sak', 'sak', 'Meld inn en sak', 'Til husmøtet eller et annet møte', `#/sak/${c.house.id}`)}
      ${btn('st-shop', 'cart', 'Lag en handleliste', 'Det som skal handles', null)}
      ${btn('st-cal', 'cal', 'Se kalenderen', 'Avtaler og besøk denne uka', '#/kalender')}
    </div>
    <h2 class="st-h">I dag på huset</h2>
    <div class="wg-grid st-today" id="st-today"></div>
    <p class="st-switch"><button type="button" class="btn" id="st-full">Vis hele forsiden</button></p>
  </div>`;
  const $ = (s) => root.querySelector(s);
  $('#st-msg').onclick = async () => (await import('./deptmsg.js')).openNew({ me: c.me, deps }, null, () => toast('Beskjeden ligger nå hos avdelingen'));
  $('#st-pin').onclick = async () => (await import('./tavla.js')).openSetup({ me: c.me, house: c.house, go: c.go, deps }, {}, () => null);
  $('#st-shop').onclick = async () => { try { await (await import('./shopping.js')).openNew({ me: c.me, house: c.house, go: c.go, root: c.root }); } catch (e) { console.warn(e); location.hash = '#/innkjop'; } };
  $('#st-full').onclick = () => { setChoice(c, 'full'); (async () => (await import('./mydash.js')).show(c))(); };
  const all = W.WIDGETS, host = $('#st-today');
  for (const it of [{ id: 'tavla-i-dag', size: 'm' }, { id: 'moter-kommende', size: 'm' }]) if (all[it.id]) await W.mount(wc, it, all, host);
}
