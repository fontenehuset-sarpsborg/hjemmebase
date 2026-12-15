-- 023 SoMe-statistikk (TILLEGG, kan fjernes med 023_some_fjern.sql)
-- Tall som plattformene selv viser offentlig (følgere, visninger, siste post) for husets kanaler.
-- Hentes av serverfunksjonen «Some» (supabase/functions/some) én gang i timen og når noen trykker «Oppdater».
-- Ingen personopplysninger: bare tall om husets egne kontoer.
-- Kjøres én gang i Supabase › SQL Editor › Run.

-- 1. Siste tall per kanal (kanalen er settings.depts[avd].some[].id)
create table if not exists public.some_stats (
  house_id    uuid not null references public.houses(id) on delete cascade,
  channel_id  text not null,
  platform    text not null,
  ext_id      text,                    -- plattformens id for kontoen (f.eks. YouTube-kanal-id)
  title       text,
  followers   bigint,                  -- abonnenter/følgere (null hvis skjult)
  views       bigint,                  -- visninger totalt
  posts       integer,                 -- antall innlegg/videoer
  last_post   timestamptz,             -- når siste innlegg ble publisert
  latest      jsonb not null default '[]'::jsonb,  -- de siste innleggene: [{title, at, views, likes, url}]
  error       text,
  fetched_at  timestamptz not null default now(),
  primary key (house_id, channel_id)
);

-- 2. Ett tall per dag, så vi kan vise utvikling (+x siste 30 dager)
create table if not exists public.some_daily (
  house_id    uuid not null references public.houses(id) on delete cascade,
  channel_id  text not null,
  day         date not null,
  followers   bigint,
  views       bigint,
  posts       integer,
  primary key (house_id, channel_id, day)
);

alter table public.some_stats enable row level security;
alter table public.some_daily enable row level security;
revoke all on public.some_stats, public.some_daily from anon, authenticated;
grant select on public.some_stats, public.some_daily to authenticated;
drop policy if exists "medlemmer leser some" on public.some_stats;
create policy "medlemmer leser some" on public.some_stats for select using (public.is_member(house_id));
drop policy if exists "medlemmer leser some dag" on public.some_daily;
create policy "medlemmer leser some dag" on public.some_daily for select using (public.is_member(house_id));
-- (bare serverfunksjonen skriver, med service_role)

-- 3. Nøkkel for den faste hentingen (i Vault, aldri i koden)
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'some_cron') then
    perform vault.create_secret(md5(random()::text || clock_timestamp()::text) || md5(random()::text || pg_backend_pid()::text), 'some_cron', 'Nøkkel for fast henting av SoMe-tall');
  end if;
end $$;
create or replace function public.some_cron_ok(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'some_cron' and decrypted_secret = t);
$$;
revoke all on function public.some_cron_ok(text) from public, anon, authenticated;
grant execute on function public.some_cron_ok(text) to service_role;

-- 4. Henting hver time (kl. xx:07)
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule(jobid) from cron.job where jobname = 'some-henting';
select cron.schedule('some-henting', '7 * * * *', $$
  select net.http_post(
    url := 'https://kwivrfxmjyeuuaewsmpw.supabase.co/functions/v1/Some',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'some_cron')),
    body := '{"action":"sync","auto":true}'::jsonb, timeout_milliseconds := 30000);
$$);
