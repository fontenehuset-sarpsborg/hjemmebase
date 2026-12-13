// IDÉBANK (022): tanker og ideer avdelingen vil gjøre (først for sosiale medier), med lenker til eksempler.
// Data: meet_items kind 'ide' { id, dept, title, text, links: [url], channel, status: 'ide'|'planlagt'|'publisert', by, created }
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid } from './ui.js';
import { popup } from './modal.js';

const STATUS = [['ide', 'Idé'], ['planlagt', 'Planlagt'], ['publisert', 'Publisert']];
const CHANNELS = ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'Nettsiden', 'Nyhetsbrev', 'Podcast', 'Annet'];
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
let filt = 'ide';

export function render(el, hc) {
  const d = hc.dept;
  const draw = () => {
    const all = S.listItems('ide').filter((i) => i.dept === d.id).sort((a, b) => (b.created || '').localeCompare(a.created || ''));
    const list = all.filter((i) => (i.status || 'ide') === filt);
    el.innerHTML = `<div class="ib">
      <div class="ib-bar"><div class="seg">${STATUS.map(([k, l]) => `<button type="button" data-f="${k}" class="${filt === k ? 'on' : ''}">${l} <small>${all.filter((i) => (i.status || 'ide') === k).length}</small></button>`).join('')}</div>
        <span class="spacer"></span><button type="button" class="btn primary or sm" id="ib-new">+ Ny idé</button></div>
      <div class="ib-grid">${list.map((i) => `<button type="button" class="ib-c" data-id="${i.id}"><b>${esc(i.title || 'Uten tittel')}</b>
        ${i.text ? `<span class="ib-t">${esc(i.text.slice(0, 160))}${i.text.length > 160 ? ' …' : ''}</span>` : ''}
        <span class="ib-m">${i.channel ? `<i>${esc(i.channel)}</i>` : ''}${(i.links || []).length ? `<i>🔗 ${(i.links || []).length}</i>` : ''}</span></button>`).join('') || `<p class="muted">Ingen ${filt === 'ide' ? 'ideer' : filt === 'planlagt' ? 'planlagte' : 'publiserte'} ennå.</p>`}</div></div>`;
    $$('[data-f]', el).forEach((b) => b.onclick = () => { filt = b.dataset.f; draw(); });
    $('#ib-new', el).onclick = () => open(null);
    $$('[data-id]', el).forEach((b) => b.onclick = () => open(b.dataset.id));
  };
  const open = (id) => {
    const isNew = !id;
    const i = id ? { ...S.getItem('ide', id) } : { id: uid(), dept: d.id, title: '', text: '', links: [], channel: '', status: filt, by: hc.me.email, created: S.now() };
    const p = popup({ title: isNew ? 'Ny idé' : 'Idé', size: 'm', cls: 'kp-form',
      body: `<label>Tittel<input id="ie-t" value="${esc(i.title)}" maxlength="120" placeholder="F.eks. Påskequiz på Instagram"></label>
        <label>Tanker og detaljer<textarea id="ie-x" rows="5" maxlength="4000" placeholder="Hva, hvorfor, hvem kan være med …">${esc(i.text || '')}</textarea></label>
        <div class="ib-two"><label>Kanal<select id="ie-ch"><option value="">Velg …</option>${CHANNELS.map((c) => `<option ${i.channel === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <label>Status<select id="ie-s">${STATUS.map(([k, l]) => `<option value="${k}" ${(i.status || 'ide') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
        <span class="bo-lbl">Lenker til eksempler</span><div id="ie-l" class="ib-links"></div>
        <div class="ib-add"><input id="ie-nl" type="url" placeholder="Lim inn en lenke …"><button type="button" class="btn sm" id="ie-addl">Legg til</button></div>`,
      foot: `${isNew ? '' : '<button type="button" class="btn danger-txt" data-del>Slett</button>'}<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Lagre</button>` });
    const drawL = () => { $('#ie-l', p.body).innerHTML = (i.links || []).map((u, k) => `<span class="ib-l"><a href="${esc(u)}" target="_blank" rel="noopener">${esc(host(u))}</a><button type="button" data-rl="${k}" aria-label="Fjern">×</button></span>`).join('') || '<small class="muted">Ingen lenker.</small>'; $$('[data-rl]', p.body).forEach((b) => b.onclick = () => { i.links.splice(+b.dataset.rl, 1); drawL(); }); };
    const addL = () => { const v = $('#ie-nl', p.body).value.trim(); if (!v) return; if (!/^https?:\/\//.test(v)) { toast('Lenken må starte med https://'); return; } i.links = [...(i.links || []), v]; $('#ie-nl', p.body).value = ''; drawL(); };
    $('#ie-addl', p.body).onclick = addL; $('#ie-nl', p.body).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addL(); } };
    drawL();
    $('[data-x]', p.el).onclick = () => p.forceClose();
    const del = $('[data-del]', p.el); if (del) del.onclick = () => { if (!confirm('Slette ideen?')) return; S.deleteItem('ide', i.id); p.forceClose(); draw(); };
    $('[data-ok]', p.el).onclick = () => {
      i.title = $('#ie-t', p.body).value.trim(); if (!i.title) { toast('Gi ideen en tittel'); return; }
      i.text = $('#ie-x', p.body).value.trim(); i.channel = $('#ie-ch', p.body).value; i.status = $('#ie-s', p.body).value;
      if ($('#ie-nl', p.body).value.trim()) addL();
      S.saveItem('ide', i); p.forceClose(); toast('Lagret'); filt = i.status; draw();
    };
    if (isNew) setTimeout(() => $('#ie-t', p.body).focus(), 50);
  };
  draw();
}
