-- =====================================================================
-- Kontor – Kalender: live oppdatering fra Outlook (tillegg til 011–014)
--
-- * Microsoft sier fra med en gang en kalender endres (Graph change notifications).
--   Kontor lagrer abonnementet per kalender her, og fornyer det automatisk (hver 15. min sjekkes det).
-- * Åpne Kontor-sider får endringene direkte (Supabase Realtime), også tavla.
-- Koster ingenting ekstra. Fjernes sammen med resten av kalenderen av 011_kalender_fjern.sql.
-- Kjøres i Supabase › SQL Editor › Run.
-- =====================================================================
alter table public.cal_sources add column if not exists sub_id      text;
alter table public.cal_sources add column if not exists sub_state   text;
alter table public.cal_sources add column if not exists sub_expires timestamptz;
alter table public.cal_sources add column if not exists sub_error   text;

-- Realtime: åpne sider får beskjed når cal_events endres (tilgangsreglene gjelder også her)
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'cal_events') then
    alter publication supabase_realtime add table public.cal_events;
  end if;
end $$;
