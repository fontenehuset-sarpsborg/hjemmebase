-- =====================================================================
-- Hjemmebase – logoer og husprofil
-- Kjøres én gang i Supabase: SQL Editor → New query → lim inn → Run.
-- =====================================================================

alter table public.houses add column if not exists logos jsonb not null default '{}';
alter table public.houses add column if not exists report_presented_by text;

-- Lagringsplass for logoer (offentlig lesbar – logoer vises i rapporter og på skjerm)
insert into storage.buckets (id, name, public) values ('logos', 'logos', true)
on conflict (id) do nothing;

-- Filene ligger i en mappe per hus: <hus-id>/<filnavn>. Bare admin for huset kan laste opp/endre/slette.
create policy "logoer kan leses" on storage.objects for select using (bucket_id = 'logos');
create policy "husadmin laster opp logo" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and public.is_house_admin(((storage.foldername(name))[1])::uuid));
create policy "husadmin endrer logo" on storage.objects for update to authenticated
  using (bucket_id = 'logos' and public.is_house_admin(((storage.foldername(name))[1])::uuid));
create policy "husadmin sletter logo" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.is_house_admin(((storage.foldername(name))[1])::uuid));

-- Husadmin kan endre logoer og «Presentert av», men ikke navn/domener (det gjør superadmin)
create or replace function public.set_house_profile(h uuid, p_logos jsonb, p_presented_by text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_house_admin(h) then raise exception 'Bare admin for huset kan endre profilen'; end if;
  update houses set
    logos = case when p_logos is null then logos else p_logos end,
    report_presented_by = nullif(trim(coalesce(p_presented_by, '')), '')
  where id = h;
end $$;
revoke execute on function public.set_house_profile(uuid, jsonb, text) from anon, public;
grant execute on function public.set_house_profile(uuid, jsonb, text) to authenticated;
