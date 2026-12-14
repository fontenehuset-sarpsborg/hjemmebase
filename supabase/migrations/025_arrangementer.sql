-- =====================================================================
-- Kontor – arrangementer (TILLEGG: js/events.js, css/events.css)
--
-- Nye typer i møtelageret (meet_items):
--   arr   = et arrangement: tittel, mal, dato, tid, påmeldingsfrist, plasser, sted, kontaktperson,
--           informasjon og lenke. Alle i huset kan lese og skrive (som de andre typene).
--   arr_p = hvem som deltok (fornavn + forbokstav i etternavn), én rad per arrangement.
--           Bare ansatte kan lese og skrive (som contact_p i 019). Brukes ikke til statistikk per person.
--
-- Fjernes med:  delete from public.meet_items where kind in ('arr','arr_p');  og kjør 022 på nytt for kind-lista.
-- Kjøres én gang i Supabase › SQL Editor › Run. Krever 022.
-- =====================================================================

alter table public.meet_items drop constraint if exists meet_items_kind_check;
alter table public.meet_items add constraint meet_items_kind_check
  check (kind in ('meeting', 'task', 'inbox', 'trash', 'note', 'contact', 'project', 'recipe', 'menu', 'grant', 'org', 'contact_p', 'convo', 'avtale', 'beskjed', 'ide', 'arr', 'arr_p'));

drop policy if exists "deltakere: les bare ansatte" on public.meet_items;
drop policy if exists "deltakere: skriv bare ansatte" on public.meet_items;
drop policy if exists "deltakere: endre bare ansatte" on public.meet_items;
drop policy if exists "deltakere: slett bare ansatte" on public.meet_items;
create policy "deltakere: les bare ansatte" on public.meet_items as restrictive for select
  using (kind <> 'arr_p' or public.is_staff(house_id));
create policy "deltakere: skriv bare ansatte" on public.meet_items as restrictive for insert
  with check (kind <> 'arr_p' or public.is_staff(house_id));
create policy "deltakere: endre bare ansatte" on public.meet_items as restrictive for update
  using (kind <> 'arr_p' or public.is_staff(house_id)) with check (kind <> 'arr_p' or public.is_staff(house_id));
create policy "deltakere: slett bare ansatte" on public.meet_items as restrictive for delete
  using (kind <> 'arr_p' or public.is_staff(house_id));
