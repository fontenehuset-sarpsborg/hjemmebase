// Kjøkken: oppskrifter (ingredienser med automatiske allergener, fremgangsmåte, bilde, stjerner med logoen)
// og ukesmeny med handleliste. Data i møtelageret (meet_items: recipe og menu).
import * as api from './api.js';
import * as S from './meetstore.js';
import { createEditor, htmlToPlain, sanitize } from './richtext.js';
import { shrink } from './imgsmall.js';
import { $, $$, esc, toast, uid, MND } from './ui.js';

// ---------- allergener (de 14 som skal merkes i Norge/EU) ----------
// Gjenkjennes ut fra ingrediensnavnet. «==ord» = bare hele ordet, «=ord» = ordet eller starten av et ord, ellers holder det at teksten finnes i navnet.
export const ALLERGENS = {
  gluten: { name: 'Gluten', words: ['hvete', '==mel', 'hvetemel', 'sammalt', '==rug', 'rugmel', '=bygg', 'byggryn', 'havre', 'spelt', 'pasta', 'spaghetti', 'makaroni', 'penne', 'fusilli', 'tagliatelle', 'lasagne', 'nudler', 'brød', 'rundstykk', 'lompe', 'tortilla', 'pita', 'couscous', 'bulgur', 'panko', 'kavring', 'knekkebrød', 'pizzadeig', 'butterdeig', 'paidig', 'vaffelrøre', 'soyasaus', '==øl', 'semule', 'kjeks'] },
  skalldyr: { name: 'Skalldyr', words: ['reke', 'krabbe', 'hummer', 'kreps', 'scampi', 'sjøkreps', 'skalldyr'] },
  egg: { name: 'Egg', words: ['=egg', 'eggeplomm', 'eggehvit', 'majones', 'aioli', 'remulade', 'eggenudler'] },
  fisk: { name: 'Fisk', words: ['fisk', 'laks', 'torsk', '==sei', 'makrell', 'tunfisk', 'sild', 'ansjos', 'kaviar', 'hyse', 'ørret', 'kveite', 'pangasius', 'fiskesaus'] },
  peanotter: { name: 'Peanøtter', words: ['peanøtt', 'jordnøtt'] },
  soya: { name: 'Soya', words: ['soya', 'tofu', 'edamame', 'miso', 'tempeh'] },
  melk: { name: 'Melk', words: ['melk', 'fløte', 'smør', '==ost', '==oster', 'ostekrem', 'kremost', 'parmesan', 'mozzarella', 'cheddar', 'feta', 'rømme', 'yoghurt', 'kesam', 'kvarg', 'crème fraîche', 'creme fraiche', 'cremefraiche', 'laktose', 'myseost', 'brunost', 'iskrem', 'matfløte', 'smøreost', 'jarlsberg', 'norvegia', 'gräddost'] },
  notter: { name: 'Nøtter', words: ['mandel', 'mandl', 'hasselnøtt', 'valnøtt', 'cashew', 'pekan', 'pistasj', 'paranøtt', 'macadamia', 'nøttemiks', '=nøtt', 'marsipan', 'nugatti', 'nutella'] },
  selleri: { name: 'Selleri', words: ['selleri'] },
  sennep: { name: 'Sennep', words: ['sennep', 'dijon'] },
  sesam: { name: 'Sesam', words: ['sesam', 'tahini'] },
  sulfitt: { name: 'Sulfitt', words: ['sulfitt', 'svoveldioksid', '==vin', 'rødvin', 'hvitvin', 'tørket aprikos', 'balsamico'] },
  lupin: { name: 'Lupin', words: ['lupin'] },
  blotdyr: { name: 'Bløtdyr', words: ['blåskjell', 'kamskjell', 'østers', 'blekksprut', 'akkar', 'snegl', 'skjell'] },
};
const NOT = { notter: ['peanøtt', 'jordnøtt', 'muskatnøtt', 'kokosnøtt'], melk: ['kokosmelk', 'havremelk', 'soyamelk', 'mandelmelk', 'havrefløte', 'soyafløte', 'kakaosmør', 'peanøttsmør', 'plantesmør'], gluten: ['glutenfri', 'risnudler', 'glassnudler', 'havre glutenfri'] };
/** Allergener i et ingrediensnavn */
export function detect(name) {
  const t = ` ${(name || '').toLowerCase()} `;
  const words = t.split(/[^a-zæøåäöüéèà]+/).filter(Boolean);
  const hit = (w) => (w.startsWith('==') ? words.includes(w.slice(2)) : w.startsWith('=') ? words.some((x) => x.startsWith(w.slice(1))) : t.includes(w));
  const out = [];
  for (const [k, a] of Object.entries(ALLERGENS)) {
    if (k === 'gluten' && /glutenfri/.test(t)) continue;
    // ord som ligner, men ikke er allergenet (kokosmelk, muskatnøtt …): fjern dem før vi leter
    const clean = (NOT[k] || []).reduce((acc, n) => acc.split(n).join(' '), t);
    const cw = clean.split(/[^a-zæøåäöüéèà]+/).filter(Boolean);
    const hit2 = (w) => (w.startsWith('==') ? cw.includes(w.slice(2)) : w.startsWith('=') ? cw.some((x) => x.startsWith(w.slice(1))) : clean.includes(w));
    if (a.words.some((NOT[k] ? hit2 : hit))) out.push(k);
  }
  return out;
}
export const recipeAllergens = (r) => {
  const set = new Set();
  (r.ingredients || []).forEach((i) => { detect(i.name).filter((a) => !(i.not || []).includes(a)).forEach((a) => set.add(a)); (i.extra || []).forEach((a) => set.add(a)); });
  (r.extraAllergens || []).forEach((a) => set.add(a));
  return Object.keys(ALLERGENS).filter((k) => set.has(k));
};
const chips = (list, cls = '') => list.map((k) => `<span class="al-chip ${cls}" title="${esc(ALLERGENS[k].name)}">${esc(ALLERGENS[k].name)}</span>`).join('');

const UNITS = ['', 'g', 'kg', 'dl', 'l', 'ml', 'ss', 'ts', 'stk', 'pk', 'boks', 'fedd', 'klype', 'bunt', 'etter smak'];
const num = (s) => { const x = parseFloat(String(s || '').replace(',', '.').replace(/\s/g, '')); return Number.isFinite(x) ? x : null; };
const fmtNum = (x) => (Math.round(x * 100) / 100).toString().replace('.', ',');
const logoSrc = (ctx) => (/sarpsborg/i.test((ctx.house && ctx.house.name) || '') ? 'assets/logos/sarpsborg/ikon.svg' : null);
const starsHtml = (ctx, n, edit = false) => `<span class="rk-stars${edit ? ' edit' : ''}" role="${edit ? 'radiogroup' : 'img'}" aria-label="${n || 0} av 5">${[1, 2, 3, 4, 5].map((i) => {
  const src = logoSrc(ctx); const on = i <= (n || 0);
  const inner = src ? `<img src="${src}" alt="">` : '<span>★</span>';
  return edit ? `<button type="button" class="rk-st${on ? ' on' : ''}" data-star="${i}" aria-label="${i} av 5">${inner}</button>` : `<i class="rk-st${on ? ' on' : ''}">${inner}</i>`;
}).join('')}</span>`;

async function imgUrls(paths) { try { return await api.projectImageUrls(paths.filter(Boolean)); } catch { return {}; } }

// ---------- moduler på dashbordet ----------
export async function modRecipes(hc, b, act) {
  const list = S.listItems('recipe').filter((r) => !r.dept || r.dept === hc.dept.id);
  const top = [...list].sort((a, x) => (x.rating || 0) - (a.rating || 0) || (x.updated || '').localeCompare(a.updated || '')).slice(0, 4);
  const urls = await imgUrls(top.map((r) => r.image));
  b.innerHTML = `<div class="rk-mini">${top.map((r) => `<a class="rk-mc" href="#/avd/${hc.dept.id}/oppskrift/${r.id}">${r.image && urls[r.image] ? `<img src="${urls[r.image]}" alt="">` : '<span class="rk-noimg">🍽</span>'}<b>${esc(r.title || 'Uten navn')}</b>${starsHtml(hc, r.rating)}</a>`).join('') || '<p class="muted">Ingen oppskrifter ennå.</p>'}</div>
    <a class="dd-more" href="#/avd/${hc.dept.id}/oppskrifter">${list.length > 1 ? `Alle ${list.length} oppskrifter` : "Til oppskriftene"} ›</a>`;
  act.innerHTML = '<button class="btn sm" id="rk-new">+ Ny</button>';
  $('#rk-new').onclick = () => newRecipe(hc);
}
function newRecipe(hc) {
  const r = S.saveItem('recipe', { id: uid(), title: '', portions: 4, ingredients: [{ id: uid(), amount: '', unit: '', name: '' }], steps: '', rating: 0, tags: '', time: '', dept: hc.dept.id, by: hc.me.display_name || hc.me.email });
  hc.go(`#/avd/${hc.dept.id}/oppskrift/${r.id}`);
}

export async function renderRecipes(hc) {
  const all = S.listItems('recipe').filter((r) => !r.dept || r.dept === hc.dept.id);
  const urls = await imgUrls(all.map((r) => r.image));
  let q = '', noAl = new Set();
  const draw = () => {
    const f = q.toLowerCase();
    const list = all.filter((r) => (!f || [r.title, r.tags, ...(r.ingredients || []).map((i) => i.name)].join(' ').toLowerCase().includes(f)) && !recipeAllergens(r).some((a) => noAl.has(a)))
      .sort((a, x) => (x.rating || 0) - (a.rating || 0) || (a.title || '').localeCompare(x.title || '', 'nb'));
    hc.root.innerHTML = `<div class="mt dpt rk">
      <a class="back" href="${hc.back}">‹ ${esc(hc.dept.name)}</a>
      <div class="dp-head"><div><div class="eyebrow">Kjøkken</div><h1 class="mt-h1">Oppskrifter</h1></div><span class="spacer"></span><button class="btn primary or" id="rk-new">+ Ny oppskrift</button></div>
      <div class="rk-bar"><label class="tk-search"><svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" id="rk-q" placeholder="Søk i navn, merkelapper og ingredienser" value="${esc(q)}"></label>
        <details class="cal-filter"><summary class="btn">Uten allergen${noAl.size ? ` (${noAl.size})` : ''} ▾</summary><div class="cal-fpop">${Object.entries(ALLERGENS).map(([k, a]) => `<label class="check"><input type="checkbox" data-noal="${k}" ${noAl.has(k) ? 'checked' : ''}> Uten ${esc(a.name.toLowerCase())}</label>`).join('')}</div></details></div>
      <div class="rk-grid">${list.map((r) => `<a class="rk-card" href="#/avd/${hc.dept.id}/oppskrift/${r.id}">
        <span class="rk-img">${r.image && urls[r.image] ? `<img src="${urls[r.image]}" alt="" loading="lazy">` : '<span class="rk-noimg">🍽</span>'}</span>
        <span class="rk-body"><b>${esc(r.title || 'Uten navn')}</b>${starsHtml(hc, r.rating)}<span class="rk-meta">${esc([r.time, r.portions ? `${r.portions} porsjoner` : '', r.tags].filter(Boolean).join(' · '))}</span><span class="al-row">${chips(recipeAllergens(r))}</span></span></a>`).join('') || (all.length ? '<div class="card empty">Ingen oppskrifter passer søket.</div>' : '<div class="card empty">Ingen oppskrifter ennå. Trykk «+ Ny oppskrift».</div>')}</div>
    </div>`;
    const qi = $('#rk-q'); qi.oninput = () => { q = qi.value; const p = qi.selectionStart; draw(); const n = $('#rk-q'); n.focus(); n.setSelectionRange(p, p); };
    $$('[data-noal]').forEach((c) => c.onchange = () => { c.checked ? noAl.add(c.dataset.noal) : noAl.delete(c.dataset.noal); draw(); $('.cal-filter').open = true; });
    $('#rk-new').onclick = () => newRecipe(hc);
  };
  draw();
}

// ---------- én oppskrift ----------
export async function renderRecipe(hc, id) {
  const r = S.getItem('recipe', id);
  if (!r) { hc.root.innerHTML = `<div class="mt"><p class="muted">Fant ikke oppskriften.</p><a href="${hc.back}">Tilbake</a></div>`; return; }
  r.ingredients = r.ingredients || [];
  let saveT = null;
  const touch = () => { clearTimeout(saveT); $('#rk-saved').textContent = 'Lagrer …'; saveT = setTimeout(() => { S.saveItem('recipe', r); $('#rk-saved').textContent = 'Lagret'; }, 600); };
  const urls = await imgUrls([r.image]);
  hc.root.innerHTML = `<div class="mt dpt rk rk-one">
    <div class="row"><a class="back" href="#/avd/${hc.dept.id}/oppskrifter" style="margin:0">‹ Oppskrifter</a><span class="spacer"></span><span class="muted" id="rk-saved">Lagres automatisk</span>
      <details class="cal-more"><summary class="btn">Eksporter ▾</summary><div class="cal-mpop"><a href="#" data-exp="kort">Oppskriftskort (med bilde)</a><a href="#" data-exp="steg">Bare fremgangsmåte</a><a href="#" data-exp="handle">Handleliste</a><a href="#" data-exp="kopier">Kopier som tekst</a></div></details></div>
    <section class="mt-card rk-head">
      <div class="rk-photo" id="rk-photo">${r.image && urls[r.image] ? `<img src="${urls[r.image]}" alt="">` : '<span class="rk-noimg">🍽<small>Legg til bilde av maten</small></span>'}<input type="file" id="rk-file" accept="image/*" hidden></div>
      <div class="rk-hf">
        <input id="rk-title" class="nt-title" value="${esc(r.title || '')}" placeholder="Navn på retten" maxlength="120">
        <div class="rk-rate">${starsHtml(hc, r.rating, true)}<span class="muted" id="rk-ratet">${r.rating ? `${r.rating} av 5` : 'Gi stjerner'}</span></div>
        <div class="rk-hrow">
          <label>Porsjoner<input id="rk-por" type="number" min="1" max="500" value="${r.portions || 4}"></label>
          <label>Tid<input id="rk-time" value="${esc(r.time || '')}" placeholder="F.eks. 45 min" maxlength="40"></label>
          <label class="grow">Merkelapper<input id="rk-tags" value="${esc(r.tags || '')}" placeholder="F.eks. vegetar, suppe, fredag" maxlength="120"></label>
        </div>
        <div class="rk-hrow"><label class="grow">Oppskrift på nett<span class="rk-url"><input id="rk-url" type="url" value="${esc(r.url || '')}" placeholder="Lim inn lenken hvis dere bruker en oppskrift fra nettet" maxlength="500"><a class="btn sm" id="rk-urlgo" href="${esc(r.url || '#')}" target="_blank" rel="noopener" ${r.url ? '' : 'hidden'}>Åpne</a></span></label></div>
        <div class="al-sum"><span class="pc-lab">Allergener</span><span id="rk-al"></span></div>
      </div>
    </section>
    <div class="rk-two">
      <section class="mt-card"><h2>Ingredienser <small class="muted">for ${r.portions || 4} porsjoner</small></h2>
        <div id="rk-ing"></div>
        <button class="btn sm" id="rk-addi">+ Ingrediens</button>
        <p class="muted rk-alnote">Allergener foreslås ut fra navnet på ingrediensen. Trykk på et allergen for å ta det bort, eller på «+» for å legge til. Sjekk alltid emballasjen. Kobling mot en norsk produktkatalog (Kassalapp eller Matvaretabellen) står på planen.</p>
      </section>
      <section class="mt-card"><h2>Fremgangsmåte</h2><div id="rk-steps" class="rk-steps"></div>
        <label class="cal-f" style="margin-top:12px">Notat til kjøkkenet<textarea id="rk-note" rows="2" maxlength="600" placeholder="F.eks. Kan lages dagen før.">${esc(r.note || '')}</textarea></label></section>
    </div>
    ${hc.isStaff ? '<p><button class="btn danger sm" id="rk-del">Slett oppskriften</button></p>' : ''}
  </div>`;
  const drawAl = () => { $('#rk-al').innerHTML = chips(recipeAllergens(r)) || '<span class="muted">Ingen funnet</span>'; };
  const drawIng = () => {
    $('#rk-ing').innerHTML = `<div class="rk-ings">${r.ingredients.map((i, n) => {
      const auto = detect(i.name).filter((a) => !(i.not || []).includes(a)), extra = i.extra || [];
      return `<div class="rk-ing" data-i="${n}">
        <input class="rk-a" value="${esc(i.amount || '')}" placeholder="Mengde" inputmode="decimal" aria-label="Mengde">
        <select class="rk-u" aria-label="Enhet">${UNITS.map((u) => `<option ${u === (i.unit || '') ? 'selected' : ''}>${u}</option>`).join('')}</select>
        <input class="rk-n" value="${esc(i.name || '')}" placeholder="Ingrediens" aria-label="Ingrediens">
        <button type="button" class="icon rk-x" data-rm="${n}" aria-label="Fjern">×</button>
        <span class="al-row">${auto.map((a) => `<button type="button" class="al-chip auto" data-not="${n}:${a}" title="Funnet automatisk – trykk for å ta bort">${esc(ALLERGENS[a].name)}</button>`).join('')}${extra.map((a) => `<button type="button" class="al-chip man" data-unx="${n}:${a}" title="Lagt til – trykk for å ta bort">${esc(ALLERGENS[a].name)}</button>`).join('')}
          <select class="al-add" data-add="${n}" aria-label="Legg til allergen"><option value="">+</option>${Object.entries(ALLERGENS).filter(([k]) => !auto.includes(k) && !extra.includes(k)).map(([k, a]) => `<option value="${k}">${esc(a.name)}</option>`).join('')}</select></span>
      </div>`;
    }).join('')}</div>`;
    $$('.rk-ing').forEach((row) => {
      const i = r.ingredients[+row.dataset.i];
      $('.rk-a', row).oninput = (e) => { i.amount = e.target.value; touch(); };
      $('.rk-u', row).onchange = (e) => { i.unit = e.target.value; touch(); };
      const nm = $('.rk-n', row);
      nm.oninput = () => { i.name = nm.value; touch(); drawAl(); };
      nm.onblur = () => { setTimeout(() => { if (row.isConnected) drawIng(); }, 0); };
      nm.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); r.ingredients.splice(+row.dataset.i + 1, 0, { id: uid(), amount: '', unit: '', name: '' }); touch(); drawIng(); $$('.rk-a')[+row.dataset.i + 1].focus(); } };
    });
    $$('[data-rm]').forEach((bt) => bt.onclick = () => { r.ingredients.splice(+bt.dataset.rm, 1); touch(); drawIng(); drawAl(); });
    $$('[data-not]').forEach((bt) => bt.onclick = () => { const [n, a] = bt.dataset.not.split(':'); const i = r.ingredients[+n]; i.not = [...(i.not || []), a]; touch(); drawIng(); drawAl(); });
    $$('[data-unx]').forEach((bt) => bt.onclick = () => { const [n, a] = bt.dataset.unx.split(':'); const i = r.ingredients[+n]; i.extra = (i.extra || []).filter((x) => x !== a); touch(); drawIng(); drawAl(); });
    $$('[data-add]').forEach((sel) => sel.onchange = () => { if (!sel.value) return; const i = r.ingredients[+sel.dataset.add]; if ((i.not || []).includes(sel.value)) i.not = i.not.filter((x) => x !== sel.value); else i.extra = [...(i.extra || []), sel.value]; touch(); drawIng(); drawAl(); });
  };
  drawIng(); drawAl();
  $('#rk-addi').onclick = () => { r.ingredients.push({ id: uid(), amount: '', unit: '', name: '' }); touch(); drawIng(); const a = $$('.rk-a'); a[a.length - 1].focus(); };
  createEditor($('#rk-steps'), r.steps || '', 'Skriv fremgangsmåten steg for steg …', (html) => { r.steps = html; touch(); });
  $('#rk-title').oninput = (e) => { r.title = e.target.value; touch(); };
  $('#rk-por').oninput = (e) => { r.portions = Math.max(1, +e.target.value || 4); touch(); };
  $('#rk-time').oninput = (e) => { r.time = e.target.value; touch(); };
  $('#rk-tags').oninput = (e) => { r.tags = e.target.value; touch(); };
  $('#rk-url').oninput = (e) => { const v = e.target.value.trim(); r.url = /^https?:\/\//.test(v) ? v : ''; touch(); const go = $('#rk-urlgo'); go.hidden = !r.url; if (r.url) go.href = r.url; };
  $('#rk-note').oninput = (e) => { r.note = e.target.value; touch(); };
  $$('[data-star]').forEach((bt) => bt.onclick = () => { const n = +bt.dataset.star; r.rating = r.rating === n ? 0 : n; touch(); $$('[data-star]').forEach((x) => x.classList.toggle('on', +x.dataset.star <= r.rating)); $('#rk-ratet').textContent = r.rating ? `${r.rating} av 5` : 'Gi stjerner'; });
  // bilde
  const file = $('#rk-file');
  $('#rk-photo').onclick = (e) => { if (e.target !== file) file.click(); };
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    try {
      $('#rk-photo').classList.add('busy');
      const s = await shrink(f, { max: 1400, quality: 0.8 });
      const path = await api.uploadProjectImage(hc.house.id, 'oppskrifter', s.blob, s.type, s.ext);
      if (r.image) api.deleteProjectImage(r.image).catch(() => null);
      r.image = path; S.saveItem('recipe', r);
      const u = await imgUrls([path]); $('#rk-photo').innerHTML = `<img src="${u[path]}" alt=""><input type="file" id="rk-file" accept="image/*" hidden>`;
      renderRecipe(hc, id);
    } catch (e) { toast('Kunne ikke laste opp bildet: ' + (e.message || e)); $('#rk-photo').classList.remove('busy'); }
  };
  const del = $('#rk-del'); if (del) del.onclick = () => { if (!confirm(`Slette «${r.title || 'oppskriften'}»?`)) return; if (r.image) api.deleteProjectImage(r.image).catch(() => null); S.deleteItem('recipe', r.id); toast('Slettet'); hc.go(`#/avd/${hc.dept.id}/oppskrifter`); };
  $$('[data-exp]').forEach((a) => a.onclick = async (e) => {
    e.preventDefault(); a.closest('details').open = false;
    clearTimeout(saveT); S.saveItem('recipe', r);
    const k = a.dataset.exp;
    if (k === 'kopier') { await navigator.clipboard.writeText(recipeText(r)).then(() => toast('Kopiert'), () => toast('Kunne ikke kopiere')); return; }
    if (k === 'handle') return shoppingDialog(hc, [{ r, portions: r.portions || 4 }], r.title);
    const u = r.image ? (await imgUrls([r.image]))[r.image] : null;
    printHtml(k === 'steg' ? `${r.title || 'Oppskrift'} – fremgangsmåte` : r.title || 'Oppskrift', recipePrint(hc, r, u, k === 'steg'));
  });
}
function recipeText(r) {
  return [`${r.title || 'Oppskrift'}${r.portions ? ` (${r.portions} porsjoner)` : ''}`, '', 'Ingredienser:', ...(r.ingredients || []).filter((i) => i.name).map((i) => `- ${[i.amount, i.unit, i.name].filter(Boolean).join(' ')}`), '',
    'Fremgangsmåte:', htmlToPlain(r.steps || ''), '', `Allergener: ${recipeAllergens(r).map((a) => ALLERGENS[a].name).join(', ') || 'ingen funnet'}`].join('\n');
}
function recipePrint(hc, r, img, stepsOnly) {
  const al = recipeAllergens(r);
  return `<article class="rp-card">
    ${!stepsOnly && img ? `<img class="rp-img" src="${img}" alt="">` : ''}
    <h1>${esc(r.title || 'Oppskrift')}</h1>
    <p class="rp-meta">${esc([r.portions ? `${r.portions} porsjoner` : '', r.time].filter(Boolean).join(' · '))} ${r.rating ? `<span class="rp-stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>` : ''}</p>
    <div class="rp-cols">
      ${stepsOnly ? '' : `<section><h2>Ingredienser</h2><ul>${(r.ingredients || []).filter((i) => i.name).map((i) => `<li><b>${esc([i.amount, i.unit].filter(Boolean).join(' '))}</b> ${esc(i.name)}</li>`).join('')}</ul></section>`}
      <section><h2>Fremgangsmåte</h2><div class="rp-steps">${sanitize(r.steps || '')}</div>${r.note ? `<p class="rp-note">${esc(r.note)}</p>` : ''}</section>
    </div>
    <p class="rp-al"><b>Allergener:</b> ${al.length ? al.map((a) => esc(ALLERGENS[a].name)).join(', ') : 'Ingen funnet'} <small>(sjekk alltid emballasjen)</small></p>
  </article>`;
}
function printHtml(title, body) {
  const w = window.open('', '_blank'); if (!w) return toast('Tillat sprettoppvinduer for å skrive ut');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { size: A4; margin: 14mm; } body { font-family: 'Jost','Century Gothic',Arial,sans-serif; color: #1d1d1b; margin: 0; }
    h1 { font-size: 26pt; margin: 4mm 0 1mm; } h2 { font-size: 12pt; text-transform: uppercase; letter-spacing: 1.5px; color: #EE7134; margin: 0 0 2mm; }
    .rp-img { width: 100%; max-height: 90mm; object-fit: cover; border-radius: 4mm; } .rp-meta { color: #666; margin: 0 0 6mm; } .rp-stars { color: #EE7134; letter-spacing: 2px; }
    .rp-cols { display: grid; grid-template-columns: 1fr 1.6fr; gap: 8mm; } .rp-cols section:only-child { grid-column: 1 / -1; }
    ul { padding-left: 4mm; margin: 0; } li { margin: 1.2mm 0; } .rp-steps p { margin: 0 0 2.5mm; } .rp-note { background: #f6f5f2; padding: 3mm; border-radius: 2mm; }
    .rp-al { margin-top: 8mm; border-top: 1px solid #ddd; padding-top: 3mm; } .rp-al small { color: #888; }
    table { width: 100%; border-collapse: collapse; } td, th { border-bottom: 1px solid #ddd; padding: 2mm; text-align: left; vertical-align: top; } th { width: 22%; }
    .sl li { list-style: none; margin: 1.5mm 0; } .sl li::before { content: '☐ '; }
  </style></head><body>${body}</body></html>`);
  w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 500);
}

/** Handleliste: summerer like ingredienser (samme navn og enhet) og skalerer til ønsket antall porsjoner */
function shoppingList(entries) {
  const map = new Map(), loose = [];
  for (const { r, portions } of entries) {
    const f = (portions || r.portions || 4) / (r.portions || 4);
    for (const i of r.ingredients || []) {
      if (!(i.name || '').trim()) continue;
      const a = num(i.amount), key = `${i.name.trim().toLowerCase()}|${i.unit || ''}`;
      if (a == null) { loose.push([i.amount, i.unit, i.name].filter(Boolean).join(' ')); continue; }
      const cur = map.get(key) || { name: i.name.trim(), unit: i.unit || '', amount: 0 }; cur.amount += a * f; map.set(key, cur);
    }
  }
  const big = (x) => (x.unit === 'g' && x.amount >= 1000 ? { ...x, amount: x.amount / 1000, unit: 'kg' } : x.unit === 'ml' && x.amount >= 1000 ? { ...x, amount: x.amount / 1000, unit: 'l' } : x.unit === 'dl' && x.amount >= 10 ? { ...x, amount: x.amount / 10, unit: 'l' } : x);
  return [...[...map.values()].map(big).sort((a, b) => a.name.localeCompare(b.name, 'nb')).map((x) => [fmtNum(x.amount), x.unit, x.name].filter(Boolean).join(' ')), ...[...new Set(loose)]];
}
function shoppingDialog(hc, entries, title) {
  const bg = document.createElement('div'); bg.className = 'pu-modal-bg';
  const single = entries.length === 1;
  bg.innerHTML = `<div class="pu-modal dd-modal"><h2 style="margin-top:0">Handleliste${title ? ` – ${esc(title)}` : ''}</h2>
    ${single ? `<label class="cal-f">Antall porsjoner<input type="number" id="sl-por" min="1" max="1000" value="${entries[0].portions}"></label>` : ''}
    <ul class="sl-list" id="sl-list"></ul>
    <div class="cal-acts"><button class="btn" data-x>Lukk</button><span class="spacer"></span><button class="btn" id="sl-copy">Kopier</button><button class="btn" id="sl-print">Skriv ut</button><button class="btn primary or" id="sl-add" title="Lag en handleliste under Innkjøp med alt dette">Lag handleliste i Innkjøp</button></div></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  let lines = [];
  const draw = () => { if (single) entries[0].portions = +$('#sl-por', bg).value || entries[0].r.portions; lines = shoppingList(entries); $('#sl-list', bg).innerHTML = lines.map((l) => `<li>${esc(l)}</li>`).join('') || '<li class="muted">Ingen ingredienser.</li>'; };
  draw(); if (single) $('#sl-por', bg).oninput = draw;
  $('[data-x]', bg).onclick = close;
  $('#sl-copy', bg).onclick = () => navigator.clipboard.writeText(lines.join('\n')).then(() => toast('Handlelista er kopiert'), () => toast('Kunne ikke kopiere'));
  // HANDLELISTE: alt på husets handleliste (Innkjøp › Handleliste) for avdelingen, med retten som beskrivelse
  $('#sl-add', bg).onclick = () => {
    if (!lines.length) return;
    const by = hc.me.display_name || hc.me.email;
    import('./shopping.js').then((SH) => {
      const l = SH.listFromLines({ me: hc.me }, `Handleliste${title ? ' – ' + title : ''}`, lines, { folder: 'Kjøkken', owner: hc.dept ? 'd:' + hc.dept.id : '', byName: by });
      close(); toast('Lagt som handleliste under Innkjøp'); hc.go(`#/innkjop/l/${l.id}`);
    });
  };
  $('#sl-print', bg).onclick = () => printHtml('Handleliste', `<h1>Handleliste</h1><p class="rp-meta">${esc(title || '')}</p><ul class="sl">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`);
}

// ---------- ukesmeny ----------
const mondayOf = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const DAYN = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag'];
function isoWeek(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); return Math.ceil(((t - new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 864e5 + 1) / 7); }
const menuFor = (mon) => S.getItem('menu', 'm' + S.ymd(mon)) || { id: 'm' + S.ymd(mon), week: S.ymd(mon), days: {}, portions: 20 };
/** Navn på dagens rett per dato (til kalendermodulen) */
export function weekMenu(days) {
  const out = {};
  for (const day of days) {
    const m = S.getItem('menu', 'm' + S.ymd(mondayOf(S.parseDay(day))));
    const e = m && m.days && m.days[day]; if (!e) continue;
    const r = e.recipeId && S.getItem('recipe', e.recipeId);
    out[day] = (r && r.title) || e.text || '';
  }
  return out;
}
const dayList = (mon) => [0, 1, 2, 3, 4].map((i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); return S.ymd(x); });
export async function modMenu(hc, b, act) {
  const mon = mondayOf(new Date()), m = menuFor(mon), days = dayList(mon), t = S.ymd(new Date());
  b.innerHTML = `<div class="mn-mini">${days.map((d, i) => { const e = m.days[d] || {}; const r = e.recipeId && S.getItem('recipe', e.recipeId); return `<div class="mn-d${d === t ? ' today' : ''}"><b>${DAYN[i]}</b><span>${r ? `<a href="#/avd/${hc.dept.id}/oppskrift/${r.id}">${esc(r.title)}</a>` : esc(e.text || '–')}</span>${r ? `<span class="al-row">${chips(recipeAllergens(r), 'sm')}</span>` : ''}</div>`; }).join('')}</div>
    <a class="dd-more" href="#/avd/${hc.dept.id}/ukesmeny/${S.ymd(mon)}">Planlegg uke ${isoWeek(mon)} ›</a>`;
  act.innerHTML = `<a class="btn sm" href="#/avd/${hc.dept.id}/ukesmeny/${S.ymd(new Date(mon.getTime() + 7 * 864e5))}">Neste uke</a>`;
}
export async function renderMenu(hc, param) {
  const mon = mondayOf(param ? S.parseDay(param) : new Date());
  const m = menuFor(mon); const days = dayList(mon);
  const recipes = S.listItems('recipe').filter((r) => !r.dept || r.dept === hc.dept.id).sort((a, x) => (a.title || '').localeCompare(x.title || '', 'nb'));
  const save = () => S.saveItem('menu', m);
  const prev = S.ymd(new Date(mon.getTime() - 7 * 864e5)), next = S.ymd(new Date(mon.getTime() + 7 * 864e5));
  hc.root.innerHTML = `<div class="mt dpt mn">
    <a class="back" href="${hc.back}">‹ ${esc(hc.dept.name)}</a>
    <div class="dp-head"><div><div class="eyebrow">Kjøkken</div><h1 class="mt-h1">Ukesmeny</h1></div><span class="spacer"></span>
      <button class="btn" id="mn-copy" title="Kopier rettene fra forrige uke">Som forrige uke</button><button class="btn" id="mn-shop">Handleliste</button><button class="btn primary or" id="mn-print">Skriv ut menyen</button></div>
    <div class="cal-nav"><a class="btn" href="#/avd/${hc.dept.id}/ukesmeny/${prev}" aria-label="Forrige uke">‹</a><a class="btn" href="#/avd/${hc.dept.id}/ukesmeny/${S.ymd(mondayOf(new Date()))}">Denne uka</a><a class="btn" href="#/avd/${hc.dept.id}/ukesmeny/${next}" aria-label="Neste uke">›</a>
      <b class="cal-wk">Uke ${isoWeek(mon)} · ${mon.getDate()}. ${MND[mon.getMonth()].slice(0, 3)}</b><span class="spacer"></span>
      <label class="mn-por">Porsjoner per dag<input type="number" id="mn-por" min="1" max="500" value="${m.portions || 20}"></label></div>
    <div class="mn-grid">${days.map((d, i) => { const e = m.days[d] || {}; const r = e.recipeId && S.getItem('recipe', e.recipeId); return `<section class="mt-card mn-day" data-d="${d}">
      <h3>${DAYN[i]} <small class="muted">${S.parseDay(d).getDate()}.</small></h3>
      <select class="mn-sel"><option value="">Velg oppskrift …</option>${recipes.map((x) => `<option value="${x.id}" ${x.id === e.recipeId ? 'selected' : ''}>${esc(x.title || 'Uten navn')}</option>`).join('')}</select>
      <input class="mn-txt" value="${esc(e.text || '')}" placeholder="…eller skriv selv (f.eks. Restemat)" maxlength="80">
      ${r ? `<span class="al-row">${chips(recipeAllergens(r), 'sm')}</span><a class="dd-more" href="#/avd/${hc.dept.id}/oppskrift/${r.id}">Åpne oppskriften ›</a>` : ''}
    </section>`; }).join('')}</div>
    <label class="cal-f">Notat til uka<textarea id="mn-note" rows="2" maxlength="400" placeholder="F.eks. Bursdagskake torsdag.">${esc(m.note || '')}</textarea></label>
  </div>`;
  $$('.mn-day').forEach((sec) => {
    const d = sec.dataset.d; m.days[d] = m.days[d] || {};
    $('.mn-sel', sec).onchange = (e) => { m.days[d].recipeId = e.target.value || null; save(); renderMenu(hc, S.ymd(mon)); };
    $('.mn-txt', sec).oninput = (e) => { m.days[d].text = e.target.value; save(); };
  });
  $('#mn-por').oninput = (e) => { m.portions = Math.max(1, +e.target.value || 20); save(); };
  $('#mn-note').oninput = (e) => { m.note = e.target.value; save(); };
  $('#mn-copy').onclick = () => {
    const pm = S.getItem('menu', 'm' + prev); if (!pm) return toast('Ingen meny forrige uke');
    dayList(S.parseDay(prev)).forEach((pdDay, i) => { if (pm.days[pdDay]) m.days[days[i]] = { ...pm.days[pdDay] }; });
    save(); renderMenu(hc, S.ymd(mon)); toast('Kopiert fra forrige uke');
  };
  $('#mn-shop').onclick = () => {
    const entries = days.map((d) => m.days[d] && m.days[d].recipeId && S.getItem('recipe', m.days[d].recipeId)).filter(Boolean).map((r) => ({ r, portions: m.portions || 20 }));
    if (!entries.length) return toast('Velg oppskrifter for uka først');
    shoppingDialog(hc, entries, `uke ${isoWeek(mon)} (${m.portions || 20} porsjoner per dag)`);
  };
  $('#mn-print').onclick = () => {
    const rows = days.map((d, i) => { const e = m.days[d] || {}; const r = e.recipeId && S.getItem('recipe', e.recipeId); return `<tr><th>${DAYN[i]}</th><td><b>${esc((r && r.title) || e.text || '')}</b>${r ? `<br><small>Allergener: ${recipeAllergens(r).map((a) => esc(ALLERGENS[a].name)).join(', ') || 'ingen'}</small>` : ''}</td></tr>`; }).join('');
    printHtml(`Ukesmeny uke ${isoWeek(mon)}`, `<h1>Ukesmeny – uke ${isoWeek(mon)}</h1><p class="rp-meta">${esc(hc.house.name)}</p><table>${rows}</table>${m.note ? `<p class="rp-note">${esc(m.note)}</p>` : ''}`);
  };
}
