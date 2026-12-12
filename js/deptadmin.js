// Endre avdelinger (017): ny, endre navn og pakker, del opp, slå sammen, arkiver, gjenopprett og slett.
// Krever tilgangen «avdelinger» (admin som standard). Databasen sjekker det samme, og logger alt.
//
// Historikken (månedsrapportene) blir alltid hos avdelingen den ble skrevet for, med navnet den hadde.
import * as api from './api.js';
import { $, $$, esc, toast } from './ui.js';
import { can } from './perms.js';
import { PACKS, packsOf } from './dept.js';

let ctx = null;
let all = [];

const changed = () => window.dispatchEvent(new Event('hb:deps-changed'));
const dmy = (s) => (s ? new Date(s + 'T12:00:00').toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const nameOf = (id) => (all.find((d) => d.id === id) || {}).name || '(ukjent)';
const errMsg = (e) => String((e && e.message) || e).replace(/^.*?ERROR:\s*/, '');

// Hva som henger på en avdeling, gruppert for visning
const GROUPS = [
  { key: 'task', tbl: 'meet_items', label: 'Oppgaver' },
  { key: 'note', tbl: 'meet_items', label: 'Notater' },
  { key: 'meeting', tbl: 'meet_items', label: 'Møter' },
  { key: 'project', tbl: 'meet_items', label: 'Prosjekter' },
  { key: 'contact', tbl: 'meet_items', label: 'Kontakter' },
  { key: 'recipe', tbl: 'meet_items', label: 'Oppskrifter' },
  { key: 'menu', tbl: 'meet_items', label: 'Ukesmenyer' },
  { key: 'grant', tbl: 'meet_items', label: 'Søknader' },
  { key: 'inbox', tbl: 'meet_items', label: 'Saker til møter' },
  { key: '*', tbl: 'purchase_items', label: 'Innkjøp' },
  { key: '*', tbl: 'people', label: 'Personkort' },
  { key: '*', tbl: 'memberships', label: 'Brukere i Kontor' },
];
const groupOf = (r) => GROUPS.find((g) => g.tbl === r.tbl && (g.key === '*' || g.key === r.kind)) || { key: r.kind, tbl: r.tbl, label: 'Annet' };

// Ord som tyder på hvilken pakke noe hører til (brukes bare som forslag ved oppdeling)
const WORDS = {
  drift: ['lys', 'pære', 'vask', 'rør', 'lekk', 'maling', 'male', 'verktøy', 'nøkkel', 'lås', 'dør', 'vindu', 'repar', 'fiks', 'ødelagt', 'strøm', 'sikring', 'renhold', 'søppel', 'avfall', 'brann', 'alarm', 'varme', 'ovn', 'lampe', 'skrue', 'bygg', 'vedlikehold', 'hage', 'snø', 'plen', 'vaktmest', 'toalett', 'feil', 'mangel', 'rom', 'møbel', 'sofa', 'hylle'],
  kjokken: ['mat', 'meny', 'oppskrift', 'lunsj', 'middag', 'frokost', 'kaffe', 'kjøkken', 'handle', 'matvare', 'kjøl', 'frys', 'gryte', 'tallerken', 'bestikk', 'servering', 'kantine', 'kake', 'brød', 'allergi', 'suppe'],
  sokolog: ['søknad', 'søke', 'stiftelse', 'fond', 'tilskudd', 'midler', 'legat', 'sponsor', 'bevilg'],
  nord: ['some', 'instagram', 'facebook', 'tiktok', 'podcast', 'video', 'foto', 'nettside', 'web', 'plakat', 'design', 'canva', 'omvisning', 'besøk', 'post'],
  jobb: ['jobb', 'arbeid', 'nav', 'studie', 'skole', 'kurs', 'cv', 'praksis', 'utdann'],
};
const KIND_PACK = { recipe: 'kjokken', menu: 'kjokken', grant: 'sokolog' };
function score(r, packs, name) {
  if (KIND_PACK[r.kind]) return packs.includes(KIND_PACK[r.kind]) ? 5 : 0;
  const t = ` ${(r.title || '').toLowerCase()} `;
  let n = 0;
  for (const p of packs) for (const w of WORDS[p] || []) if (t.includes(w)) n++;
  for (const w of (name || '').toLowerCase().split(/[^a-zæøå]+/).filter((x) => x.length > 3)) if (t.includes(w)) n += 2;
  return n;
}

function modal(html, cls = '') {
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg';
  bg.innerHTML = `<div class="pu-modal da-modal ${cls}">${html}</div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  $$('[data-x]', bg).forEach((b) => b.onclick = close);
  return { bg, close };
}
const packBoxes = (sel, prefix) => Object.entries(PACKS).map(([k, p]) => `<label class="check da-pack"><input type="checkbox" data-${prefix}="${k}" ${sel.includes(k) ? 'checked' : ''}> <b>${esc(p.name)}</b> <small class="muted">${esc(p.desc)}</small></label>`).join('');
const readPacks = (box, prefix) => $$(`[data-${prefix}]`, box).filter((c) => c.checked).map((c) => c.dataset[prefix]);

// ---------- side ----------
export async function show(c, openId) {
  ctx = c;
  if (!can(ctx.me, 'avdelinger')) { ctx.root.innerHTML = '<div class="mt"><p class="muted">Du har ikke tilgang til å endre avdelinger. Admin kan gi tilgangen på personkortet ditt.</p></div>'; return; }
  all = await api.listDepartmentsAll(ctx.house.id);
  render();
  const d = openId && all.find((x) => x.id === openId);
  if (d) editDialog(d);
}

function render() {
  const act = all.filter((d) => !d.archived), arc = all.filter((d) => d.archived);
  const line = (d) => {
    const bits = [];
    if (d.split_from) bits.push(`delt fra ${esc(nameOf(d.split_from))}${d.valid_from ? ' ' + dmy(d.valid_from) : ''}`);
    if (d.merged_into) bits.push(`slått sammen med ${esc(nameOf(d.merged_into))}`);
    if (d.archived && d.valid_to) bits.push(`arkivert ${dmy(d.valid_to)}`);
    return bits.join(' · ');
  };
  const packs = (d) => packsOf(d).filter((k) => PACKS[k]).map((k) => `<span class="da-chip">${esc(PACKS[k].name)}</span>`).join('');
  ctx.root.innerHTML = `<div class="mt dpt da">
    <div class="dp-head"><div><div class="eyebrow">Avdelinger</div><h1 class="mt-h1">Endre avdelinger</h1>
      <p class="sub" style="margin:0">Navnet er bare en merkelapp – alt henger på avdelingen, ikke navnet. Månedsrapportene husker navnet avdelingen hadde.</p></div>
      <span class="spacer"></span><button class="btn primary or" id="da-new">+ Ny avdeling</button></div>
    <section class="mt-card"><h2>Aktive</h2>
      ${act.map((d) => `<div class="da-row" data-id="${d.id}">
        <div class="da-main"><b>${esc(d.name)}</b>${d.subtitle ? ` <span class="muted">${esc(d.subtitle)}</span>` : ''}<div class="da-meta">${packs(d) || '<span class="muted">Ingen pakker</span>'}${line(d) ? `<small class="muted">${line(d)}</small>` : ''}</div></div>
        <div class="da-acts"><button class="btn" data-edit>Endre</button><button class="btn" data-split>Del opp</button><button class="btn" data-merge ${act.length < 2 ? 'disabled' : ''}>Slå sammen</button><button class="btn" data-arch>Arkiver</button></div>
      </div>`).join('') || '<p class="muted">Ingen aktive avdelinger.</p>'}
    </section>
    ${arc.length ? `<section class="mt-card"><h2>Arkiverte</h2><p class="muted">Arkiverte avdelinger vises ikke i menyen eller i nye valg, men historikken og månedsrapportene er der fortsatt.</p>
      ${arc.map((d) => `<div class="da-row" data-id="${d.id}"><div class="da-main"><b>${esc(d.name)}</b><div class="da-meta"><small class="muted">${line(d)}</small></div></div>
        <div class="da-acts"><button class="btn" data-restore>Gjenopprett</button><button class="btn danger-txt" data-del title="Går bare hvis avdelingen er helt tom">Slett</button></div></div>`).join('')}</section>` : ''}
  </div>`;
  const byRow = (b) => all.find((d) => d.id === b.closest('.da-row').dataset.id);
  $('#da-new').onclick = () => editDialog(null);
  $$('[data-edit]').forEach((b) => b.onclick = () => editDialog(byRow(b)));
  $$('[data-split]').forEach((b) => b.onclick = () => splitDialog(byRow(b)));
  $$('[data-merge]').forEach((b) => b.onclick = () => mergeDialog(byRow(b)));
  $$('[data-arch]').forEach((b) => b.onclick = () => archive(byRow(b)));
  $$('[data-restore]').forEach((b) => b.onclick = () => restore(byRow(b)));
  $$('[data-del]').forEach((b) => b.onclick = () => remove(byRow(b)));
}
async function reload() { all = await api.listDepartmentsAll(ctx.house.id); render(); changed(); }

// ---------- ny / endre ----------
function editDialog(d) {
  const sel = d ? packsOf(d).filter((k) => PACKS[k]) : [];
  const { bg, close } = modal(`<h2 style="margin-top:0">${d ? 'Endre avdeling' : 'Ny avdeling'}</h2>
    <label class="da-f">Navn<input id="da-name" maxlength="60" value="${esc(d ? d.name : '')}" placeholder="F.eks. DRIFT"></label>
    <label class="da-f">Undertittel<input id="da-sub" maxlength="120" value="${esc(d ? d.subtitle || '' : '')}" placeholder="Vises under navnet i rapporten"></label>
    <h3 class="da-h3">Funksjonspakker</h3><p class="muted">Pakkene bestemmer hvilke ekstra moduler avdelingen kan ha. Navnet påvirker ikke dette.</p>
    ${packBoxes(sel, 'pk')}
    ${d ? '<p class="muted da-note">Nytt navn gjelder fra denne måneden. Tidligere måneder og ferdige rapporter beholder navnet de hadde.</p>' : ''}
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-x>Avbryt</button><button class="btn primary or" data-ok>${d ? 'Lagre' : 'Opprett'}</button></div>`);
  $('#da-name', bg).focus();
  $('[data-ok]', bg).onclick = async () => {
    const name = $('#da-name', bg).value.trim(), subtitle = $('#da-sub', bg).value.trim(), packs = readPacks(bg, 'pk');
    if (!name) return toast('Skriv et navn');
    try {
      if (d) await api.updateDepartment(d.id, { name, subtitle, packs });
      else await api.addDepartmentFull(ctx.house.id, { name, subtitle, packs, sort: Math.max(0, ...all.map((x) => x.sort || 0)) + 1, fixed_blocks: [{ title: 'Hovedaktiviteter denne måneden', type: 'liste', col: 1 }] });
      close(); toast(d ? 'Lagret' : 'Avdelingen er opprettet'); reload();
    } catch (e) { toast(errMsg(e)); }
  };
}

// ---------- del opp ----------
function splitDialog(src) {
  const sp = packsOf(src).filter((k) => PACKS[k]);
  const { bg, close } = modal(`<h2 style="margin-top:0">Del opp ${esc(src.name)}</h2>
    <p class="muted">Du lager en ny avdeling og velger hva som skal flyttes dit. Månedsrapportene blir værende hos ${esc(src.name)}.</p>
    <div class="da-two">
      <div><h3 class="da-h3">Ny avdeling</h3>
        <label class="da-f">Navn<input id="ds-name" maxlength="60" placeholder="F.eks. DRIFT"></label>
        <label class="da-f">Undertittel<input id="ds-sub" maxlength="120"></label>
        ${packBoxes(sp.slice(1), 'np')}</div>
      <div><h3 class="da-h3">${esc(src.name)} etterpå</h3>
        <label class="da-f">Nytt navn (valgfritt)<input id="ds-src" maxlength="60" placeholder="${esc(src.name)}"></label>
        <div style="height:58px"></div>
        ${packBoxes(sp.slice(0, 1).length ? sp.slice(0, 1) : sp, 'sp')}</div>
    </div>
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-x>Avbryt</button><button class="btn primary or" data-next>Velg hva som flyttes →</button></div>`, 'da-wide');
  $('#ds-name', bg).focus();
  $('[data-next]', bg).onclick = async () => {
    const o = { name: $('#ds-name', bg).value.trim(), subtitle: $('#ds-sub', bg).value.trim(), packs: readPacks(bg, 'np'), srcName: $('#ds-src', bg).value.trim(), srcPacks: readPacks(bg, 'sp') };
    if (!o.name) return toast('Den nye avdelingen må ha et navn');
    let rows;
    try { rows = (await api.deptUsage(src.id)).filter((r) => r.tbl !== 'report_sections'); } catch (e) { return toast(errMsg(e)); }
    close();
    splitPick(src, o, rows);
  };
}
function splitPick(src, o, rows) {
  const srcLabel = o.srcName || src.name;
  const groups = [];
  rows.forEach((r) => { const g = groupOf(r); let x = groups.find((y) => y.g === g); if (!x) groups.push(x = { g, rows: [] }); x.rows.push(r); });
  groups.sort((a, b) => GROUPS.indexOf(a.g) - GROUPS.indexOf(b.g));
  const pick = (r) => score(r, o.packs, o.name) > score(r, o.srcPacks, srcLabel);
  const { bg, close } = modal(`<h2 style="margin-top:0">Hva skal over til ${esc(o.name)}?</h2>
    <p class="muted">Kontor har krysset av det som ser ut til å høre til ${esc(o.name)}, ut fra ordene i tittelen. Se over før du flytter. Det som ikke krysses av, blir hos ${esc(srcLabel)}.</p>
    <div class="da-pick">${groups.map((x, gi) => `<div class="da-grp"><label class="check da-grp-h"><input type="checkbox" data-all="${gi}"> <b>${esc(x.g.label)}</b> <small class="muted">${x.rows.length}</small></label>
      ${x.rows.map((r) => `<label class="check da-item"><input type="checkbox" data-g="${gi}" data-tbl="${r.tbl}" data-kind="${esc(r.kind)}" data-id="${esc(r.id)}" ${pick(r) ? 'checked' : ''}> ${esc(r.title || '(uten tittel)')}</label>`).join('')}</div>`).join('') || '<p class="muted">Det er ingenting å flytte. Den nye avdelingen starter tom.</p>'}</div>
    <p class="muted da-note">Månedsrapportene for ${esc(src.name)} blir værende der. Fra og med denne måneden skriver hver avdeling sin egen.</p>
    <div class="cal-acts"><span class="da-count muted"></span><span class="spacer"></span><button class="btn" data-x>Avbryt</button><button class="btn primary or" data-ok>Del opp</button></div>`, 'da-wide');
  const count = () => { $('.da-count', bg).textContent = `${$$('[data-tbl]', bg).filter((c) => c.checked).length} av ${rows.length} flyttes`; $$('[data-all]', bg).forEach((a) => { const cs = $$(`[data-g="${a.dataset.all}"]`, bg); a.checked = cs.every((c) => c.checked); a.indeterminate = !a.checked && cs.some((c) => c.checked); }); };
  $$('[data-all]', bg).forEach((a) => a.onchange = () => { $$(`[data-g="${a.dataset.all}"]`, bg).forEach((c) => { c.checked = a.checked; }); count(); });
  $$('[data-tbl]', bg).forEach((c) => c.onchange = count);
  count();
  $('[data-ok]', bg).onclick = async () => {
    const items = { meet: [], purchase: [], people: [], members: [] };
    $$('[data-tbl]', bg).filter((c) => c.checked).forEach((c) => {
      const t = c.dataset.tbl, id = c.dataset.id;
      if (t === 'meet_items') items.meet.push({ kind: c.dataset.kind, id });
      else if (t === 'purchase_items') items.purchase.push(id);
      else if (t === 'people') items.people.push(id);
      else if (t === 'memberships') items.members.push(id);
    });
    const btn = $('[data-ok]', bg); btn.disabled = true; btn.textContent = 'Deler opp …';
    try { await api.deptSplit(src.id, { ...o, items }); close(); toast(`${o.name} er opprettet`); reload(); }
    catch (e) { btn.disabled = false; btn.textContent = 'Del opp'; toast(errMsg(e)); }
  };
}

// ---------- slå sammen ----------
async function mergeDialog(src) {
  let rows = [];
  try { rows = (await api.deptUsage(src.id)).filter((r) => r.tbl !== 'report_sections'); } catch (e) { return toast(errMsg(e)); }
  const others = all.filter((d) => !d.archived && d.id !== src.id);
  const counts = {}; rows.forEach((r) => { const l = groupOf(r).label; counts[l] = (counts[l] || 0) + 1; });
  const { bg, close } = modal(`<h2 style="margin-top:0">Slå sammen ${esc(src.name)}</h2>
    <label class="da-f">Slå sammen med<select id="dm-dst">${others.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label>
    <p>Dette flyttes over:</p>
    <ul class="da-list">${Object.entries(counts).map(([l, n]) => `<li>${esc(l)}: ${n}</li>`).join('') || '<li class="muted">Ingenting</li>'}</ul>
    <p class="muted">${esc(src.name)} arkiveres med merknaden «slått sammen med …». Månedsrapportene blir værende der og vises fortsatt for månedene den fantes. Pakkene slås sammen.</p>
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-x>Avbryt</button><button class="btn primary or" data-ok>Slå sammen</button></div>`);
  $('[data-ok]', bg).onclick = async () => {
    const dst = $('#dm-dst', bg).value;
    try { await api.deptMerge(src.id, dst); close(); toast(`${src.name} er slått sammen med ${nameOf(dst)}`); reload(); }
    catch (e) { toast(errMsg(e)); }
  };
}

// ---------- arkiv ----------
function archive(d) {
  const { bg, close } = modal(`<h2 style="margin-top:0">Arkiver ${esc(d.name)}?</h2>
    <p>Avdelingen forsvinner fra menyen og fra nye valg. Historikken, månedsrapportene og alt som er koblet til den, blir liggende. Du kan gjenopprette den senere.</p>
    <p class="muted">Vil du heller flytte innholdet til en annen avdeling, bruk «Slå sammen».</p>
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-x>Avbryt</button><button class="btn primary or" data-ok>Arkiver</button></div>`);
  $('[data-ok]', bg).onclick = async () => { try { await api.updateDepartment(d.id, { archived: true }); close(); toast('Arkivert'); reload(); } catch (e) { toast(errMsg(e)); } };
}
async function restore(d) {
  try { await api.updateDepartment(d.id, { archived: false }); toast('Gjenopprettet'); reload(); }
  catch (e) { toast(/duplicate/i.test(errMsg(e)) ? 'Det finnes allerede en aktiv avdeling med det navnet. Gi den nytt navn først.' : errMsg(e)); }
}
function remove(d) {
  const { bg, close } = modal(`<h2 style="margin-top:0">Slette ${esc(d.name)} for godt?</h2>
    <p>Det går bare hvis avdelingen er helt tom – uten månedsrapporter, oppgaver, notater, innkjøp eller folk. Ellers må den bli liggende i arkivet.</p>
    <div class="cal-acts"><span class="spacer"></span><button class="btn" data-x>Avbryt</button><button class="btn danger-txt" data-ok>Slett</button></div>`);
  $('[data-ok]', bg).onclick = async () => { try { await api.deleteDepartment(d.id); close(); toast('Slettet'); reload(); } catch (e) { close(); toast(errMsg(e)); } };
}
