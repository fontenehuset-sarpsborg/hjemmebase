// Lagring og kostnad: hvor mye av Supabase vi bruker, hva det koster, og lenke til oppgradering.
// Tallene kommer fra databasen selv (storage_usage). Trafikk (egress) og antall brukere (MAU)
// finnes bare i Supabase sitt kontrollpanel, så de lenkes dit.
import * as api from './api.js';
import * as S from './meetstore.js';
import { $, $$, esc, toast } from './ui.js';

const MB = 1024 * 1024, GB = 1024 * MB;
// Fra supabase.com/pricing, hentet 10. desember 2026
const PLANS = {
  free: { name: 'Free', price: 0, db: 500 * MB, files: 1 * GB, egress: '5 GB', mau: '50 000', notes: ['Settes på pause etter 1 uke uten bruk', 'Maks 2 aktive prosjekter'] },
  pro: { name: 'Pro', price: 25, db: 8 * GB, files: 100 * GB, egress: '250 GB', mau: '100 000', dbOver: 0.125, filesOver: 0.0213, notes: ['Settes aldri på pause', 'Inkluderer 10 $ i compute-kreditt (én Micro-instans)', 'Ekstra: 0,125 $/GB database, 0,0213 $/GB filer, 0,09 $/GB trafikk'] },
};
const PRICED = '10. desember 2026';
const REF = 'kwivrfxmjyeuuaewsmpw';
const LINKS = {
  usage: 'https://supabase.com/dashboard/org/_/usage',
  billing: 'https://supabase.com/dashboard/org/_/billing',
  project: `https://supabase.com/dashboard/project/${REF}`,
  pricing: 'https://supabase.com/pricing',
};
const BUCKET = { innkjop: 'Innkjøpsbilder', prosjekt: 'Prosjektbilder', logos: 'Logoer' };
const TABLE = { meet_items: 'Møter, oppgaver, notater, kontakter, prosjekter', meet_settings: 'Innstillinger for møter', report_sections: 'Månedsrapporter (tekst)', report_numbers: 'Månedsrapporter (tall)', purchase_items: 'Innkjøpsliste', purchase_contacts: 'Henvendelser om ønsker', purchase_budget: 'Innkjøpsbudsjett', feedback: 'Tilbakemeldinger', notice_log: 'Utsendte varsler', memberships: 'Brukere', invitations: 'Invitasjoner', departments: 'Avdelinger', houses: 'Hus' };

const trim = (x) => x.replace(/\.?0+$/, '').replace('.', ',');
export const size = (b) => (b >= GB ? trim((b / GB).toFixed(2)) + ' GB' : b >= MB ? trim((b / MB).toFixed(1)) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' kB');
const pct = (a, b) => Math.min(100, (a / b) * 100);
const usd = (n) => (n === 0 ? '0 $' : n.toFixed(n % 1 ? 2 : 0).replace('.', ',') + ' $');

let ctx = null;

export async function show(c) {
  ctx = c;
  ctx.root.innerHTML = '<div class="loading">Måler …</div>';
  await S.load(ctx.house.id).catch(() => null);
  let u;
  try { u = await api.storageUsage(); } catch (e) {
    ctx.root.innerHTML = `<div class="mt us"><div class="eyebrow">Huset</div><h1 class="mt-h1">Lagring og kostnad</h1>
      <div class="card"><p>${/function|does not exist|schema cache/i.test(e.message || '') ? 'Oversikten er ikke satt opp ennå. Kjør <b>010_lagringsoversikt.sql</b> i Supabase › SQL Editor.' : esc(e.message || 'Kunne ikke hente tallene')}</p></div></div>`;
    return;
  }
  render(u);
}

function logUsage(u, files) {
  const st = S.settings();
  const d = new Date().toISOString().slice(0, 10);
  const log = (st.usageLog || []).filter((x) => x.d !== d);
  log.push({ d, db: u.db_bytes, files });
  st.usageLog = log.slice(-120);
  if (S.storageMode() === 'db') S.saveSettings();
  return st.usageLog;
}
function growth(log, key) {
  if (log.length < 2) return null;
  const last = log[log.length - 1];
  const cut = new Date(); cut.setDate(cut.getDate() - 30);
  const base = log.find((x) => new Date(x.d) >= cut) || log[0];
  const days = Math.max(1, (new Date(last.d) - new Date(base.d)) / 864e5);
  if (base === last) return null;
  return { per30: ((last[key] - base[key]) / days) * 30, days: Math.round(days) };
}
function meter(label, used, limit, g, hint) {
  const p = pct(used, limit);
  const left = limit - used;
  const months = g && g.per30 > 0 ? left / g.per30 : null;
  return `<div class="us-meter ${p >= 90 ? 'red' : p >= 70 ? 'yellow' : ''}">
    <div class="us-m-h"><b>${label}</b><span><b>${size(used)}</b> av ${size(limit)}</span></div>
    <div class="us-bar"><i style="width:${Math.max(p, 0.6)}%"></i></div>
    <div class="us-m-f"><span>${p < 0.1 ? 'under 0,1' : p.toFixed(p < 10 ? 1 : 0).replace('.', ',')} % brukt</span>
      <span>${g ? (g.per30 > 0 ? `+${size(g.per30)} per måned${months != null ? ` · fullt om ca. ${months > 120 ? 'over 10 år' : months > 24 ? Math.round(months / 12) + ' år' : Math.max(1, Math.round(months)) + ' mnd'}` : ''}` : 'Ingen vekst siste periode') : 'Vekst vises etter noen dagers målinger'}</span></div>
    ${hint ? `<div class="us-m-hint muted">${hint}</div>` : ''}</div>`;
}

function render(u) {
  const files = (u.buckets || []).reduce((a, b) => a + (+b.bytes || 0), 0);
  const log = logUsage(u, files);
  const st = S.settings();
  const planKey = st.plan === 'pro' ? 'pro' : 'free';
  const plan = PLANS[planKey];
  const proCost = PLANS.pro.price + Math.max(0, u.db_bytes - PLANS.pro.db) / GB * PLANS.pro.dbOver + Math.max(0, files - PLANS.pro.files) / GB * PLANS.pro.filesOver;
  const near = Math.max(pct(u.db_bytes, plan.db), pct(files, plan.files));
  ctx.root.innerHTML = `<div class="mt us">
    <div class="row" style="align-items:flex-end">
      <div><div class="eyebrow">Huset</div><h1 class="mt-h1">Lagring og kostnad</h1>
      <p class="sub" style="margin:0">Hele Kontor (alle hus samlet) · målt ${new Date(u.measured_at).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p></div>
      <span class="spacer"></span>
      <div class="seg us-plan" title="Hvilken plan dere har i Supabase">${Object.entries(PLANS).map(([k, p]) => `<button type="button" data-plan="${k}" class="${planKey === k ? 'on' : ''}">Vi har ${p.name}</button>`).join('')}</div>
      <button class="btn" id="us-re">Mål på nytt</button>
    </div>
    ${near >= 70 ? `<div class="ct-alert ${near >= 90 ? 'late' : ''}"><b>Dere nærmer dere grensen i ${plan.name}-planen.</b> ${planKey === 'free' ? `Pro koster ${usd(PLANS.pro.price)} i måneden.` : ''}</div>` : ''}
    <div class="us-meters">
      ${meter('Database', u.db_bytes, plan.db, growth(log, 'db'), 'Tekst og tall: rapporter, møter, oppgaver, notater, kontakter, prosjekter.')}
      ${meter('Fillagring', files, plan.files, growth(log, 'files'), 'Bilder og logoer.')}
    </div>
    <div class="us-two">
      <section class="mt-card"><h2>Fillagring per mappe</h2>
        ${(u.buckets || []).length ? `<table class="us-t">${u.buckets.map((b) => `<tr><td>${esc(BUCKET[b.bucket] || b.bucket)}</td><td class="n">${b.files} fil${b.files === 1 ? '' : 'er'}</td><td class="n"><b>${size(+b.bytes)}</b></td></tr>`).join('')}</table>` : '<p class="muted">Ingen filer ennå.</p>'}
        <p class="muted">Nye bilder gjøres små før opplasting (ca. 150–350 kB per bilde).</p></section>
      <section class="mt-card"><h2>Størst i databasen</h2>
        <table class="us-t">${(u.tables || []).slice(0, 8).map((t) => `<tr><td>${esc(TABLE[t.table] || t.table)}</td><td class="n">${(+t.rows).toLocaleString('nb-NO')} rader</td><td class="n"><b>${size(+t.bytes)}</b></td></tr>`).join('')}</table>
        <p class="muted">Databasen har også en fast grunnmur fra Supabase (noen MB) som ikke vises her.</p></section>
    </div>
    <section class="mt-card us-other"><h2>Det som ikke kan måles herfra</h2>
      <p>Trafikk (egress, ${esc(plan.egress)} med i ${plan.name}) og antall innloggede brukere per måned (MAU, ${esc(plan.mau)} med i ${plan.name}) vises bare i Supabase. Med noen få brukere og små bilder er dere langt unna begge.</p>
      <a class="btn" href="${LINKS.usage}" target="_blank" rel="noopener">Se forbruk i Supabase ↗</a></section>
    <section class="mt-card us-backup"><h2>Sikkerhetskopi</h2>
      <p>Last ned alt huset har i Kontor som én fil: rapporter, møter, oppgaver, notater, kontakter, prosjekter, innkjøp og kalender. Ta en kopi jevnlig, for eksempel første mandag i måneden, og legg den et trygt sted (ikke i en delt mappe). Filen inneholder kontaktopplysninger, så behandle den som et personregister.</p>
      <p class="muted">Bilder er ikke med i filen, bare hvor de ligger. Gratisplanen i Supabase tar ingen sikkerhetskopier dere selv kan hente tilbake.${st.lastBackup ? ` Sist lastet ned: <b>${esc(new Date(st.lastBackup.at).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' }))}</b> av ${esc(st.lastBackup.by || '')}.` : ' Ingen kopi er lastet ned herfra ennå.'}</p>
      <button class="btn primary or" id="us-backup">Last ned sikkerhetskopi</button> <span class="muted" id="us-backup-st"></span></section>
    <h2 class="us-h2">Planer og pris</h2>
    <div class="us-plans">${Object.entries(PLANS).map(([k, p]) => `<div class="us-pl ${planKey === k ? 'cur' : ''}">
      <div class="us-pl-h"><b>${p.name}</b>${planKey === k ? '<span class="pj-st st-klart">Dere har denne</span>' : ''}</div>
      <div class="us-price">${p.price ? `${usd(p.price)}<small> / måned</small>` : 'Gratis'}</div>
      <ul><li>Database: <b>${size(p.db)}</b></li><li>Filer: <b>${size(p.files)}</b></li><li>Trafikk: ${esc(p.egress)}</li><li>Brukere: ${esc(p.mau)} per måned</li>${p.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      ${k === 'pro' ? `<div class="us-est">Med dagens bruk: <b>ca. ${usd(Math.round(proCost * 100) / 100)} i måneden</b></div>` : ''}
      ${k === 'pro' && planKey !== 'pro' ? `<a class="btn primary or" href="${LINKS.billing}" target="_blank" rel="noopener">Oppgrader i Supabase ↗</a>` : ''}
      ${k === 'pro' && planKey === 'pro' ? `<a class="btn" href="${LINKS.billing}" target="_blank" rel="noopener">Faktura og plan ↗</a>` : ''}
    </div>`).join('')}</div>
    <p class="muted us-src">Priser i amerikanske dollar fra <a href="${LINKS.pricing}" target="_blank" rel="noopener">supabase.com/pricing</a>, sjekket ${PRICED}. Sjekk siden før dere oppgraderer. Oppgradering gjøres av den som eier Supabase-kontoen.</p>
  </div>`;
  $('#us-re').onclick = () => show(ctx);
  $('#us-backup').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; const stEl = $('#us-backup-st');
    try {
      await S.flushSaves();
      const data = await api.exportHouse(ctx.house.id, (t) => { stEl.textContent = `Henter ${TABLE[t] || t} …`; });
      const n = Object.values(data.tables).reduce((a, r) => a + r.length, 0);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
      a.download = `Kontor sikkerhetskopi ${ctx.house.name.replace(/[^\p{L}\p{N} _.-]/gu, '')} ${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      st.lastBackup = { at: new Date().toISOString(), by: ctx.me.display_name || ctx.me.email || '', rows: n };
      if (S.storageMode() === 'db') S.saveSettings();
      stEl.textContent = `Lastet ned: ${n.toLocaleString('nb-NO')} rader.`;
    } catch (err) { stEl.textContent = 'Feil: ' + (err.message || err); } finally { b.disabled = false; }
  };
  $$('[data-plan]').forEach((b) => b.onclick = () => { st.plan = b.dataset.plan; S.saveSettings(); toast(`Lagret: dere har ${PLANS[st.plan].name}`); render(u); });
}
