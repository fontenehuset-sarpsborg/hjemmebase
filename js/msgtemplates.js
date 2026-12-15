// MELDINGSMALER (admin): husets egne tekster for personvern-e-post til bedriftskontakter, privatkontakter og medlemmer,
// og meldinger til medlemmer ved ulike anledninger (+ Melding: tittel, når, kanal, tekst).
// Lagres i settings.msgTemplates = { business, private, members: { subject, body }, memberMsgs: [{ id, title, when, channel, body }], updated, by }.
// «Kopier alt til Claude» lager én tekst med alle malene og en bestilling; svaret limes inn igjen med «Lim inn svar fra Claude».
// Brukes av js/gdprmail.js (personvern-e-posten). Meldingene til medlemmer sendes ikke automatisk ennå.
import * as S from './meetstore.js';
import { popup } from './modal.js';
import { $, $$, esc, toast, uid, copyText } from './ui.js';

export const VARS = [
  ['fornavn', 'Fornavnet til mottakeren'], ['navn', 'Hele navnet'], ['hus', 'Navnet på huset'],
  ['lagret', 'Lista over det vi faktisk har lagret (lages av Kontor)'], ['bedrift', 'Bedriften (tom hvis ingen)'],
  ['avsender', 'Navnet ditt'], ['knapp', 'Knappen «Be om endring eller sletting» (egen linje)'],
  ['dato', 'Dato (f.eks. for arrangement)'], ['arrangement', 'Navnet på arrangementet'],
];
const WHEN = ['Ved innmelding', 'Bursdag', 'Reachout (ikke sett på en stund)', 'Før et arrangement', 'Etter et arrangement', 'Ved utmelding', 'Manuelt'];

const PRIVACY_END = `Du har rett til å se hva vi har lagret, få det rettet eller slettet, og til å si nei til at vi lagrer det. Trykk på knappen under eller svar på denne e-posten, så ordner vi det.

{knapp}

Du kan også klage til Datatilsynet (datatilsynet.no).

Med vennlig hilsen
{avsender}
{hus}`;
export const DEFAULTS = {
  business: { subject: 'Opplysningene vi har lagret om deg – {hus}', body: `Hei {fornavn},

Takk for samarbeidet! Vi i {hus} har lagret noen opplysninger om deg i arbeidsverktøyet vårt, slik at vi kan holde kontakten.

Dette har vi lagret:
{lagret}

Hvorfor: Vi bruker opplysningene bare til samarbeidet med deg og {bedrift}. Grunnlaget er vår berettigede interesse i å ha kontakt med samarbeidspartnere (personvernforordningen artikkel 6 nr. 1 bokstav f).
Hvor lenge: Så lenge vi samarbeider. Når samarbeidet er slutt, sletter vi opplysningene.
Hvem ser dem: Bare de som jobber på {hus}. Vi deler dem ikke med andre.

${PRIVACY_END}` },
  private: { subject: 'Opplysningene vi har lagret om deg – {hus}', body: `Hei {fornavn},

Takk for at vi kan holde kontakten! Du har sagt ja til at vi i {hus} lagrer noen opplysninger om deg i arbeidsverktøyet vårt.

Dette har vi lagret:
{lagret}

Hvorfor: Vi bruker opplysningene bare til å holde kontakten med deg. Grunnlaget er samtykket ditt (personvernforordningen artikkel 6 nr. 1 bokstav a). Du kan trekke samtykket når du vil.
Hvor lenge: Til du ber oss slette dem, eller til vi ikke lenger har kontakt.
Hvem ser dem: Bare de som jobber på {hus}. Vi deler dem ikke med andre.

${PRIVACY_END}` },
  members: { subject: 'Slik tar vi vare på opplysningene dine – {hus}', body: `Hei {fornavn},

Velkommen som medlem i {hus}! Her er en kort forklaring på hvilke opplysninger vi har om deg, og hvorfor.

Dette har vi lagret:
{lagret}

Hvorfor: For at du skal kunne være medlem, og for at vi kan holde kontakten med deg. Vi lagrer ikke helseopplysninger.
Hvor lenge: Så lenge du er medlem. Når du melder deg ut, sletter vi opplysningene, bortsett fra det vi må ta vare på etter loven.
Hvem ser dem: Bare de som jobber på {hus}. Vi deler dem ikke med andre uten at du har sagt ja.

${PRIVACY_END}` },
  memberMsgs: [
    { id: 'm-velkommen', title: 'Velkommen som medlem', when: 'Ved innmelding', channel: 'E-post', body: 'Hei {fornavn}!\n\nSå fint at du er medlem i {hus}. Huset er åpent hver hverdag, og du er velkommen når det passer deg. Spør oss om alt.\n\nHilsen alle oss på {hus}' },
    { id: 'm-bursdag', title: 'Gratulerer med dagen', when: 'Bursdag', channel: 'SMS', body: 'Gratulerer med dagen, {fornavn}! Hilsen alle oss på {hus}' },
    { id: 'm-savner', title: 'Vi savner deg', when: 'Reachout (ikke sett på en stund)', channel: 'SMS', body: 'Hei {fornavn}! Det er en stund siden sist, og vi savner deg på {hus}. Du er velkommen innom når du vil. Hilsen oss på huset' },
    { id: 'm-arr', title: 'Påminnelse om arrangement', when: 'Før et arrangement', channel: 'SMS', body: 'Hei {fornavn}! Husk {arrangement} {dato}. Vi gleder oss til å se deg! Hilsen {hus}' },
  ],
};
const clone = (x) => JSON.parse(JSON.stringify(x));
/** Malene slik huset har dem (Kontors forslag der ingenting er lagt inn) */
export function get() {
  const t = (S.settings() || {}).msgTemplates || {};
  return { business: { ...DEFAULTS.business, ...(t.business || {}) }, private: { ...DEFAULTS.private, ...(t.private || {}) },
    members: { ...DEFAULTS.members, ...(t.members || {}) }, memberMsgs: Array.isArray(t.memberMsgs) ? t.memberMsgs : clone(DEFAULTS.memberMsgs), updated: t.updated, by: t.by };
}
/** Setter inn {plassholdere}. Ukjente står igjen som de er. */
export function fill(text, vars) {
  return String(text || '').replace(/\{([a-zæøå_]+)\}/gi, (m, k) => (vars[k.toLowerCase()] != null ? vars[k.toLowerCase()] : m))
    .replace(/ og \.(\s)/g, '.$1').replace(/ og (\.|\n)/g, '$1');
}

// ---------- tekst til og fra Claude ----------
const SECTIONS = [['business', 'BEDRIFTSKONTAKTER: PERSONVERN'], ['private', 'PRIVATKONTAKTER: PERSONVERN'], ['members', 'MEDLEMMER: PERSONVERN']];
export function toClaude(t, house) {
  const head = `Hei Claude! Dette er meldingsmalene i Kontor, arbeidsverktøyet til ${house || 'Fontenehuset'}.
Gå gjennom alle tekstene og gjør dem ferdige:
- norsk bokmål, enkelt og vennlig språk, korte setninger, uten skrivefeil
- personvern-tekstene skal oppfylle informasjonsplikten (personvernforordningen art. 13/14): hva vi lagrer, hvorfor og på hvilket grunnlag, hvor lenge, hvem som ser det, rettighetene og Datatilsynet
- ingen helseopplysninger eller diagnoser
- SMS skal være korte (helst under 160 tegn)
- behold plassholderne i krøllparentes nøyaktig som de er, og {knapp} på egen linje
- si fra under «KOMMENTARER» hvis noe bør avklares (f.eks. lovgrunnlag eller lagringstid)
Svar med hele teksten i nøyaktig samme format, med ===-linjene, så limer vi den rett inn i Kontor igjen.

Plassholdere: ${VARS.map(([k, d]) => `{${k}} = ${d}`).join('; ')}.
Valg for «Når»: ${WHEN.join(', ')}. Valg for «Kanal»: E-post, SMS.
`;
  const sec = SECTIONS.map(([k, lbl]) => `=== ${lbl} ===\nEmne: ${t[k].subject}\nTekst:\n${t[k].body.trim()}\n`).join('\n');
  const msgs = t.memberMsgs.map((m) => `=== MEDLEMMER: MELDING ===\nTittel: ${m.title}\nNår: ${m.when}\nKanal: ${m.channel}\nTekst:\n${(m.body || '').trim()}\n`).join('\n');
  return `${head}\n${sec}\n${msgs}\n=== KOMMENTARER ===\n\n=== SLUTT ===\n`;
}
/** Leser svaret fra Claude. Gir { business?, private?, members?, memberMsgs?, notes } eller null hvis formatet ikke kjennes igjen. */
export function fromClaude(text) {
  const parts = String(text || '').replace(/\r/g, '').split(/^===\s*(.+?)\s*===\s*$/m);
  if (parts.length < 3) return null;
  const out = { memberMsgs: [], notes: '' };
  const field = (b, name) => { const m = new RegExp(`^${name}:[ \\t]*(.*)$`, 'mi').exec(b); return m ? m[1].trim() : ''; };
  const body = (b) => { const i = b.search(/^Tekst:[ \t]*$/mi); return i < 0 ? '' : b.slice(i).replace(/^Tekst:[ \t]*\n?/i, '').trim(); };
  for (let i = 1; i < parts.length; i += 2) {
    const lbl = parts[i].toUpperCase().replace(/\s+/g, ' '), b = parts[i + 1] || '';
    const sec = SECTIONS.find(([, l]) => l === lbl);
    if (sec) { const bd = body(b); if (bd) out[sec[0]] = { subject: field(b, 'Emne'), body: bd }; }
    else if (lbl.startsWith('MEDLEMMER: MELDING')) { const bd = body(b); if (bd || field(b, 'Tittel')) out.memberMsgs.push({ id: uid(), title: field(b, 'Tittel') || 'Melding', when: field(b, 'Når') || 'Manuelt', channel: /sms/i.test(field(b, 'Kanal')) ? 'SMS' : 'E-post', body: bd }); }
    else if (lbl.startsWith('KOMMENTAR')) out.notes = b.trim();
  }
  if (!out.business && !out.private && !out.members && !out.memberMsgs.length) return null;
  if (!out.memberMsgs.length) delete out.memberMsgs;
  return out;
}

// ---------- siden (bare admin) ----------
export function show(ctx) {
  const root = ctx.root;
  const isAdmin = ctx.me.superadmin || (ctx.me.role === 'admin' && ctx.me.house_id === ctx.house.id);
  if (!isAdmin) { root.innerHTML = '<div class="mt"><h1 class="mt-h1">Meldingsmaler</h1><p class="muted">Bare admin kan se og endre meldingsmalene.</p></div>'; return; }
  let t = get();
  let saveT = null;
  const save = (now) => {
    clearTimeout(saveT);
    const go = () => { const st = S.settings(); st.msgTemplates = { ...t, updated: S.now(), by: ctx.me.display_name || ctx.me.email }; S.saveSettings(); const s = $('#mm-saved', root); if (s) s.textContent = 'Lagret'; };
    if (now) go(); else { const s = $('#mm-saved', root); if (s) s.textContent = 'Lagrer …'; saveT = setTimeout(go, 600); }
  };
  const tplCard = (k, title, sub) => `<section class="mt-card mm-card" data-sec="${k}">
      <div class="mm-ch"><div><h2>${title}</h2><p class="muted">${sub}</p></div><span class="spacer"></span><button type="button" class="btn sm" data-reset="${k}" title="Bytt tilbake til Kontors forslag">Kontors forslag</button></div>
      <label class="mm-f">Emne<input type="text" data-k="subject" value="${esc(t[k].subject)}" maxlength="160"></label>
      <label class="mm-f">Tekst<textarea data-k="body" rows="14">${esc(t[k].body)}</textarea></label>
    </section>`;
  const msgCard = (m, i) => `<div class="mm-msg" data-i="${i}">
      <div class="mm-mrow"><label class="mm-f mm-grow">Tittel<input type="text" data-m="title" value="${esc(m.title)}" maxlength="100"></label>
        <label class="mm-f">Når<select data-m="when">${[...new Set([...WHEN, m.when])].map((w) => `<option ${w === m.when ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label>
        <label class="mm-f">Kanal<select data-m="channel">${['E-post', 'SMS'].map((w) => `<option ${w === m.channel ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
        <button type="button" class="icon mm-del" data-del title="Slett meldingen" aria-label="Slett meldingen">×</button></div>
      <label class="mm-f">Tekst<textarea data-m="body" rows="${m.channel === 'SMS' ? 3 : 6}">${esc(m.body)}</textarea></label>
      ${m.channel === 'SMS' ? `<small class="muted mm-len">${(m.body || '').length} tegn${(m.body || '').length > 160 ? ' – blir mer enn én SMS' : ''}</small>` : ''}
    </div>`;
  const draw = () => {
    root.innerHTML = `<div class="mt mm">
      <div class="row pu-head"><div><h1 class="mt-h1">Meldingsmaler</h1><p class="sub" style="margin:0">Husets egne tekster til kontakter og medlemmer. Bare admin kan endre dem, og de kan endres når som helst.</p></div></div>
      <section class="mt-card mm-top">
        <div><b>Gjør tekstene ferdige med Claude</b><p class="muted">Kopier alt, lim det inn i en samtale med Claude og be om å få det gått gjennom. Lim svaret inn her igjen.</p></div>
        <span class="spacer"></span>
        <button type="button" class="btn primary or" id="mm-copy">Kopier alt til Claude</button>
        <button type="button" class="btn" id="mm-paste">Lim inn svar fra Claude</button>
      </section>
      <p class="muted mm-meta"><span id="mm-saved">${t.updated ? `Sist endret ${new Date(t.updated).toLocaleDateString('nb-NO')}${t.by ? ' av ' + esc(t.by) : ''}` : 'Ingen endringer ennå – dette er Kontors forslag.'}</span></p>
      <details class="mm-vars"><summary>Plassholdere du kan bruke</summary><ul>${VARS.map(([k, d]) => `<li><code>{${k}}</code> ${esc(d)}</li>`).join('')}</ul></details>
      ${tplCard('business', 'Bedriftskontakter', 'Personvern-e-posten til kontaktpersoner i bedrifter, kommuner og organisasjoner (berettiget interesse).')}
      ${tplCard('private', 'Privatkontakter', 'Personvern-e-posten til privatpersoner som har sagt ja til å bli lagret (samtykke).')}
      ${tplCard('members', 'Medlemmer: personvern', 'Hva medlemmer får vite om opplysningene vi har om dem.')}
      <section class="mt-card mm-card">
        <div class="mm-ch"><div><h2>Meldinger til medlemmer</h2><p class="muted">Tekster til ulike anledninger. De sendes ikke automatisk ennå; det kommer når SMS og e-post er koblet på.</p></div></div>
        <div id="mm-msgs">${t.memberMsgs.map(msgCard).join('') || '<p class="muted">Ingen meldinger ennå.</p>'}</div>
        <button type="button" class="add-big" id="mm-add">+ Melding</button>
      </section>
    </div>`;
    bind();
  };
  function bind() {
    $$('[data-sec]', root).forEach((sec) => {
      const k = sec.dataset.sec;
      $$('[data-k]', sec).forEach((el) => el.oninput = () => { t[k][el.dataset.k] = el.value; save(); });
    });
    $$('[data-reset]', root).forEach((b) => b.onclick = () => { const k = b.dataset.reset; if (!confirm('Bytte denne teksten tilbake til Kontors forslag?')) return; t[k] = clone(DEFAULTS[k]); save(true); draw(); });
    $$('.mm-msg', root).forEach((el) => {
      const m = t.memberMsgs[+el.dataset.i];
      $$('[data-m]', el).forEach((f) => { const ev = f.tagName === 'SELECT' ? 'onchange' : 'oninput'; f[ev] = () => { m[f.dataset.m] = f.value; save(); if (f.dataset.m === 'channel') { save(true); draw(); } const ln = $('.mm-len', el); if (ln && f.dataset.m === 'body') ln.textContent = `${f.value.length} tegn${f.value.length > 160 ? ' – blir mer enn én SMS' : ''}`; }; });
      $('[data-del]', el).onclick = () => { if (!confirm(`Slette «${m.title || 'meldingen'}»?`)) return; t.memberMsgs.splice(+el.dataset.i, 1); save(true); draw(); };
    });
    $('#mm-add', root).onclick = () => { t.memberMsgs.push({ id: uid(), title: '', when: 'Manuelt', channel: 'E-post', body: '' }); save(true); draw(); const l = $$('.mm-msg', root).pop(); if (l) $('input', l).focus(); };
    $('#mm-copy', root).onclick = () => copyText(toClaude(t, ctx.house.name), 'Kopiert – lim det inn i en samtale med Claude');
    $('#mm-paste', root).onclick = pasteDialog;
  }
  function pasteDialog() {
    const p = popup({ title: 'Lim inn svar fra Claude', size: 'l', cls: 'kp-form', body: `<p class="muted" style="margin:0 0 10px">Lim inn hele svaret, med ===-linjene. Du ser hva som blir endret før noe lagres.</p>
      <label>Svaret<textarea id="mp-t" rows="14" placeholder="=== BEDRIFTSKONTAKTER: PERSONVERN ===\nEmne: …"></textarea></label><div id="mp-r"></div>`,
      foot: '<span class="spacer"></span><button type="button" class="btn" id="mp-x">Avbryt</button><button type="button" class="btn primary or" id="mp-ok" disabled>Bruk tekstene</button>' });
    const box = p.el; let parsed = null;
    $('#mp-x', box).onclick = () => p.close(true);
    $('#mp-t', box).oninput = () => {
      parsed = fromClaude($('#mp-t', box).value);
      $('#mp-ok', box).disabled = !parsed;
      $('#mp-r', box).innerHTML = !$('#mp-t', box).value.trim() ? '' : !parsed ? '<p class="err">Finner ikke malene i teksten. Har ===-linjene blitt med?</p>'
        : `<div class="mm-prev"><b>Dette blir byttet ut:</b><ul>${SECTIONS.filter(([k]) => parsed[k]).map(([, l]) => `<li>${esc(l.toLowerCase().replace(/^./, (c) => c.toUpperCase()))}</li>`).join('')}${parsed.memberMsgs ? `<li>Meldinger til medlemmer (${parsed.memberMsgs.length}, erstatter de ${t.memberMsgs.length} som er der nå)</li>` : ''}</ul>${parsed.notes ? `<b>Kommentarer fra Claude:</b><p class="mm-notes">${esc(parsed.notes)}</p>` : ''}</div>`;
    };
    $('#mp-ok', box).onclick = () => {
      if (!parsed) return;
      SECTIONS.forEach(([k]) => { if (parsed[k]) t[k] = { subject: parsed[k].subject || t[k].subject, body: parsed[k].body }; });
      if (parsed.memberMsgs) t.memberMsgs = parsed.memberMsgs;
      save(true); p.close(true); draw(); toast('Tekstene fra Claude er lagt inn');
    };
    setTimeout(() => $('#mp-t', box).focus(), 40);
  }
  draw();
}
