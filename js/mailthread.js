// Deler en e-post (med eldre svar sitert under) opp i enkeltmeldinger.
// Brukes av Outlook-tillegget når en samtale lagres i Kontor. Ingen nettverk, bare tekst inn og meldinger ut.
// Kjenner igjen sitat-hoder fra Outlook (norsk og engelsk) og Gmail/Apple Mail («Den … skrev …:», «On … wrote:»).

const MND = { januar: 0, jan: 0, january: 0, februar: 1, feb: 1, february: 1, mars: 2, mar: 2, march: 2, april: 3, apr: 3, mai: 4, may: 4, juni: 5, jun: 5, june: 5,
  juli: 6, jul: 6, july: 6, august: 7, aug: 7, september: 8, sep: 8, sept: 8, oktober: 9, okt: 9, october: 9, oct: 9, november: 10, nov: 10, desember: 11, des: 11, december: 11, dec: 11 };

/** Leser datoer som «13. desember 2026 09:40», «Sunday, December 13, 2026 9:40 AM», «13.12.2026 kl. 09:40» */
export function parseDate(s) {
  const t = String(s || '').toLowerCase().replace(/kl\.?/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  let y, mo, d, h = 0, mi = 0;
  let m = t.match(/(\d{1,2})\.?\s+([a-zæøå]+)\.?\s+(\d{4})/); // 13. desember 2026
  if (m && MND[m[2]] != null) { d = +m[1]; mo = MND[m[2]]; y = +m[3]; }
  if (y == null) { m = t.match(/([a-zæøå]+)\.?\s+(\d{1,2}),?\s+(\d{4})/); if (m && MND[m[1]] != null) { mo = MND[m[1]]; d = +m[2]; y = +m[3]; } } // December 13, 2026
  if (y == null) { m = t.match(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})/); if (m) { d = +m[1]; mo = +m[2] - 1; y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; } } // 13.12.2026
  if (y == null) { m = t.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; } }
  if (y == null) return null;
  const tm = t.match(/(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(am|pm)?(?!\d)(?![./]\d)/g);
  if (tm) { const last = tm[tm.length - 1].match(/(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(am|pm)?/); h = +last[1]; mi = +last[2]; if (last[3] === 'pm' && h < 12) h += 12; if (last[3] === 'am' && h === 12) h = 0; }
  const x = new Date(y, mo, d, h, mi);
  return isNaN(x) ? null : x;
}

/** «Kari Hansen <kari@firma.no>» → { name, email } */
export function parseAddr(s) {
  const t = String(s || '').replace(/["']/g, '').trim();
  const m = t.match(/^(.*?)\s*[<[(]\s*(?:mailto:)?([^\s<>()[\]]+@[^\s<>()[\]]+)\s*[>\])]/);
  if (m) return { name: m[1].trim() || m[2], email: m[2].toLowerCase() };
  const e = t.match(/[^\s<>()]+@[^\s<>()]+/);
  return e ? { name: t.replace(e[0], '').trim() || e[0], email: e[0].toLowerCase() } : { name: t, email: '' };
}

const HEAD_FROM = /^\s*\*?(?:From|Fra|Von|Från)\*?:\s*(.+)$/i;
const HEAD_DATE = /^\s*\*?(?:Sent|Sendt|Date|Dato|Gesendet|Skickat)\*?:\s*(.+)$/i;
const HEAD_OTHER = /^\s*\*?(?:To|Til|Cc|Kopi|Subject|Emne|Betreff|Ämne|Importance|Prioritet)\*?:/i;
const HEAD_TO = /^\s*\*?(To|Til|An|Till)\*?:\s*(.+)$/i;
const HEAD_CC = /^\s*\*?(Cc|Kopi|Kopia)\*?:\s*(.+)$/i;
/** «Kari <k@x.no>; Ola <o@x.no>» → [{ name, email }] */
export function parseAddrList(s) {
  return String(s || '').split(/[;,](?![^<]*>)/).map((x) => parseAddr(x)).filter((a) => a.email || a.name);
}
// «On 10 Dec 2026, Ola <ola@x.no> wrote:» og «Den tor. 10. des. 2026 kl. 12:30 skrev Ola <ola@x.no>:»
const WROTE_EN = /^\s*(?:On|Am|Le)\s+(.+?)\s+(?:wrote|schrieb|a écrit)\s*:\s*$/i;
const WROTE_NO = /^\s*(?:Den|På)\s+(.+?)\s+skrev\s+(.+?)\s*:\s*$/i;
function wrote(l) {
  let m = l.match(WROTE_NO); if (m) return { date: m[1], who: m[2] };
  m = l.match(WROTE_EN); if (m) return { date: m[1], who: m[1].replace(/^.*?\d{1,2}[:.]\d{2}(?:\s*(?:am|pm))?\s*,?\s*/i, '').replace(/^.*?\d{4},?\s*/, '') };
  return null;
}
const ORIG = /^\s*-{2,}\s*(?:Original Message|Opprinnelig melding|Videresendt melding|Forwarded message)\s*-{2,}\s*$/i;

/**
 * Deler teksten i meldinger, nyeste først slik e-posten er skrevet.
 * top = { name, email, at } for den øverste meldingen (fra Outlook).
 * Returnerer [{ name, email, at (ISO eller ''), text }] eldst først.
 */
export function splitThread(body, top = {}) {
  const lines = String(body || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/^(?:>\s?)+/, ''));
  const msgs = [];
  let cur = { name: top.name || '', email: (top.email || '').toLowerCase(), at: top.at || '', to: top.to || [], cc: top.cc || [], lines: [] };
  const push = () => { const text = clean(cur.lines.join('\n')); if (text || msgs.length === 0) msgs.push({ name: cur.name, email: cur.email, at: cur.at, to: cur.to || [], cc: cur.cc || [], text }); };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (ORIG.test(l)) continue;
    const f = l.match(HEAD_FROM);
    // Outlook-hode: Fra:/From: og en dato-linje rett under (i alle fall innen 4 linjer)
    if (f) {
      let dateLine = '', j = i + 1;
      for (; j < Math.min(lines.length, i + 6); j++) { const d = lines[j].match(HEAD_DATE); if (d) { dateLine = d[1]; break; } if (!HEAD_OTHER.test(lines[j]) && lines[j].trim()) break; }
      if (dateLine) {
        push();
        const a = parseAddr(f[1]); const at = parseDate(dateLine);
        cur = { name: a.name, email: a.email, at: at ? at.toISOString() : '', to: [], cc: [], lines: [] };
        // Til/Kopi kan stå både før og etter dato-linjen
        for (let k = i + 1; k < j; k++) { const t = lines[k].match(HEAD_TO); if (t) cur.to = parseAddrList(t[2]); const c = lines[k].match(HEAD_CC); if (c) cur.cc = parseAddrList(c[2]); }
        i = j; while (i + 1 < lines.length && (HEAD_OTHER.test(lines[i + 1]) || HEAD_DATE.test(lines[i + 1]))) { i++; const t = lines[i].match(HEAD_TO); if (t) cur.to = parseAddrList(t[2]); const c = lines[i].match(HEAD_CC); if (c) cur.cc = parseAddrList(c[2]); }
        continue;
      }
    }
    let w = wrote(l), two = false;
    if (!w && i + 1 < lines.length) { w = wrote(l + ' ' + lines[i + 1]); two = !!w; }
    if (w) {
      push();
      const a = parseAddr(w.who); const at = parseDate(w.date);
      cur = { name: a.name, email: a.email, at: at ? at.toISOString() : '', to: [], cc: [], lines: [] };
      if (two) i++;
      continue;
    }
    cur.lines.push(l);
  }
  push();
  return msgs.reverse();
}
function clean(t) {
  return t.replace(/\[cid:[^\]]*\]/g, '').replace(/^\s*_{5,}\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 12000);
}
/** Nøkkel for å kjenne igjen samme melding når en tråd lagres på nytt */
export const msgKey = (m) => m.mid || `${(m.email || m.name || '').toLowerCase()}|${(m.at || '').slice(0, 16)}`;
/** Alle adresser i en melding (fra, til, kopi) */
export const msgAddrs = (m) => [{ name: m.name, email: m.email }, ...(m.to || []), ...(m.cc || [])].filter((a) => a && (a.email || a.name));
/** Slår sammen to lister uten doble meldinger, eldst først */
export function mergeMsgs(a = [], b = []) {
  const seen = new Set(); const out = [];
  // en melding kan finnes både med mid (fra Outlook) og uten (fra et sitat): sammenlign også på avsender + minutt
  const soft = (m) => `${(m.email || m.name || '').toLowerCase()}|${(m.at || '').slice(0, 16)}`;
  [...a, ...b].forEach((m) => {
    const k = msgKey(m), s2 = soft(m);
    const i = out.findIndex((x) => msgKey(x) === k || (m.at && soft(x) === s2));
    if (i < 0) { out.push(m); seen.add(k); } else if (m.mid && !out[i].mid) out[i] = { ...out[i], ...m, link: { ...(out[i].link || {}), ...(m.link || {}) } };
    else if (m.link) out[i].link = { ...(out[i].link || {}), ...m.link };
  });
  return out.sort((x, y) => (x.at || '').localeCompare(y.at || ''));
}
