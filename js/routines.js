// FASTE OPPGAVER for en avdeling (først for Nørds): ting som kommer igjen – nyhetsbrev hver fredag,
// prepp før husmøtet og standardmøtet, månedsrapporten innen den 6. Hver har delmål som krysses av,
// og «x dager igjen» til neste frist. Avdelingen kan endre alt selv.
// Lagres i husets innstillinger: settings.depts[id].routines og settings.depts[id].routineState.
//   rule: { t: 'weekly', day: 0–6 } · { t: 'monthly', day: 1–28 } · { t: 'meeting', type: 'hus'|'standard'|'avd' }
import * as S from './meetstore.js';
import { $, $$, esc, toast, uid } from './ui.js';
import { popup } from './modal.js';

const DAGER = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MTYPE = { hus: 'husmøtet', standard: 'standardmøtet', avd: 'avdelingsmøtet' };
export const DEFAULT_ROUTINES = {
  nord: [
    { id: 'nyhetsbrev', title: 'Nyhetsbrev', rule: { t: 'weekly', day: 5 }, steps: ['Samle saker og bilder', 'Skriv utkast', 'Korrektur', 'Send ut'] },
    { id: 'husmote', title: 'Prepp husmøtet', rule: { t: 'meeting', type: 'hus' }, steps: ['Hent saker fra innmeldte saker', 'Lag agenda', 'Del eller skriv ut agendaen'] },
    { id: 'standardmote', title: 'Prepp standardmøtet', rule: { t: 'meeting', type: 'standard' }, steps: ['Velg standarder', 'Lag agenda', 'Del eller skriv ut agendaen'] },
    { id: 'rapport', title: 'Månedsrapport til daglig leder', rule: { t: 'monthly', day: 6 }, steps: ['Purre på tekster fra avdelingene (frist den 4.)', 'Hent tall fra WinOrg', 'Lag rapporten i Canva', 'Send til daglig leder'] },
  ],
};
const dset = (id) => { const st = S.settings(); st.depts = st.depts || {}; st.depts[id] = st.depts[id] || {}; return st.depts[id]; };
export const routinesOf = (d, packs = []) => { const c = dset(d.id); if (Array.isArray(c.routines)) return c.routines; return packs.flatMap((p) => DEFAULT_ROUTINES[p] || []); };
const save = (d, list) => { dset(d.id).routines = list; S.saveSettings(); };
const today = () => S.ymd(new Date());
const addD = (iso, n) => { const x = S.parseDay(iso); x.setDate(x.getDate() + n); return S.ymd(x); };
const diff = (a, b) => Math.round((S.parseDay(b) - S.parseDay(a)) / 864e5);

/** Neste frist for en fast oppgave (eller null). Er dagens runde ferdig, er det fortsatt dagens frist som vises. */
export function nextDue(r) {
  const t = today(), now = S.parseDay(t);
  if (r.rule.t === 'weekly') { const n = (r.rule.day - now.getDay() + 7) % 7; return addD(t, n); }
  if (r.rule.t === 'monthly') {
    const day = Math.min(28, Math.max(1, r.rule.day || 6));
    const d = new Date(now.getFullYear(), now.getMonth(), day);
    if (S.ymd(d) < t) d.setMonth(d.getMonth() + 1);
    return S.ymd(d);
  }
  if (r.rule.t === 'meeting') {
    const m = S.listMeetings().filter((x) => x.type === r.rule.type && x.date >= t && x.status !== 'done').sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))[0];
    return m ? m.date : null;
  }
  return null;
}
const ruleText = (r) => r.rule.t === 'weekly' ? `Hver ${DAGER[r.rule.day]}` : r.rule.t === 'monthly' ? `Innen den ${r.rule.day}. hver måned` : `Før ${MTYPE[r.rule.type] || 'møtet'}`;
export function stateOf(d, r) {
  const due = nextDue(r);
  const st = (dset(d.id).routineState || {})[r.id] || {};
  const done = st.key === due ? (st.done || []) : [];
  const steps = r.steps || [];
  const all = steps.length ? done.length >= steps.length : !!(st.key === due && st.all);
  return { due, done, all, days: due ? diff(today(), due) : null };
}
const daysText = (s) => s.due == null ? 'ingen planlagt' : s.days < 0 ? `${-s.days} dager over` : s.days === 0 ? 'i dag' : s.days === 1 ? 'i morgen' : `${s.days} dager igjen`;

/** Kortene. opt.compact = snutt på «I dag» (bare tittel, frist og fremdrift). */
export function render(host, hc, packs, opt = {}) {
  const d = hc.dept;
  const draw = () => {
    const list = routinesOf(d, packs).map((r) => ({ r, s: stateOf(d, r) })).sort((a, b) => (a.s.all - b.s.all) || ((a.s.days ?? 999) - (b.s.days ?? 999)));
    host.innerHTML = `<div class="rt${opt.compact ? ' compact' : ''}">${list.map(({ r, s }) => {
      const n = (r.steps || []).length, k = s.done.length;
      const cls = s.all ? 'ok' : s.days != null && s.days < 0 ? 'late' : s.days != null && s.days <= 2 ? 'soon' : '';
      return `<div class="rt-c ${cls}" data-rid="${r.id}">
        <div class="rt-h"><b>${esc(r.title)}</b><span class="rt-d">${s.all ? 'Ferdig ✓' : esc(daysText(s))}</span></div>
        <small class="muted">${esc(ruleText(r))}${s.due ? ` · frist ${S.parseDay(s.due).getDate()}.${S.parseDay(s.due).getMonth() + 1}.` : ''}</small>
        ${n ? `<div class="rt-bar"><i style="width:${Math.round(k / n * 100)}%"></i></div>` : ''}
        ${opt.compact ? `<small class="rt-n">${k} av ${n} delmål</small>` : `<ul class="rt-steps">${(r.steps || []).map((st, i) => `<li><label><input type="checkbox" data-step="${r.id}:${i}" ${s.done.includes(i) ? 'checked' : ''} ${s.due ? '' : 'disabled'}><span>${esc(st)}</span></label></li>`).join('')}</ul>
          <div class="rt-a"><button type="button" class="btn sm" data-edit="${r.id}">Endre</button></div>`}
      </div>`; }).join('') || '<p class="muted">Ingen faste oppgaver ennå.</p>'}
      ${opt.compact ? '' : '<button type="button" class="btn sm" id="rt-new">+ Ny fast oppgave</button>'}</div>`;
    $$('[data-step]', host).forEach((cb) => cb.onchange = () => {
      const [rid, i] = cb.dataset.step.split(':'); const r = routinesOf(d, packs).find((x) => x.id === rid); const s = stateOf(d, r);
      const set = new Set(s.done); if (cb.checked) set.add(+i); else set.delete(+i);
      const c = dset(d.id); c.routineState = c.routineState || {}; c.routineState[rid] = { key: s.due, done: [...set] };
      if (!Array.isArray(c.routines)) c.routines = routinesOf(d, packs); // lås standardlista første gang noe endres
      S.saveSettings(); if (set.size >= (r.steps || []).length) toast(`«${r.title}» er ferdig for denne gang`); draw(); opt.onChange && opt.onChange();
    });
    $$('[data-edit]', host).forEach((b) => b.onclick = () => edit(routinesOf(d, packs).find((x) => x.id === b.dataset.edit)));
    const nb = $('#rt-new', host); if (nb) nb.onclick = () => edit(null);
    if (opt.compact) $$('.rt-c', host).forEach((c) => { c.style.cursor = 'pointer'; c.onclick = () => hc.go(`#/avd/${d.id}/faste`); });
  };
  const edit = (r) => {
    const isNew = !r; r = r ? JSON.parse(JSON.stringify(r)) : { id: uid(), title: '', rule: { t: 'weekly', day: 5 }, steps: [] };
    const p = popup({ title: isNew ? 'Ny fast oppgave' : 'Endre fast oppgave', size: 's',
      body: `<label>Navn<input id="re-t" value="${esc(r.title)}" maxlength="80" placeholder="F.eks. Nyhetsbrev"></label>
        <label>Når<select id="re-r"><option value="weekly">Hver uke</option><option value="monthly">Hver måned</option><option value="meeting">Før et fast møte</option></select></label>
        <label id="re-dw">Dag<select id="re-day">${DAGER.map((x, i) => `<option value="${i}">${x}</option>`).join('')}</select></label>
        <label id="re-dm">Frist (dag i måneden)<input id="re-md" type="number" min="1" max="28" value="${r.rule.t === 'monthly' ? r.rule.day : 6}"></label>
        <label id="re-mt">Møte<select id="re-mtype">${Object.entries(MTYPE).map(([k, l]) => `<option value="${k}">${l[0].toUpperCase() + l.slice(1)}</option>`).join('')}</select></label>
        <label>Delmål (ett per linje)<textarea id="re-s" rows="5" placeholder="Skriv utkast&#10;Korrektur&#10;Send ut">${esc((r.steps || []).join('\n'))}</textarea></label>`,
      foot: `${isNew ? '' : '<button type="button" class="btn danger-txt" data-del>Slett</button>'}<span class="spacer"></span><button type="button" class="btn" data-x>Avbryt</button><button type="button" class="btn primary or" data-ok>Lagre</button>` });
    const rs = $('#re-r', p.body); rs.value = r.rule.t; $('#re-day', p.body).value = r.rule.t === 'weekly' ? r.rule.day : 5; $('#re-mtype', p.body).value = r.rule.type || 'hus';
    const vis = () => { $('#re-dw', p.body).hidden = rs.value !== 'weekly'; $('#re-dm', p.body).hidden = rs.value !== 'monthly'; $('#re-mt', p.body).hidden = rs.value !== 'meeting'; };
    rs.onchange = vis; vis();
    $('[data-x]', p.el).onclick = () => p.forceClose();
    const list = () => routinesOf(d, packs).slice();
    const del = $('[data-del]', p.el); if (del) del.onclick = () => { if (!confirm(`Slette «${r.title}»?`)) return; save(d, list().filter((x) => x.id !== r.id)); p.forceClose(); draw(); };
    $('[data-ok]', p.el).onclick = () => {
      r.title = $('#re-t', p.body).value.trim(); if (!r.title) { toast('Gi oppgaven et navn'); return; }
      r.rule = rs.value === 'weekly' ? { t: 'weekly', day: +$('#re-day', p.body).value } : rs.value === 'monthly' ? { t: 'monthly', day: Math.min(28, Math.max(1, +$('#re-md', p.body).value || 6)) } : { t: 'meeting', type: $('#re-mtype', p.body).value };
      r.steps = $('#re-s', p.body).value.split('\n').map((x) => x.trim()).filter(Boolean);
      const l = list(); const i = l.findIndex((x) => x.id === r.id); if (i < 0) l.push(r); else l[i] = r;
      save(d, l); p.forceClose(); toast('Lagret'); draw();
    };
  };
  draw();
}
