-- Kontakter og prosjekter: lagres i meet_items som egne typer («contact» og «project»).
-- Bilder i prosjekter lagres i en LUKKET bøtte («prosjekt») – bare medlemmer av huset kan se dem,
-- via lenker som varer en time. Kjør i Supabase › SQL Editor.
alter table public.meet_items drop constraint if exists meet_items_kind_check;
alter table public.meet_items add constraint meet_items_kind_check
  check (kind in ('meeting', 'task', 'inbox', 'trash', 'note', 'contact', 'project'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prosjekt', 'prosjekt', false, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "prosjektbilder leses" on storage.objects;
create policy "prosjektbilder leses" on storage.objects for select
  using (bucket_id = 'prosjekt' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "prosjektbilder lastes opp" on storage.objects;
create policy "prosjektbilder lastes opp" on storage.objects for insert
  with check (bucket_id = 'prosjekt' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "prosjektbilder slettes" on storage.objects;
create policy "prosjektbilder slettes" on storage.objects for delete
  using (bucket_id = 'prosjekt' and public.is_member(((storage.foldername(name))[1])::uuid));
