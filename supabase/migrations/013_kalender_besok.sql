-- =====================================================================
-- Kontor – Kalender: besøkende, oppmøte og møter fra Kontor (tillegg til 011 og 012)
--
-- * cal_visitors: midlertidig besøkskort for omvisning og prøvedager
--   (fornavn + initialer, telefon, samtykke til kontakt ved no-show). Bare i Kontor, aldri i Outlook.
--   Slettes automatisk etter 90 dager uten aktivitet.
-- * cal_events.attendance: «kom» / «ikke» (møtte ikke)
-- * cal_events.meeting_id: kobling til et møte i Kontor (møtet legges da i Outlook)
-- Fjernes sammen med resten av kalenderen av 011_kalender_fjern.sql.
-- Kjøres i Supabase › SQL Editor › Run.
-- =====================================================================

create table if not exists public.cal_visitors (
  id          uuid primary key default gen_random_uuid(),
  house_id    uuid not null references public.houses (id) on delete cascade,
  name        text not null default '' check (length(name) <= 60),
  phone       text not null default '' check (length(phone) <= 20),
  consent     boolean not null default false,       -- kan kontaktes dersom no-show (muntlig samtykke)
  consent_at  timestamptz,
  consent_by  text not null default '',
  status      text not null default 'aktiv' check (status in ('aktiv', 'medlem', 'avsluttet')),
  log         jsonb not null default '[]',          -- oppfølging: [{ at, by, what }]
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists cal_visitors_phone on public.cal_visitors (house_id, phone);
alter table public.cal_visitors enable row level security;
grant select, insert, update, delete on public.cal_visitors to authenticated;
drop policy if exists "medlemmer ser besøkende" on public.cal_visitors;
drop policy if exists "medlemmer endrer besøkende" on public.cal_visitors;
create policy "medlemmer ser besøkende"    on public.cal_visitors for select using (public.is_member(house_id));
create policy "medlemmer endrer besøkende" on public.cal_visitors for all using (public.is_member(house_id)) with check (public.is_member(house_id));

alter table public.cal_events add column if not exists visitor_id uuid references public.cal_visitors (id) on delete set null;
alter table public.cal_events add column if not exists attendance text not null default '' check (attendance in ('', 'kom', 'ikke'));
alter table public.cal_events add column if not exists attendance_by text not null default '';
alter table public.cal_events add column if not exists attendance_at timestamptz;
alter table public.cal_events add column if not exists meeting_id text;
create unique index if not exists cal_events_meeting on public.cal_events (house_id, meeting_id) where meeting_id is not null;

-- Opprydding hver natt: besøkskort uten aktivitet i 90 dager slettes (telefonnummeret forsvinner med dem)
select cron.unschedule(jobid) from cron.job where jobname = 'kalender-opprydding';
select cron.schedule('kalender-opprydding', '17 3 * * *', $$
  delete from public.cal_visitors where updated_at < now() - interval '90 days';
$$);

-- Oppmøte og besøkskort kan også settes på avtaler som er laget direkte i Outlook
create or replace function public.cal_events_guard() returns trigger language plpgsql as $$
declare k text; h boolean; a text; ab text; aat timestamptz; v uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if old.origin = 'outlook' then
      k := new.kind; h := new.hidden; a := new.attendance; ab := new.attendance_by; aat := new.attendance_at; v := new.visitor_id;
      new := old; new.kind := k; new.hidden := h; new.attendance := a; new.attendance_by := ab; new.attendance_at := aat; new.visitor_id := v;
    else
      new.outlook_mailbox := old.outlook_mailbox; new.outlook_id := old.outlook_id; new.outlook_uid := old.outlook_uid;
      new.outlook_state := old.outlook_state; new.outlook_error := old.outlook_error;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
