-- =====================================================================
-- Kontor – Kalender (tillegg som kan fjernes helt igjen)
--
-- Henter avtaler fra Outlook-kalenderne dere velger (Microsoft Graph, bare lesing),
-- slår sammen kopier og lar dere legge inn egne ting: beskjeder, omvisninger,
-- prøvedager og bursdager.
--
-- Alt ligger i egne tabeller (cal_sources, cal_events) og én egen funksjon («Kalender»).
-- Ingen andre tabeller i Kontor endres. For å fjerne alt: kjør 011_kalender_fjern.sql.
--
-- Kjøres én gang i Supabase: SQL Editor → New query → lim inn → Run.
-- =====================================================================

-- 1. Hvilke Outlook-kalendere som hentes (bare admin ser og endrer)
create table if not exists public.cal_sources (
  id          uuid primary key default gen_random_uuid(),
  house_id    uuid not null references public.houses (id) on delete cascade,
  mailbox     text not null check (mailbox = lower(mailbox) and mailbox like '%@%'),
  label       text not null default '',
  active      boolean not null default true,
  last_sync   timestamptz,
  last_count  int,
  last_error  text,
  created_at  timestamptz not null default now(),
  unique (house_id, mailbox)
);
alter table public.cal_sources enable row level security;
grant select, insert, update, delete on public.cal_sources to authenticated;
drop policy if exists "admin ser kalenderkilder" on public.cal_sources;
drop policy if exists "admin endrer kalenderkilder" on public.cal_sources;
create policy "admin ser kalenderkilder"    on public.cal_sources for select using (public.is_house_admin(house_id));
create policy "admin endrer kalenderkilder" on public.cal_sources for all    using (public.is_house_admin(house_id)) with check (public.is_house_admin(house_id));

-- 2. Hendelser: fra Outlook (origin 'outlook') eller lagt inn i Kontor (origin 'kontor')
create table if not exists public.cal_events (
  id              uuid primary key default gen_random_uuid(),
  house_id        uuid not null references public.houses (id) on delete cascade,
  origin          text not null default 'kontor' check (origin in ('outlook', 'kontor')),
  uid             text,                                 -- Outlook: iCalUId (lik i alle kalendere avtalen ligger i)
  refs            jsonb not null default '{}',          -- Outlook: { postkasse: hendelses-id }
  title           text not null default '',
  body            text not null default '',
  location        text not null default '',
  starts_at       timestamptz not null,
  ends_at         timestamptz,
  all_day         boolean not null default false,
  repeat          text not null default '' check (repeat in ('', 'weekly', 'yearly')),
  organizer       text not null default '',
  organizer_email text not null default '',
  attendees       jsonb not null default '[]',          -- [{ name, email }]
  online_url      text not null default '',
  private         boolean not null default false,       -- «Privat» i Outlook: vises bare som «Opptatt»
  cancelled       boolean not null default false,
  removed         boolean not null default false,       -- slettet i Outlook
  auto_kind       text not null default 'mote',         -- Kontors gjetning: mote, teams, beskjed, omvisning, provedag, bursdag, privat
  kind            text,                                 -- valgt i Kontor (overstyrer gjetningen, beholdes ved ny henting)
  hidden          boolean not null default false,       -- skjult i Kontor (beholdes ved ny henting)
  created_by      text not null default '',
  updated_at      timestamptz not null default now(),
  unique (house_id, uid)
);
create index if not exists cal_events_house_time on public.cal_events (house_id, starts_at);
alter table public.cal_events enable row level security;
grant select, insert, update, delete on public.cal_events to authenticated;
drop policy if exists "medlemmer ser kalender"       on public.cal_events;
drop policy if exists "medlemmer legger inn"         on public.cal_events;
drop policy if exists "medlemmer endrer"             on public.cal_events;
drop policy if exists "medlemmer sletter egne"       on public.cal_events;
create policy "medlemmer ser kalender" on public.cal_events for select using (public.is_member(house_id));
create policy "medlemmer legger inn"   on public.cal_events for insert with check (public.is_member(house_id) and origin = 'kontor');
create policy "medlemmer endrer"       on public.cal_events for update using (public.is_member(house_id)) with check (public.is_member(house_id));
create policy "medlemmer sletter egne" on public.cal_events for delete using (public.is_member(house_id) and origin = 'kontor');

-- Outlook-avtaler kan bare få endret type og skjult/vist fra Kontor. Innholdet eies av Outlook.
create or replace function public.cal_events_guard() returns trigger language plpgsql as $$
declare k text; h boolean;
begin
  if old.origin = 'outlook' and coalesce(auth.role(), '') <> 'service_role' then
    k := new.kind; h := new.hidden;
    new := old; new.kind := k; new.hidden := h;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists cal_events_guard on public.cal_events;
create trigger cal_events_guard before update on public.cal_events for each row execute function public.cal_events_guard();

-- 3. Hemmelig nøkkel for den faste hentingen (ligger i Supabase Vault, aldri i koden)
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'kalender_cron') then
    perform vault.create_secret(md5(random()::text || clock_timestamp()::text) || md5(random()::text || pg_backend_pid()::text), 'kalender_cron', 'Nøkkel for fast henting av Outlook-kalendere');
  end if;
end $$;
create or replace function public.kalender_cron_ok(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'kalender_cron' and decrypted_secret = t);
$$;
revoke all on function public.kalender_cron_ok(text) from public, anon, authenticated;
grant execute on function public.kalender_cron_ok(text) to service_role;

-- 4. Henting hvert 15. minutt
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule(jobid) from cron.job where jobname = 'kalender-henting';
select cron.schedule('kalender-henting', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://kwivrfxmjyeuuaewsmpw.supabase.co/functions/v1/Kalender',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'kalender_cron')),
    body := '{"action":"sync","auto":true}'::jsonb, timeout_milliseconds := 30000);
$$);
