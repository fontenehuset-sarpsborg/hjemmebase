-- Fjerner SoMe-statistikken (023) helt. Kanalene (navn og lenke) ligger i innstillingene og blir stående.
select cron.unschedule(jobid) from cron.job where jobname = 'some-henting';
drop function if exists public.some_cron_ok(text);
delete from vault.secrets where name = 'some_cron';
drop table if exists public.some_tokens;
drop table if exists public.some_daily;
drop table if exists public.some_stats;
