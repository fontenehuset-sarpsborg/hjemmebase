// «Meld inn sak» – offentlig skjema (QR-kode), virker uten innlogging.
// Velg møte: husmøte, avdelingsmøte (velg avdeling) eller standardmøte (ønsk en standard og begrunn det).
import * as api from './api.js';
import { SECTIONS, sectionOf } from './standards.js';
import { $, $$, esc } from './ui.js';

const LABEL = { hus: 'Husmøte', avd: 'Avdelingsmøte', standard: 'Standardmøte' };

export async function show(root, houseId, opts = {}) {
  document.body.classList.add('public-form');
  root.innerHTML = '<div class="loading">Laster …</div>';
  let info = null;
  try { info = await api.publicHouseInfo(houseId); } catch (e) { console.error(e); }
  if (!info) {
    root.innerHTML = `<div class="mt sub-wrap"><div class="mt-card"><h2>Fant ikke skjemaet</h2><p class="muted">Lenken ser ut til å være feil, eller skjemaet er ikke satt opp ennå.</p></div></div>`;
    return;
  }
  const state = { type: 'hus', deptId: '', std: '' };
  const deps = info.departments || [];
  const stds = info.standards || {};
  const stdText = (n) => ((stds[n] && stds[n].text) || '').replace(/\s+/g, ' ');
  const stdOptions = SECTIONS.map(([start], i) => {
    const end = (SECTIONS[i + 1] ? SECTIONS[i + 1][0] : 38) - 1;
    const opts2 = [];
    for (let n = start; n <= end; n++) { const t = stdText(n); opts2.push(`<option value="${n}">${n}. ${esc(t ? (t.length > 80 ? t.slice(0, 80).replace(/\s+\S*$/, '') + ' …' : t) : sectionOf(n))}</option>`); }
    return `<optgroup label="${esc(SECTIONS[i][1])}">${opts2.join('')}</optgroup>`;
  }).join('');

  const draw = () => {
    root.innerHTML = `<div class="mt sub-wrap">
      ${opts.back ? `<a class="back" href="${opts.back}">‹ Tilbake</a>` : ''}
      <div class="sub-brand">${info.logo ? `<img src="${esc(info.logo)}" alt="${esc(info.name)}">` : `<b>${esc(info.name)}</b>`}</div>
      <h1 class="mt-h1">Meld inn en sak</h1>
      <p class="sub">Har du noe du vil ta opp? Velg hvilket møte det gjelder, så tas det med når møtet planlegges.</p>
      <div class="mt-card sub-card">
        <div class="sub-k">Hvilket møte gjelder det?</div>
        <div class="sub-types">${Object.entries(LABEL).filter(([k]) => k !== 'avd' || deps.length).map(([k, l]) => `<button type="button" class="sub-type ${state.type === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
        ${state.type === 'avd' ? `<label>Hvilken avdeling?<select id="sb-dep"><option value="">Velg avdeling …</option>${deps.map((d) => `<option value="${d.id}" ${state.deptId === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>` : ''}
        ${state.type === 'standard' ? `
          <label>Hvilken standard ønsker du å snakke om?<select id="sb-std"><option value="">Velg standard …</option>${stdOptions}</select></label>
          <div id="sb-std-text" class="sub-std"></div>
          <label>Hvorfor ønsker du denne standarden?<textarea id="sb-d" rows="4" placeholder="Fortell gjerne hva du lurer på, eller hvorfor den passer nå"></textarea></label>`
        : `<label>Hva gjelder saken?<input type="text" id="sb-t" maxlength="200" placeholder="Kort tittel"></label>
          <label>Fortell litt mer (valgfritt)<textarea id="sb-d" rows="5"></textarea></label>`}
        <label>Ditt navn (valgfritt)<input type="text" id="sb-f" maxlength="100"></label>
        <p class="err" id="sb-err"></p>
        <button class="primary or wide big-btn" id="sb-go">Send inn</button>
      </div></div>`;
    $$('[data-t]', root).forEach((b) => b.onclick = () => { state.type = b.dataset.t; draw(); });
    const dep = $('#sb-dep', root); if (dep) dep.onchange = () => { state.deptId = dep.value; };
    const st = $('#sb-std', root);
    if (st) {
      if (state.std) st.value = state.std;
      const showText = () => { state.std = st.value; const t = st.value ? ((stds[st.value] && stds[st.value].text) || '') : ''; $('#sb-std-text', root).textContent = t; };
      st.onchange = showText; showText();
    }
    $('#sb-go', root).onclick = submit;
  };
  async function submit() {
    const err = $('#sb-err', root); err.textContent = '';
    const p = { type: state.type, from: $('#sb-f', root).value.trim() };
    if (state.type === 'standard') {
      p.std = +$('#sb-std', root).value; p.reason = $('#sb-d', root).value.trim();
      if (!p.std) { err.textContent = 'Velg en standard.'; return; }
    } else {
      p.title = $('#sb-t', root).value.trim(); p.desc = $('#sb-d', root).value.trim();
      if (!p.title) { err.textContent = 'Skriv kort hva saken gjelder.'; $('#sb-t', root).focus(); return; }
      if (state.type === 'avd') { p.deptId = state.deptId; if (!p.deptId) { err.textContent = 'Velg avdeling.'; return; } }
    }
    const btn = $('#sb-go', root); btn.disabled = true; btn.textContent = 'Sender …';
    try {
      await api.submitCase(houseId, p);
      const where = state.type === 'avd' ? `avdelingsmøtet for ${(deps.find((d) => d.id === state.deptId) || {}).name || 'avdelingen'}` : state.type === 'standard' ? 'standardmøtet' : 'husmøtet';
      $('.sub-card', root).innerHTML = `<div class="sub-done"><div class="sub-check">✓</div><h2>Takk!</h2><p>Saken er sendt inn og tas med når ${esc(where)} planlegges.</p>
        <button class="btn" id="sb-again">Meld inn en til</button></div>`;
      $('#sb-again', root).onclick = () => { state.std = ''; draw(); };
      if (opts.onSent) opts.onSent();
    } catch (e) {
      err.textContent = e.message || 'Noe gikk galt. Prøv igjen.';
      btn.disabled = false; btn.textContent = 'Send inn';
    }
  }
  draw();
}
