// Navn på brukere i huset: viser navn i stedet for e-post der det er lagret e-post («sist endret av» o.l.).
import * as api from './api.js';

let houseId = null;
let map = null;        // e-post (små bokstaver) -> navn
let list = [];
let loading = null;

export async function load(h) {
  if (houseId === h && map) return map;
  if (loading && houseId === h) return loading;
  houseId = h;
  loading = api.listMembersWithDepts(h).then((r) => r.members).then((ms) => {
    list = ms; map = new Map(ms.filter((m) => m.display_name).map((m) => [m.email.toLowerCase(), m.display_name]));
    return map;
  }).catch(() => (map = new Map())).finally(() => { loading = null; });
  return loading;
}
export function forget() { map = null; }
/** «hakon@…» → «Håkon Hansen» hvis vi kjenner navnet; ellers uendret (e-post forkortes) */
export function name(s) {
  if (!s) return '';
  const k = String(s).trim().toLowerCase();
  if (map && map.has(k)) return map.get(k);
  if (k.includes('@')) { const [a, b] = k.split('@'); return `${a}@${b.slice(0, 4)}…`; }
  return s;
}
/** Navn på alle brukere (til forslag når man tildeler oppgaver og personer) */
export const names = () => list.map((m) => m.display_name).filter(Boolean);
/** Brukerne med navn og hovedgruppe (department_ids) */
export const members = () => list.filter((m) => m.display_name);
