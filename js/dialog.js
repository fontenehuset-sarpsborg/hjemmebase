// Dialog og avtaler (020): lagrede samtaler med bedrifter og kontaktpersoner, regel for hvor ofte vi
// skal ha kontakt, og skriftlige avtaler med bedrifter.
//
// Data i møtelageret (meet_items), bare for ansatte:
//   convo  { id, type: 'mail'|'logg', contactId, orgId, share: 'org'|'person', subject, how, note,
//            msgs: [{ name, email, at, text }], threadKey, last, by, created }
//   avtale { id, orgId, title, type, from, to, remind, link, note, by, created }
// Regelen ligger på bedriften/kontakten: every = antall dager (0/tom = ingen regel).
//   Bedrift: kontakt med hvem som helst i bedriften teller.  Person: bare kontakt med akkurat den personen teller.
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid } from './ui.js';
import { popup } from './modal.js';

export const RULES = [[0, 'Ingen fast kontakt'], [30, 'Hver måned'], [60, 'Annenhver måned'], [91, 'Hvert kvartal'], [182, 'Hvert halvår'], [365, 'Hvert år']];
export const HOW = [['telefon', 'Telefon'], ['mote', 'Møte'], ['epost', 'E-post'], ['besok', 'Besøk'], ['annet', 'Annet']];
export const AVTALE_TYPES = [['samarbeid', 'Samarbeidsavtale'], ['praksis', 'Praksisplass / overgangsarbeid'], ['sponsor', 'Sponsorat / støtte'], ['leverandor', 'Leverandør'], ['annet', 'Annet']];
const OURS = /@fontenehuset/i; // våre egne adresser vises til høyre i samtalen
const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
const today = () => S.ymd(new Date());
export const fmtD = (iso) => { if (!iso) return ''; const d = new Date(iso.length === 10 ? iso + 'T12:00' : iso); return `${d.getDate()}. ${MND[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`; };
const fmtT = (iso) => { if (!iso || iso.length === 10) return ''; const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const addDays = (iso, n) => { const d = new Date((iso || today()).slice(0, 10) + 'T12:00'); d.setDate(d.getDate() + n); return S.ymd(d); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);

// ---------- data ----------
export const allConvos = () => S.listItems('convo').filter((v) => !v.pending);
export const pendingConvos = () => S.listItems('convo').filter((v) => v.pending).sort((a, b) => lastOf(b).localeCompare(lastOf(a)));
const lastOf = (v) => v.last || (v.msgs && v.msgs.length ? v.msgs[v.msgs.length - 1].at : '') || v.created || '';
const byLast = (a, b) => lastOf(b).localeCompare(lastOf(a));
const contactsOf = (orgId) => S.listContacts().filter((c) => c.orgId === orgId);
/** Kontaktene en samtale ligger på (gamle samtaler har bare contactId) */
export const cidsOf = (v) => [...new Set([...(v.contactIds || []), ...(v.contactId ? [v.contactId] : [])])];
/** Bedriftene en samtale vises på: bedrifter med samme e-post, og bedriften til kontaktene når den er delt med bedriften */
export function oidsOf(v) {
  const out = new Set([...(v.orgIds || []), ...(v.orgId && (v.share !== 'person' || !cidsOf(v).length) ? [v.orgId] : [])]);
  if (v.share !== 'person') cidsOf(v).forEach((id) => { const c = S.getContact(id); if (c && c.orgId) out.add(c.orgId); });
  return [...out];
}
/** Samtaler som vises på personkortet */
export const convosForContact = (id) => allConvos().filter((v) => cidsOf(v).includes(id)).sort(byLast);
/** Samtaler som vises på bedriftskortet */
export const convosForOrg = (id) => allConvos().filter((v) => oidsOf(v).includes(id)).sort(byLast);
/** Siste kontakt: for bedriften teller alle samtaler med folk der (også de som bare vises på personen) */
export function lastContact(kind, id) {
  const ids = kind === 'org' ? new Set(contactsOf(id).map((c) => c.id)) : null;
  const l = allConvos().filter((v) => (kind === 'org' ? v.orgId === id || (v.orgIds || []).includes(id) || cidsOf(v).some((c) => ids.has(c)) : cidsOf(v).includes(id))).map(lastOf).filter(Boolean).sort();
  return l.length ? l[l.length - 1] : '';
}

// ---------- e-post: koble samtaler til kort ut fra adressene ----------
const low = (e) => String(e || '').trim().toLowerCase();
export const contactEmail = (c) => low((S.getItem('contact_p', c.id) || {}).email || c.email);
export const addrsOf = (v) => { const m = new Map(); (v.msgs || []).forEach((x) => [{ name: x.name, email: x.email }, ...(x.to || []), ...(x.cc || [])].forEach((a) => { const e = low(a && a.email); if (e && !m.has(e)) m.set(e, { name: a.name || e, email: e }); })); return [...m.values()]; };
/** Hvilke kort som har en av adressene. Våre egne adresser teller ikke. */
export function matchCards(addrs) {
  const set = new Set(addrs.map((a) => low(a.email)).filter((e) => e && !OURS.test(e)));
  return { contactIds: S.listContacts().filter((c) => set.has(contactEmail(c))).map((c) => c.id), orgIds: S.listItems('org').filter((o) => set.has(low(o.email))).map((o) => o.id) };
}
/** Legger samtaler på nye kort som har fått en av adressene (fjerner aldri noe). Kalles når kort lages eller endres. */
export function relinkAll() {
  let n = 0;
  S.listItems('convo').filter((v) => v.type === 'mail').forEach((v) => {
    const m = matchCards(addrsOf(v));
    const c = [...new Set([...cidsOf(v), ...m.contactIds])], o = [...new Set([...(v.orgIds || []), ...m.orgIds])];
    if (c.length !== cidsOf(v).length || o.length !== (v.orgIds || []).length) { S.saveItem('convo', { ...v, contactIds: c, contactId: c[0] || null, orgIds: o, pending: v.pending && !c.length && !o.length }); n++; }
  });
  return n;
}
/** Status for regelen: { every, last, next, days (igjen, negativ = over tiden), state: 'none'|'ok'|'soon'|'late' } */
export function ruleState(kind, x) {
  const every = Number(x && x.every) || 0;
  if (!every) return { every: 0, state: 'none' };
  const last = lastContact(kind, x.id);
  // uten registrert kontakt regnes perioden fra da regelen ble satt
  const next = addDays(last || x.everySince || (x.created || '').slice(0, 10) || today(), every);
  const days = daysBetween(today(), next);
  return { every, last, next, days, state: days < 0 ? 'late' : days <= 14 ? 'soon' : 'ok' };
}
/** Alt som bør følges opp: bedrifter og enkeltpersoner hver for seg */
export function dueList() {
  const orgs = S.listItems('org').map((o) => ({ o, s: ruleState('org', o) })).filter((x) => x.s.state === 'late' || x.s.state === 'soon').sort((a, b) => a.s.days - b.s.days);
  const people = S.listContacts().map((c) => ({ c, s: ruleState('contact', c) })).filter((x) => x.s.state === 'late' || x.s.state === 'soon').sort((a, b) => a.s.days - b.s.days);
  return { orgs, people, late: orgs.filter((x) => x.s.state === 'late').length + people.filter((x) => x.s.state === 'late').length };
}
const ruleLabel = (n) => (RULES.find(([d]) => d === Number(n)) || [0, `Hver ${n}. dag`])[1];
export function stateText(s) {
  if (s.state === 'none') return '';
  const when = s.last ? `Sist kontakt ${fmtD(s.last)}` : 'Ingen kontakt registrert';
  if (s.state === 'late') return `${when} · ${s.days === 0 ? 'skulle vært i dag' : `${-s.days} dager over tiden`}`;
  return `${when} · neste innen ${fmtD(s.next)}`;
}

// ---------- dialog-fanen (bedrift eller person) ----------
/**
 * Tegner dialog-fanen. target = { kind: 'org'|'contact', item } der item er bedriften eller kontakten.
 * onRule(every) kalles når regelen endres (kontaktkortet lagrer selv; bedriftskortet lagrer med en gang).
 */
export function renderDialog(host, target, ctx, onRule) {
  const { kind, item } = target;
  const draw = () => {
    const list = kind === 'org' ? convosForOrg(item.id) : convosForContact(item.id);
    const st = ruleState(kind, item);
    const people = kind === 'org' ? contactsOf(item.id) : [];
    host.innerHTML = `<div class="dg">
      <div class="dg-rule ${st.state}">
        <label><span>Hold kontakt</span><select class="dg-every">${RULES.map(([d, l]) => `<option value="${d}" ${Number(item.every || 0) === d ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <small>${st.state === 'none' ? (kind === 'org' ? 'Kontakt med hvem som helst i bedriften teller.' : 'Bare kontakt med akkurat denne personen teller.') : esc(stateText(st))}</small>
      </div>
      <div class="dg-bar"><b>${list.length ? `${list.length} ${list.length === 1 ? 'samtale' : 'samtaler'}` : 'Ingen samtaler ennå'}</b><span class="spacer"></span><button type="button" class="btn sm primary or" data-dg-log>+ Registrer kontakt</button></div>
      <div class="dg-log" hidden>
        <div class="dg-logrow"><input type="date" class="dg-d" value="${today()}"><select class="dg-how">${HOW.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
          ${kind === 'org' && people.length ? `<select class="dg-who"><option value="">Med bedriften</option>${people.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>` : ''}</div>
        <textarea class="dg-note" rows="2" maxlength="2000" placeholder="Kort om hva dere snakket om (valgfritt). Ikke skriv helseopplysninger eller om enkeltmedlemmer."></textarea>
        <div class="dg-logrow"><span class="spacer"></span><button type="button" class="btn sm" data-dg-cancel>Avbryt</button><button type="button" class="btn sm primary or" data-dg-save>Lagre</button></div>
      </div>
      <div class="dg-list">${list.map((v) => convoRow(v, kind)).join('') || `<p class="muted dg-empty">Samtaler kommer hit når du trykker «Legg i Kontor» på en e-post i Outlook, eller registrerer en telefon eller et møte her.</p>`}</div>
    </div>`;
    $('.dg-every', host).onchange = (e) => { item.every = Number(e.target.value) || 0; item.everySince = today(); onRule && onRule(item.every, item.everySince); draw(); };
    const box = $('.dg-log', host);
    $('[data-dg-log]', host).onclick = () => { box.hidden = !box.hidden; if (!box.hidden) $('.dg-note', host).focus(); };
    $('[data-dg-cancel]', host).onclick = () => { box.hidden = true; };
    $('[data-dg-save]', host).onclick = () => {
      const d = $('.dg-d', host).value || today(), how = $('.dg-how', host).value, note = $('.dg-note', host).value.trim();
      const who = kind === 'org' ? ($('.dg-who', host) ? $('.dg-who', host).value : '') : item.id;
      const c = who ? S.getContact(who) : null;
      const at = d === today() ? new Date().toISOString() : d + 'T12:00:00';
      S.saveItem('convo', { id: uid(), type: 'logg', how, note, subject: (HOW.find(([k]) => k === how) || [0, 'Kontakt'])[1], contactId: c ? c.id : null,
        orgId: kind === 'org' ? item.id : (c && c.orgId) || null, share: 'org', msgs: [], last: at, by: ctx.me.email, byName: ctx.me.display_name || ctx.me.email, created: S.now() });
      toast('Kontakten er registrert'); draw();
    };
    $$('[data-convo]', host).forEach((b) => b.onclick = () => openConvo(ctx, b.dataset.convo, draw));
  };
  draw();
}
function convoRow(v, kind) {
  const cs = cidsOf(v).map((x) => S.getContact(x)).filter(Boolean);
  const n = (v.msgs || []).length;
  const who = cs.length ? cs.map((c) => c.name).join(', ') : v.type === 'logg' ? 'Bedriften' : '';
  const ic = v.type === 'mail' ? '✉' : v.how === 'telefon' ? '☎' : v.how === 'mote' ? '◎' : '•';
  const preview = v.type === 'mail' ? (v.msgs && v.msgs.length ? v.msgs[v.msgs.length - 1].text : '') : v.note || '';
  return `<button type="button" class="dg-row" data-convo="${v.id}"><span class="dg-ic ${v.type}" aria-hidden="true">${ic}</span>
    <span class="dg-main"><b>${esc(v.subject || (v.type === 'mail' ? 'E-post' : 'Kontakt'))}</b><small>${esc([kind === 'org' ? who : '', v.type === 'mail' ? `${n} ${n === 1 ? 'melding' : 'meldinger'}` : '', v.share === 'person' && kind !== 'org' && cs.some((c) => c.orgId) ? 'bare på personen' : ''].filter(Boolean).join(' · '))}</small>
    ${preview ? `<span class="dg-prev">${esc(preview.replace(/\s+/g, ' ').slice(0, 120))}</span>` : ''}</span>
    <time>${esc(fmtD(lastOf(v)))}</time></button>`;
}

// ---------- navnelapper for adresser ----------
const cardFor = (email) => { const e = low(email); return e ? S.listContacts().find((c) => contactEmail(c) === e) || null : null; };
const orgFor = (email) => { const e = low(email); return e ? S.listItems('org').find((o) => low(o.email) === e) || null : null; };
const short = (a) => (cardFor(a.email) || {}).name || a.name || a.email;
function pill(a) { const c = cardFor(a.email) || orgFor(a.email); return `<button type="button" class="dg-pill${c ? ' card' : ''}${OURS.test(a.email || '') ? ' ours' : ''}" data-pe="${esc(low(a.email))}" data-pn="${esc(a.name || '')}" title="${esc(a.email || '')}">${esc(short(a))}</button>`; }
/** En rad med lapper som høyst tar to linjer; resten samles i «+x» */
function pillRow(list, label) { if (!list.length) return ''; return `<div class="dg-pr"><span class="dg-pl">${label}</span><span class="dg-pills">${list.map(pill).join('')}<button type="button" class="dg-pill more" hidden>+0</button></span></div>`; }
function fitPills(root) {
  // tell linjer ut fra hvor lappene står, og skjul de siste til alt (med «+x») får plass på to linjer
  $$('.dg-pills', root).forEach((box) => {
    const more = $('.more', box); const ps = $$('.dg-pill:not(.more)', box); if (!ps.length) return;
    box.style.maxHeight = 'none';
    ps.forEach((p) => { p.hidden = false; }); more.hidden = true;
    const rows = () => new Set([...ps, more].filter((p) => !p.hidden).map((p) => p.offsetTop)).size;
    if (rows() > 2) {
      more.hidden = false;
      for (let i = ps.length - 1; i > 0 && rows() > 2; i--) { ps[i].hidden = true; more.textContent = `+${ps.filter((p) => p.hidden).length}`; }
    }
    more.onclick = (e) => { e.stopPropagation(); ps.forEach((p) => { p.hidden = false; }); more.hidden = true; };
  });
}
/** Trykk eller høyreklikk på en lapp: navn og e-post, og «Opprett kontakt» hvis ingen har kortet */
function pillMenu(ctx, el, after) {
  document.querySelectorAll('.dg-pm').forEach((x) => x.remove());
  const email = el.dataset.pe, name = el.dataset.pn || email;
  const c = cardFor(email), o = !c && orgFor(email), ours = OURS.test(email);
  const m = document.createElement('div'); m.className = 'dg-pm';
  m.innerHTML = `<b>${esc(c ? c.name : o ? o.name : name)}</b><a href="mailto:${esc(email)}">${esc(email)}</a>
    ${c ? '<button type="button" data-pm="open">Åpne kontaktkortet</button>' : o ? '<button type="button" data-pm="org">Åpne bedriftskortet</button>' : ours ? '' : '<button type="button" data-pm="new">+ Opprett kontakt</button>'}`;
  document.body.appendChild(m);
  const r = el.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = (r.bottom + 6 + m.offsetHeight > innerHeight ? r.top - m.offsetHeight - 6 : r.bottom + 6) + 'px';
  const close = (e) => { if (!e || !m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', close, true); } };
  setTimeout(() => document.addEventListener('pointerdown', close, true), 0);
  m.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pm]'); if (!b) return; close();
    const C = await import('./contacts.js');
    if (b.dataset.pm === 'open') C.openContact(ctx, c.id, after, 'dialog');
    else if (b.dataset.pm === 'org') (await import('./orgs.js')).openOrg(ctx, o.id, after, false, 'dialog');
    else C.openContact(ctx, null, () => { relinkAll(); after && after(); }, 'info', { name: name && name !== email ? name : '', email, type: 'bedrift', biz: true });
  });
}
export function bindPills(root, ctx, after) {
  $$('.dg-pill:not(.more)', root).forEach((p) => { p.onclick = (e) => { e.stopPropagation(); pillMenu(ctx, p, after); }; p.oncontextmenu = (e) => { e.preventDefault(); pillMenu(ctx, p, after); }; });
  requestAnimationFrame(() => fitPills(root));
}

/** Én samtale som chat */
export function openConvo(ctx, id, after) {
  const v = S.getItem('convo', id); if (!v) return;
  const me = low(ctx.me && ctx.me.email);
  const cs = cidsOf(v).map((x) => S.getContact(x)).filter(Boolean);
  const viaOrgs = [...new Set(cs.map((c) => c.orgId).filter(Boolean))].map((x) => S.getItem('org', x)).filter(Boolean);
  const orgs = oidsOf(v).map((x) => S.getItem('org', x)).filter(Boolean);
  const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} kB`);
  const body = v.type === 'mail'
    ? `${pillRow(addrsOf(v), 'I tråden')}
      <div class="dg-chat">${(v.msgs || []).map((m, i, a) => { const ours = OURS.test(m.email || ''); const day = (m.at || '').slice(0, 10); const prevDay = i ? (a[i - 1].at || '').slice(0, 10) : '';
        const link = (m.link || {})[me];
        return `${day && day !== prevDay ? `<div class="dg-day">${esc(fmtD(day))}</div>` : ''}<div class="dg-msg ${ours ? 'ours' : ''}">
          <div class="dg-who">${pill({ name: m.name, email: m.email })}${m.at ? `<span>${esc(fmtT(m.at))}</span>` : ''}${link ? `<a class="dg-ol" href="${esc(link)}" target="_blank" rel="noopener">Åpne i Outlook</a>` : ''}</div>
          ${(m.to || []).length || (m.cc || []).length ? `<div class="dg-to">${pillRow(m.to || [], 'Til')}${pillRow(m.cc || [], 'Kopi')}</div>` : ''}
          <div class="dg-txt">${esc(m.text || '').replace(/\n/g, '<br>')}</div>
          ${(m.att || []).length ? `<div class="dg-att">${m.att.map((f) => link ? `<a href="${esc(link)}" target="_blank" rel="noopener" title="Åpner e-posten i Outlook">📎 ${esc(f.name)} <small>${kb(f.size)}</small></a>` : `<span title="Åpne e-posten i Outlook for å se vedlegget">📎 ${esc(f.name)} <small>${kb(f.size)}</small></span>`).join('')}</div>` : ''}
        </div>`; }).join('')}</div>`
    : `<div class="dg-logview"><p><b>${esc((HOW.find(([k]) => k === v.how) || [0, 'Kontakt'])[1])}</b> · ${esc(fmtD(lastOf(v)))}${v.byName ? ` · registrert av ${esc(v.byName)}` : ''}</p>${v.note ? `<p>${esc(v.note).replace(/\n/g, '<br>')}</p>` : '<p class="muted">Ingen notat.</p>'}</div>`;
  const shareRow = cs.length && viaOrgs.length ? `<label class="dg-share"><span class="pa-sw"><input type="checkbox" class="dg-sh" ${v.share !== 'person' ? 'checked' : ''}><i></i></span><span>Vises også på ${viaOrgs.map((o) => `<b>${esc(o.name)}</b>`).join(' og ')}</span></label>` : '';
  const p = popup({ title: v.subject || 'Samtale', sub: [...cs.map((c) => c.name), ...orgs.map((o) => o.name)].join(' · '), size: 'l', cls: 'dg-pop', body: shareRow + body,
    foot: `<button type="button" class="btn danger-txt" data-del>Slett samtalen</button><span class="spacer"></span>${v.type === 'mail' ? '<small class="muted dg-hint">Trykk på et navn for e-post eller for å lage kontakt.</small>' : ''}<button type="button" class="btn primary or" data-ok>Ferdig</button>`, onClose: () => after && after() });
  const sh = $('.dg-sh', p.body); if (sh) sh.onchange = () => { v.share = sh.checked ? 'org' : 'person'; S.saveItem('convo', v); toast(sh.checked ? 'Vises på bedriften' : 'Vises bare på personen'); };
  $('[data-ok]', p.el).onclick = () => p.forceClose();
  $('[data-del]', p.el).onclick = () => { if (!confirm('Slette samtalen fra Kontor? E-posten ligger fortsatt i Outlook.')) return; S.deleteItem('convo', v.id); p.forceClose(); toast('Samtalen er slettet'); };
  bindPills(p.body, ctx, () => { p.forceClose(); openConvo(ctx, id, after); });
  const ch = $('.dg-chat', p.body); if (ch) setTimeout(() => { ch.lastElementChild && ch.lastElementChild.scrollIntoView({ block: 'end' }); }, 30);
}

// ---------- Venter på behandling (Kontakter, bare daglig leder og admin) ----------
// E-poster noen har sendt til Kontor med knappen, der ingen kort har adressene.
export function renderPending(host, ctx, onChange) {
  const draw = () => {
    const list = pendingConvos();
    host.innerHTML = list.length ? list.map((v) => { const ext = addrsOf(v).filter((a) => !OURS.test(a.email));
      return `<div class="dg-pend card" data-pv="${v.id}">
        <div class="dg-ph"><button type="button" class="dg-plink" data-open="${v.id}"><b>${esc(v.subject || 'E-post')}</b><small>${(v.msgs || []).length} ${(v.msgs || []).length === 1 ? 'melding' : 'meldinger'} · ${esc(fmtD(lastOf(v)))}${v.byName ? ` · sendt inn av ${esc(v.byName)}` : ''}</small></button></div>
        ${pillRow(ext, 'Hvem')}
        <div class="dg-pa"><select data-attach="${v.id}"><option value="">Legg på en kontakt som finnes …</option>${S.listContacts().slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'nb')).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
          <span class="spacer"></span><button type="button" class="btn sm danger-txt" data-drop="${v.id}">Forkast</button></div>
      </div>`; }).join('') : '<p class="muted">Ingenting venter. Når noen trykker «Legg i Kontor» på en e-post der ingen kort har adressene, havner den her.</p>';
    $$('[data-open]', host).forEach((b) => b.onclick = () => openConvo(ctx, b.dataset.open, draw));
    $$('[data-attach]', host).forEach((sel) => sel.onchange = () => { const v = S.getItem('convo', sel.dataset.attach); if (!v || !sel.value) return; S.saveItem('convo', { ...v, contactIds: [sel.value], contactId: sel.value, pending: false }); toast('Lagt på kontakten'); draw(); onChange && onChange(); });
    $$('[data-drop]', host).forEach((b) => b.onclick = () => { if (!confirm('Forkaste e-posten? Den ligger fortsatt i Outlook.')) return; S.deleteItem('convo', b.dataset.drop); draw(); onChange && onChange(); });
    bindPills(host, ctx, () => { draw(); onChange && onChange(); });
  };
  draw();
}

// ---------- avtaler (bedriftskortet) ----------
export function renderAvtaler(host, org, ctx) {
  let edit = null;
  const draw = () => {
    const list = S.listItems('avtale').filter((a) => a.orgId === org.id).sort((a, b) => (b.from || '').localeCompare(a.from || ''));
    const state = (a) => (a.to && a.to < today() ? ['ut', 'Utløpt'] : a.remind && a.remind <= today() ? ['snart', 'Snart fornyelse'] : ['ok', 'Aktiv']);
    host.innerHTML = `<div class="av">
      <div class="dg-bar"><b>${list.length ? `${list.length} ${list.length === 1 ? 'avtale' : 'avtaler'}` : 'Ingen avtaler ennå'}</b><span class="spacer"></span><button type="button" class="btn sm primary or" data-av-new>+ Ny avtale</button></div>
      ${edit ? form(edit) : ''}
      <div class="av-list">${list.filter((a) => !edit || a.id !== edit.id).map((a) => { const [k, l] = state(a); return `<button type="button" class="av-row" data-av="${a.id}"><span class="av-main"><b>${esc(a.title || 'Avtale')}</b><small>${esc((AVTALE_TYPES.find(([t]) => t === a.type) || [0, ''])[1])}${a.from ? ` · fra ${esc(fmtD(a.from))}` : ''}${a.to ? ` til ${esc(fmtD(a.to))}` : a.from ? ', løpende' : ''}</small></span><span class="av-st ${k}">${l}</span></button>`; }).join('')}</div>
    </div>`;
    $('[data-av-new]', host).onclick = () => { edit = { id: uid(), orgId: org.id, title: '', type: 'samarbeid', from: today(), to: '', remind: '', link: '', note: '', isNew: true }; draw(); $('.av-f [data-a="title"]', host).focus(); };
    $$('[data-av]', host).forEach((b) => b.onclick = () => { edit = { ...S.getItem('avtale', b.dataset.av) }; draw(); });
    const f = $('.av-f', host); if (!f) return;
    $$('[data-a]', f).forEach((i) => i.oninput = () => { edit[i.dataset.a] = i.value; });
    $('[data-av-cancel]', f).onclick = () => { edit = null; draw(); };
    $('[data-av-save]', f).onclick = () => {
      if (!edit.title.trim()) { toast('Gi avtalen et navn'); return; }
      if (edit.link && !/^https?:\/\//.test(edit.link)) { toast('Lenken må starte med https://'); return; }
      const x = { ...edit }; delete x.isNew; if (!x.by) { x.by = ctx.me.email; x.created = S.now(); }
      S.saveItem('avtale', x); edit = null; toast('Avtalen er lagret'); draw();
    };
    const d = $('[data-av-del]', f); if (d) d.onclick = () => { if (!confirm('Slette avtalen?')) return; S.deleteItem('avtale', edit.id); edit = null; draw(); };
  };
  const form = (a) => `<div class="av-f">
    <label class="wide">Hva gjelder avtalen<input data-a="title" value="${esc(a.title)}" maxlength="120" placeholder="F.eks. Praksisplass på lageret"></label>
    <label>Type<select data-a="type">${AVTALE_TYPES.map(([k, l]) => `<option value="${k}" ${a.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Fra<input type="date" data-a="from" value="${esc(a.from || '')}"></label>
    <label>Til (tom = løpende)<input type="date" data-a="to" value="${esc(a.to || '')}"></label>
    <label>Påminnelse om fornyelse<input type="date" data-a="remind" value="${esc(a.remind || '')}"></label>
    <label class="wide">Lenke til avtalen (OneDrive e.l.)<input type="url" data-a="link" value="${esc(a.link || '')}" placeholder="https://"></label>
    <label class="wide">Notat<textarea data-a="note" rows="3" maxlength="3000" placeholder="Hva er avtalt, priser, hvem som har ansvaret">${esc(a.note || '')}</textarea></label>
    <div class="wide av-acts">${a.isNew ? '' : '<button type="button" class="btn danger-txt sm" data-av-del>Slett</button>'}${a.link ? `<a class="btn sm" href="${esc(a.link)}" target="_blank" rel="noopener">Åpne dokumentet</a>` : ''}<span class="spacer"></span><button type="button" class="btn sm" data-av-cancel>Avbryt</button><button type="button" class="btn sm primary or" data-av-save>Lagre</button></div>
  </div>`;
  draw();
}

// ---------- oppfølging: «Bør kontaktes» (dashbord og side) ----------
export function dueHtml(max = 20) {
  const { orgs, people } = dueList();
  const row = (name, sub, st, attr) => `<button type="button" class="dg-due ${st.state}" ${attr}><span class="dg-dm"><b>${esc(name)}</b><small>${esc(sub)}</small></span><span class="dg-dd">${st.state === 'late' ? `${-st.days} d over` : `om ${st.days} d`}</span></button>`;
  if (!orgs.length && !people.length) return '<p class="muted">Ingen trenger kontakt nå. Sett «Hold kontakt» under Dialog på en bedrift eller en kontaktperson.</p>';
  return `${orgs.length ? `<div class="dg-dh">Bedrifter <small>(hvem som helst der)</small></div>${orgs.slice(0, max).map((x) => row(x.o.name || 'Bedrift', `${ruleLabel(x.s.every)} · ${x.s.last ? 'sist ' + fmtD(x.s.last) : 'aldri'}`, x.s, `data-due-org="${x.o.id}"`)).join('')}` : ''}
    ${people.length ? `<div class="dg-dh">Personer <small>(akkurat denne personen)</small></div>${people.slice(0, max).map((x) => { const o = x.c.orgId && S.getItem('org', x.c.orgId); return row(x.c.name || 'Kontakt', `${o ? o.name + ' · ' : ''}${ruleLabel(x.s.every)} · ${x.s.last ? 'sist ' + fmtD(x.s.last) : 'aldri'}`, x.s, `data-due-c="${x.c.id}"`); }).join('')}` : ''}`;
}
export function bindDue(host, ctx, after) {
  $$('[data-due-org]', host).forEach((b) => b.onclick = async () => (await import('./orgs.js')).openOrg(ctx, b.dataset.dueOrg, after, false, 'dialog'));
  $$('[data-due-c]', host).forEach((b) => b.onclick = async () => (await import('./contacts.js')).openContact(ctx, b.dataset.dueC, after, 'dialog'));
}
