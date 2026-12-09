// Felles kobling mellom Kontor og Fontenehus-utvidelsen (henting fra WinOrg).
let version = document.documentElement.dataset.hbExt || null;
const readyListeners = new Set();
let pending = null;

window.addEventListener('message', (e) => {
  if (e.source !== window || !e.data || e.data.source !== 'hb-ext') return;
  const m = e.data;
  if (m.type === 'READY') {
    if (!version) { version = m.version; readyListeners.forEach((f) => { try { f(version); } catch (_) { /* */ } }); }
    return;
  }
  if (!pending) return;
  if (m.type === 'PROGRESS') { try { pending.onProgress && pending.onProgress(m.text, m.step); } catch (_) { /* */ } }
  if (m.type === 'ERROR') { const p = pending; pending = null; p.reject(new Error(m.message)); }
  if (m.type === 'RESULT') { const p = pending; pending = null; p.resolve(m.result); }
});
window.postMessage({ source: 'hb-page', type: 'PING' }, location.origin);

export const extVersion = () => version;
export const onExtReady = (f) => { readyListeners.add(f); return () => readyListeners.delete(f); };
export const isBusy = () => !!pending;

/** opts: { ym, months?, needPrev?, aktorId?, skipDemografi? } */
export function fetchFromWinorg(opts, onProgress) {
  if (pending) return Promise.reject(new Error('En henting pågår allerede.'));
  if (!version) return Promise.reject(new Error('Fontenehus-utvidelsen er ikke installert i denne nettleseren.'));
  return new Promise((resolve, reject) => {
    pending = { resolve, reject, onProgress };
    window.postMessage({ source: 'hb-page', type: 'FETCH', ...opts }, location.origin);
  });
}
