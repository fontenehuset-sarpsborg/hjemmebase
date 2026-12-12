-- =====================================================================
-- Fjerner Kalender-tillegget helt (motstykket til 011_kalender.sql).
-- Resten av Kontor berøres ikke. Kjør i Supabase › SQL Editor › Run.
-- NB: Alt som er lagt inn i Kontor-kalenderen (beskjeder, omvisninger, bursdager) slettes.
-- =====================================================================
select cron.unschedule(jobid) from cron.job where jobname in ('kalender-henting', 'kalender-opprydding');
-- (cal_events tas ut av Realtime automatisk når tabellen slettes)
drop table if exists public.cal_events;
drop table if exists public.cal_visitors;
drop table if exists public.cal_journeys;
drop table if exists public.cal_sources;
drop function if exists public.cal_events_guard();
drop function if exists public.cal_events_guard_ins();
drop function if exists public.kalender_cron_ok(text);
delete from vault.secrets where name = 'kalender_cron';
