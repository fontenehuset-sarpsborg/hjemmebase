// Finner dato, klokkeslett, sted og lenke i fri norsk tekst (f.eks. en e-post med «Ønsker dere billetter?»).
// Brukes av E-post (js/mail.js) og Outlook-tillegget (outlook/taskpane.js) når et arrangement lages fra en e-post.
// Gjetter bare: alt kan rettes i skjemaet etterpå.

const MND = { jan: 1, feb: 2, mar: 3, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/** Neste gang denne dagen kommer (i år eller neste år) når året mangler */
function withYear(d, m, y, now) {
  if (y) { y = +y; if (y < 100) y += 2000; return iso(y, m, d); }
  const t = new Date(now.getFullYear(), m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return iso(t < today ? now.getFullYear() + 1 : now.getFullYear(), m, d);
}
const okDate = (d, m) => m >= 1 && m <= 12 && d >= 1 && d <= 31;

/** Første dato i teksten som ikke har vært (eller første dato i det hele tatt) */
export function findDate(text, now = new Date()) {
  const t = ` ${String(text || '').toLowerCase()} `;
  const hits = [];
  // 14. januar 2027 / 14 jan / lørdag 14. januar
  for (const m of t.matchAll(/(\d{1,2})\.?\s*(jan|feb|mar|apr|mai|may|jun|jul|aug|sep|okt|oct|nov|des|dec)[a-zæøå]*\.?(?:\s+(\d{4}))?/g)) {
    const d = +m[1], mo = MND[m[2]]; if (okDate(d, mo)) hits.push({ i: m.index, v: withYear(d, mo, m[3], now) });
  }
  // 14.01.2027 / 14.1.27 / 14/1 / 14.01.
  for (const m of t.matchAll(/(?<![\d.:])(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?(?![\d:])/g)) {
    const d = +m[1], mo = +m[2];
    if (!okDate(d, mo)) continue;
    if (!m[3] && /^\s*(kr|,-|%)/.test(t.slice(m.index + m[0].length))) continue;   // «14.50 kr» er ikke en dato
    hits.push({ i: m.index, v: withYear(d, mo, m[3], now) });
  }
  // 2027-01-14
  for (const m of t.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) if (okDate(+m[3], +m[2])) hits.push({ i: m.index, v: m[0] });
  hits.sort((a, b) => a.i - b.i);
  const today = iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
  return (hits.find((h) => h.v >= today) || hits[0] || {}).v || '';
}

/** Klokkeslett: «kl. 18», «kl 18.30», «18:00–21:00», «fra 18.00 til 21.00» → { time, end } */
export function findTime(text) {
  const t = String(text || '').toLowerCase();
  const T = (h, m) => (+h <= 23 && +(m || 0) <= 59 ? `${pad(+h)}:${pad(+(m || 0))}` : '');
  let m = t.match(/(?:kl\.?\s*|fra\s+)?(\d{1,2})[:.](\d{2})\s*(?:-|–|til)\s*(?:kl\.?\s*)?(\d{1,2})(?:[:.](\d{2}))?/);
  if (m && T(m[1], m[2]) && T(m[3], m[4])) return { time: T(m[1], m[2]), end: T(m[3], m[4]) };
  m = t.match(/kl\.?\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s*(?:-|–|til)\s*(\d{1,2})(?:[:.](\d{2}))?)?/);
  if (m && T(m[1], m[2])) return { time: T(m[1], m[2]), end: m[3] ? T(m[3], m[4]) : '' };
  m = t.match(/(?<![\d.])([01]?\d|2[0-3]):([0-5]\d)(?![\d])/);
  if (m) return { time: T(m[1], m[2]), end: '' };
  return { time: '', end: '' };
}

/** «Sted: …», «Adresse: …» eller «på/i <Stor bokstav …>» etter et klokkeslett er for usikkert – bare merkede linjer */
export function findPlace(text) {
  const m = String(text || '').match(/^\s*(?:sted|adresse|oppmøte(?:sted)?|lokale)\s*:\s*(.{2,100})$/im);
  return m ? m[1].trim() : '';
}
export function findLink(text) {
  const m = String(text || '').match(/https?:\/\/[^\s<>"')\]]+/i);
  return m ? m[0].replace(/[.,;:!?]+$/, '') : '';
}
/** «SV: VS: Fwd: Invitasjon til …» → «Invitasjon til …» */
export const cleanSubject = (s) => String(s || '').replace(/^\s*((sv|vs|re|fw|fwd|aw|wg)\s*:\s*)+/i, '').trim();

/** Alt på én gang: { title, date, time, end, location, link, info } */
export function sniffEvent(subject, body, now = new Date()) {
  const text = `${subject || ''}\n${body || ''}`;
  const { time, end } = findTime(text);
  const info = String(body || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 800);
  return { title: cleanSubject(subject).slice(0, 80), date: findDate(text, now), time, end, location: findPlace(body), link: findLink(body), info };
}
