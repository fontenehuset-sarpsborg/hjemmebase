-- =====================================================================
-- Kontor – Kalender: veien fra omvisning til medlem (anonym statistikk) og vert per besøk
--
-- * cal_journeys: én rad per person som er ferdig fulgt opp («Ble medlem» eller «Slett»).
--   Inneholder BARE datoer og utfall – ingen navn, ingen telefon. Besøkskortet slettes samtidig.
-- * cal_events.host: hvem som er vert for besøket (navn på en ansatt/bruker i Kontor)
-- Fjernes sammen med resten av kalenderen av 011_kalender_fjern.sql.
-- Kjøres i Supabase › SQL Editor › Run.
-- =====================================================================
create table if not exists public.cal_journeys (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.houses (id) on delete cascade,
  tour_on    date,
  trial1_on  date,
  trial2_on  date,
  ended_on   date not null default current_date,
  outcome    text not null check (outcome in ('medlem', 'avsluttet')),
  created_at timestamptz not null default now()
);
alter table public.cal_journeys enable row level security;
grant select, insert on public.cal_journeys to authenticated;
drop policy if exists "medlemmer ser reiser" on public.cal_journeys;
drop policy if exists "medlemmer legger inn reiser" on public.cal_journeys;
create policy "medlemmer ser reiser"        on public.cal_journeys for select using (public.is_member(house_id));
create policy "medlemmer legger inn reiser" on public.cal_journeys for insert with check (public.is_member(house_id));

alter table public.cal_events add column if not exists host text not null default '';
