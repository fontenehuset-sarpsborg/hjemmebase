// Bro mellom Kontor-siden og utvidelsen. Kjører bare på Kontor-adressen.
(() => {
  const VERSION = chrome.runtime.getManifest().version;
  const send = (m) => window.postMessage({ source: 'hb-ext', ...m }, location.origin);
  document.documentElement.dataset.hbExt = VERSION;
  send({ type: 'READY', version: VERSION });

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin || !e.data || e.data.source !== 'hb-page') return;
    if (e.data.type === 'PING') { send({ type: 'READY', version: VERSION }); return; }
    // Fra kalenderen: åpne WinOrg og lag innsjekklisten (navnene blir i WinOrg-fanen)
    if (e.data.type === 'CHECKIN') { chrome.runtime.sendMessage({ type: 'CHECKIN' }); return; }
    if (e.data.type !== 'FETCH') return;

    const port = chrome.runtime.connect({ name: 'hb-fetch' });
    // Holder bakgrunnsskriptet våkent mens hentingen pågår
    const heartbeat = setInterval(() => { try { port.postMessage({ type: 'PING' }); } catch (_) { /* */ } }, 20000);
    port.onMessage.addListener((m) => {
      send(m);
      if (m.type === 'RESULT' || m.type === 'ERROR') { clearInterval(heartbeat); port.disconnect(); }
    });
    port.onDisconnect.addListener(() => clearInterval(heartbeat));
    port.postMessage({ type: 'FETCH', ym: e.data.ym, aktorId: e.data.aktorId || null, needPrev: !!e.data.needPrev, months: Array.isArray(e.data.months) ? e.data.months.slice(0, 24) : [], skipDemografi: !!e.data.skipDemografi });
  });
})();
