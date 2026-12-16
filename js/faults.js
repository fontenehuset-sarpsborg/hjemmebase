// Feil og mangler (Drift): meldes via QR-kode (offentlig skjema, uten innlogging) eller inne i Kontor.
// Tabellene faults og fault_rooms (se 016). Bilder går til den private bøtta «prosjekt» under <hus>/feil/.
import * as api from './api.js';
import { APP_URL } from './config.js';
import { shrink } from './imgsmall.js';
import { $, $$, esc, toast } from './ui.js';
import * as S from './meetstore.js';
import { popup } from './modal.js';

// Lenke til husets eget forvaltningssystem (f.eks. Propely): settings.depts[<id>].ext = { name, url }
const extOf = (hc) => ((S.settings().depts || {})[hc.dept.id] || {}).ext || null;
const EXT_ICO = '<svg class="ico" viewBox="0 0 24 24" style="width:14px;height:14px"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
function extBtn(hc, sm = true, onlySet = false) {
  const x = extOf(hc);
  if (onlySet && !(x && x.url)) return '';  // på «I dag»-kortet vises knappen bare når lenken er lagt inn (settes under Avvik)
  if (x && x.url) return `<a class="btn ${sm ? 'sm' : ''} fl-ext" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="Åpne ${esc(x.name || 'forvaltningssystemet')} i ny fane">${esc(x.name || 'Forvaltning')} ${EXT_ICO}</a>${isAdmin(hc) ? `<button type="button" class="icon fl-extset" title="Endre lenken">⋯</button>` : ''}`;
  return isAdmin(hc) ? `<button type="button" class="btn ${sm ? 'sm' : ''} fl-extset" title="Lenke til husets forvaltningssystem">+ Lenke til Propely</button>` : '';
}
function bindExt(hc, root, redraw) {
  $$('.fl-extset', root).forEach((b) => b.onclick = () => {
    const x = extOf(hc) || { name: 'Propely', url: '' };
    const p = popup({ title: 'Lenke til forvaltningssystem', cls: 'kp-form', body: `<p class="muted" style="margin:0 0 12px">Knappen vises ved Avvik for ${esc(hc.dept.name)}. Bare en lenke – Kontor henter ingenting derfra.</p>
      <label>Navn på knappen<input type="text" id="fx-n" maxlength="40" value="${esc(x.name || 'Propely')}"></label>
      <label>Lenke<input type="url" id="fx-u" value="${esc(x.url || '')}" placeholder="https://app.propely.no/…"></label><p class="err" id="fx-e"></p>`,
      foot: `${x.url ? '<button type="button" class="btn danger-txt" id="fx-del">Fjern</button>' : ''}<span class="spacer"></span><button type="button" class="btn" id="fx-x">Avbryt</button><button type="button" class="btn primary or" id="fx-ok">Lagre</button>` });
    const box = p.el;
    const save = (v) => { const st = S.settings(); st.depts = st.depts || {}; st.depts[hc.dept.id] = { ...(st.depts[hc.dept.id] || {}), ext: v }; S.saveSettings(); p.close(true); redraw(); };
    $('#fx-x', box).onclick = () => p.close();
    $('#fx-ok', box).onclick = () => { const u = $('#fx-u', box).value.trim(); if (!/^https:\/\//i.test(u)) { $('#fx-e', box).textContent = 'Lenken må starte med https://'; return; } save({ name: $('#fx-n', box).value.trim() || 'Propely', url: u }); };
    const d = $('#fx-del', box); if (d) d.onclick = () => save(null);
  });
}

const sb = () => api.client();
export const PRIO = { 1: 'Kan vente', 2: 'Lav', 3: 'Middels', 4: 'Viktig', 5: 'Haster' };
export const ST = { ny: 'Ny', 'pågår': 'Pågår', fikset: 'Fikset' };
const missingNote = '<p class="warn-local">Feil og mangler krever <code>016_personer_tilgang_avdelinger.sql</code>.</p>';
const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60e3); return m < 1 ? 'nå nettopp' : m < 60 ? `${m} min siden` : m < 1440 ? `${Math.round(m / 60)} t siden` : new Date(iso).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }); };
const publicUrl = (houseId, room) => `${APP_URL}/#/feil/${houseId}${room ? `?rom=${encodeURIComponent(room)}` : ''}`;
const isAdmin = (hc) => hc.me.superadmin || (hc.me.role === 'admin' && hc.me.house_id === hc.house.id);

async function load(houseId, open = true) {
  let q = sb().from('faults').select('*').eq('house_id', houseId).order('created_at', { ascending: false }).limit(300);
  if (open) q = q.neq('status', 'fikset');
  const { data, error } = await q;
  return { list: data || [], missing: !!(error && /faults|schema cache|does not exist/.test(error.message || '')) };
}
async function rooms(houseId) { const { data } = await sb().from('fault_rooms').select('*').eq('house_id', houseId).order('sort').order('name'); return data || []; }
async function urls(paths) { try { return await api.projectImageUrls(paths.filter(Boolean)); } catch { return {}; } }

export async function modFaults(hc, b, act) {
  const { list, missing } = await load(hc.house.id);
  if (missing) { b.innerHTML = missingNote; return; }
  list.sort((a, x) => x.priority - a.priority || a.created_at.localeCompare(x.created_at));
  b.innerHTML = `<div class="gr-sum"><div><b>${list.filter((f) => f.status === 'ny').length}</b><span>nye</span></div><div><b>${list.filter((f) => f.status === 'pågår').length}</b><span>pågår</span></div><div><b>${list.filter((f) => f.priority >= 4).length}</b><span>viktige</span></div></div>
    ${list.slice(0, 6).map((f) => `<a class="dd-row fl-mini" href="#/avd/${hc.dept.id}/feil"><b><i class="fl-p p${f.priority}">${f.priority}</i>${esc(f.title)}</b><small class="muted">${esc(f.room || '')} · ${ST[f.status] || ST.ny} · ${ago(f.created_at)}</small></a>`).join('') || '<p class="muted">Ingen åpne feil eller mangler.</p>'}
    <a class="dd-more" href="#/avd/${hc.dept.id}/feil">Alle ›</a>`;
  act.innerHTML = `${extBtn(hc, true, true).replace(/<button[^>]*fl-extset[^>]*>⋯<\/button>/, '')}<button class="btn sm" id="fl-new">+ Meld</button>`;
  bindExt(hc, act, () => modFaults(hc, b, act));
  $('#fl-new').onclick = () => reportDialog(hc, () => modFaults(hc, b, act));
}

export async function renderList(hc) {
  let showFixed = false, room = '';
  const draw = async () => {
    const { list, missing } = await load(hc.house.id, !showFixed);
    const rs = await rooms(hc.house.id);
    const shown = list.filter((f) => !room || f.room === room).sort((a, x) => (a.status === 'fikset') - (x.status === 'fikset') || x.priority - a.priority || a.created_at.localeCompare(x.created_at));
    const u = await urls(shown.map((f) => f.image_path));
    hc.root.innerHTML = `<div class="mt dpt fl">
      <a class="back" href="${hc.back}">‹ ${esc(hc.dept.name)}</a>
      <div class="dp-head"><div><div class="eyebrow">${esc(hc.dept.name)}</div><h1 class="mt-h1">Feil og mangler</h1></div><span class="spacer"></span>
        ${extBtn(hc, false)}${isAdmin(hc) ? `<a class="btn" href="#/avd/${hc.dept.id}/rom">Rom og QR-kode</a>` : ''}<button class="btn primary or" id="fl-new">+ Meld feil eller mangel</button></div>
      ${missing ? missingNote : ''}
      <div class="cal-nav"><select id="fl-room"><option value="">Alle rom</option>${rs.map((r) => `<option ${r.name === room ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
        <label class="check"><input type="checkbox" id="fl-fixed" ${showFixed ? 'checked' : ''}> Vis også fiksede</label></div>
      <div class="fl-list">${shown.map((f) => `<section class="mt-card fl-card st-${f.status === 'pågår' ? 'pg' : f.status}" data-id="${f.id}">
        ${f.image_path && u[f.image_path] ? `<a href="${u[f.image_path]}" target="_blank" rel="noopener" class="fl-img"><img src="${u[f.image_path]}" alt=""></a>` : ''}
        <div class="fl-main"><div class="fl-top"><i class="fl-p p${f.priority}" title="${esc(PRIO[f.priority])}">${f.priority}</i><b>${esc(f.title)}</b></div>
          <small class="muted">${esc([f.room, f.reported_by ? `meldt av ${f.reported_by}` : '', ago(f.created_at)].filter(Boolean).join(' · '))}</small>
          ${f.description ? `<p>${esc(f.description)}</p>` : ''}
          <div class="fl-acts"><select data-st>${Object.entries(ST).map(([k, l]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <select data-pr>${Object.entries(PRIO).map(([k, l]) => `<option value="${k}" ${+k === f.priority ? 'selected' : ''}>${k} – ${l}</option>`).join('')}</select>
            <input data-note value="${esc(f.note || '')}" placeholder="Notat fra drift (f.eks. bestilt del)" maxlength="300">
            ${hc.isStaff ? '<button class="icon dd-del" data-del aria-label="Slett">×</button>' : ''}</div></div>
      </section>`).join('') || '<div class="card empty">Ingen feil eller mangler her.</div>'}</div>
    </div>`;
    $('#fl-new').onclick = () => reportDialog(hc, draw);
    bindExt(hc, hc.root, draw);
    $('#fl-room').onchange = (e) => { room = e.target.value; draw(); };
    $('#fl-fixed').onchange = (e) => { showFixed = e.target.checked; draw(); };
    $$('.fl-card').forEach((card) => {
      const id = card.dataset.id;
      const upd = async (patch, msg) => { const { error } = await sb().from('faults').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id); if (error) return toast(error.message); if (msg) toast(msg); };
      $('[data-st]', card).onchange = async (e) => { await upd({ status: e.target.value, fixed_at: e.target.value === 'fikset' ? new Date().toISOString() : null }, e.target.value === 'fikset' ? 'Merket som fikset' : 'Status endret'); draw(); };
      $('[data-pr]', card).onchange = async (e) => { await upd({ priority: +e.target.value }); draw(); };
      let t = null; $('[data-note]', card).oninput = (e) => { clearTimeout(t); t = setTimeout(() => upd({ note: e.target.value }), 600); };
      const d = $('[data-del]', card); if (d) d.onclick = async () => { if (!confirm('Slette meldingen?')) return; const { error } = await sb().from('faults').delete().eq('id', id); if (error) return toast(error.message); draw(); };
    });
  };
  await draw();
}

function reportDialog(hc, onDone) {
  rooms(hc.house.id).then((rs) => {
    const bg = document.createElement('div'); bg.className = 'pu-modal-bg';
    bg.innerHTML = `<div class="pu-modal dd-modal">${formHtml(rs, '', hc.me.display_name || '')}<div class="cal-acts"><button class="btn" data-x>Avbryt</button><span class="spacer"></span><button class="btn primary or" id="ff-send">Meld</button></div></div>`;
    document.body.appendChild(bg);
    const close = () => bg.remove();
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
    $('[data-x]', bg).onclick = close;
    bindForm(bg);
    $('#ff-send', bg).onclick = async () => {
      const p = await readForm(bg, hc.house.id); if (!p) return;
      const { error } = await sb().from('faults').insert({ ...p, house_id: hc.house.id });
      if (error) return toast(error.message);
      toast('Takk! Meldingen er registrert'); close(); onDone && onDone();
    };
  });
}

function formHtml(rs, room, by) {
  return `<h2 style="margin-top:0">Meld feil eller mangel</h2>
    <label class="cal-f">Hva er feil eller mangler?<input id="ff-title" maxlength="120" placeholder="F.eks. Lyspære gått, tom for dopapir"></label>
    <label class="cal-f">Rom<select id="ff-room"><option value="">Velg rom …</option>${rs.map((r) => `<option ${(r.name || r) === room ? 'selected' : ''}>${esc(r.name || r)}</option>`).join('')}<option value="__annet">Annet sted …</option></select></label>
    <input id="ff-room2" class="ff-room2" maxlength="60" placeholder="Hvor?" hidden>
    <label class="cal-f">Beskrivelse <small class="muted">(valgfritt)</small><textarea id="ff-desc" rows="3" maxlength="2000"></textarea></label>
    <span class="cal-flab">Hvor viktig er det?</span>
    <div class="seg ff-prio">${Object.entries(PRIO).map(([k, l]) => `<button type="button" data-p="${k}" class="${k === '3' ? 'on' : ''}"><b>${k}</b><small>${l}</small></button>`).join('')}</div>
    <label class="cal-f">Bilde <small class="muted">(valgfritt)</small><input id="ff-img" type="file" accept="image/*" capture="environment"></label>
    <label class="cal-f">Ditt navn <small class="muted">(valgfritt)</small><input id="ff-by" maxlength="80" value="${esc(by || '')}"></label>`;
}
function bindForm(box) {
  $$('[data-p]', box).forEach((b) => b.onclick = () => { $$('[data-p]', box).forEach((x) => x.classList.toggle('on', x === b)); });
  $('#ff-room', box).onchange = (e) => { $('#ff-room2', box).hidden = e.target.value !== '__annet'; };
}
async function readForm(box, houseId) {
  const title = $('#ff-title', box).value.trim();
  if (!title) { $('#ff-title', box).focus(); toast('Skriv hva som er feil eller mangler'); return null; }
  let room = $('#ff-room', box).value; if (room === '__annet') room = $('#ff-room2', box).value.trim();
  let image_path = null;
  const f = $('#ff-img', box).files[0];
  if (f) {
    try {
      const s = await shrink(f, { max: 1400, quality: 0.75 });
      const path = `${houseId}/feil/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${s.ext}`;
      const up = await sb().storage.from('prosjekt').upload(path, s.blob, { contentType: s.type });
      if (up.error) throw up.error;
      image_path = path;
    } catch (e) { toast('Bildet kom ikke med: ' + (e.message || e)); }
  }
  return { title, room, description: $('#ff-desc', box).value.trim(), priority: +(($('[data-p].on', box) || {}).dataset || {}).p || 3, reported_by: $('#ff-by', box).value.trim(), image_path };
}

// ---------- offentlig skjema (QR-kode) ----------
export async function showPublic(root, houseId) {
  document.body.classList.add('public-form');
  const room = new URLSearchParams(location.hash.split('?')[1] || '').get('rom') || '';
  let info = null;
  try { const { data } = await sb().rpc('public_fault_info', { h: houseId }); info = data; } catch { /* */ }
  if (!info) { root.innerHTML = '<div class="pub-box"><h1>Fant ikke skjemaet</h1><p>Sjekk at QR-koden er riktig.</p></div>'; return; }
  const draw = () => {
    root.innerHTML = `<div class="pub-box ff-pub"><div class="eyebrow">${esc(info.name)}</div>${formHtml(info.rooms || [], room, '')}<button class="btn primary or ff-sendbig" id="ff-send">Send</button><p class="muted ff-pn">Meldingen går til drift. Du trenger ikke logge inn.</p></div>`;
    bindForm(root);
    $('#ff-send').onclick = async () => {
      const btn = $('#ff-send'); btn.disabled = true; btn.textContent = 'Sender …';
      const p = await readForm(root, houseId); if (!p) { btn.disabled = false; btn.textContent = 'Send'; return; }
      const { error } = await sb().rpc('submit_fault', { h: houseId, p });
      if (error) { btn.disabled = false; btn.textContent = 'Send'; return toast(error.message); }
      root.innerHTML = `<div class="pub-box ff-pub ff-thanks"><h1>Takk!</h1><p>Drift har fått beskjed.</p><button class="btn" id="ff-again">Meld en til</button></div>`;
      $('#ff-again').onclick = draw;
    };
  };
  draw();
}

// ---------- rom og QR-kode (admin) ----------
// QR lages lokalt (js/qr.js) – ingen ekstern tjeneste.
const qrSvg = async (text) => {
  const { qrMatrix } = await import('./qr.js');
  const m = qrMatrix(text), n = m.length, q = 2;
  let d = '';
  m.forEach((row, r) => row.forEach((on, c) => { if (on) d += `M${c + q} ${r + q}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
};

export async function renderRooms(hc) {
  if (!isAdmin(hc)) { hc.go(`#/avd/${hc.dept.id}/feil`); return; }
  const rs = await rooms(hc.house.id);
  let svg = ''; try { svg = await qrSvg(publicUrl(hc.house.id)); } catch { svg = '<p class="muted">QR-koden kunne ikke lages.</p>'; }
  hc.root.innerHTML = `<div class="mt dpt fl">
    <a class="back" href="#/avd/${hc.dept.id}/feil">‹ Feil og mangler</a>
    <div class="eyebrow">${esc(hc.dept.name)}</div><h1 class="mt-h1">Rom og QR-kode</h1>
    <div class="rk-two">
      <section class="mt-card"><h2>Rom</h2><p class="muted">Rommene vises i skjemaet i denne rekkefølgen.</p>
        <div id="fr-list">${rs.map((r, i) => `<div class="as-row" data-id="${r.id}"><input class="fr-n" value="${esc(r.name)}" maxlength="60"><span><button class="icon" data-up="${i}" aria-label="Opp">↑</button><button class="icon" data-down="${i}" aria-label="Ned">↓</button><button class="icon dd-del" data-del="${r.id}" aria-label="Slett">×</button></span></div>`).join('') || '<p class="muted">Ingen rom ennå.</p>'}</div>
        <div class="cty-add"><input id="fr-new" placeholder="Nytt rom, f.eks. Kjøkken" maxlength="60"><button class="btn" id="fr-add">+ Legg til</button><span class="spacer"></span><button class="btn primary or" id="fr-save">Lagre</button></div>
      </section>
      <section class="mt-card fr-qr"><h2>QR-kode</h2><div class="fr-code">${svg}</div><p class="muted fr-url">${esc(publicUrl(hc.house.id))}</p>
        <div class="cal-acts"><button class="btn" id="fr-copy">Kopier lenke</button><button class="btn primary or" id="fr-print">Skriv ut plakat</button><button class="btn" id="fr-rooms">Plakat per rom</button></div></section>
    </div>
  </div>`;
  const rowsNow = () => $$('#fr-list .as-row').map((x, i) => ({ id: x.dataset.id, name: $('.fr-n', x).value.trim(), sort: i }));
  $$('[data-up],[data-down]').forEach((b) => b.onclick = () => { const row = b.closest('.as-row'); if (b.dataset.up !== undefined && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling); if (b.dataset.down !== undefined && row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row); });
  $$('[data-del]').forEach((b) => b.onclick = async () => { if (!confirm('Fjerne rommet fra lista? Gamle meldinger beholder romnavnet.')) return; await sb().from('fault_rooms').delete().eq('id', b.dataset.del); renderRooms(hc); });
  $('#fr-add').onclick = async () => { const n = $('#fr-new').value.trim(); if (!n) return; const { error } = await sb().from('fault_rooms').insert({ house_id: hc.house.id, name: n, sort: rs.length }); if (error) return toast(/duplicate|unique/.test(error.message) ? 'Rommet finnes allerede' : error.message); renderRooms(hc); };
  $('#fr-new').onkeydown = (e) => { if (e.key === 'Enter') $('#fr-add').click(); };
  $('#fr-save').onclick = async () => { for (const r of rowsNow()) if (r.name) await sb().from('fault_rooms').update({ name: r.name, sort: r.sort }).eq('id', r.id); toast('Rommene er lagret'); renderRooms(hc); };
  $('#fr-copy').onclick = () => navigator.clipboard.writeText(publicUrl(hc.house.id)).then(() => toast('Lenken er kopiert'));
  const poster = (title, code, sub) => `<section class="ps"><div class="ps-in"><h1>${esc(title)}</h1><p>${esc(sub)}</p><div class="ps-qr">${code}</div><p class="ps-s">Skann med kameraet på mobilen</p><p class="ps-h">${esc(hc.house.name)} · Drift</p></div></section>`;
  const printPosters = (html) => {
    const w = window.open('', '_blank'); if (!w) return toast('Tillat sprettoppvinduer for å skrive ut');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>QR – feil og mangler</title><style>@page{size:A4;margin:0}body{margin:0;font-family:'Jost','Century Gothic',Arial,sans-serif;color:#1d1d1b}
      .ps{height:297mm;display:flex;align-items:center;justify-content:center;page-break-after:always}.ps-in{text-align:center;width:160mm}
      h1{font-size:40pt;margin:0 0 4mm}p{font-size:16pt;margin:0 0 8mm}.ps-qr svg{width:120mm;height:120mm}.ps-s{font-size:14pt;color:#666;margin-top:6mm}.ps-h{font-size:12pt;color:#EE7134;letter-spacing:2px;text-transform:uppercase}</style></head><body>${html}</body></html>`);
    w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 400);
  };
  $('#fr-print').onclick = async () => printPosters(poster('Noe som er ødelagt eller mangler?', await qrSvg(publicUrl(hc.house.id), 8), 'Meld fra til drift her'));
  $('#fr-rooms').onclick = async () => { const list = await rooms(hc.house.id); if (!list.length) return toast('Legg inn rom først'); let html = ''; for (const r of list) html += poster(r.name, await qrSvg(publicUrl(hc.house.id, r.name), 8), 'Noe ødelagt eller som mangler her? Meld fra til drift'); printPosters(html); };
}
