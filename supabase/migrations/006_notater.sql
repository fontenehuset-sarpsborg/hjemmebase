-- Notater: lagres sammen med møter og oppgaver (tabellen meet_items), som egen type «note».
-- Mappene ligger i meet_settings. Kjør i Supabase › SQL Editor.
alter table public.meet_items drop constraint if exists meet_items_kind_check;
alter table public.meet_items add constraint meet_items_kind_check check (kind in ('meeting', 'task', 'inbox', 'trash', 'note'));
