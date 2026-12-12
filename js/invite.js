// Inviterte personer (navn, e-post, telefon) – brukes av møter og kalender.
// E-post brukes til Outlook-invitasjon. Telefon blir bare liggende i Kontor.
import * as people from './people.js';
import * as S from './meetstore.js';
import { $, $$, esc, toast } from './ui.js';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Tegn listen inn i host og hold state.invite oppdatert. onChange kalles ved hver endring. */
export function mountInvite(host, state, onChange, opts = {}) {
  state.invite = Array.isArray(state.invite) ? state.invite : [];
  const draw = () => {
    const list = state.invite;
    const left = people.members().filter((x) => x.email && !list.some((a) => (a.email || '').toLowerCase() === x.email.toLowerCase()));
    host.innerHTML = `<div class="inv">
      <div class="inv-list">${list.map((a, i) => `<span class="inv-chip${a.kontor ? ' user' : ''}" title="${esc([a.email, a.phone].filter(Boolean).join(' · '))}">${esc(a.name || a.email)}${a.email ? '' : ' <i>(ingen e-post)</i>'}<button type="button" data-rm="${i}" aria-label="Fjern ${esc(a.name || a.email)}">×</button></span>`).join('') || `<span class="muted inv-none">${esc(opts.empty || 'Ingen inviterte')}</span>`}</div>
      <div class="inv-add">
        ${left.length ? `<select class="inv-pick" aria-label="Legg til bruker"><option value="">+ Bruker i Kontor …</option>${left.map((x) => `<option value="${esc(x.email.toLowerCase())}">${esc(x.display_name)}</option>`).join('')}</select>` : ''}
        <button type="button" class="btn sm inv-new">+ Legg til person</button>
      </div>
      <div class="inv-form" hidden>
        <input class="inv-n" placeholder="Navn" maxlength="80" aria-label="Navn">
        <input class="inv-e" type="email" placeholder="E-post" maxlength="120" aria-label="E-post">
        <input class="inv-p" type="tel" placeholder="Telefon (valgfritt)" maxlength="20" aria-label="Telefon">
        <button type="button" class="btn sm primary inv-ok">Legg til</button><button type="button" class="btn sm inv-x">Avbryt</button>
      </div>
      <small class="muted inv-note">${esc(opts.note || 'De med e-post får invitasjon fra Outlook. Telefonnummeret blir bare i Kontor.')}</small>
    </div>`;
    $$('[data-rm]', host).forEach((b) => b.onclick = () => { list.splice(+b.dataset.rm, 1); onChange(); draw(); });
    const pick = $('.inv-pick', host);
    if (pick) pick.onchange = () => {
      const x = people.members().find((p) => (p.email || '').toLowerCase() === pick.value);
      if (x) { list.push({ name: x.display_name, email: pick.value, kontor: true }); onChange(); draw(); }
    };
    const form = $('.inv-form', host);
    $('.inv-new', host).onclick = () => { form.hidden = false; $('.inv-n', host).focus(); };
    $('.inv-x', host).onclick = () => { form.hidden = true; };
    const add = () => {
      const name = $('.inv-n', host).value.trim(), email = $('.inv-e', host).value.trim().toLowerCase(), phone = $('.inv-p', host).value.trim();
      if (!name && !email) return $('.inv-n', host).focus();
      if (email && !EMAIL.test(email)) { toast('Sjekk e-postadressen'); return $('.inv-e', host).focus(); }
      if (email && list.some((a) => a.email === email)) return toast('Den personen er allerede invitert');
      list.push({ name: name || email, email, ...(phone ? { phone } : {}) }); onChange(); draw();
    };
    $('.inv-ok', host).onclick = add;
    $$('.inv-form input', host).forEach((i) => i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } if (e.key === 'Escape') { e.stopPropagation(); form.hidden = true; } });
  };
  draw();
  return { redraw: draw };
}

export const INVITE_CSS = `
.inv { display: flex; flex-direction: column; gap: 6px; }
.inv-list { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.inv-chip { display: inline-flex; align-items: center; gap: 4px; background: #eef1f6; color: #1d1d1b; border-radius: 999px; padding: 3px 4px 3px 11px; font-size: 13px; }
.inv-chip.user { background: #1f3f7a; color: #fff; }
.inv-chip i { font-style: normal; opacity: .7; font-size: 11.5px; }
.inv-chip button { all: unset; cursor: pointer; width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 15px; }
.inv-chip button:hover { background: rgba(0,0,0,.12); }
.inv-chip.user button:hover { background: rgba(255,255,255,.2); }
.inv-none { font-size: 13px; }
.inv-add { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.inv-add select { width: auto; font-size: 13px; padding: 5px 8px; }
.inv-form { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; background: #f6f5f2; border-radius: 10px; padding: 8px; }
.inv-form[hidden] { display: none; }
.inv-form input { width: auto; flex: 1 1 140px; min-width: 0; font-size: 14px; }
.inv-note { font-size: 12px; }
.btn.sm { padding: 5px 11px; font-size: 13px; }
.mt-inv { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
.mt-inv-place { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--mut); }
.mt-inv-place input { max-width: 360px; color: var(--ink); font-size: 15px; }
.mt-inv-h { display: block; font-size: 13px; color: var(--mut); margin-bottom: 4px; }
`;
let cssDone = false;
export function ensureInviteCss() {
  if (cssDone || document.getElementById('inv-css')) return; cssDone = true;
  const st = document.createElement('style'); st.id = 'inv-css'; st.textContent = INVITE_CSS; document.head.appendChild(st);
}

// ---------- i planleggingen av møter (vises bare når Kalender legger møter i Outlook) ----------
export const DEFAULT_PLACE = 'Fontenehuset Sarpsborg';
/** Legger Kalender møter i Outlook? (tillegg – KALENDER) */
export function meetingsToOutlook() {
  try { const c = S.settings().calendar || {}; return !!c.target && c.meetingsToOutlook !== false; } catch { return false; }
}
export function meetInviteHtml(m) {
  if (!meetingsToOutlook()) return '';
  return `<div class="mt-inv">
    <label class="mt-inv-place">Sted<input type="text" id="p-place" value="${esc(m.location || DEFAULT_PLACE)}" maxlength="120"></label>
    <div class="mt-inv-l"><span class="mt-inv-h">Inviterte</span><div id="p-inv"></div></div>
    <small class="muted">Møtet legges i Outlook-kalenderen ${esc(S.settings().calendar.target)}. De inviterte får invitasjon på e-post, med tid og sted, og får beskjed hvis det endres.</small>
  </div>`;
}
export function bindMeetInvite(root, m, touch) {
  const host = $('#p-inv', root); if (!host) return;
  ensureInviteCss();
  if (!m.location) m.location = DEFAULT_PLACE;
  mountInvite(host, m, () => touch(), { empty: 'Ingen inviterte ennå' });
  const pl = $('#p-place', root); if (pl) pl.oninput = () => { m.location = pl.value.trim(); touch(); };
}
