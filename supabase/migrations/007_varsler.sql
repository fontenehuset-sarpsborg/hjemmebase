-- Varsler på e-post: påminnelse om månedsrapporten og om oppgaver.
-- Kjør i Supabase › SQL Editor ETTER at funksjonen «varsler» er lagt inn under Edge Functions.
--
-- 1. Hvem hører til hvilken avdeling (brukes for å vite hvem som skal få påminnelsen)
alter table public.memberships add column if not exists department_ids uuid[] not null default '{}';

-- Hver bruker kan selv velge sine avdelinger (admin kan også endre dem under Folk og tilgang)
create or replace function public.set_my_departments(ids uuid[]) returns void
language sql security definer set search_path = public as $$
  update memberships m set department_ids = coalesce((
    select array_agg(d.id) from departments d where d.house_id = m.house_id and d.id = any(ids)), '{}')
  where m.user_id = auth.uid();
$$;
grant execute on function public.set_my_departments(uuid[]) to authenticated;

-- 2. Logg over utsendte varsler (vises i Kontor, og hindrer dobbel utsending)
create table if not exists public.notice_log (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.houses(id) on delete cascade,
  kind       text not null,                 -- 'report' eller 'tasks'
  auto       boolean not null default false,
  sent_at    timestamptz not null default now(),
  sent_by    text not null default '',
  recipients integer not null default 0,
  detail     jsonb not null default '{}'::jsonb
);
create index if not exists notice_log_house on public.notice_log (house_id, kind, sent_at desc);
alter table public.notice_log enable row level security;
revoke all on public.notice_log from anon;
grant select on public.notice_log to authenticated;
create policy "medlemmer ser varsellogg" on public.notice_log for select using (public.is_member(house_id));
-- Bare serverfunksjonen (service role) skriver i loggen.

-- 3. Hemmelig nøkkel som bare den faste tidsplanen kjenner (ligger i Supabase Vault, aldri i koden)
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'varsler_cron') then
    perform vault.create_secret(md5(random()::text || clock_timestamp()::text) || md5(random()::text || pg_backend_pid()::text), 'varsler_cron', 'Nøkkel for faste varsler (pg_cron → Edge Function)');
  end if;
end $$;

create or replace function public.varsler_cron_ok(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'varsler_cron' and decrypted_secret = t);
$$;
revoke all on function public.varsler_cron_ok(text) from public, anon, authenticated;
grant execute on function public.varsler_cron_ok(text) to service_role;

-- 4. Faste tidspunkter (UTC). Funksjonen sjekker selv om det er siste torsdag i måneden.
--    Torsdager kl. 08:00 (09:00 norsk vintertid): månedsrapport, bare siste torsdag i måneden
--    Mandager  kl. 06:30 (07:30 norsk vintertid): oppgaver
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname in ('varsler-rapport', 'varsler-oppgaver');

select cron.schedule('varsler-rapport', '0 8 * * 4', $$
  select net.http_post(
    url := 'https://kwivrfxmjyeuuaewsmpw.supabase.co/functions/v1/varsler',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'varsler_cron')),
    body := '{"kind":"report","auto":true}'::jsonb);
$$);

select cron.schedule('varsler-oppgaver', '30 6 * * 1', $$
  select net.http_post(
    url := 'https://kwivrfxmjyeuuaewsmpw.supabase.co/functions/v1/varsler',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'varsler_cron')),
    body := '{"kind":"tasks","auto":true}'::jsonb);
$$);
