// «Legg Kontor på hjemskjermen»: en popup når Kontor åpnes i vanlig nettleser på mobil.
// Android/Chrome: ekte installeringsknapp (beforeinstallprompt). iPhone/Safari: kort forklaring (Del › Legg til på Hjem-skjerm).
// «Ikke nå» skjuler den i 14 dager; «Ikke spør igjen» for godt (lagres i nettleseren).
import { popup } from './modal.js';

const KEY = 'hb_install_later';
// hendelsen fanges tidlig i index.html (window.__bip), før appen har lastet
let deferred = window.__bip || null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
window.addEventListener('appinstalled', () => { try { localStorage.setItem(KEY, 'never'); } catch { /* */ } });


const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const android = () => /android/i.test(navigator.userAgent);
const snoozed = () => { try { const v = localStorage.getItem(KEY); return v === 'never' || (v && Date.now() < Number(v)); } catch { return true; } };

let shown = false;
export function maybeAsk() {
  if (shown || standalone() || snoozed() || window.innerWidth > 900 || !(ios() || android())) return;
  shown = true;
  // vent litt, så Chrome rekker å si fra at appen kan installeres
  setTimeout(() => {
    deferred = deferred || window.__bip || null;
    if (android() && !deferred) return; // Chrome har ikke sagt ja (f.eks. annen nettleser eller allerede installert)
    let decided = false;
    const later = (days) => { decided = true; try { localStorage.setItem(KEY, days ? String(Date.now() + days * 864e5) : 'never'); } catch { /* */ } };
    const body = ios()
      ? `<div class="inst"><img src="assets/app/icon-192.png" alt="" width="64" height="64"><p>Legg Kontor på hjemskjermen, så åpnes det som en egen app uten adresselinje.</p>
          <ol><li>Trykk på <b>Del</b>-knappen <span class="inst-ic" aria-hidden="true">⬆︎</span> i Safari.</li><li>Velg <b>Legg til på Hjem-skjerm</b>.</li><li>Trykk <b>Legg til</b>.</li></ol></div>`
      : `<div class="inst"><img src="assets/app/icon-192.png" alt="" width="64" height="64"><p>Legg Kontor på hjemskjermen, så åpnes det som en egen app uten adresselinje.</p></div>`;
    const foot = `<button type="button" class="btn" data-i="never">Ikke spør igjen</button><span class="spacer"></span><button type="button" class="btn" data-i="later">Ikke nå</button>${ios() ? '' : '<button type="button" class="btn primary or" data-i="add">Legg til</button>'}`;
    const p = popup({ title: 'Kontor som app', size: 's', body, foot, onClose: () => { if (!decided) later(14); } });
    p.el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      if (b.dataset.i === 'add' && deferred) { deferred.prompt(); const r = await deferred.userChoice.catch(() => null); deferred = null; later(r && r.outcome === 'accepted' ? 0 : 14); p.forceClose(); return; }
      if (b.dataset.i === 'never') later(0);
      p.forceClose();
    });
  }, 2500);
}
