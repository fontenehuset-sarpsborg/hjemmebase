-- =====================================================================
-- Kontor – handleliste under Innkjøp (js/shopping.js)
--
-- Ny type i møtelageret (meet_items):
--   handel = én ting på handlelista: hva, antall, beskrivelse, lenke og (avansert) avdeling, butikk,
--            trengs innen, ca. pris, hvem handler og viktig. Alle i huset kan lese og skrive (som oppgaver).
-- Ønskelista er fortsatt purchase_items (005); varer flyttes mellom listene i appen.
--
-- Fjernes med:  delete from public.meet_items where kind = 'handel';  og kjør 025 på nytt for kind-lista.
-- Kjøres én gang i Supabase › SQL Editor › Run. Krever 025.
-- =====================================================================

alter table public.meet_items drop constraint if exists meet_items_kind_check;
alter table public.meet_items add constraint meet_items_kind_check
  check (kind in ('meeting', 'task', 'inbox', 'trash', 'note', 'contact', 'project', 'recipe', 'menu', 'grant', 'org', 'contact_p', 'convo', 'avtale', 'beskjed', 'ide', 'arr', 'arr_p', 'handel'));
