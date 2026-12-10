// «Tilhører prosjekt»: nedtrekksliste for møter og notater (velg prosjekt eller lag et nytt)
import * as S from './meetstore.js';
import { esc, uid, toast } from './ui.js';

export function projectSelect(cur) {
  const ps = S.listProjects().filter((p) => p.status !== 'ferdig' || p.id === cur);
  const act = ps.filter((p) => p.status !== 'drom'), drm = ps.filter((p) => p.status === 'drom');
  const o = (p) => `<option value="${p.id}" ${p.id === cur ? 'selected' : ''}>${esc(p.title || 'Uten navn')}</option>`;
  return `<select><option value="">Ingen</option>${act.length ? `<optgroup label="Aktive prosjekter">${act.map(o).join('')}</optgroup>` : ''}${drm.length ? `<optgroup label="Drømmeprosjekter">${drm.map(o).join('')}</optgroup>` : ''}<option value="__ny">+ Nytt prosjekt …</option></select>`;
}
export function bindProjectSelect(sel, cur, set) {
  if (!sel) return;
  sel.onchange = () => {
    if (sel.value !== '__ny') { set(sel.value); return; }
    const name = (prompt('Navn på det nye prosjektet:') || '').trim();
    if (!name) { sel.value = cur || ''; return; }
    const p = { id: uid(), title: name, desc: '', type: 'vanlig', due: '', status: 'arbeid', unit: 'Episode', doc: [{ id: uid(), t: 'tekst', html: '' }], contacts: [], images: [], episodes: [], by: '' };
    S.saveProject(p);
    sel.insertAdjacentHTML('afterbegin', '');
    const opt = document.createElement('option'); opt.value = p.id; opt.textContent = name; sel.insertBefore(opt, sel.lastElementChild); sel.value = p.id;
    toast(`Prosjektet «${name}» er laget`); set(p.id);
  };
}

