// Varsler på e-post: forhåndsvisning av hvem som får varselet, og utsending (via serverfunksjonen «varsler»).
import * as api from './api.js';
import * as people from './people.js';
import { $, esc, toast, ymLabel } from './ui.js';

const LABEL = { report: 'Påminnelse om månedsrapporten', tasks: 'Påminnelse om oppgaver' };

function modal(html) {
  const ov = document.createElement('div');
  ov.className = 'pu-modal-bg';
  ov.innerHTML = `<div class="pu-modal nv-modal" role="dialog"><button type="button" class="pu-x" aria-label="Lukk">×</button>${html}</div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.onclick = (e) => { if (e.target === ov) close(); };
  $('.pu-x', ov).onclick = close;
  return { ov, close };
}

/** Viser hvem som får varselet, og sender når man bekrefter. ym gjelder månedsrapporten. */
export async function sendDialog(houseId, kind, ym) {
  const { ov, close } = modal(`<h2>${LABEL[kind]}</h2>${kind === 'report' ? `<p class="muted">Månedsrapporten for ${esc(ymLabel(ym).toLowerCase())}</p>` : ''}<div class="nv-body"><p class="muted">Finner mottakere …</p></div>`);
  const body = $('.nv-body', ov);
  let res;
  try { res = await api.notice(houseId, kind, { ym, dryRun: true }); }
  catch (e) { body.innerHTML = `<p class="nv-err">${esc(e.message)}</p>`; return; }
  const list = res.preview || [];
  body.innerHTML = `${list.length ? `<p>${list.length === 1 ? 'Én person' : `${list.length} personer`} får e-post:</p>
    <div class="nv-list">${list.map((p) => `<div class="nv-row"><b>${esc(p.name)}</b><span class="muted">${esc((p.items || []).join(' · '))}</span></div>`).join('')}</div>`
    : `<p>${kind === 'report' ? 'Ingen trenger påminnelse – enten er alt ferdig, eller ingen er koblet til avdelingene som mangler.' : 'Ingen har oppgaver med frist som har gått ut eller er innen 14 dager.'}</p>`}
    ${res.note ? `<p class="nv-note">${esc(res.note)}. Koble personer til avdelinger under <a href="#/admin">Folk og tilgang</a>.</p>` : ''}
    <div class="row pu-mfoot"><span class="spacer"></span><button type="button" class="btn" id="nv-cancel">Avbryt</button>
      ${list.length ? `<button type="button" class="btn primary" id="nv-send">Send til ${list.length}</button>` : ''}</div>`;
  $('#nv-cancel', ov).onclick = close;
  const sb = $('#nv-send', ov);
  if (sb) sb.onclick = async () => {
    sb.disabled = true; sb.textContent = 'Sender …';
    try {
      const r = await api.notice(houseId, kind, { ym });
      close();
      toast(r.failed && r.failed.length ? `Sendt til ${r.sent}, men feilet for ${r.failed.length}` : `Varselet er sendt til ${r.sent} ${r.sent === 1 ? 'person' : 'personer'}`);
    } catch (e) { sb.disabled = false; sb.textContent = 'Prøv igjen'; toast(e.message); }
  };
}

export const fmtLog = (l) => `${new Date(l.sent_at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })} kl. ${new Date(l.sent_at).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })} · ${l.recipients} mottaker${l.recipients === 1 ? '' : 'e'}${l.auto ? ' · automatisk' : l.sent_by ? ' · ' + people.name(l.sent_by) : ''}`;
