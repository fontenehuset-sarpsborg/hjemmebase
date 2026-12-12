// Tilganger per bruker. Samme standarder som has_perm() i databasen (017).
// Databasen er det som faktisk stopper; appen bruker dette for å vise og skjule knapper.

export const PERMS = [
  { key: 'avdelinger', label: 'Endre avdelinger', desc: 'Opprette, gi nytt navn, dele opp, slå sammen og arkivere avdelinger.', def: (r) => r === 'admin' },
  { key: 'slette', label: 'Kan slette', desc: 'Slette møter, oppgaver, notater, innkjøp og annet permanent. Midlertidige medlemmer kan aldri slette.', def: (r) => r !== 'medlem', never: (r) => r === 'medlem' },
  { key: 'se_logg', label: 'Se loggen', desc: 'Se hvem som har åpnet og endret personkort og besøkskort.', def: (r) => r === 'admin' },
  { key: 'dashbord_last', label: 'Lås dashbordet', desc: 'Brukeren kan ikke endre eller skjule noe på dashbordene. Fint for fellespåloggingen i resepsjonen.', def: () => false },
];

/** Verdien for en medlemskapsrad (role + permissions) */
export function permOf(member, key) {
  const p = PERMS.find((x) => x.key === key);
  const role = String((member && member.role) || 'member');
  if (!p) return false;
  if (p.never && p.never(role)) return false;
  const v = member && member.permissions ? member.permissions[key] : undefined;
  return typeof v === 'boolean' ? v : p.def(role);
}

/** For den innloggede brukeren (me fra claim_access) */
export function can(me, key) {
  if (!me) return false;
  if (me.superadmin) return key !== 'dashbord_last';
  return permOf(me, key);
}
export const dashLocked = (me) => can(me, 'dashbord_last');
