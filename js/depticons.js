// AVDELINGSIKONER (plassholdere): ett ikon per type avdeling, i to varianter.
//   outline («o»): streker, brukes i sidemenyen
//   solid   («s»): fylt, brukes foran navnet øverst på avdelingssiden
// Ikonene er SVG med currentColor, så de følger avdelingens farge (settings.deptColors) automatisk.
// Hvilket ikon en avdeling har: settings.deptIcons[id], ellers første funksjonspakke (kjøkken, drift …).
import * as S from './meetstore.js';

// Hver variant er en liste av [element-type, attributter]. «line» = alltid strek, også i solid.
const P = (d, extra = '') => `<path d="${d}"${extra}/>`;
export const ICONS = {
  kjokken: {
    name: 'Kjøkken',
    o: P('M4.5 11h15v4.5a4.5 4.5 0 0 1-4.5 4.5H9a4.5 4.5 0 0 1-4.5-4.5z') + P('M2 11.5h2.5M19.5 11.5H22M4.5 8.5h15M10 6.5h4') + P('M9 2.8c-.7.8.7 1.4 0 2.2M12 2.3c-.7.8.7 1.4 0 2.2M15 2.8c-.7.8.7 1.4 0 2.2'),
    s: P('M4.5 10.6h15v4.9a4.5 4.5 0 0 1-4.5 4.5H9a4.5 4.5 0 0 1-4.5-4.5z', ' class="f"') + P('M4 7.7h16v1.8H4zM9.6 5.6h4.8v1.4H9.6zM1.6 10.7h3.2v1.8H1.6zM19.2 10.7h3.2v1.8h-3.2z', ' class="f"') + P('M9 2.8c-.7.8.7 1.4 0 2.2M12 2.3c-.7.8.7 1.4 0 2.2M15 2.8c-.7.8.7 1.4 0 2.2'),
  },
  drift: {
    name: 'Drift',
    o: P('M14.8 3.2a4.6 4.6 0 0 0-4.4 6l-6.9 6.9a2 2 0 1 0 2.8 2.8l6.9-6.9a4.6 4.6 0 0 0 6-4.4l-2.4 2.4h-2.8V7.2z'),
    s: P('M14.8 3.2a4.6 4.6 0 0 0-4.4 6l-6.9 6.9a2 2 0 1 0 2.8 2.8l6.9-6.9a4.6 4.6 0 0 0 6-4.4l-2.4 2.4h-2.8V7.2z', ' class="f"') + P('M5.4 17.6h.01', ' class="w"'),
  },
  nord: {
    name: 'PC og gaming',
    // skjerm på fot + kabinett
    o: P('M2.5 5.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1z') + P('M8.5 14.5v3.5M5.5 18h6') + P('M17 3.5h3.5a.5.5 0 0 1 .5.5v15.5a.5.5 0 0 1-.5.5H17a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z') + P('M18.75 7h.01M18.75 16.5h.01'),
    s: P('M2.5 5.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1z', ' class="f"') + P('M8.5 14.5v3.5M5.5 18h6') + P('M17 3.5h3.5a.5.5 0 0 1 .5.5v15.5a.5.5 0 0 1-.5.5H17a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z', ' class="f"') + P('M18.75 7h.01M18.75 16.5h.01', ' class="w"'),
  },
  megafon: {
    name: 'Markedsføring',
    o: P('M3.5 10v4a1 1 0 0 0 1 1h2.2l5.3 4V5L6.7 9H4.5a1 1 0 0 0-1 1z') + P('M15.5 9.2a3.5 3.5 0 0 1 0 5.6M18 6.5a7 7 0 0 1 0 11'),
    s: P('M3.5 10v4a1 1 0 0 0 1 1h2.2l5.3 4V5L6.7 9H4.5a1 1 0 0 0-1 1z', ' class="f"') + P('M15.5 9.2a3.5 3.5 0 0 1 0 5.6M18 6.5a7 7 0 0 1 0 11'),
  },
  sokolog: {
    name: 'Søknader',
    o: P('M6 3h8l4 4v14H6z') + P('M14 3v4h4M9 12h6M9 15.5h4'),
    s: P('M6 3h8l4 4v14H6z', ' class="f"') + P('M9 12h6M9 15.5h4M14 3.4V7h3.6', ' class="w"'),
  },
  jobb: {
    name: 'Jobb og studie',
    o: P('M2.5 9 12 4.5 21.5 9 12 13.5z') + P('M6.5 11v4.2c0 1.4 2.5 2.8 5.5 2.8s5.5-1.4 5.5-2.8V11M21.5 9v5'),
    s: P('M2.5 9 12 4.5 21.5 9 12 13.5z', ' class="f"') + P('M6.5 11.6 12 14.2l5.5-2.6v3.6c0 1.4-2.5 2.8-5.5 2.8s-5.5-1.4-5.5-2.8z', ' class="f"') + P('M21.5 9v5'),
  },
  admin: {
    name: 'Ledelse',
    o: P('M4 20h16M6 20V10M10 20V10M14 20V10M18 20V10M3 8l9-4.5L21 8z'),
    s: P('M3 8l9-4.5L21 8z', ' class="f"') + P('M5 9.5h2.4V19H5zM9 9.5h2.4V19H9zM12.6 9.5H15V19h-2.4zM16.6 9.5H19V19h-2.4zM3.5 19.5h17v1.6h-17z', ' class="f"'),
  },
  annen: {
    name: 'Annen',
    o: P('M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z') + P('M12 12l8-4.6M12 12v9.2M12 12 4 7.4'),
    s: P('M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z', ' class="f"') + P('M12 12l8-4.6M12 12v9.2M12 12 4 7.4', ' class="w"'),
  },
};
const PACK_ORDER = ['kjokken', 'drift', 'nord', 'sokolog', 'jobb'];
/** Hvilket ikon avdelingen bruker: valgt i «Om avdelingen», ellers første pakke, ellers gjettet fra navnet */
export function iconKey(d) {
  const set = (sett().deptIcons || {})[d.id];
  if (set && ICONS[set]) return set;
  const packs = Array.isArray(d.packs) && d.packs.length ? d.packs : guess(d.name);
  return PACK_ORDER.find((k) => packs.includes(k)) || (/admin|ledelse/i.test(d.name || '') ? 'admin' : 'annen');
}
function guess(name) {
  const n = (name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return [/kj.kken|kjokken|kantine/.test(n) && 'kjokken', /drift|vaktmest/.test(n) && 'drift', /n.rd|nord|kommunik/.test(n) && 'nord', /s.kolog|sokolog|soknad/.test(n) && 'sokolog', /jobb|studie|utdann/.test(n) && 'jobb'].filter(Boolean);
}
const sett = () => { try { return S.settings() || {}; } catch { return {}; } };
/** Avdelingens farge; tåler at innstillingene ikke er lastet ennå (menyen tegnes før) */
export const colorOf = (d, deps) => { try { return S.deptColor(d.id, deps); } catch { return (sett().deptColors || {})[d.id] || '#EE7134'; } };
/** SVG-ikonet. variant 'o' (outline) eller 's' (solid). Fargen er avdelingens, med mindre color gis. */
export function deptIcon(d, variant = 'o', opt = {}) {
  const key = opt.key || iconKey(d), ic = ICONS[key] || ICONS.annen;
  const col = opt.color || colorOf(d, opt.deps);
  return `<svg class="dic dic-${variant}${opt.cls ? ' ' + opt.cls : ''}" viewBox="0 0 24 24" width="${opt.size || 20}" height="${opt.size || 20}" style="color:${col}" aria-hidden="true">${variant === 's' ? ic.s : ic.o}</svg>`;
}
