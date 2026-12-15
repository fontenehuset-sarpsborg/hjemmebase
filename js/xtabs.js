// EGNE FANER på kort (kontaktkort, bedriftskort): «+» bakerst lager en ny fane med fritekst.
// Lagres på kortet som rec.xtabs = [{ id, title, text }]. Brukes for å prøve ut hva kortene trenger,
// før det eventuelt bygges som ordentlige felt.
import { $, $$, esc, uid } from './ui.js';

const PREFIX = 'x:';
export const isX = (tab) => String(tab || '').startsWith(PREFIX);

/** Knappene for de egne fanene og «+» (settes inn etter de faste fanene) */
export function tabsHtml(rec, cur, { canEdit = true } = {}) {
  return (rec.xtabs || []).map((t) => `<button type="button" data-tab="${PREFIX}${t.id}" class="xt-tab${cur === PREFIX + t.id ? ' on' : ''}">${esc(t.title || 'Uten navn')}</button>`).join('')
    + (canEdit ? '<button type="button" class="xt-add" data-xadd title="Legg til en egen fane" aria-label="Legg til en egen fane">+</button>' : '');
}
/** Innholdet når en egen fane er valgt */
export function panelHtml(rec, cur, { canEdit = true } = {}) {
  const t = (rec.xtabs || []).find((x) => PREFIX + x.id === cur);
  if (!t) return '';
  return `<div class="xt-panel">
    ${canEdit ? `<label class="xt-lbl">Navn på fanen<input data-xt="title" value="${esc(t.title || '')}" maxlength="40"></label>` : ''}
    <label class="xt-lbl">Tekst<textarea data-xt="text" rows="9" placeholder="Skriv det du vil ha her. Ikke helseopplysninger." ${canEdit ? '' : 'readonly'}>${esc(t.text || '')}</textarea></label>
    ${canEdit ? '<button type="button" class="linkbtn xt-del" data-xdel>Slett fanen</button>' : ''}
  </div>`;
}
/**
 * Kobler knappene. rec = kortet, setTab(ny) bytter fane og tegner på nytt, changed() kalles ved endring.
 */
export function bind(host, rec, cur, setTab, changed = () => {}) {
  const add = $('[data-xadd]', host);
  if (add) add.onclick = () => {
    const title = (prompt('Hva skal fanen hete?', '') || '').trim();
    if (!title) return;
    const t = { id: uid(), title: title.slice(0, 40), text: '' };
    rec.xtabs = [...(rec.xtabs || []), t]; changed(); setTab(PREFIX + t.id);
  };
  const t = (rec.xtabs || []).find((x) => PREFIX + x.id === cur);
  if (!t) return;
  $$('[data-xt]', host).forEach((el) => el.oninput = () => {
    t[el.dataset.xt] = el.value; changed();
    if (el.dataset.xt === 'title') { const b = $(`[data-tab="${PREFIX}${t.id}"]`, host); if (b) b.textContent = el.value || 'Uten navn'; }
  });
  const del = $('[data-xdel]', host);
  if (del) del.onclick = () => {
    if ((t.text || '').trim() && !confirm(`Slette fanen «${t.title}» og teksten i den?`)) return;
    rec.xtabs = rec.xtabs.filter((x) => x !== t); changed(); setTab(null);
  };
}
