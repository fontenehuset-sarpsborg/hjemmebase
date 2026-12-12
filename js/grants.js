// Søknader: arkiv over hvor man kan søke (kilder) og søknader med steg.
// Data i møtelageret (meet_items: grant). type: 'kilde' (hvor man kan søke) eller 'soknad' (en søknad; standard for gamle).
//
// Stegene i en søknad er vanlige oppgaver (meet_items: task) med t.grant = { id, n, rel, days }, så de kommer med
// på tavla, i varsler og på dashbordet. Stegene lages fra søknadsmaler som daglig leder setter opp selv
// (meet_settings: settings.grantTemplates). Frister kan være relative: «X dager før søknadsfristen» eller «X dager etter forrige steg».
import * as S from './meetstore.js';
import * as tasks from './tasks.js';
import { $, $$, esc, toast, uid, MND } from './ui.js';

export const STATUS = {
  ide: { l: 'Idé', c: '#9a948c' }, arbeid: { l: 'Under arbeid', c: '#c98a12' }, sendt: { l: 'Sendt', c: '#2c4f9e' }, venter: { l: 'Venter på svar', c: '#5b5fc7' },
  innvilget: { l: 'Innvilget', c: '#2f7d4f' }, delvis: { l: 'Delvis innvilget', c: '#5E9C3A' }, avslatt: { l: 'Avslått', c: '#b3261e' }, rapport: { l: 'Rapportert', c: '#6b655d' },
};
const OPEN = ['ide', 'arbeid', 'sendt', 'venter'];
const LOGTYPES = ['Telefon', 'E-post', 'Møte', 'Brev', 'Annet'];

// ---------- maler ----------
const st = (title, rel = 'none', days = 0) => ({ title, rel, days });
export const DEFAULT_TEMPLATES = [
  { id: 'stiftelse', name: 'Stiftelse eller fond', steps: [st('Les kriterier og frist'), st('Avklar beløp med daglig leder'), st('Samle vedlegg (budsjett, regnskap, vedtekter)', 'before', 10), st('Skriv utkast', 'before', 7), st('Gjennomlesing', 'before', 3), st('Send og lagre kvittering', 'before', 1), st('Etterspør status', 'after', 28)] },
  { id: 'offentlig', name: 'Kommune eller offentlig tilskudd', steps: [st('Les kriterier og frist'), st('Sjekk rapporten fra i fjor'), st('Avklar beløp med daglig leder'), st('Samle vedlegg (budsjett, regnskap, vedtekter)', 'before', 10), st('Skriv utkast', 'before', 7), st('Gjennomlesing', 'before', 3), st('Send og lagre kvittering', 'before', 1), st('Etterspør status', 'after', 28)] },
  { id: 'gave', name: 'Liten gave eller sponsor', steps: [st('Ta kontakt'), st('Send kort forespørsel', 'after', 3), st('Følg opp', 'after', 14), st('Takk', 'after', 3)] },
];
const AFTER = {
  innvilget: [st('Takk giveren', 'after', 3), st('Registrer beløpet', 'after', 7), st('Rapporter bruken av midlene')],
  avslatt: [st('Be om tilbakemelding', 'after', 7)],
};
AFTER.delvis = AFTER.innvilget;
export const templates = () => { const t = S.settings().grantTemplates; return Array.isArray(t) && t.length ? t : DEFAULT_TEMPLATES; };

// ---------- hjelpere ----------
const kr = (n) => (n || n === 0 ? `${Number(n).toLocaleString('nb-NO')} kr` : '–');
const range = (k) => (k.amountFrom && k.amountTo ? `${kr(k.amountFrom).replace(' kr', '')}–${kr(k.amountTo)}` : k.amountFrom ? kr(k.amountFrom) : k.amountTo ? `opptil ${kr(k.amountTo)}` : '–');
const dmy = (s) => { if (!s) return ''; const d = S.parseDay(s); return `${d.getDate()}. ${MND[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`; };
const dm = (s) => { if (!s) return ''; const d = S.parseDay(s); return `${d.getDate()}. ${MND[d.getMonth()].slice(0, 3)}`; };
const today = () => S.ymd(new Date());
const addD = (s, n) => { const d = S.parseDay(s || today()); d.setDate(d.getDate() + n); return S.ymd(d); };
const left = (s) => { if (!s) return ''; const n = Math.round((S.parseDay(s) - S.parseDay(today())) / 864e5); return n < 0 ? `${-n} d over` : n === 0 ? 'i dag' : `${n} d igjen`; };
const badge = (s) => { const x = STATUS[s] || STATUS.ide; return `<span class="gr-st" style="--gc:${x.c}">${esc(x.l)}</span>`; };
const isSource = (g) => g.type === 'kilde';
const inDept = (hc) => (g) => !hc || !hc.dept || !g.dept || g.dept === hc.dept.id;
export const allApps = (hc) => S.listItems('grant').filter((g) => !isSource(g)).filter(inDept(hc));
const sources = (hc) => S.listItems('grant').filter(isSource).filter(inDept(hc));
export const stepsOf = (g) => S.listTasks().filter((t) => t.grant && t.grant.id === g.id).sort((a, b) => (a.grant.n || 0) - (b.grant.n || 0));
/** Neste åpne steg i hver åpen søknad (brukes av dashbord) */
export const nextSteps = (hc) => allApps(hc).filter((g) => OPEN.includes(g.status)).map((g) => ({ g, t: stepsOf(g).find((t) => !t.done) })).filter((x) => x.t);
const by = (hc) => hc.me.display_name || hc.me.email;
const SVG_CLOCK = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/** Lager oppgaver for stegene. deadline = søknadsfristen; startDue = dato for «etter forrige» når ingen forrige har frist. */
function makeSteps(hc, g, steps, startN = 0, startDue = today()) {
  let prev = startDue;
  steps.forEach((s, i) => {
    let due = '';
    if (s.rel === 'before' && g.deadline) due = addD(g.deadline, -(+s.days || 0));
    if (s.rel === 'after') due = addD(prev, +s.days || 0);
    if (due) prev = due;
    S.saveTask({ id: uid(), title: s.title, html: '', doc: [{ id: uid(), t: 'tekst', html: '' }], who: [], due, steps: [], notes: [], done: false,
      dept: g.dept || null, grant: { id: g.id, n: startN + i + 1, rel: s.rel || 'none', days: +s.days || 0 }, by: by(hc) });
  });
}
/** Når et steg krysses av: «etter forrige steg» regnes fra i dag, og statusen følger med */
function onStepDone(g, t) {
  const list = stepsOf(g), i = list.findIndex((x) => x.id === t.id), next = list[i + 1];
  if (next && !next.done && next.grant.rel === 'after') { next.due = addD(today(), next.grant.days || 0); S.saveTask(next); }
  if (g.status === 'ide') g.status = 'arbeid';
  if (/^send/i.test(t.title || '') && ['ide', 'arbeid'].includes(g.status)) { g.status = 'venter'; g.sent = today(); }
}

/** Kalles når et søknadssteg krysses av et annet sted (Oppgaver, dashbord) */
export function stepDone(t) { const g = t && t.grant && S.getItem('grant', t.grant.id); if (!g || !t.done) return; onStepDone(g, t); S.saveItem('grant', g); }
function newApp(hc, from) {
  const g = S.saveItem('grant', { id: uid(), type: 'soknad', title: from ? from.title || from.funder : '', funder: from ? from.funder || from.title : '', sourceId: from ? from.id : null, status: 'ide',
    amountApplied: null, amountGranted: null, deadline: from ? from.deadline || '' : '', decision: '', link: from ? from.link || '' : '', contacts: from ? [...(from.contacts || [])] : [],
    criteria: '', notes: '', files: [], log: [], dept: hc.dept ? hc.dept.id : null, by: by(hc) });
  return g;
}
function newSource(hc) {
  return S.saveItem('grant', { id: uid(), type: 'kilde', title: '', funder: '', desc: '', amountFrom: null, amountTo: null, deadline: '', deadlineNote: '', link: '', contacts: [], criteria: '', notes: '', files: [], dept: hc.dept ? hc.dept.id : null, by: by(hc) });
}
const base = (hc) => `#/avd/${hc.dept.id}`;

// ---------- modul på avdelingssiden ----------
export async function modGrants(hc, b, act) {
  const all = allApps(hc), open = all.filter((g) => OPEN.includes(g.status)).sort((a, x) => (a.deadline || '9').localeCompare(x.deadline || '9'));
  const y = String(new Date().getFullYear());
  const granted = all.filter((g) => ['innvilget', 'delvis', 'rapport'].includes(g.status) && (g.decision || g.updated || '').startsWith(y)).reduce((s, g) => s + (+g.amountGranted || 0), 0);
  const next = nextSteps(hc).filter((x) => x.t.due).sort((a, x) => a.t.due.localeCompare(x.t.due)).slice(0, 4);
  b.innerHTML = `<div class="gr-sum"><div><b>${open.length}</b><span>åpne</span></div><div><b>${all.filter((g) => ['sendt', 'venter'].includes(g.status)).length}</b><span>venter svar</span></div><div><b>${kr(granted)}</b><span>innvilget i ${y}</span></div></div>
    ${open.slice(0, 4).map((g) => `<a class="dd-row" href="${base(hc)}/soknad/${g.id}" data-pin-kind="grant" data-pin-id="${g.id}" data-pin-title="${esc(g.title || g.funder || 'Søknad')}"><b>${esc(g.title || 'Uten navn')}</b><small class="muted">${badge(g.status)} ${esc(g.funder || '')}${g.deadline ? ` · frist ${dmy(g.deadline)} (${left(g.deadline)})` : ''}</small></a>`).join('') || '<p class="muted">Ingen åpne søknader.</p>'}
    ${next.length ? `<h3 class="dd-sub">Neste steg</h3>${next.map((x) => `<a class="dd-row gr-nrow" href="${base(hc)}/soknad/${x.g.id}" data-pin-kind="task" data-pin-id="${x.t.id}" data-pin-title="${esc(x.t.title)}"><b>${esc(x.t.title)}</b><small class="muted ${x.t.due < today() ? 'late' : ''}">${esc(x.g.title || x.g.funder || '')} · ${dm(x.t.due)} (${left(x.t.due)})</small></a>`).join('')}` : ''}
    <a class="dd-more" href="${base(hc)}/soknader">Alle søknader ›</a>`;
  act.innerHTML = '<button class="btn sm" id="gr-new">+ Ny</button>';
  $('#gr-new').onclick = () => { const g = newApp(hc); hc.go(`${base(hc)}/soknad/${g.id}`); };
}

// ---------- liste: søknader og arkivet ----------
export async function renderList(hc, tabArg) {
  let f = { st: 'apne', q: '', tab: tabArg === 'kilder' ? 'kilder' : 'soknader' };
  const draw = () => {
    const q = f.q.toLowerCase();
    const head = `<a class="back" href="${hc.back}">‹ ${esc(hc.dept.name)}</a>
      <div class="dp-head"><div><div class="eyebrow">${esc(hc.dept.name)}</div><h1 class="mt-h1">Søknader</h1></div><span class="spacer"></span>
        <a class="btn" href="${base(hc)}/soknadsmaler">Søknadsmaler</a>
        <button class="btn primary or" id="gr-new">${f.tab === 'kilder' ? '+ Ny kilde' : '+ Ny søknad'}</button></div>
      <nav class="pj-tabs" role="tablist"><button type="button" data-tab="soknader" class="${f.tab === 'soknader' ? 'on' : ''}">Søknader <span>${allApps(hc).filter((g) => OPEN.includes(g.status)).length}</span></button><button type="button" data-tab="kilder" class="${f.tab === 'kilder' ? 'on' : ''}">Hvor vi kan søke <span>${sources(hc).length}</span></button></nav>`;
    if (f.tab === 'kilder') {
      const list = sources(hc).filter((k) => !q || [k.title, k.funder, k.desc, k.criteria].join(' ').toLowerCase().includes(q)).sort((a, x) => (a.title || a.funder || '').localeCompare(x.title || x.funder || '', 'nb'));
      hc.root.innerHTML = `<div class="mt dpt gr">${head}
        <div class="gr-filter"><input id="gr-q" placeholder="Søk i arkivet" value="${esc(f.q)}"><span class="muted">Steder dere kan søke, med beløp, kriterier og vedlegg. Gjør en kilde om til en søknad når dere vil søke.</span></div>
        <div class="mt-card gr-table">
          <div class="gr-tr gr-th gr-k"><span>Hvor</span><span>Beløp</span><span>Frist</span><span>Søknader</span></div>
          ${list.map((k) => { const n = allApps(hc).filter((g) => g.sourceId === k.id); return `<a class="gr-tr gr-k" href="${base(hc)}/soknad/${k.id}"><span><b>${esc(k.title || k.funder || 'Uten navn')}</b><small class="muted">${esc((k.desc || '').slice(0, 110))}</small></span><span>${range(k)}</span><span>${k.deadline ? dmy(k.deadline) : esc(k.deadlineNote || '–')}</span><span>${n.length ? `${n.length} (${n.filter((g) => ['innvilget', 'delvis', 'rapport'].includes(g.status)).length} innvilget)` : '–'}</span></a>`; }).join('') || '<p class="muted" style="padding:12px">Arkivet er tomt. Legg inn steder dere kan søke.</p>'}
        </div></div>`;
    } else {
      const list = allApps(hc).filter((g) => (f.st === 'alle' || (f.st === 'apne' ? OPEN.includes(g.status) : g.status === f.st)) && (!q || [g.title, g.funder, g.notes].join(' ').toLowerCase().includes(q)))
        .sort((a, x) => (a.deadline || '9999').localeCompare(x.deadline || '9999'));
      const sum = (k) => list.reduce((s, g) => s + (+g[k] || 0), 0);
      hc.root.innerHTML = `<div class="mt dpt gr">${head}
        <div class="gr-filter"><div class="seg">${[['apne', 'Åpne'], ...Object.entries(STATUS).map(([k, v]) => [k, v.l]), ['alle', 'Alle']].map(([k, l]) => `<button type="button" data-st="${k}" class="${f.st === k ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
          <input id="gr-q" placeholder="Søk" value="${esc(f.q)}"></div>
        <div class="mt-card gr-table">
          <div class="gr-tr gr-th"><span>Søknad</span><span>Status</span><span>Frist</span><span>Neste steg</span><span>Søkt / innvilget</span></div>
          ${list.map((g) => { const s = stepsOf(g), nx = s.find((t) => !t.done); return `<a class="gr-tr" href="${base(hc)}/soknad/${g.id}" data-pin-kind="grant" data-pin-id="${g.id}" data-pin-title="${esc(g.title || g.funder || 'Søknad')}"><span><b>${esc(g.title || 'Uten navn')}</b><small class="muted">${esc(g.funder || '')}</small></span><span>${badge(g.status)}${s.length ? `<small class="muted">${s.filter((t) => t.done).length}/${s.length} steg</small>` : ''}</span><span>${g.deadline ? `${dmy(g.deadline)}<small class="muted ${OPEN.includes(g.status) && g.deadline < today() ? 'late' : ''}">${OPEN.includes(g.status) ? left(g.deadline) : ''}</small>` : '–'}</span><span>${nx ? `${esc(nx.title)}${nx.due ? `<small class="muted ${nx.due < today() ? 'late' : ''}">${dm(nx.due)}</small>` : ''}` : '–'}</span><span>${kr(g.amountApplied)}<small class="muted">${g.amountGranted ? kr(g.amountGranted) : ''}</small></span></a>`; }).join('') || '<p class="muted" style="padding:12px">Ingen søknader her.</p>'}
          ${list.length ? `<div class="gr-tr gr-tot"><span>Sum (${list.length})</span><span></span><span></span><span></span><span>${kr(sum('amountApplied'))}<small>${kr(sum('amountGranted'))} innvilget</small></span></div>` : ''}
        </div></div>`;
      $$('[data-st]').forEach((x) => x.onclick = () => { f.st = x.dataset.st; draw(); });
    }
    $$('[data-tab]').forEach((x) => x.onclick = () => { f.tab = x.dataset.tab; f.q = ''; draw(); });
    const qi = $('#gr-q'); qi.oninput = () => { f.q = qi.value; const p = qi.selectionStart; draw(); const n = $('#gr-q'); n.focus(); n.setSelectionRange(p, p); };
    $('#gr-new').onclick = () => { const g = f.tab === 'kilder' ? newSource(hc) : newApp(hc); hc.go(`${base(hc)}/soknad/${g.id}`); };
  };
  draw();
}

// ---------- én søknad eller kilde ----------
export async function renderGrant(hc, id) {
  const g = S.getItem('grant', id);
  if (!g) { hc.root.innerHTML = `<div class="mt"><p class="muted">Fant ikke søknaden.</p><a href="${hc.back}">Tilbake</a></div>`; return; }
  g.log = g.log || []; g.contacts = g.contacts || []; g.files = g.files || [];
  const src = isSource(g);
  let tab = 'oversikt', saveT = null;
  const save = () => { clearTimeout(saveT); S.saveItem('grant', g); const s = $('#gr-saved'); if (s) s.textContent = 'Lagret'; };
  const touch = () => { clearTimeout(saveT); const s = $('#gr-saved'); if (s) s.textContent = 'Lagrer …'; saveT = setTimeout(save, 500); };
  const contacts = S.listContacts();
  const source = g.sourceId && S.getItem('grant', g.sourceId);
  const tabs = () => [['oversikt', 'Oversikt'], ['kriterier', 'Kriterier'], ['notater', 'Interne notater'], ['vedlegg', 'Vedlegg', g.files.length], ['kontakt', src ? 'Kontakt' : 'Kontakt og logg', g.contacts.length + (src ? 0 : g.log.length)]];

  const overview = () => src ? `
      <section class="mt-card"><div class="gr-fields">
        <label class="wide">Kort beskrivelse<textarea id="g-desc" rows="3" maxlength="1000" placeholder="Hva gir de penger til?">${esc(g.desc || '')}</textarea></label>
        <label>Beløp fra (kr)<input id="g-from" type="number" min="0" step="1000" value="${g.amountFrom ?? ''}"></label>
        <label>Beløp til (kr)<input id="g-to" type="number" min="0" step="1000" value="${g.amountTo ?? ''}" placeholder="Tomt = fast beløp"></label>
        <label>Neste frist<input id="g-deadline" type="date" value="${esc(g.deadline || '')}"></label>
        <label class="wide">Om fristen<input id="g-dlnote" value="${esc(g.deadlineNote || '')}" placeholder="F.eks. Løpende, eller 1. mars hvert år" maxlength="120"></label>
        <label class="wide">Lenke<input id="g-link" type="url" value="${esc(g.link || '')}" placeholder="https://"></label>
      </div></section>
      <section class="mt-card"><h2>Søknader hit</h2>${allApps(null).filter((x) => x.sourceId === g.id).map((x) => `<a class="dd-row" href="${base(hc)}/soknad/${x.id}"><b>${esc(x.title || 'Søknad')}</b><small class="muted">${badge(x.status)} ${x.deadline ? dmy(x.deadline) : ''} ${x.amountGranted ? '· ' + kr(x.amountGranted) : ''}</small></a>`).join('') || '<p class="muted">Ingen ennå.</p>'}
        <p><button class="btn primary or" id="g-convert">Gjør om til søknad …</button></p></section>` : `
      <section class="mt-card"><div class="gr-fields">
        <label>Giver / fond<input id="g-funder" value="${esc(g.funder || '')}" placeholder="F.eks. Stiftelsen Dam" maxlength="120"></label>
        <label>Status<select id="g-status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${g.status === k ? 'selected' : ''}>${esc(v.l)}</option>`).join('')}</select></label>
        <label>Søknadsfrist<input id="g-deadline" type="date" value="${esc(g.deadline || '')}"></label>
        <label>Beløp søkt (kr)<input id="g-applied" type="number" min="0" step="1000" value="${g.amountApplied ?? ''}"></label>
        <label>Beløp innvilget (kr)<input id="g-granted" type="number" min="0" step="1000" value="${g.amountGranted ?? ''}"></label>
        <label>Svar / vedtak<input id="g-decision" type="date" value="${esc(g.decision || '')}"></label>
        <label class="wide">Lenke (utlysning eller søknadsportal)<input id="g-link" type="url" value="${esc(g.link || '')}" placeholder="https://"></label>
        ${source ? `<p class="wide muted">Fra arkivet: <a href="${base(hc)}/soknad/${source.id}">${esc(source.title || source.funder)}</a> · ${range(source)}</p>` : ''}
      </div></section>
      <section class="mt-card gr-steps-card"><div class="row"><h2>Steg</h2><span class="spacer"></span><span class="muted" id="g-prog"></span></div><div id="g-steps"></div></section>`;

  const textTab = (k, ph, extra = '') => `<section class="mt-card">${extra}<textarea id="g-${k}" class="gr-big" rows="14" maxlength="10000" placeholder="${esc(ph)}">${esc(g[k] || '')}</textarea></section>`;
  const filesTab = () => `<section class="mt-card"><h2>Vedlegg</h2><p class="muted">Lenker til filer i OneDrive eller SharePoint. Last ned-knappen åpner filen direkte.</p>
      <div class="gr-files">${g.files.map((x, i) => `<div class="gr-file"><span class="gr-fic">${esc((x.name.split('.').pop() || 'fil').slice(0, 4).toUpperCase())}</span><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a><small class="muted">${esc(x.kind || '')}</small><a class="icon" href="${esc(dl(x.url))}" target="_blank" rel="noopener" title="Last ned" aria-label="Last ned">⤓</a><button class="icon dd-del" data-rmf="${i}" aria-label="Fjern">×</button></div>`).join('') || '<p class="muted">Ingen vedlegg ennå.</p>'}</div>
      <div class="gr-fadd"><input id="gf-name" placeholder="Navn, f.eks. Budsjett 2027.xlsx" maxlength="120"><select id="gf-kind"><option value="">Type …</option>${['Budsjett', 'Regnskap', 'Vedtekter', 'Søknadstekst', 'Kvittering', 'Vedtak', 'Rapport', 'Annet'].map((k) => `<option>${k}</option>`).join('')}</select><input id="gf-url" type="url" placeholder="Lim inn lenken fra OneDrive"><button class="btn sm primary" id="gf-add">Legg til</button></div></section>`;
  const contactTab = () => `<div class="rk-two">
      <section class="mt-card"><h2>Kontaktpersoner</h2>
        <div class="gr-cons">${g.contacts.map((cid) => { const c = contacts.find((x) => x.id === cid); return c ? `<div class="dd-row"><b>${esc(c.name)}</b><small class="muted">${esc(c.org || '')}</small><span class="dd-links">${c.phone ? `<a href="tel:${esc(c.phone.replace(/\s/g, ''))}">${esc(c.phone)}</a>` : ''}${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}</span><button class="icon dd-del" data-rmc="${cid}" aria-label="Fjern">×</button></div>` : ''; }).join('') || '<p class="muted">Ingen koblet.</p>'}</div>
        <select id="g-addc"><option value="">+ Koble kontakt fra Kontakter …</option>${contacts.filter((c) => !g.contacts.includes(c.id)).map((c) => `<option value="${c.id}">${esc(c.name)}${c.org ? ` – ${esc(c.org)}` : ''}</option>`).join('')}</select>
      </section>
      ${src ? '' : `<section class="mt-card"><h2>Kontaktlogg</h2>
        <div class="gr-logadd"><select id="g-lt">${LOGTYPES.map((t) => `<option>${t}</option>`).join('')}</select><input id="g-ld" type="date" value="${today()}"><input id="g-lx" placeholder="Hva skjedde?" maxlength="400"><button class="btn sm primary" id="g-ladd">Logg</button></div>
        <div class="gr-log">${[...g.log].sort((a, x) => (x.date || '').localeCompare(a.date || '')).map((l) => `<div class="gr-lrow"><span class="gr-lt">${esc(l.type)}</span><span class="muted">${dmy(l.date)}</span><span>${esc(l.text)}</span><small class="muted">${esc(l.by || '')}</small></div>`).join('') || '<p class="muted">Ingenting logget ennå.</p>'}</div>
      </section>`}</div>`;

  const draw = () => {
    hc.root.innerHTML = `<div class="mt dpt gr gr-one">
      <div class="row"><a class="back" href="${base(hc)}/soknader${src ? '?kilder' : ''}" style="margin:0">‹ ${src ? 'Hvor vi kan søke' : 'Søknader'}</a><span class="spacer"></span><span class="muted" id="gr-saved">Lagres automatisk</span></div>
      <section class="mt-card nt-head"><div class="eyebrow">${src ? 'Hvor vi kan søke' : 'Søknad'}</div>
        <input id="g-title" class="nt-title" value="${esc(g.title || '')}" placeholder="${src ? 'Navn, f.eks. Sparebankstiftelsen DNB' : 'Hva søker vi om?'}" maxlength="160">
        ${src ? '' : `<div class="gr-headrow">${badge(g.status)}${g.deadline ? `<span class="muted">Frist ${dmy(g.deadline)} · ${left(g.deadline)}</span>` : ''}</div>`}</section>
      <nav class="pj-tabs" role="tablist">${tabs().map(([k, l, n]) => `<button type="button" role="tab" class="${tab === k ? 'on' : ''}" data-tab="${k}">${l}${n ? ` <span>${n}</span>` : ''}</button>`).join('')}</nav>
      <div id="g-body">${tab === 'oversikt' ? overview() : tab === 'kriterier' ? textTab('criteria', 'Hva krever giveren? Hvem kan søke, hva dekkes, hva må være med?', source && source.criteria && !src ? `<details class="gr-srcc"><summary>Kriterier fra arkivet</summary><p>${esc(source.criteria).replace(/\n/g, '<br>')}</p></details>` : '') : tab === 'notater' ? textTab('notes', 'Hva er viktig for giveren? Hva mangler? Hvem skriver hva?') : tab === 'vedlegg' ? filesTab() : contactTab()}</div>
      ${hc.isStaff ? `<p><button class="btn danger-txt sm" id="g-del">Slett ${src ? 'kilden' : 'søknaden'}</button></p>` : ''}
    </div>`;
    $$('[data-tab]').forEach((x) => x.onclick = () => { save(); tab = x.dataset.tab; draw(); });
    const bind = (sel, k, numeric) => { const el = $(sel); if (!el) return; el.oninput = el.onchange = () => { g[k] = numeric ? (el.value === '' ? null : +el.value) : el.value; touch(); }; };
    bind('#g-title', 'title'); bind('#g-funder', 'funder'); bind('#g-decision', 'decision'); bind('#g-applied', 'amountApplied', true); bind('#g-granted', 'amountGranted', true); bind('#g-link', 'link');
    bind('#g-desc', 'desc'); bind('#g-from', 'amountFrom', true); bind('#g-to', 'amountTo', true); bind('#g-dlnote', 'deadlineNote'); bind('#g-criteria', 'criteria'); bind('#g-notes', 'notes');
    const dl0 = $('#g-deadline'); if (dl0) dl0.onchange = () => { g.deadline = dl0.value; if (!src) reDue(); save(); draw(); };
    const stS = $('#g-status'); if (stS) stS.onchange = (e) => setStatus(e.target.value);
    const cv = $('#g-convert'); if (cv) cv.onclick = () => convertDialog(hc, g);
    if ($('#g-steps')) drawSteps();
    // vedlegg
    const fa = $('#gf-add'); if (fa) fa.onclick = () => { const url = $('#gf-url').value.trim(), name = $('#gf-name').value.trim() || url.split('/').pop().split('?')[0]; if (!/^https?:\/\//.test(url)) return toast('Lim inn en lenke som starter med https://'); g.files.push({ name, url, kind: $('#gf-kind').value }); save(); draw(); };
    $$('[data-rmf]').forEach((x) => x.onclick = () => { g.files.splice(+x.dataset.rmf, 1); save(); draw(); });
    // kontakter og logg
    const ac = $('#g-addc'); if (ac) ac.onchange = (e) => { if (!e.target.value) return; g.contacts.push(e.target.value); save(); draw(); };
    $$('[data-rmc]').forEach((x) => x.onclick = () => { g.contacts = g.contacts.filter((c) => c !== x.dataset.rmc); save(); draw(); });
    const add = () => { const text = $('#g-lx').value.trim(); if (!text) return $('#g-lx').focus(); g.log.push({ id: uid(), type: $('#g-lt').value, date: $('#g-ld').value || today(), text, by: by(hc) }); save(); draw(); };
    if ($('#g-ladd')) { $('#g-ladd').onclick = add; $('#g-lx').onkeydown = (e) => { if (e.key === 'Enter') add(); }; }
    const del = $('#g-del'); if (del) del.onclick = () => {
      const st0 = src ? [] : stepsOf(g);
      if (!confirm(`Slette «${g.title || (src ? 'kilden' : 'søknaden')}»?${st0.length ? ` De ${st0.length} stegene slettes også.` : ''}`)) return;
      st0.forEach((t) => S.deleteTask(t.id)); S.deleteItem('grant', g.id); toast('Slettet'); hc.go(`${base(hc)}/soknader`);
    };
  };

  // Frister «før søknadsfristen» følger med når fristen endres
  function reDue() { stepsOf(g).forEach((t) => { if (!t.done && t.grant.rel === 'before' && g.deadline) { t.due = addD(g.deadline, -(t.grant.days || 0)); S.saveTask(t); } }); }
  function setStatus(v) {
    const was = g.status; g.status = v;
    if (['innvilget', 'delvis', 'avslatt'].includes(v) && !g.decision) g.decision = today();
    const extra = AFTER[v] && !AFTER[was] ? AFTER[v].filter((s) => !stepsOf(g).some((t) => t.title === s.title)) : [];
    if (extra.length) { makeSteps(hc, g, extra, Math.max(0, ...stepsOf(g).map((t) => t.grant.n || 0)), today()); toast(`La til ${extra.length} steg`); }
    save(); draw();
  }

  // ----- steg (oppgaver) -----
  function drawSteps() {
    const host = $('#g-steps'), list = stepsOf(g);
    $('#g-prog').textContent = list.length ? `${list.filter((t) => t.done).length} av ${list.length} ferdig` : '';
    host.innerHTML = `${list.length ? '' : `<div class="gr-tpl"><p class="muted">Ingen steg ennå. Start med en mal, eller legg inn egne steg under.</p>
        <div class="gr-tplrow">${templates().map((t) => `<button type="button" class="btn" data-tpl="${esc(t.id)}">${esc(t.name)} <small class="muted">${t.steps.length} steg</small></button>`).join('')}</div>
        ${g.deadline ? '' : '<p class="muted dd-note">Tips: sett søknadsfristen først, så regner Kontor ut datoene for stegene.</p>'}</div>`}
      <div class="gr-sl">${list.map((t) => `<div class="gr-step ${t.done ? 'done' : ''}" data-pin-kind="task" data-pin-id="${t.id}" data-pin-title="${esc(t.title)}">
        <label class="tk-check"><input type="checkbox" data-sd="${t.id}" ${t.done ? 'checked' : ''}><span></span></label>
        <button type="button" class="gr-stt" data-open="${t.id}">${esc(t.title || '(uten tittel)')}${(t.notes || []).length || (t.who || []).length ? `<small class="muted">${esc([(t.who || []).join(', '), (t.notes || []).length ? `${t.notes.length} notat` : ''].filter(Boolean).join(' · '))}</small>` : ''}</button>
        ${t.due ? `<button type="button" class="gr-due ${!t.done && t.due < today() ? 'late' : ''}" data-due="${t.id}" title="Endre frist">${dm(t.due)}</button>` : `<button type="button" class="gr-due none" data-due="${t.id}" title="Sett frist">${SVG_CLOCK}</button>`}
      </div>`).join('')}</div>
      <div class="gr-sadd"><input id="gs-new" placeholder="Nytt steg, f.eks. Etterspør status" maxlength="160"><button type="button" class="icon gr-clock" id="gs-clock" title="Legg til frist" aria-pressed="false">${SVG_CLOCK}</button><input type="date" id="gs-due" hidden><button type="button" class="btn sm primary" id="gs-add">Legg til</button></div>`;
    $$('[data-tpl]', host).forEach((b) => b.onclick = () => { const t = templates().find((x) => x.id === b.dataset.tpl); makeSteps(hc, g, t.steps); if (g.status === 'ide') g.status = 'arbeid'; save(); draw(); toast(`${t.steps.length} steg lagt inn`); });
    $$('[data-sd]', host).forEach((c) => c.onchange = () => { const t = S.getTask(c.dataset.sd); t.done = c.checked; if (c.checked) t.doneAt = new Date().toISOString(); S.saveTask(t); if (c.checked) onStepDone(g, t); save(); draw(); });
    $$('[data-open]', host).forEach((b) => b.onclick = () => tasks.openModal(hc, b.dataset.open, () => draw()));
    $$('[data-due]', host).forEach((b) => b.onclick = () => {
      const t = S.getTask(b.dataset.due);
      const inp = document.createElement('input'); inp.type = 'date'; inp.value = t.due || ''; inp.className = 'gr-dinp';
      b.replaceWith(inp); inp.focus(); try { inp.showPicker(); } catch { /* */ }
      const done = () => { t.due = inp.value || ''; t.grant.rel = 'none'; S.saveTask(t); drawSteps(); };
      inp.onchange = done; inp.onblur = () => setTimeout(() => inp.isConnected && done(), 150);
    });
    const ck = $('#gs-clock', host), di = $('#gs-due', host);
    ck.onclick = () => { di.hidden = !di.hidden; ck.setAttribute('aria-pressed', String(!di.hidden)); if (!di.hidden) { di.value = di.value || addD(today(), 14); di.focus(); } };
    const addStep = () => {
      const title = $('#gs-new', host).value.trim(); if (!title) return $('#gs-new', host).focus();
      S.saveTask({ id: uid(), title, html: '', doc: [{ id: uid(), t: 'tekst', html: '' }], who: [], due: di.hidden ? '' : di.value, steps: [], notes: [], done: false, dept: g.dept || null,
        grant: { id: g.id, n: Math.max(0, ...stepsOf(g).map((t) => t.grant.n || 0)) + 1, rel: 'none', days: 0 }, by: by(hc) });
      drawSteps(); $('#gs-new').focus();
    };
    $('#gs-add', host).onclick = addStep; $('#gs-new', host).onkeydown = (e) => { if (e.key === 'Enter') addStep(); };
  }
  draw();
}
// OneDrive/SharePoint: «?download=1» gir direkte nedlasting
const dl = (u) => (/sharepoint\.com|onedrive\.live\.com|1drv\.ms/.test(u) ? u + (u.includes('?') ? '&' : '?') + 'download=1' : u);

function convertDialog(hc, k) {
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg';
  bg.innerHTML = `<div class="pu-modal da-modal"><h2 style="margin-top:0">Ny søknad til ${esc(k.title || k.funder || '')}</h2>
    <label class="da-f">Hva søker vi om?<input id="cv-t" maxlength="160" placeholder="F.eks. Utstyr til studio"></label>
    <label class="da-f">Søknadsfrist<input id="cv-d" type="date" value="${esc(k.deadline || '')}"></label>
    <label class="da-f">Beløp vi søker om (kr)<input id="cv-a" type="number" min="0" step="1000" value="${k.amountTo && !k.amountFrom ? k.amountTo : ''}"></label>
    <label class="da-f">Steg fra mal<select id="cv-tpl"><option value="">Ingen – jeg legger inn selv</option>${templates().map((t, i) => `<option value="${esc(t.id)}" ${i === 0 ? 'selected' : ''}>${esc(t.name)} (${t.steps.length} steg)</option>`).join('')}</select></label>
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-x>Avbryt</button><button class="btn primary or" data-ok>Lag søknad</button></div></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  $('[data-x]', bg).onclick = close; $('#cv-t', bg).focus();
  $('[data-ok]', bg).onclick = () => {
    const g = newApp(hc, k);
    g.title = $('#cv-t', bg).value.trim() || g.title; g.deadline = $('#cv-d', bg).value; const a = $('#cv-a', bg).value; g.amountApplied = a === '' ? null : +a;
    const t = templates().find((x) => x.id === $('#cv-tpl', bg).value);
    if (t) { makeSteps(hc, g, t.steps); g.status = 'arbeid'; }
    S.saveItem('grant', g); close(); hc.go(`${base(hc)}/soknad/${g.id}`);
  };
}

// ---------- søknadsmaler (daglig leder setter opp selv) ----------
export async function renderTemplates(hc) {
  let list = JSON.parse(JSON.stringify(templates()));
  const draw = () => {
    hc.root.innerHTML = `<div class="mt dpt gr gtm">
      <a class="back" href="${base(hc)}/soknader">‹ Søknader</a>
      <div class="dp-head"><div><div class="eyebrow">${esc(hc.dept.name)}</div><h1 class="mt-h1">Søknadsmaler</h1><p class="sub" style="margin:0">Faste steg som legges inn når dere starter en søknad. Fristene regnes ut fra søknadsfristen eller fra forrige steg.</p></div>
        <span class="spacer"></span><button class="btn" id="gt-new">+ Ny mal</button><button class="btn primary or" id="gt-save">Lagre malene</button></div>
      ${list.map((t, ti) => `<section class="mt-card gt-card" data-t="${ti}">
        <div class="row"><input class="gt-name" data-tn="${ti}" value="${esc(t.name)}" maxlength="80" placeholder="Navn på malen"><span class="spacer"></span><button class="btn danger-txt sm" data-tdel="${ti}">Slett malen</button></div>
        <div class="gt-steps">${t.steps.map((s, si) => `<div class="gt-row" data-s="${si}">
          <span class="gt-n">${si + 1}</span>
          <input class="gt-title" value="${esc(s.title)}" maxlength="160" placeholder="Hva skal gjøres?">
          <select class="gt-rel"><option value="none" ${s.rel === 'none' || !s.rel ? 'selected' : ''}>Ingen frist</option><option value="before" ${s.rel === 'before' ? 'selected' : ''}>dager før søknadsfristen</option><option value="after" ${s.rel === 'after' ? 'selected' : ''}>dager etter forrige steg</option></select>
          <input class="gt-days" type="number" min="0" max="365" value="${+s.days || 0}" ${s.rel === 'before' || s.rel === 'after' ? '' : 'hidden'}>
          <span class="gt-ord"><button type="button" class="icon" data-up aria-label="Flytt opp">↑</button><button type="button" class="icon" data-down aria-label="Flytt ned">↓</button><button type="button" class="icon dd-del" data-rm aria-label="Fjern">×</button></span>
        </div>`).join('')}</div>
        <button type="button" class="btn sm" data-sadd="${ti}">+ Steg</button>
      </section>`).join('')}
      <p class="muted">Ved «Innvilget» legges Takk, Registrer beløpet og Rapporter bruken til av seg selv. Ved «Avslått» legges Be om tilbakemelding til.</p>
      <p><button class="btn sm" id="gt-reset">Tilbake til Kontors forslag</button></p>
    </div>`;
    const read = () => { list = $$('.gt-card').map((c, ti) => ({ id: list[ti].id, name: $('.gt-name', c).value.trim() || 'Uten navn', steps: $$('.gt-row', c).map((r) => ({ title: $('.gt-title', r).value.trim(), rel: $('.gt-rel', r).value, days: +$('.gt-days', r).value || 0 })).filter((s) => s.title) })); };
    $$('.gt-rel').forEach((s) => s.onchange = () => { s.nextElementSibling.hidden = s.value === 'none'; });
    $$('[data-up],[data-down],[data-rm]').forEach((b) => b.onclick = () => {
      const r = b.closest('.gt-row');
      if (b.hasAttribute('data-rm')) r.remove(); else if (b.hasAttribute('data-up') && r.previousElementSibling) r.parentNode.insertBefore(r, r.previousElementSibling); else if (b.hasAttribute('data-down') && r.nextElementSibling) r.parentNode.insertBefore(r.nextElementSibling, r);
      read(); draw();
    });
    $$('[data-sadd]').forEach((b) => b.onclick = () => { read(); list[+b.dataset.sadd].steps.push({ title: '', rel: 'none', days: 0 }); draw(); const rows = $$(`.gt-card[data-t="${b.dataset.sadd}"] .gt-title`); rows[rows.length - 1].focus(); });
    $$('[data-tdel]').forEach((b) => b.onclick = () => { read(); if (!confirm(`Slette malen «${list[+b.dataset.tdel].name}»? Søknader som bruker den, beholder stegene sine.`)) return; list.splice(+b.dataset.tdel, 1); draw(); });
    $('#gt-new').onclick = () => { read(); list.push({ id: uid(), name: 'Ny mal', steps: [{ title: '', rel: 'none', days: 0 }] }); draw(); $$('.gt-name').pop().select(); };
    $('#gt-save').onclick = () => { read(); S.settings().grantTemplates = list; S.saveSettings(); toast('Malene er lagret'); draw(); };
    $('#gt-reset').onclick = () => { if (!confirm('Bytte ut malene med Kontors forslag?')) return; list = JSON.parse(JSON.stringify(DEFAULT_TEMPLATES)); S.settings().grantTemplates = list; S.saveSettings(); draw(); };
  };
  draw();
}
