// Importer en månedsrapport fra PDF (Canva-malen): tall, demografi og tekst per avdeling.
// Viser alt i en forhåndsvisning der man kan rette før noe lagres.
import * as api from './api.js';
import * as stats from './stats.js';
import { parseReport, matchDept, readPdf } from './pdfreport.js';
import { htmlToPlain, sanitize } from './richtext.js';
import { $, $$, esc, toast, ymLabel, store, uid } from './ui.js';

const MAPKEY = 'hb_import_map';
const fmt = (v, dec) => (v == null || isNaN(v) ? '' : Number(v).toLocaleString('nb-NO', { minimumFractionDigits: 0, maximumFractionDigits: dec }));
const parse = (s) => { s = String(s ?? '').replace(/[\s %]/g, '').replace('−', '-').replace(',', '.'); if (s === '') return null; const v = parseFloat(s); return isNaN(v) ? null : v; };
const normT = (s) => String(s || '').toLowerCase().replace(/[^a-zæøå0-9]+/g, ' ').trim();
const savedMap = () => { try { return JSON.parse(localStorage.getItem(MAPKEY) || '{}'); } catch { return {}; } };

let ov = null;
const close = () => { if (ov) { ov.remove(); ov = null; document.body.classList.remove('modal-open'); } };

/** Åpner importen. departments: avdelingene i huset. onDone(ym) kalles etter import. */
export function openImport(ctx, departments, onDone) {
  close();
  ov = document.createElement('div');
  ov.className = 'pu-modal-bg ri-bg';
  ov.innerHTML = `<div class="pu-modal ri-modal" role="dialog" aria-modal="true"><button type="button" class="pu-x" aria-label="Lukk">×</button><div class="ri-body"></div></div>`;
  document.body.appendChild(ov); document.body.classList.add('modal-open');
  $('.pu-x', ov).onclick = close;
  pickStep(ctx, departments, onDone);
}

function pickStep(ctx, departments, onDone) {
  const body = $('.ri-body', ov);
  body.innerHTML = `<h2>Importer månedsrapport fra PDF</h2>
    <p class="muted">For tidligere rapporter laget i Canva-malen. Du ser alt før noe lagres, og kan rette underveis.</p>
    <label class="ri-drop" id="ri-drop"><input type="file" accept="application/pdf,.pdf" hidden id="ri-file">
      <b>Dra PDF-en hit</b><span>eller trykk for å velge fil</span></label>
    <p class="muted ri-note">Leses: nøkkeltall med endring fra forrige måned, høyest og lavest oppmøte, kjønn, kommuner og teksten til hver avdeling.<br>Leses ikke: grafene (oppmøte over tid, alder og aktivitet gjennom dagen) – de er tegninger i PDF-en.</p>`;
  const go = async (file) => {
    if (!file) return;
    if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) { toast('Velg en PDF-fil'); return; }
    body.innerHTML = '<div class="loading">Leser PDF-en …</div>';
    try {
      const pages = await readPdf(file);
      const res = parseReport(pages);
      if (!res.numbers && !res.depts.length) throw new Error('Fant ikke noe som ligner en månedsrapport i denne PDF-en');
      previewStep(ctx, departments, onDone, res, file.name);
    } catch (e) { console.error(e); toast(e.message || 'Kunne ikke lese PDF-en'); pickStep(ctx, departments, onDone); }
  };
  $('#ri-file', ov).onchange = (e) => go(e.target.files[0]);
  const dz = $('#ri-drop', ov);
  dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('on'); };
  dz.ondragleave = () => dz.classList.remove('on');
  dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('on'); go(e.dataTransfer.files[0]); };
}

async function previewStep(ctx, departments, onDone, res, fileName) {
  const body = $('.ri-body', ov);
  let ym = res.month || '';
  const N = res.numbers || { values: {}, prev: {}, hoyest: '', lavest: '' };
  const D = res.demo || { kommune: [], kjonn: [], note: '' };
  const map = savedMap();
  const assign = res.depts.map((d) => {
    const remembered = map[normT(d.title)];
    const dep = (remembered && departments.find((x) => x.id === remembered)) || matchDept(d, departments);
    return { d, depId: dep ? dep.id : '' };
  });
  let existing = { secs: {}, nums: null };
  const loadExisting = async () => { if (!ym) return; const [secs, nums] = await Promise.all([api.getMonth(ctx.house.id, ym).catch(() => ({})), api.getNumbers(ctx.house.id, ym).catch(() => null)]); existing = { secs, nums }; };
  await loadExisting();

  const draw = () => {
    const found = stats.FIELDS.filter((f) => N.values[f.k] != null).length;
    body.innerHTML = `<h2>Forhåndsvisning</h2>
      <div class="ri-top"><label>Måned<input type="month" id="ri-ym" value="${esc(ym)}"></label><span class="muted">Fra «${esc(fileName)}»${res.month ? '' : ' – fant ikke måneden, velg den'}</span></div>
      ${(Object.keys(existing.secs).length || (existing.nums && stats.hasNumbers(existing.nums.data))) ? `<div class="ri-warn">${esc(ymLabel(ym))} har allerede innhold i Kontor. Det du importerer, erstatter teksten for avdelingene du velger og tallene som står i PDF-en. Resten blir stående.</div>` : ''}
      <section class="ri-sec">
        <label class="ri-chk"><input type="checkbox" id="ri-num" ${found ? 'checked' : ''}><b>Statistikk</b><span class="muted">${found} av ${stats.FIELDS.length} tall funnet</span></label>
        <table class="ri-tab"><tr><th></th><th>Denne måneden</th><th>Forrige</th></tr>
          ${stats.FIELDS.map((f) => `<tr class="${N.values[f.k] == null ? 'miss' : ''}"><td>${esc(f.label)}</td><td><input data-v="${f.k}" value="${esc(fmt(N.values[f.k], f.dec))}" inputmode="decimal"></td><td><input data-p="${f.k}" value="${esc(fmt(N.prev[f.k], f.dec))}" inputmode="decimal"></td></tr>`).join('')}
        </table>
        <div class="ri-grid">
          <label>Høyest oppmøte<input id="ri-hi" value="${esc(N.hoyest || '')}"></label>
          <label>Færrest oppmøte<input id="ri-lo" value="${esc(N.lavest || '')}"></label>
          <label>Kommuner<input id="ri-kom" value="${esc(D.kommune.map((k) => `${k.label} ${k.antall}`).join(', '))}" placeholder="Sarpsborg 111, Rakkestad 1"></label>
          <label>Kjønn (prosent)<input id="ri-kj" value="${esc(D.kjonn.map((k) => `${k.label} ${String(k.pct).replace('.', ',')} %`).join(', '))}"></label>
          <label class="wide">Merknad under kommunefordelingen<input id="ri-note" value="${esc(D.note || '')}"></label>
        </div>
      </section>
      ${assign.map((a, i) => `<section class="ri-sec ri-dep">
        <div class="ri-dh"><span class="ri-pdf">PDF: <b>${esc(a.d.title || 'Uten tittel')}</b> <span class="muted">side ${a.d.pages.join('–')}</span></span><span class="ri-arrow">→</span>
          <select data-dep="${i}"><option value="">Ikke importer</option>${departments.map((d) => `<option value="${d.id}" ${a.depId === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>
          ${a.depId && existing.secs[a.depId] && (existing.secs[a.depId].blocks || []).some((b) => htmlToPlain(b.html || b.text || '').trim()) ? '<span class="ri-repl">erstatter teksten som står der</span>' : ''}</div>
        <div class="ri-html" contenteditable="true" data-html="${i}">${sanitize(a.d.html)}</div>
      </section>`).join('')}
      <p class="muted ri-note">Grafene (oppmøte over tid, alder og aktivitet gjennom dagen) kan ikke leses fra PDF. Teksten kan rettes direkte her, eller i Kontor etterpå.</p>
      <div class="ri-foot"><button type="button" class="btn" id="ri-back">Velg en annen fil</button><span class="spacer"></span><button type="button" class="btn" id="ri-cancel">Avbryt</button><button type="button" class="btn primary or" id="ri-go">Importer ${esc(ym ? ymLabel(ym).toLowerCase() : '')}</button></div>`;
    $('#ri-ym').onchange = async (e) => { ym = e.target.value; await loadExisting(); keepEdits(); draw(); };
    $$('[data-dep]').forEach((s) => s.onchange = () => { keepEdits(); assign[+s.dataset.dep].depId = s.value; draw(); });
    $('#ri-back').onclick = () => pickStep(ctx, departments, onDone);
    $('#ri-cancel').onclick = close;
    $('#ri-go').onclick = () => doImport();
  };
  const keepEdits = () => {
    $$('[data-html]').forEach((el) => { assign[+el.dataset.html].d.html = el.innerHTML; });
    $$('[data-v]').forEach((el) => { N.values[el.dataset.v] = parse(el.value); });
    $$('[data-p]').forEach((el) => { N.prev[el.dataset.p] = parse(el.value); });
    const hi = $('#ri-hi'); if (hi) { N.hoyest = hi.value; N.lavest = $('#ri-lo').value; D.note = $('#ri-note').value;
      D.kommune = $('#ri-kom').value.split(/[,;]\s*(?=[A-ZÆØÅa-zæøå])/).map((x) => x.trim().match(/^(.+?)\s+(\d+)$/)).filter(Boolean).map((m) => ({ label: m[1], antall: +m[2] }));
      D.kjonn = $('#ri-kj').value.split(/[,;]\s*(?=[A-ZÆØÅa-zæøå])/).map((x) => x.trim().match(/^(.+?)\s+([\d.,]+)\s*%?$/)).filter(Boolean).map((m) => ({ label: m[1], pct: parseFloat(m[2].replace(',', '.')) })); }
  };

  const doImport = async () => {
    keepEdits();
    if (!ym) { toast('Velg måned'); return; }
    const btn = $('#ri-go'); btn.disabled = true; btn.textContent = 'Importerer …';
    const by = `${ctx.me.display_name || ctx.me.email} (importert fra PDF)`;
    try {
      // tall
      if ($('#ri-num').checked) {
        const cur = existing.nums;
        const d = { ...stats.emptyData(), ...(cur ? cur.data : {}) };
        d.values = { ...(d.values || {}) }; d.prev = { ...(d.prev || {}) }; d.demografi = { ...(d.demografi || {}) };
        stats.FIELDS.forEach((f) => {
          const v = N.values[f.k], p = N.prev[f.k];
          if (p != null) d.prev[f.k] = p;
          if (v == null) return;
          if (f.derived) {
            const calc = stats.value({ ...d, values: { ...d.values, [f.k]: null } }, null, f.k);
            if (calc != null && Math.abs(Math.round(calc * 10 ** f.dec) / 10 ** f.dec - v) < 0.051) { delete d.values[f.k]; return; }
          }
          d.values[f.k] = v;
        });
        if (N.hoyest) d.hoyest = N.hoyest;
        if (N.lavest) d.lavest = N.lavest;
        if (D.kommune.length) d.demografi.kommune = D.kommune;
        if (D.kjonn.length) {
          const tot = d.values.medlemmer || D.medlemmer || 0;
          const kj = D.kjonn.map((k) => ({ label: k.label, antall: Math.round((k.pct / 100) * tot) }));
          const rest = tot - kj.reduce((a, k) => a + k.antall, 0);
          if (rest > 0 && !kj.some((k) => k.label === 'Ikke oppgitt')) kj.push({ label: 'Ikke oppgitt', antall: rest });
          if (tot) d.demografi.kjonn = kj;
        }
        if (D.note) d.demo_note = D.note;
        d.done = true; d.updated_by_name = by; d.imported = { at: new Date().toISOString(), file: fileName };
        d.final = stats.finalValues(d, null);
        await api.saveNumbers(ctx.house.id, ym, d);
      }
      // avdelinger (to PDF-sider til samme avdeling slås sammen)
      const per = {}, names = {};
      assign.filter((a) => a.depId).forEach((a) => { per[a.depId] = (per[a.depId] || '') + a.d.html; if (!names[a.depId] && a.d.title) names[a.depId] = a.d.title.trim(); });
      for (const [depId, raw] of Object.entries(per)) {
        const html = sanitize(raw);
        // navnet slik det sto i PDF-en, så gamle måneder ikke får dagens navn (f.eks. etter en oppdeling)
        await api.saveSection(ctx.house.id, depId, ym, [{ id: uid(), title: '', type: 'tekst', col: 1, text: htmlToPlain(html), html, skip: false }], true, by, names[depId] || null);
      }
      const m = savedMap(); assign.forEach((a) => { if (a.d.title) m[normT(a.d.title)] = a.depId; }); localStorage.setItem(MAPKEY, JSON.stringify(m));
      const withNum = $('#ri-num').checked;
      close();
      toast(`${ymLabel(ym)} er importert – ${Object.keys(per).length} avdeling${Object.keys(per).length === 1 ? '' : 'er'}${withNum ? ' og statistikk' : ''}`);
      store.set('hb_ym', ym);
      onDone && onDone(ym);
    } catch (e) { console.error(e); toast(e.message || 'Importen feilet'); btn.disabled = false; btn.textContent = `Importer ${ymLabel(ym).toLowerCase()}`; }
  };
  draw();
}
