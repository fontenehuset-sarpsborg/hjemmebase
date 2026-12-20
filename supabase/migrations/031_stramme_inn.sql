-- 031: Stramme inn tilgang etter personverntesten 20.12 (tools/rls/).
-- Gjelder midlertidige medlemmer (rollen «medlem») og det offentlige QR-skjemaet for feil og mangler.
-- Ansatte og fellesbrukeren (kontor@, en arbeidsbruker) får samme tilgang som før.

-- 1. Midlertidige medlemmer kan ikke slette filer i den private bøtta (som tabellene: «kan ikke slette noe»)
drop policy if exists "krever slettetilgang (filer)" on storage.objects;
create policy "krever slettetilgang (filer)" on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'prosjekt' or public.has_perm(((storage.foldername(name))[1])::uuid, 'slette'));

-- 2. Bilde fra det offentlige QR-skjemaet: anon kan ikke lese houses, så sjekken går gjennom en egen funksjon
create or replace function public.house_exists(h text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from houses where id::text = h);
$$;
revoke all on function public.house_exists(text) from public;
grant execute on function public.house_exists(text) to anon, authenticated;
drop policy if exists "feilbilder lastes opp" on storage.objects;
create policy "feilbilder lastes opp" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'prosjekt' and (storage.foldername(name))[2] = 'feil'
              and public.house_exists((storage.foldername(name))[1]));

-- 3. Besøkskort (navn og telefon fra omvisninger og besøksdager): bare ansatte
drop policy if exists "medlemmer ser besøkende" on public.cal_visitors;
drop policy if exists "medlemmer endrer besøkende" on public.cal_visitors;
create policy "ansatte ser besøkende"    on public.cal_visitors for select using (public.is_staff(house_id));
create policy "ansatte endrer besøkende" on public.cal_visitors for all using (public.is_staff(house_id)) with check (public.is_staff(house_id));

-- 4. Husets innstillinger (personvern-adresse, meldingsmaler, signatur, Vipps, fellesbrukere …): alle leser, bare ansatte endrer
drop policy if exists "medlemmer lagrer innstillinger" on public.meet_settings;
drop policy if exists "medlemmer endrer innstillinger" on public.meet_settings;
create policy "ansatte lagrer innstillinger" on public.meet_settings for insert with check (public.is_staff(house_id));
create policy "ansatte endrer innstillinger" on public.meet_settings for update using (public.is_staff(house_id)) with check (public.is_staff(house_id));
-- Andre regler på storage.objects bruker is_member(); anon fikk ikke kjøre den (001 tok all kjøring fra anon),
-- så hele opplastingen feilet. Den svarer bare «nei» uten innlogging, så det er trygt å la anon kalle den.
grant execute on function public.is_member(uuid) to anon;
