// All kontakt med databasen går gjennom denne filen.
import { createClient } from 'supabase';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const configured = !SUPABASE_URL.startsWith('FYLL_INN');
const sb = configured ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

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
export async function session() { return configured ? ok(await sb.auth.getSession()).session : null; }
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
export async function invite(houseId, email, role) { ok(await sb.from('invitations').insert({ house_id: houseId, email: email.trim().toLowerCase(), role })); }
export async function deleteInvite(id) { ok(await sb.from('invitations').delete().eq('id', id)); }
export async function setRole(houseId, userId, role) { ok(await sb.from('memberships').update({ role }).eq('house_id', houseId).eq('user_id', userId)); }
export async function removeMember(houseId, userId) { ok(await sb.from('memberships').delete().eq('house_id', houseId).eq('user_id', userId)); }

// ---------- avdelinger ----------
export async function listDepartments(houseId) {
  return ok(await sb.from('departments').select('*').eq('house_id', houseId).eq('archived', false).order('sort').order('name'));
}
export async function addDepartment(houseId, name, subtitle, sort, fixed) {
  return ok(await sb.from('departments').insert({ house_id: houseId, name, subtitle, sort, fixed_blocks: fixed }).select().single());
}
export async function updateDepartment(id, patch) { ok(await sb.from('departments').update(patch).eq('id', id)); }

// ---------- månedsrapport ----------
export async function getMonth(houseId, ym) {
  const rows = ok(await sb.from('report_sections').select('*').eq('house_id', houseId).eq('month', ym));
  return Object.fromEntries(rows.map((r) => [r.department_id, r]));
}
export async function saveSection(houseId, deptId, ym, blocks, done, byName) {
  return ok(await sb.from('report_sections')
    .upsert({ house_id: houseId, department_id: deptId, month: ym, blocks, done, updated_by_name: byName || null }, { onConflict: 'department_id,month' })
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
