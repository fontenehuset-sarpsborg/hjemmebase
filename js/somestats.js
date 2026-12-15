// SOME-STATISTIKK (tillegg, kan fjernes: se SOME.md). Brukes av SoMe-kortet i js/dept.js.
// Tallene hentes av serverfunksjonen «Some» (supabase/functions/some) og ligger i some_stats / some_daily (023).
// Uten tabellene (migrasjonen ikke kjørt) viser kortet bare det som registreres for hånd, som før.
import * as api from './api.js';
import { popup } from './modal.js';
import { $, esc, toast, uid } from './ui.js';

const sb = () => api.client();

export const PLATFORMS = [
  { k: 'facebook', name: 'Facebook', ex: 'https://www.facebook.com/sidenavn', auto: true, unit: ['følger', 'følgere'] },
  { k: 'instagram', name: 'Instagram', ex: 'https://www.instagram.com/brukernavn/', auto: true, unit: ['følger', 'følgere'], posts: ['innlegg', 'innlegg'] },
  { k: 'tiktok', name: 'TikTok', ex: 'https://www.tiktok.com/@brukernavn', auto: true, login: true, unit: ['følger', 'følgere'], posts: ['video', 'videoer'] },
  { k: 'youtube', name: 'YouTube', ex: 'https://www.youtube.com/@kanalnavn', auto: true, unit: ['abonnent', 'abonnenter'], posts: ['video', 'videoer'] },
  { k: 'linkedin', name: 'LinkedIn', ex: 'https://www.linkedin.com/company/navn/', auto: true, login: true, unit: ['følger', 'følgere'] },
  { k: 'spotify', name: 'Spotify (podkast)', ex: 'https://open.spotify.com/show/…', auto: true, unit: ['følger', 'følgere'], posts: ['episode', 'episoder'], noFollowers: true },
  { k: 'snapchat', name: 'Snapchat', ex: 'https://www.snapchat.com/add/brukernavn', auto: false },
  { k: 'annen', name: 'Annen', ex: 'https://…', auto: false },
];
const P = Object.fromEntries(PLATFORMS.map((p) => [p.k, p]));
/** Plattformen ut fra lenka (samme regler som serverfunksjonen) */
export function platformOf(c) {
  if (c.platform && P[c.platform]) return c.platform;
  const u = (c.url || '').toLowerCase();
  if (/youtube\.com|youtu\.be/.test(u)) return 'youtube';
  if (/instagram\.com/.test(u)) return 'instagram';
  if (/facebook\.com|fb\.com/.test(u)) return 'facebook';
  if (/tiktok\.com/.test(u)) return 'tiktok';
  if (/linkedin\.com/.test(u)) return 'linkedin';
  if (/snapchat\.com/.test(u)) return 'snapchat';
  if (/spotify\.com/.test(u)) return 'spotify';
  return 'annen';
}
export const isAuto = (c) => !!(P[platformOf(c)] || {}).auto;

const fmt = (n) => (n == null ? '–' : Number(n).toLocaleString('nb-NO'));
const pl = (n, [one, many]) => `${fmt(n)} ${n === 1 ? one : many}`;

/** Henter siste tall og 30 dagers historikk. Gir tomt svar hvis tillegget ikke er satt opp. */
export async function load(houseId) {
  if (!sb()) return { stats: {}, daily: {} };
  const since = new Date(Date.now() - 31 * 864e5).toISOString().slice(0, 10);
  const [a, b] = await Promise.all([
    sb().from('some_stats').select('*').eq('house_id', houseId),
    sb().from('some_daily').select('channel_id, day, followers, views').eq('house_id', houseId).gte('day', since).order('day'),
  ]);
  if (a.error) return { stats: {}, daily: {}, off: true };
  const stats = Object.fromEntries((a.data || []).map((r) => [r.channel_id, r]));
  const daily = {};
  (b.data || []).forEach((r) => { (daily[r.channel_id] = daily[r.channel_id] || []).push(r); });
  return { stats, daily };
}

/** Ber serverfunksjonen hente nye tall nå */
export async function refresh(houseId) {
  if (!sb()) return { error: 'Ikke tilkoblet' };
  const { data, error } = await sb().functions.invoke('Some', { body: { house_id: houseId, action: 'sync' } });
  if (error) return { error: 'SoMe-henting er ikke satt opp ennå (se SOME.md)' };
  return data || {};
}

/** Hvilke plattformer som er satt opp og koblet til (fra serverfunksjonen) */
export async function status(houseId) {
  if (!sb()) return {};
  const { data, error } = await sb().functions.invoke('Some', { body: { house_id: houseId, action: 'status' } });
  return error ? {} : (data && data.platforms) || {};
}
/** Admin: logg inn hos TikTok/LinkedIn. Siden går dit og kommer tilbake til Kontor etterpå. */
export async function connect(houseId, platform) {
  const { data, error } = await sb().functions.invoke('Some', { body: { house_id: houseId, action: 'connect', platform } });
  if (error || !data || !data.url) { toast((data && data.error) || 'Kunne ikke koble til (se SOME.md)'); return; }
  location.href = data.url;
}
export async function disconnect(houseId, platform) {
  await sb().functions.invoke('Some', { body: { house_id: houseId, action: 'disconnect', platform } });
}
export const needsLogin = (c) => !!(P[platformOf(c)] || {}).login;
export const platformName = (c) => (P[platformOf(c)] || P.annen).name;
/** Melding etter at innloggingen hos plattformen sendte oss tilbake (#/?some=…) */
export function returnMessage() {
  const m = (location.hash.match(/[?&]some=([^&]+)/) || [])[1];
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.hash.replace(/[?&]some=[^&]+/, ''));
  const v = decodeURIComponent(m), name = { tiktok: 'TikTok', linkedin: 'LinkedIn' };
  if (v.startsWith('ok-')) toast(`${name[v.slice(3)] || 'Kontoen'} er koblet til – tallene hentes nå`);
  else if (v === 'avbrutt') toast('Tilkoblingen ble avbrutt');
  else toast('Tilkoblingen feilet – prøv igjen, eller se SOME.md');
}

/** Siste post: det nyeste av det som er hentet automatisk og det som er registrert for hånd (YYYY-MM-DD) */
export function lastPost(c, st) {
  const auto = st && st.last_post ? new Date(st.last_post).toLocaleDateString('sv-SE') : '';
  return [auto, c.last || ''].filter(Boolean).sort().pop() || '';
}

/** Plattformens eget ikon (favicon fra nettsiden), så vi slipper å tegne logoene selv */
const DOMAIN = { facebook: 'facebook.com', instagram: 'instagram.com', tiktok: 'tiktok.com', youtube: 'youtube.com', linkedin: 'linkedin.com', snapchat: 'snapchat.com', spotify: 'spotify.com' };
export function iconHtml(c, size = 20) {
  const k = platformOf(c);
  let dom = DOMAIN[k];
  if (!dom) { try { dom = new URL(c.url).hostname; } catch { dom = ''; } }
  const letter = esc(((c.name || '?').trim()[0] || '?').toUpperCase());
  return dom ? `<img class="ss-ic" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=64" width="${size}" height="${size}" alt="" loading="lazy" onerror="this.outerHTML='<span class=&quot;ss-ic ss-ic0&quot;>${letter}</span>'">` : `<span class="ss-ic ss-ic0" style="width:${size}px;height:${size}px">${letter}</span>`;
}
/** Linje med tall under kanalnavnet */
export function statsLine(c, st, days) {
  if (!isAuto(c)) return '';
  if (!st) return '<small class="ss-line muted">Tallene hentes automatisk – kommer snart</small>';
  if (st.error && st.followers == null && st.views == null) return `<small class="ss-line ${/^Ikke koblet|ikke koblet til ennå/.test(st.error) ? 'ss-wait' : 'ss-err'}">${esc(st.error)}</small>`;
  const p = P[platformOf(c)];
  const first = (days || []).find((d) => d.followers != null);
  const grow = first && st.followers != null ? st.followers - first.followers : null;
  const bits = [
    st.followers != null ? `<b>${pl(st.followers, p.unit)}</b>${grow ? ` <span class="ss-up">${grow > 0 ? '+' : ''}${fmt(grow)} siste 30 d</span>` : ''}`
      : p.noFollowers ? (st.posts != null ? `<b>${pl(st.posts, p.posts)}</b>` : '') : `${p.unit[1]} skjult`,  // Spotify deler ikke følgere: vis antall episoder
    // visninger og antall innlegg vises ikke foreløpig (tallene er ennå små) – legg dem til her igjen senere
  ].filter(Boolean);
  const when = new Date(st.fetched_at);
  return `<small class="ss-line" title="Hentet ${when.toLocaleString('nb-NO')}">${bits.join(' · ')}</small>${st.error ? `<small class="ss-err">${esc(st.error)}</small>` : ''}`;
}

/** De siste innleggene (bare i full visning) */
export function latestHtml(st) {
  const l = (st && st.latest) || [];
  if (!l.length) return '';
  return `<div class="ss-latest">${l.slice(0, 3).map((v) => `<a href="${esc(v.url)}" target="_blank" rel="noopener"><span>${esc(v.title)}</span><small>${new Date(v.at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })}${v.likes != null ? ` · ${fmt(v.likes)} liker` : ''}</small></a>`).join('')}</div>`;
}

/** Popup for ny kanal: velg plattform, lim inn lenke. Gir kanalen tilbake (eller null). */
export function addChannel(onAdd) {
  const p = popup({ title: 'Ny kanal', size: 's', cls: 'kp-form',
    body: `<label>Plattform<select id="ss-p">${PLATFORMS.map((x) => `<option value="${x.k}">${x.name}</option>`).join('')}</select></label>
      <label>Navn<input id="ss-n" maxlength="60" value="Facebook"></label>
      <label>Lenke til husets profil<input id="ss-u" type="url" placeholder="${PLATFORMS[0].ex}"></label>
      <p class="muted ss-hint" id="ss-h"></p>`,
    foot: '<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Legg til</button>' });
  const sel = $('#ss-p', p.body), nm = $('#ss-n', p.body), url = $('#ss-u', p.body), hint = $('#ss-h', p.body);
  let touched = false;
  nm.oninput = () => { touched = true; };
  const upd = () => { const x = P[sel.value]; if (!touched) nm.value = x.k === 'annen' ? '' : x.name; url.placeholder = x.ex; hint.textContent = x.login ? 'Tallene hentes automatisk hver time når admin har trykket «Koble til» på kortet.' : x.noFollowers ? 'Antall episoder og siste episode hentes automatisk hver time. Spotify deler ikke antall følgere.' : x.auto ? 'Følgere og siste innlegg hentes automatisk hver time.' : 'Siste post registreres for hånd med «Postet i dag» inntil plattformen er koblet til.'; };
  sel.onchange = upd;
  url.oninput = () => { const k = platformOf({ url: url.value }); if (k !== 'annen' && k !== sel.value) { sel.value = k; upd(); } };
  upd();
  $('[data-x]', p.el).onclick = () => p.forceClose();
  $('[data-ok]', p.el).onclick = () => {
    const name = nm.value.trim(), u = url.value.trim();
    if (!name) { toast('Skriv et navn'); return; }
    if (u && !/^https:\/\//.test(u)) { toast('Lenken må starte med https://'); return; }
    if (P[sel.value].auto && !u) { toast('Lenken trengs for å hente tallene'); return; }
    p.forceClose();
    onAdd({ id: uid(), name, url: u, platform: sel.value, last: '' });
  };
}
