-- 024 SoMe-tilkoblinger (TILLEGG til 023, fjernes med 023_some_fjern.sql)
-- Tilgangsnøkler for TikTok og LinkedIn etter at admin har trykket «Koble til» og logget inn hos plattformen.
-- Bare serverfunksjonen «Some» (service_role) kan lese og skrive tabellen – ingen i appen ser nøklene.
-- Kjøres én gang i Supabase › SQL Editor › Run. Krever 023.
create table if not exists public.some_tokens (
  house_id   uuid not null references public.houses(id) on delete cascade,
  platform   text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (house_id, platform)
);
alter table public.some_tokens enable row level security;
revoke all on public.some_tokens from anon, authenticated;
-- ingen policyer: bare service_role slipper til
