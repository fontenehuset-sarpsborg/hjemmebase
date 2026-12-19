// PUSHVARSLER (tillegg, se PUSH.md): varsler på telefonen og PC-en når noe nytt gjelder deg.
//
// Hver enhet slås på for seg (profilmenyen › «Varsler på denne enheten»). På iPhone/iPad virker det bare
// når Kontor er lagt på Hjem-skjermen (iOS 16.4 eller nyere) – da forklarer vi det i stedet for knappen.
// Varsler sendes når
//   * du blir tagget i en oppgave, eller en oppgave legges på avdelingen din
//   * avdelingen din får en beskjed
// Selve sendingen skjer i Edge Function «Push»; aldri til den som gjorde endringen.
// Fjernes ved å ta bort denne fila, linjene merket PUSHVARSLER i app.js, shell.js, meetstore.js og sw.js, og 029.
import * as api from './api.js';
import * as S from './meetstore.js';
import { popup } from './modal.js';
import { toast, esc } from './ui.js';

let ctx = null;
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function call(action, extra = {}) {
  const sb = api.client();
  if (!sb || !ctx) throw new Error('Ikke logget inn');
  const { data, error } = await sb.functions.invoke('Push', { body: { action, house_id: ctx.house.id, ...extra } });
  if (error) {
    let msg = error.message || 'Feil';
    try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (_) { /* */ }
    throw new Error(/not found|404|Failed to send/i.test(msg) ? 'Varsler er ikke satt opp på serveren ennå' : msg);
  }
  return data || {};
}
const u8 = (s) => { const p = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4); const b = atob(p); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
function deviceName() {
  const ua = navigator.userAgent;
  const os = /iphone/i.test(ua) ? 'iPhone' : /ipad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /android/i.test(ua) ? 'Android' : /windows/i.test(ua) ? 'Windows' : /mac/i.test(ua) ? 'Mac' : 'PC';
  const br = /edg\//i.test(ua) ? 'Edge' : /firefox/i.test(ua) ? 'Firefox' : /chrome|crios/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : '';
  return standalone() ? `${os} (app)` : `${os}${br ? ' · ' + br : ''}`;
}
async function currentSub() {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Slår på varsler på denne enheten. Må kalles fra et trykk (iOS krever det). */
export async function enable() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Varsler er sperret for Kontor i innstillingene på enheten' : 'Du sa ikke ja til varsler');
  const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register('sw.js'));
  await navigator.serviceWorker.ready;
  const { publicKey } = await call('key');
  let sub = await reg.pushManager.getSubscription();
  // ny nøkkel på serveren (f.eks. etter at tillegget er satt opp på nytt): lag nytt abonnement
  if (sub && sub.options && sub.options.applicationServerKey) {
    const old = new Uint8Array(sub.options.applicationServerKey), now = u8(publicKey);
    if (old.length !== now.length || old.some((x, i) => x !== now[i])) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(publicKey) });
  await call('subscribe', { sub: sub.toJSON(), device: deviceName() });
  return sub;
}
export async function disable() {
  const sub = await currentSub();
  if (!sub) return;
  await call('unsubscribe', { endpoint: sub.endpoint }).catch(() => null);
  await sub.unsubscribe();
}

/** Popup fra profilmenyen */
export async function open(c) {
  ctx = c || ctx;
  const p = popup({ title: 'Varsler på denne enheten', size: 's', cls: 'kp-form pu-pop', body: '<p class="muted">Sjekker …</p>' });
  const draw = async () => {
    let html = '';
    if (!supported() && ios() && !standalone()) {
      html = `<p>På iPhone og iPad kommer varsler bare fra Kontor når det er lagt på Hjem-skjermen.</p>
        <ol class="pu-ol"><li>Trykk på <b>Del</b> <span aria-hidden="true">⬆︎</span> i Safari.</li><li>Velg <b>Legg til på Hjem-skjerm</b>.</li><li>Åpne Kontor fra ikonet, og kom tilbake hit.</li></ol>
        <p class="muted">Krever iOS 16.4 eller nyere.</p>`;
    } else if (!supported()) {
      html = '<p>Denne nettleseren kan ikke vise varsler fra Kontor. Prøv Chrome, Edge, Firefox eller Safari.</p>';
    } else {
      const sub = await currentSub();
      const perm = Notification.permission;
      let st = { devices: [], thisDevice: false };
      try { st = await call('status', { endpoint: sub ? sub.endpoint : '' }); } catch (e) { html = `<p class="pu-warn">${esc(e.message)}</p>`; }
      const on = !!(sub && st.thisDevice && perm === 'granted');
      html += `<div class="pu-state ${on ? 'on' : ''}"><span class="pu-dot"></span><b>${on ? 'Varsler er på' : 'Varsler er av'}</b> på denne enheten</div>
        <p class="pu-what">Du får varsel når du blir tagget i en oppgave, når en oppgave legges på avdelingen din, og når avdelingen din får en beskjed. Du får aldri varsel om det du gjør selv.</p>
        ${perm === 'denied' ? `<p class="pu-warn">Varsler er sperret for Kontor. ${ios() ? 'Åpne Innstillinger › Varslinger › Kontor' : 'Trykk på hengelåsen ved adressen og tillat varsler'}, og prøv igjen.</p>` : ''}
        <div class="pu-acts">${on ? '<button type="button" class="btn" data-pu="test">Send et testvarsel</button><button type="button" class="btn ghost" data-pu="off">Slå av</button>' : `<button type="button" class="btn primary" data-pu="on"${perm === 'denied' ? ' disabled' : ''}>Slå på varsler</button>`}</div>
        ${st.devices && st.devices.length ? `<p class="muted pu-dev">Varsler er på for deg på: ${st.devices.map(esc).join(', ')}</p>` : ''}`;
    }
    p.body.innerHTML = html;
    p.body.querySelectorAll('[data-pu]').forEach((b) => b.onclick = async () => {
      b.disabled = true;
      try {
        if (b.dataset.pu === 'on') { await enable(); toast('Varsler er slått på'); }
        if (b.dataset.pu === 'off') { await disable(); toast('Varsler er slått av på denne enheten'); }
        if (b.dataset.pu === 'test') { const r = await call('test'); toast(r.sent ? 'Testvarselet er sendt – det kommer om noen sekunder' : 'Fant ingen enheter å sende til'); }
      } catch (e) { toast(e.message || 'Det gikk ikke'); }
      draw();
    });
  };
  draw();
}

// ---------- sending ----------
const queue = new Map();   // samler opp lagringer mens noen skriver (4 sek), så det blir ett varsel
function later(key, fn) { clearTimeout(queue.get(key)); queue.set(key, setTimeout(() => { queue.delete(key); fn(); }, 4000)); }
const first = () => String((ctx && ctx.me && (ctx.me.display_name || '')) || '').trim().split(/\s+/)[0];
const send = (o) => call('send', o).catch((e) => console.warn('Push:', e.message));
const dmy = (d) => (d && /^\d{4}-\d\d-\d\d/.test(d) ? `${+d.slice(8, 10)}.${+d.slice(5, 7)}.` : '');

// hva vi har sett av hver oppgave/beskjed, for å vite hva som er nytt (objektene endres ofte på stedet)
const snap = new Map();
const fresh = (iso) => iso && Date.now() - Date.parse(iso) < 10 * 60e3;
function prevOf(kind, o) {
  const k = kind + ':' + o.id;
  if (snap.has(k)) return snap.get(k);
  // ukjent: ny hvis den nettopp ble laget, ellers regnes den som uendret
  return fresh(o.created || o.at) ? null : { who: [...(o.who || [])], dept: o.dept || '' };
}
function onSaved(kind, o) {
  if (!ctx || !o || (kind !== 'task' && kind !== 'beskjed')) return;
  const prev = prevOf(kind, o);
  snap.set(kind + ':' + o.id, { who: [...(o.who || [])], dept: o.dept || '' });
  if (kind === 'task') {
    if (o.done) return;
    const was = new Set(((prev && prev.who) || []).map((x) => String(x).toLowerCase()));
    const names = (o.who || []).filter((x) => x && !was.has(String(x).toLowerCase()));
    const depts = o.dept && (!prev || prev.dept !== o.dept) ? [o.dept] : [];
    if (!names.length && !depts.length) return;
    const key = 'task:' + o.id, acc = queue.acc || (queue.acc = {});
    const a = acc[key] || (acc[key] = { names: new Set(), depts: new Set() });
    names.forEach((n) => a.names.add(n)); depts.forEach((d) => a.depts.add(d));
    later(key, () => {
      delete acc[key];
      const t = S.getTask(o.id) || o;
      if (t.done) return;
      const by = first();
      send({ names: [...a.names], depts: [...a.depts], title: by ? `Ny oppgave fra ${by}` : 'Ny oppgave', body: `${t.title || 'Uten tittel'}${t.due ? ` · frist ${dmy(t.due)}` : ''}`, url: '#/oppgaver', tag: key });
    });
  }
  if (kind === 'beskjed' && !prev && (o.depts || []).length) {
    send({ depts: o.depts, title: `Ny beskjed${o.sign ? ` fra ${String(o.sign).replace(/^[–-]\s*/, '')}` : ''}`, body: String(o.text || ''), url: '#/beskjeder', tag: 'beskjed:' + o.id });
  }
}

/** Startes fra app.js etter innlogging */
export function init(c) {
  ctx = c;
  if (!init.done) { init.done = true; S.onSaved(onSaved); }
  try { S.listTasks().forEach((t) => snap.set('task:' + t.id, { who: [...(t.who || [])], dept: t.dept || '' })); S.listItems('beskjed').forEach((m) => snap.set('beskjed:' + m.id, {})); } catch (_) { /* */ }
  // klikk på et varsel mens appen er åpen (der navigate() ikke virker)
  if (supported() && !init.msg) { init.msg = true; navigator.serviceWorker.addEventListener('message', (e) => { const u = e.data && e.data.hbGo; if (u && u.includes('#')) location.hash = u.slice(u.indexOf('#')); }); }
  // fortsatt på? Abonnementet kan ha blitt fornyet av nettleseren – send det på nytt i det stille
  if (supported() && Notification.permission === 'granted') currentSub().then((s) => s && call('subscribe', { sub: s.toJSON(), device: deviceName() })).catch(() => null);
}
