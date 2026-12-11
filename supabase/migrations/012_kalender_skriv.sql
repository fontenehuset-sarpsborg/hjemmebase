-- =====================================================================
-- Kontor – Kalender: legge avtaler fra Kontor inn i én fast Outlook-kalender (tillegg til 011_kalender.sql)
--
-- Kontor skriver bare i den kalenderen som er merket «fast kalender» under Kalender › Oppsett,
-- og bare avtaler som er lagt inn i Kontor. Ingen andre tabeller i Kontor endres.
-- Fjernes sammen med resten av kalenderen av 011_kalender_fjern.sql.
-- Kjøres i Supabase › SQL Editor › Run.
-- =====================================================================

-- Hvilken kalender nye avtaler fra Kontor legges i (høyst én per hus)
alter table public.cal_sources add column if not exists is_target boolean not null default false;
create unique index if not exists cal_sources_one_target on public.cal_sources (house_id) where is_target;

-- Koblingen fra en Kontor-avtale til avtalen i Outlook
alter table public.cal_events add column if not exists outlook_mailbox text;
alter table public.cal_events add column if not exists outlook_id      text;   -- id i postkassen
alter table public.cal_events add column if not exists outlook_uid     text;   -- iCalUId (lik hos alle inviterte)
alter table public.cal_events add column if not exists outlook_state   text not null default '' check (outlook_state in ('', 'ok', 'error'));
alter table public.cal_events add column if not exists outlook_error   text;
alter table public.cal_events add column if not exists invite          jsonb not null default '[]';  -- [{ name, email }] som får invitasjon
create index if not exists cal_events_outlook_uid on public.cal_events (house_id, outlook_uid) where outlook_uid is not null;

-- Bare serverfunksjonen kan endre koblingen til Outlook
create or replace function public.cal_events_guard() returns trigger language plpgsql as $$
declare k text; h boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if old.origin = 'outlook' then
      k := new.kind; h := new.hidden;
      new := old; new.kind := k; new.hidden := h;
    else
      new.outlook_mailbox := old.outlook_mailbox; new.outlook_id := old.outlook_id; new.outlook_uid := old.outlook_uid;
      new.outlook_state := old.outlook_state; new.outlook_error := old.outlook_error;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
-- Nye rader fra Kontor kan heller ikke lages med en ferdig kobling
create or replace function public.cal_events_guard_ins() returns trigger language plpgsql as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    new.outlook_mailbox := null; new.outlook_id := null; new.outlook_uid := null; new.outlook_state := ''; new.outlook_error := null;
  end if;
  return new;
end $$;
drop trigger if exists cal_events_guard_ins on public.cal_events;
create trigger cal_events_guard_ins before insert on public.cal_events for each row execute function public.cal_events_guard_ins();
