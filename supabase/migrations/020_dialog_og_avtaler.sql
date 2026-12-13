-- =====================================================================
-- Kontor – dialog og avtaler med bedrifter og kontaktpersoner
--
-- Nye typer i møtelageret (meet_items):
--   convo  = en lagret samtale: en e-posttråd fra Outlook-tillegget, eller en kort logg
--            («ringte», «møte») – knyttet til en kontaktperson og/eller en bedrift
--   avtale = en skriftlig avtale med en bedrift (samarbeid, praksisplass, sponsorat …)
-- Begge kan bare leses og skrives av ansatte (ikke midlertidige medlemmer), som contact_p i 019.
-- Regelen for hvor ofte vi skal ha kontakt ligger på bedriften og kontakten (feltet «every»).
--
-- Kjøres én gang i Supabase › SQL Editor › Run. Krever 016 (is_staff) og 019.
-- =====================================================================

alter table public.meet_items drop constraint if exists meet_items_kind_check;
alter table public.meet_items add constraint meet_items_kind_check
  check (kind in ('meeting', 'task', 'inbox', 'trash', 'note', 'contact', 'project', 'recipe', 'menu', 'grant', 'org', 'contact_p', 'convo', 'avtale'));

drop policy if exists "dialog: les bare ansatte" on public.meet_items;
drop policy if exists "dialog: skriv bare ansatte" on public.meet_items;
drop policy if exists "dialog: endre bare ansatte" on public.meet_items;
drop policy if exists "dialog: slett bare ansatte" on public.meet_items;
create policy "dialog: les bare ansatte" on public.meet_items as restrictive for select
  using (kind not in ('convo', 'avtale') or public.is_staff(house_id));
create policy "dialog: skriv bare ansatte" on public.meet_items as restrictive for insert
  with check (kind not in ('convo', 'avtale') or public.is_staff(house_id));
create policy "dialog: endre bare ansatte" on public.meet_items as restrictive for update
  using (kind not in ('convo', 'avtale') or public.is_staff(house_id)) with check (kind not in ('convo', 'avtale') or public.is_staff(house_id));
create policy "dialog: slett bare ansatte" on public.meet_items as restrictive for delete
  using (kind not in ('convo', 'avtale') or public.is_staff(house_id));
