-- =====================================================================
-- Kontor – beskjeder til avdelinger og idébank
--
-- Nye typer i møtelageret (meet_items), med de vanlige reglene (alle i huset kan lese og skrive,
-- midlertidige medlemmer kan ikke slette – se 016):
--   beskjed = en beskjed til én eller flere avdelinger, med signatur («– Kari»)
--   ide     = en idé i idébanken (f.eks. for sosiale medier), med lenker og status
--
-- Kjøres én gang i Supabase › SQL Editor › Run. Krever 020.
-- =====================================================================

alter table public.meet_items drop constraint if exists meet_items_kind_check;
alter table public.meet_items add constraint meet_items_kind_check
  check (kind in ('meeting', 'task', 'inbox', 'trash', 'note', 'contact', 'project', 'recipe', 'menu', 'grant', 'org', 'contact_p', 'convo', 'avtale', 'beskjed', 'ide'));
