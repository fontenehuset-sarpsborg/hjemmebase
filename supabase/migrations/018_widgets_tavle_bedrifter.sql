-- =====================================================================
-- Kontor – grunnmur før designet: personlige oppsett, «Sett på tavla» og bedrifter
--
-- 1. user_prefs: personlige innstillinger som følger brukeren mellom PC og mobil
--    (dashbordoppsett, filtre). Bare brukeren selv ser og endrer sine.
-- 2. board_pins: «Sett på tavla» – en oppgave, et møte eller en kalenderhendelse på tavla en gitt dag,
--    med valgfritt klokkeslett og prioritet. Eget tillegg: kan fjernes med drop table.
-- 3. Bedrifter som egne kort i møtelageret (kind = 'org'), med kontaktpersoner under seg.
--
-- Kjøres én gang i Supabase › SQL Editor › Run. Krever 017.
-- =====================================================================

-- ---------- 1. Personlige innstillinger ----------
create table if not exists public.user_prefs (
  user_id    uuid not null default auth.uid(),
  house_id   uuid not null references public.houses (id) on delete cascade,
  key        text not null check (length(key) between 1 and 60),
  data       jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (user_id, house_id, key)
);
alter table public.user_prefs enable row level security;
grant select, insert, update, delete on public.user_prefs to authenticated;
drop policy if exists "egne innstillinger" on public.user_prefs;
create policy "egne innstillinger" on public.user_prefs for all
  using (user_id = auth.uid() and public.is_member(house_id))
  with check (user_id = auth.uid() and public.is_member(house_id));

-- ---------- 2. Sett på tavla ----------
create table if not exists public.board_pins (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.houses (id) on delete cascade,
  ref_kind   text not null check (ref_kind in ('task', 'meeting', 'event', 'grant', 'free')),
  ref_id     text not null default '' check (length(ref_id) <= 80),
  title      text not null check (length(trim(title)) > 0 and length(title) <= 200),
  dept_id    uuid references public.departments (id) on delete set null,
  day        date not null,
  at_time    text check (at_time is null or at_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  prio       boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists board_pins_day on public.board_pins (house_id, day);
alter table public.board_pins enable row level security;
grant select, insert, update, delete on public.board_pins to authenticated;
drop policy if exists "les tavla" on public.board_pins;
drop policy if exists "skriv tavla" on public.board_pins;
drop policy if exists "endre tavla" on public.board_pins;
drop policy if exists "ta av tavla" on public.board_pins;
-- Alle med full tilgang kan sette på tavla; midlertidige medlemmer kan se den
create policy "les tavla"   on public.board_pins for select using (public.is_member(house_id));
create policy "skriv tavla" on public.board_pins for insert with check (public.is_staff(house_id));
create policy "endre tavla" on public.board_pins for update using (public.is_staff(house_id)) with check (public.is_staff(house_id));
create policy "ta av tavla" on public.board_pins for delete using (public.is_staff(house_id));

-- Tavla oppdateres live i resepsjonen
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'board_pins') then
    execute 'alter publication supabase_realtime add table public.board_pins';
  end if;
end $$;

-- ---------- 3. Bedrifter ----------
alter table public.meet_items drop constraint if exists meet_items_kind_check;
alter table public.meet_items add constraint meet_items_kind_check
  check (kind in ('meeting', 'task', 'inbox', 'trash', 'note', 'contact', 'project', 'recipe', 'menu', 'grant', 'org'));
