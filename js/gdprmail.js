// PERSONVERN-E-POST til kontakter (GDPR art. 13/14: informasjon når vi lagrer opplysninger om noen).
// Skrives fra kontaktkortet (fanen Samtykker) og sendes for hånd: «Kopier e-posten» (med knapp, til Outlook)
// eller «Åpne i e-postprogrammet». Deretter «Merk som sendt» → c.gdpr = { sent, by }.
// Har en bedriftskontakt ikke fått e-posten etter 7 dager, får den som la inn kontakten en oppgave
// med frist i dag (laget i den personens egen Kontor, så den bare lages én gang).
import * as S from './meetstore.js';
import * as people from './people.js';
import { $, esc, toast, uid } from './ui.js';
import { popup } from './modal.js';
import { gdprDue } from './contacts.js';
import * as MT from './msgtemplates.js';  // husets egne tekster (Administrasjon › Meldingsmaler)

const DAYS = 7;
const BTN = '[Knapp: Be om endring eller sletting]';
const today = () => S.ymd(new Date());
const privacyEmail = () => (S.settings() || {}).privacyEmail || 'kontor@fontenehusetsarpsborg.no';

/** Hva vi faktisk har lagret om kontakten, i vanlige ord */
async function storedList(c) {
  const org = c.orgId && S.getItem('org', c.orgId);
  const orgName = org ? org.name : (c.org || '').split(/\s[–-]\s/)[0];
  const L = ['navnet ditt'];
  if (c.email) L.push('e-postadressen din');
  if (c.phone) L.push('telefonnummeret ditt');
  if (orgName || c.role) L.push(`hvor du jobber${c.role ? ' og rollen din' : ''}${orgName ? ` (${orgName})` : ''}`);
  if ((c.depts || []).length) L.push('hvilke deler av huset du samarbeider med');
  if ((c.comment || '').trim()) L.push('korte notater om samarbeidet');
  try { const D = await import('./dialog.js'); if (D.convosForContact(c.id).length) L.push('e-poster og samtaler med deg som har med samarbeidet å gjøre'); } catch { /* */ }
  if (c.mass && c.mass.given) L.push('at du har sagt ja til å få nyhetsbrev og invitasjoner');
  return { L, orgName };
}
/** Teksten fra husets mal (bedrift eller privat) med det vi faktisk har lagret satt inn */
async function defaultText(ctx, c) {
  const house = (ctx.house && ctx.house.name) || 'Fontenehuset';
  const { L, orgName } = await storedList(c);
  const tpl = MT.get()[c.type === 'privat' ? 'private' : 'business'];
  const vars = { fornavn: (c.name || '').trim().split(/\s+/)[0] || '', navn: c.name || '', hus: house, bedrift: orgName || '',
    lagret: L.map((x) => '• ' + x[0].toUpperCase() + x.slice(1)).join('\n'), avsender: ctx.me.display_name || '', knapp: BTN, dato: '', arrangement: '' };
  const tidy = (t) => t.replace(/^Hei ,/m, 'Hei,');
  return { subject: tidy(MT.fill(tpl.subject, vars)), body: tidy(MT.fill(tpl.body, vars)) };
}
const mailtoReq = (c, house) => `mailto:${privacyEmail()}?subject=${encodeURIComponent(`Endring eller sletting av mine opplysninger – ${c.name || ''}`)}&body=${encodeURIComponent(`Hei ${house},\n\nJeg ønsker å (stryk det som ikke passer):\n- se hva dere har lagret om meg\n- endre: \n- slette opplysningene om meg\n\nHilsen ${c.name || ''}`)}`;
/** Teksten som HTML med en ordentlig knapp (for liming i Outlook) */
function toHtml(text, c, house) {
  const href = esc(mailtoReq(c, house));
  const btn = `<p style="margin:18px 0"><a href="${href}" style="display:inline-block;background:#EE7134;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:8px;font-family:Arial,sans-serif">Be om endring eller sletting</a></p>`;
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#1d1d1b">${text.split(/\n{2,}/).map((p) => {
    if (p.trim() === BTN) return btn;
    const lines = p.split('\n');
    if (lines.slice(1).every((l) => l.startsWith('• ')) && lines.length > 1) return `<p style="margin:0 0 4px">${esc(lines[0])}</p><ul style="margin:0 0 12px;padding-left:20px">${lines.slice(1).map((l) => `<li>${esc(l.slice(2))}</li>`).join('')}</ul>`;
    return `<p style="margin:0 0 12px">${lines.map(esc).join('<br>')}</p>`;
  }).join('')}</div>`;
}
const toPlain = (text, c, house) => text.replace(BTN, `Be om endring eller sletting: skriv til ${privacyEmail()}`);

/** Popup: skriv og send e-posten for hånd */
export async function compose(ctx, c, after) {
  const house = (ctx.house && ctx.house.name) || 'Fontenehuset';
  const p = popup({ title: 'E-post om personvern', sub: `Til ${c.name || ''}`, size: 'l', cls: 'kp-form',
    body: `<label>Til<input value="${esc(c.email || '')}" readonly></label>
      <label>Emne<input id="gm-s" value="" maxlength="160"></label>
      <label>Tekst<textarea id="gm-t" rows="18"></textarea><small>Les over og fyll inn det som mangler. Linja ${esc(BTN)} blir en knapp når du kopierer e-posten. Teksten kommer fra husets mal${ctx.me.superadmin || ctx.me.role === 'admin' ? ' (<a href="#/meldingsmaler">endre malen</a>)' : ''}.</small></label>
      <label>Hvor forespørsler om endring og sletting går<input id="gm-r" type="email" value="${esc(privacyEmail())}"><small>Lagres for hele huset.</small></label>
      <p class="muted gm-how">Send e-posten fra din egen e-post: <b>Kopier e-posten</b> og lim inn i en ny e-post i Outlook (knappen blir med), eller <b>Åpne i e-postprogrammet</b> (vanlig tekst). Trykk <b>Merk som sendt</b> når den er sendt.</p>`,
    foot: '<button type="button" class="btn" data-copy>Kopier e-posten</button><button type="button" class="btn" data-open>Åpne i e-postprogrammet</button><span class="spacer"></span><button type="button" class="btn" data-x>Lukk</button><button type="button" class="btn primary or" data-sent>Merk som sendt</button>' });
  const dt = await defaultText(ctx, c);
  $('#gm-t', p.body).value = dt.body; $('#gm-s', p.body).value = dt.subject;
  const saveReply = () => { const v = $('#gm-r', p.body).value.trim(); if (v && v !== privacyEmail()) { const st = S.settings(); st.privacyEmail = v; S.saveSettings(); } };
  $('[data-x]', p.el).onclick = () => p.forceClose();
  $('[data-copy]', p.el).onclick = async () => {
    saveReply();
    const text = $('#gm-t', p.body).value;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([toHtml(text, c, house)], { type: 'text/html' }), 'text/plain': new Blob([toPlain(text, c, house)], { type: 'text/plain' }) })]);
      toast('E-posten er kopiert – lim den inn i en ny e-post. Husk emnet.');
    } catch { try { await navigator.clipboard.writeText(toPlain(text, c, house)); toast('Kopiert som vanlig tekst'); } catch { toast('Kunne ikke kopiere'); } }
  };
  $('[data-open]', p.el).onclick = () => {
    saveReply();
    const body = toPlain($('#gm-t', p.body).value, c, house);
    location.href = `mailto:${encodeURIComponent(c.email || '')}?subject=${encodeURIComponent($('#gm-s', p.body).value)}&body=${encodeURIComponent(body).slice(0, 1800)}`;
  };
  $('[data-sent]', p.el).onclick = () => {
    saveReply();
    const cur = S.getContact(c.id); if (!cur) { p.forceClose(); return; }
    const g = { sent: S.now(), by: ctx.me.email };
    S.saveContact({ ...cur, gdpr: g });
    if (cur.gdprTask) { const t = S.listTasks().find((x) => x.id === cur.gdprTask); if (t && !t.done) S.saveTask({ ...t, done: true }); }
    toast('Registrert som sendt'); p.forceClose(); after && after();
  };
}

/** Kjøres når Kontor starter: oppgave til den som la inn kontakten, når e-posten ikke er sendt etter 7 dager */
export function check(ctx) {
  const me = ctx.me; if (!me || !S.ready()) return;
  const st = S.settings();
  if (!st.gdprSince) { st.gdprSince = S.now(); S.saveSettings(); return; }  // ordningen gjelder kontakter lagt inn fra nå av
  const limit = new Date(Date.now() - DAYS * 864e5).toISOString();
  S.listContacts().filter((c) => c.by === me.email && gdprDue(c) && !c.gdprTask && (c.created || '') <= limit).forEach((c) => {
    const id = uid();
    S.saveTask({ id, title: `Send e-post om personvern til ${c.name || 'kontakten'}`, html: '', who: [me.display_name || people.name(me.email)], due: today(), steps: [], notes: [], done: false,
      doc: [{ id: uid(), t: 'tekst', html: `<p>${esc(c.name || 'Kontakten')} ble lagt inn for over ${DAYS} dager siden og har ikke fått e-posten om hva vi har lagret. <a href="#/kontakter/k/${c.id}/samtykke">Åpne kontakten</a> og trykk «Skriv e-posten».</p>` }] });
    S.saveContact({ ...c, gdprTask: id });
  });
}
