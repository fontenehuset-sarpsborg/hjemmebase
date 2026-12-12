-- =====================================================================
-- Kontor – skjermede kontakter
--
-- En kontakt kan merkes «Skjermet» (f.eks. politikere og helsearbeidere). Da lagres telefon,
-- e-post og notater i en egen rad (meet_items kind = 'contact_p') som bare ansatte kan lese og
-- skrive. Midlertidige medlemmer ser bare navn og bedrift.
--
-- Kjøres én gang i Supabase › SQL Editor › Run. Krever 016 (is_staff).
-- =====================================================================

alter table public.meet_items drop constraint if exists meet_items_kind_check;
alter table public.meet_items add constraint meet_items_kind_check
  check (kind in ('meeting', 'task', 'inbox', 'trash', 'note', 'contact', 'project', 'recipe', 'menu', 'grant', 'org', 'contact_p'));

drop policy if exists "skjermet: les bare ansatte" on public.meet_items;
drop policy if exists "skjermet: skriv bare ansatte" on public.meet_items;
drop policy if exists "skjermet: endre bare ansatte" on public.meet_items;
drop policy if exists "skjermet: slett bare ansatte" on public.meet_items;
create policy "skjermet: les bare ansatte" on public.meet_items as restrictive for select
  using (kind <> 'contact_p' or public.is_staff(house_id));
create policy "skjermet: skriv bare ansatte" on public.meet_items as restrictive for insert
  with check (kind <> 'contact_p' or public.is_staff(house_id));
create policy "skjermet: endre bare ansatte" on public.meet_items as restrictive for update
  using (kind <> 'contact_p' or public.is_staff(house_id)) with check (kind <> 'contact_p' or public.is_staff(house_id));
create policy "skjermet: slett bare ansatte" on public.meet_items as restrictive for delete
  using (kind <> 'contact_p' or public.is_staff(house_id));
