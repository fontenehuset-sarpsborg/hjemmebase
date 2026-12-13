// BESKJEDER (022): Kontors meldingssystem. En beskjed legges til én avdeling (eller flere) og vises
// under Beskjeder og på «I dag». Signaturen er fornavnet ditt («– Kari»). På fellesbrukere
// (f.eks. kontor@…) er signaturen tom og må fylles ut, så vi vet hvem som skrev.
// Data: meet_items kind 'beskjed' { id, depts: [id], text, sign, by, at, done }
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid } from './ui.js';

const low = (s) => String(s || '').toLowerCase();
/** Fellesbrukere: kontor@ og andre som admin har lagt inn i innstillingene (settings.sharedAccounts) */
export function isShared(me) {
  const e = low(me && me.email);
  return /^kontor@/.test(e) || (S.settings().sharedAccounts || []).map(low).includes(e);
}
const firstName = (me) => String((me && (me.display_name || '')) || '').trim().split(/\s+/)[0] || '';
export const forDept = (id) => S.listItems('beskjed').filter((m) => (m.depts || []).includes(id)).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
const ago = (iso) => {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return 'nå'; if (m < 60) return `${m} min siden`; const h = Math.round(m / 60); if (h < 24) return `${h} t siden`;
  const d = Math.round(h / 24); if (d === 1) return 'i går'; if (d < 7) return `${d} dager siden`;
  const x = new Date(iso); return `${x.getDate()}.${x.getMonth() + 1}.${String(x.getFullYear()).slice(2)}`;
};

/**
 * Tegner beskjedene for avdelingen. opt.limit = vis bare de nyeste (snutt på «I dag»), opt.more = lenke til fanen.
 */
export function render(host, hc, opt = {}) {
  const d = hc.dept, me = hc.me, shared = isShared(me);
  const admin = me.superadmin || me.role === 'admin';
  const draw = () => {
    const all = forDept(d.id);
    const open = all.filter((m) => !m.done), done = all.filter((m) => m.done);
    const list = opt.limit ? open.slice(0, opt.limit) : open;
    host.innerHTML = `<div class="bm">
      <form class="bm-new" autocomplete="off">
        <textarea class="bm-t" rows="${opt.limit ? 2 : 3}" maxlength="1000" placeholder="Legg igjen en beskjed til ${esc(d.name)} …"></textarea>
        <div class="bm-row"><label class="bm-sign"><span>–</span><input class="bm-s" value="${shared ? '' : esc(firstName(me))}" placeholder="${shared ? 'Navnet ditt (må fylles ut)' : 'Navn'}" maxlength="40" ${shared ? 'required' : ''}></label>
          <span class="spacer"></span><button type="submit" class="btn primary or sm">Legg igjen</button></div>
      </form>
      <div class="bm-list">${list.map((m) => card(m)).join('') || '<p class="muted bm-empty">Ingen beskjeder ennå.</p>'}</div>
      ${opt.limit && open.length > opt.limit ? `<a class="dd-more" href="${opt.more}">Alle ${open.length} beskjeder ›</a>` : opt.limit && opt.more ? `<a class="dd-more" href="${opt.more}">Til beskjedene ›</a>` : ''}
      ${!opt.limit && done.length ? `<details class="bm-done"><summary>Gjort (${done.length})</summary>${done.map((m) => card(m)).join('')}</details>` : ''}
    </div>`;
    const f = $('.bm-new', host);
    f.onsubmit = (e) => {
      e.preventDefault();
      const text = $('.bm-t', f).value.trim(), sign = $('.bm-s', f).value.trim();
      if (!text) { $('.bm-t', f).focus(); return; }
      if (!sign) { toast('Skriv navnet ditt, så vi vet hvem beskjeden er fra'); $('.bm-s', f).focus(); return; }
      S.saveItem('beskjed', { id: uid(), depts: [d.id], text, sign, by: me.email, at: new Date().toISOString(), done: false });
      toast('Beskjeden er lagt igjen'); draw();
    };
    $('.bm-t', f).onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) f.requestSubmit(); };
    $$('[data-bm-done]', host).forEach((b) => b.onclick = () => { const m = S.getItem('beskjed', b.dataset.bmDone); if (!m) return; m.done = !m.done; S.saveItem('beskjed', m); draw(); });
    $$('[data-bm-del]', host).forEach((b) => b.onclick = () => { if (!confirm('Slette beskjeden?')) return; S.deleteItem('beskjed', b.dataset.bmDel); draw(); });
  };
  const card = (m) => `<div class="bm-c${m.done ? ' done' : ''}"><p>${esc(m.text).replace(/\n/g, '<br>')}</p>
    <div class="bm-meta"><b>– ${esc(m.sign || '')}</b><small>${esc(ago(m.at))}</small><span class="spacer"></span>
      <button type="button" class="bm-x" data-bm-done="${m.id}" title="${m.done ? 'Angre' : 'Merk som gjort'}">${m.done ? 'Angre' : 'Gjort'}</button>
      ${low(m.by) === low(me.email) || admin ? `<button type="button" class="bm-x" data-bm-del="${m.id}" title="Slett">Slett</button>` : ''}</div></div>`;
  draw();
}
