// All kontakt med databasen går gjennom denne filen.
import { createClient } from 'supabase';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const configured = !SUPABASE_URL.startsWith('FYLL_INN');
// «Husk meg»: innloggingen lagres i nettleseren i 30 dager. Uten avkrysning varer den til nettleseren lukkes.
const REMEMBER_DAYS = 30;
const ls = (() => { try { return window.localStorage; } catch { return null; } })();
const ss = (() => { try { return window.sessionStorage; } catch { return null; } })();
const remember = () => !ls || ls.getItem('hb_remember') !== '0';
const authStorage = {
  getItem: (k) => (ls && ls.getItem(k)) ?? (ss && ss.getItem(k)) ?? null,
  setItem: (k, v) => { const t = remember() ? ls : ss; const o = remember() ? ss : ls; if (o) o.removeItem(k); if (t) t.setItem(k, v); },
  removeItem: (k) => { if (ls) ls.removeItem(k); if (ss) ss.removeItem(k); },
};
export function setRemember(on) {
  if (!ls) return;
  ls.setItem('hb_remember', on ? '1' : '0');
  if (on) ls.setItem('hb_remember_until', String(Date.now() + REMEMBER_DAYS * 86400000));
}
export const rememberChoice = () => remember();
const expired = () => ls && remember() && Number(ls.getItem('hb_remember_until') || 0) > 0 && Date.now() > Number(ls.getItem('hb_remember_until'));

const sb = configured ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storage: authStorage } }) : null;
/** Rå databaseklient, brukes av tillegg som har egne tabeller (Kalender). */
export const client = () => sb;

const ok = ({ data, error }) => { if (error) throw new Error(norsk(error.message)); return data; };
function norsk(m) {
  if (/Token has expired or is invalid|otp_expired|invalid/i.test(m)) return 'Feil eller utløpt kode.';
  if (/rate limit|security purposes/i.test(m)) return 'Vent litt før du ber om en ny kode.';
  if (/row-level security/i.test(m)) return 'Du har ikke tilgang til å gjøre dette.';
  if (/invitations_email_check/i.test(m)) return 'Ugyldig e-postadresse. Skriv hele adressen, f.eks. navn@huset.no.';
  if (/duplicate key.*invitations/i.test(m)) return 'Denne e-posten er allerede invitert.';
  if (/duplicate key.*departments/i.test(m)) return 'Det finnes allerede en avdeling med det navnet.';
  return m;
}

// ---------- innlogging ----------
export async function session() {
  if (!configured) return null;
  if (expired()) { await sb.auth.signOut().catch(() => {}); ls.removeItem('hb_remember_until'); return null; }
  return ok(await sb.auth.getSession()).session;
}
export function onAuth(cb) { if (sb) sb.auth.onAuthStateChange((_e, s) => cb(s)); }
export async function sendCode(email) {
  ok(await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } }));
}
export async function verifyCode(email, token) {
  return ok(await sb.auth.verifyOtp({ email, token, type: 'email' }));
}
export async function signOut() { await sb.auth.signOut(); }
export async function claimAccess() { return ok(await sb.rpc('claim_access')); }
export async function setMyName(n) { ok(await sb.rpc('set_my_name', { n })); }

// ---------- hus ----------
export async function listHouses() { return ok(await sb.from('houses').select('*').order('name')); }
export async function createHouse(name, domains, adminEmail) {
  return ok(await sb.rpc('create_house', { p_name: name, p_domains: domains, p_admin_email: adminEmail }));
}
export async function updateHouse(id, patch) { ok(await sb.from('houses').update(patch).eq('id', id)); }

// ---------- folk ----------
export async function listMembers(houseId) {
  return ok(await sb.from('memberships').select('user_id, email, display_name, role, created_at').eq('house_id', houseId).order('email'));
}
export async function listInvites(houseId) {
  return ok(await sb.from('invitations').select('*').eq('house_id', houseId).is('accepted_at', null).order('created_at', { ascending: false }));
}
export async function invite(houseId, email, role, name, deptId, expiresAt) {
  const row = { house_id: houseId, email: email.trim().toLowerCase(), role, ...(expiresAt ? { expires_at: expiresAt } : {}) };
  const r = await sb.from('invitations').insert({ ...row, display_name: name || null, department_id: deptId || null });
  // før 008_invitasjon_navn.sql er kjørt finnes ikke navn/avdeling på invitasjonen
  if (r.error && /display_name|department_id|schema cache/i.test(r.error.message)) { ok(await sb.from('invitations').insert(row)); return false; }
  ok(r); return true;
}
export async function setMemberName(houseId, userId, name) { ok(await sb.from('memberships').update({ display_name: name.trim() || null }).eq('house_id', houseId).eq('user_id', userId)); }
export async function deleteInvite(id) { ok(await sb.from('invitations').delete().eq('id', id)); }
/** Sluttdato for midlertidig tilgang (null = ingen) */
export async function setExpiry(houseId, userId, iso) { ok(await sb.from('memberships').update({ expires_at: iso }).eq('house_id', houseId).eq('user_id', userId)); }
export async function setRole(houseId, userId, role) { ok(await sb.from('memberships').update({ role }).eq('house_id', houseId).eq('user_id', userId)); }
export async function removeMember(houseId, userId) { ok(await sb.from('memberships').delete().eq('house_id', houseId).eq('user_id', userId)); }

// ---------- avdelinger ----------
/** Avdelingsnavn skrevet med bare store bokstaver vises med vanlig skrift («KONTOR OG KOMMUNIKASJON» → «Kontor og kommunikasjon») */
export const prettyDept = (n) => { const s = String(n || '').trim(); if (!s || s !== s.toLocaleUpperCase('nb')) return s; const l = s.toLocaleLowerCase('nb'); return l.charAt(0).toLocaleUpperCase('nb') + l.slice(1); };
const prettyAll = (rows) => (rows || []).map((d) => ({ ...d, name: prettyDept(d.name) }));
export async function listDepartments(houseId) {
  return prettyAll(ok(await sb.from('departments').select('*').eq('house_id', houseId).eq('archived', false).order('sort').order('name')));
}
export async function addDepartment(houseId, name, subtitle, sort, fixed) {
  return ok(await sb.from('departments').insert({ house_id: houseId, name, subtitle, sort, fixed_blocks: fixed }).select().single());
}
export async function updateDepartment(id, patch) { ok(await sb.from('departments').update(patch).eq('id', id)); }
// ---- avdelinger som tåler endring (017) ----
/** Alle avdelinger, også arkiverte */
export async function listDepartmentsAll(houseId) {
  return prettyAll(ok(await sb.from('departments').select('*').eq('house_id', houseId).order('sort').order('name')));
}
const lastDay = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
/** Avdelingene som fantes en gitt måned, med navnet slik det var (rapporten husker navnet). sections: { [deptId]: rad } */
export function monthDepartments(all, ym, sections = {}) {
  const from = ym + '-01', to = lastDay(ym);
  return (all || []).filter((d) => {
    const has = !!sections[d.id];
    if (d.valid_from && d.valid_from > to && !has) return false;
    if (d.valid_to && d.valid_to < from && !has) return false;
    if (d.archived && !d.valid_to && !has) return false;
    return true;
  }).map((d) => ({ ...d, name: prettyDept((sections[d.id] && sections[d.id].dept_name) || d.name) }));
}
export async function addDepartmentFull(houseId, fields) { return ok(await sb.from('departments').insert({ house_id: houseId, ...fields }).select().single()); }
export async function deleteDepartment(id) { ok(await sb.from('departments').delete().eq('id', id)); }
export async function deptUsage(id) { return ok(await sb.rpc('dept_usage', { d: id })) || []; }
export async function deptSplit(src, o) {
  return ok(await sb.rpc('dept_split', { src, new_name: o.name, new_subtitle: o.subtitle || '', new_packs: o.packs || [], src_name: o.srcName || '', src_packs: o.srcPacks || null, items: o.items || {} }));
}
export async function deptMerge(src, dst) { return ok(await sb.rpc('dept_merge', { src, dst })); }
export async function setPermissions(houseId, userId, permissions) {
  ok(await sb.from('memberships').update({ permissions }).eq('house_id', houseId).eq('user_id', userId));
}

// ---------- månedsrapport ----------
export async function getMonth(houseId, ym) {
  const rows = ok(await sb.from('report_sections').select('*').eq('house_id', houseId).eq('month', ym));
  return Object.fromEntries(rows.map((r) => [r.department_id, r]));
}
/** deptName: bare ved import av gamle rapporter – navnet slik det sto i PDF-en (021) */
export async function saveSection(houseId, deptId, ym, blocks, done, byName, deptName) {
  const row = { house_id: houseId, department_id: deptId, month: ym, blocks, done, updated_by_name: byName || null };
  if (deptName) row.dept_name = deptName;
  return ok(await sb.from('report_sections')
    .upsert(row, { onConflict: 'department_id,month' })
    .select('updated_at').single());
}

// ---------- statistikk (tall) ----------
export async function getNumbers(houseId, ym) {
  const rows = ok(await sb.from('report_numbers').select('*').eq('house_id', houseId).eq('month', ym));
  return rows[0] || null;
}
export async function saveNumbers(houseId, ym, data) {
  return ok(await sb.from('report_numbers').upsert({ house_id: houseId, month: ym, data }, { onConflict: 'house_id,month' }).select('updated_at').single());
}

// ---------- logoer og husprofil ----------
export async function uploadLogo(houseId, slot, file) {
  const ext = (file.name.split('.').pop() || 'svg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${houseId}/${slot}-${Date.now()}.${ext}`;
  ok(await sb.storage.from('logos').upload(path, file, { upsert: true, contentType: file.type || (ext === 'svg' ? 'image/svg+xml' : 'image/png') }));
  return sb.storage.from('logos').getPublicUrl(path).data.publicUrl;
}
export async function setHouseProfile(houseId, logos, presentedBy) {
  ok(await sb.rpc('set_house_profile', { h: houseId, p_logos: logos, p_presented_by: presentedBy }));
}
export async function getNumbersRange(houseId, fromYm, toYm) {
  return ok(await sb.from('report_numbers').select('month, data, updated_at').eq('house_id', houseId).gte('month', fromYm).lte('month', toYm).order('month'));
}

// ---------- tilbakemeldinger (lyspæren) ----------
export async function addFeedback(row) { return ok(await sb.from('feedback').insert(row).select('id, created_at').single()); }
export async function listFeedback() { return ok(await sb.from('feedback').select('*').order('created_at', { ascending: false })); }
export async function updateFeedback(id, patch) { ok(await sb.from('feedback').update(patch).eq('id', id)); }
export async function deleteFeedback(id) { ok(await sb.from('feedback').delete().eq('id', id)); }

// ---------- møter, oppgaver, innsendte saker (tabellene meet_items og meet_settings) ----------
export async function msList(houseId) { return ok(await sb.from('meet_items').select('kind, id, data').eq('house_id', houseId)); }
export async function msUpsert(houseId, kind, id, data) { ok(await sb.from('meet_items').upsert({ house_id: houseId, kind, id, data }, { onConflict: 'house_id,kind,id' })); }
export async function msDelete(houseId, kind, id) { ok(await sb.from('meet_items').delete().eq('house_id', houseId).eq('kind', kind).eq('id', id)); }
export async function msSettings(houseId) { const r = ok(await sb.from('meet_settings').select('data').eq('house_id', houseId)); return r[0] ? r[0].data : null; }
export async function msSaveSettings(houseId, data) { ok(await sb.from('meet_settings').upsert({ house_id: houseId, data }, { onConflict: 'house_id' })); }
// Uten innlogging (QR-skjema)
export async function publicHouseInfo(houseId) { return ok(await sb.rpc('public_house_info', { h: houseId })); }
export async function submitCase(houseId, p) { return ok(await sb.rpc('submit_case', { h: houseId, p })); }

// ---------- innkjøp ----------
export async function piList(houseId) { return ok(await sb.from('purchase_items').select('*').eq('house_id', houseId)); }
export async function piSave(houseId, item) {
  const { id, created_at, updated_at, ...rest } = item;
  if (id) return ok(await sb.from('purchase_items').update(rest).eq('id', id).select())[0];
  return ok(await sb.from('purchase_items').insert({ ...rest, house_id: houseId }).select())[0];
}
export async function piSaveMany(houseId, rows) { return ok(await sb.from('purchase_items').insert(rows.map((r) => ({ ...r, house_id: houseId }))).select()); }
export async function piUpdateMany(ids, patch) { return ok(await sb.from('purchase_items').update(patch).in('id', ids).select()); }
export async function piDelete(id) { ok(await sb.from('purchase_items').delete().eq('id', id)); }
export async function pbGet(houseId) { const r = ok(await sb.from('purchase_budget').select('*').eq('house_id', houseId)); return r[0] || null; }
export async function pbSave(houseId, patch) { return ok(await sb.from('purchase_budget').upsert({ house_id: houseId, ...patch }, { onConflict: 'house_id' }).select())[0]; }
export async function pcList(houseId) { return ok(await sb.from('purchase_contacts').select('*').eq('house_id', houseId)); }
export async function pcUpdate(id, patch) { ok(await sb.from('purchase_contacts').update(patch).eq('id', id)); }
export async function uploadPurchaseImage(houseId, file) {
  const { shrink } = await import('./imgsmall.js');
  const sm = await shrink(file, { max: 1200 }).catch(() => ({ blob: file, type: file.type, ext: 'jpg' }));
  const path = `${houseId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${sm.ext.replace(/[^a-z0-9]/g, '') || 'jpg'}`;
  ok(await sb.storage.from('innkjop').upload(path, sm.blob, { contentType: sm.type || 'image/jpeg' }));
  return sb.storage.from('innkjop').getPublicUrl(path).data.publicUrl;
}
// ---------- prosjektbilder (lukket bøtte, lenker som varer en time) ----------
export async function uploadProjectImage(houseId, projectId, blob, type, ext) {
  const path = `${houseId}/${projectId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  ok(await sb.storage.from('prosjekt').upload(path, blob, { contentType: type }));
  return path;
}
export async function projectImageUrls(paths) {
  if (!paths.length) return {};
  const { data, error } = await sb.storage.from('prosjekt').createSignedUrls(paths, 3600);
  if (error) throw error;
  return Object.fromEntries((data || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
}
export async function deleteProjectImage(path) { ok(await sb.storage.from('prosjekt').remove([path])); }
// Uten innlogging
export async function submitWish(houseId, p) { return ok(await sb.rpc('submit_wish', { h: houseId, p })); }
export async function publicWishlist(houseId) { return ok(await sb.rpc('public_wishlist', { h: houseId })); }
export async function submitWishContact(houseId, p) { return ok(await sb.rpc('submit_wish_contact', { h: houseId, p })); }
/** Alle måneder med tekst fra avdelingene (til arkivet) */
export async function reportMonths(houseId) { return ok(await sb.from('report_sections').select('month, department_id, done, updated_at').eq('house_id', houseId)); }

// ---------- varsler på e-post ----------
/** Kaller serverfunksjonen «varsler». kind: 'report' | 'tasks' */
export async function notice(houseId, kind, opts = {}) {
  const { data, error } = await sb.functions.invoke('Varsler', { body: { kind, house_id: houseId, ...opts } });
  if (error) {
    let msg = error.message;
    try { const b = await error.context.json(); if (b && b.error) msg = b.error; } catch (_) { /* */ }
    if (/Failed to send a request|not found|404/i.test(msg)) msg = 'Varsler er ikke satt opp ennå (funksjonen «varsler» finnes ikke i Supabase).';
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}
export async function noticeLog(houseId) { return ok(await sb.from('notice_log').select('*').eq('house_id', houseId).order('sent_at', { ascending: false }).limit(10)); }
export async function setMemberDepts(houseId, userId, ids) { ok(await sb.from('memberships').update({ department_ids: ids }).eq('house_id', houseId).eq('user_id', userId)); }
export async function listMembersWithDepts(houseId) {
  let r = await sb.from('memberships').select('user_id, email, display_name, role, created_at, department_ids, expires_at, permissions').eq('house_id', houseId).order('email');
  if (r.error) r = await sb.from('memberships').select('user_id, email, display_name, role, created_at, department_ids, expires_at').eq('house_id', houseId).order('email');
  if (r.error) r = await sb.from('memberships').select('user_id, email, display_name, role, created_at, department_ids').eq('house_id', houseId).order('email');
  if (r.error) return { members: await listMembers(houseId), hasDepts: false };
  return { members: r.data, hasDepts: true };
}
/** Lagringsbruk for hele prosjektet (bare tall). Krever 010_lagringsoversikt.sql. */
export async function storageUsage() { return ok(await sb.rpc('storage_usage')); }

// ---------- sikkerhetskopi ----------
/** Alle tabeller som tilhører et hus. Tabeller som ikke finnes (f.eks. Kalender før oppsett) hoppes over. */
const BACKUP_TABLES = ['departments', 'memberships', 'invitations', 'report_sections', 'report_numbers', 'meet_items', 'meet_settings',
  'purchase_items', 'purchase_budget', 'purchase_contacts', 'notice_log', 'feedback', 'cal_sources', 'cal_events'];
/** Henter alt huset har i databasen (det admin har lov til å se) som ett objekt. Bilder er ikke med, bare stiene til dem. */
export async function exportHouse(houseId, onProgress) {
  const out = { kontor: 'sikkerhetskopi', version: 1, exported: new Date().toISOString(), house_id: houseId, tables: {}, skipped: {} };
  const h = await sb.from('houses').select('*').eq('id', houseId).maybeSingle();
  out.house = h.data || null;
  for (const t of BACKUP_TABLES) {
    if (onProgress) onProgress(t);
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const r = await sb.from(t).select('*').eq('house_id', houseId).range(from, from + 999);
      if (r.error) { out.skipped[t] = r.error.message; break; }
      rows.push(...r.data);
      if (r.data.length < 1000) break;
    }
    if (!out.skipped[t]) out.tables[t] = rows;
  }
  return out;
}
