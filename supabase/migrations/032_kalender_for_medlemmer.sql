-- 032: Resten av personverntesten 20.12 (tools/rls/).
-- Gjelder midlertidige medlemmer (rollen «medlem»). Ansatte og fellesbrukeren (kontor@) får samme tilgang som før.

-- 1. Kalenderen: avtaler hentet fra de ansattes Outlook (origin = 'outlook') kan bare ansatte lese i tabellen.
--    Midlertidige medlemmer leser gjennom visningen cal_events_pub, som viser når og hva (tittel, type),
--    men ikke tekst, deltakere, arrangørens e-post eller hvem som er invitert.
--    Avtaler lagt inn i Kontor (origin = 'kontor': omvisninger, husmøter, arrangementer …) er som før.
drop policy if exists "medlemmer ser kalender" on public.cal_events;
drop policy if exists "ansatte ser kalender" on public.cal_events;
create policy "ansatte ser kalender" on public.cal_events for select
  using (public.is_staff(house_id) or (public.is_member(house_id) and origin = 'kontor'));
drop policy if exists "medlemmer endrer" on public.cal_events;
create policy "medlemmer endrer" on public.cal_events for update
  using (public.is_staff(house_id) or (public.is_member(house_id) and origin = 'kontor'))
  with check (public.is_member(house_id));

drop view if exists public.cal_events_pub;
create view public.cal_events_pub with (security_barrier = true) as
  select id, house_id, origin, uid, title,
         case when origin = 'kontor' then body else '' end as body,
         location, starts_at, ends_at, all_day, repeat, organizer,
         case when origin = 'kontor' then organizer_email else '' end as organizer_email,
         case when origin = 'kontor' then attendees else '[]'::jsonb end as attendees,
         online_url, private, cancelled, removed, auto_kind, kind, hidden, created_by, updated_at,
         '{}'::jsonb as refs, null::text as outlook_mailbox, null::text as outlook_id, null::text as outlook_uid,
         outlook_state, null::text as outlook_error,
         case when origin = 'kontor' then invite else '[]'::jsonb end as invite,
         visitor_id, attendance, attendance_by, attendance_at, meeting_id, host
  from public.cal_events
  where public.is_member(house_id);
-- Visningen kjører som eieren (forbi RLS i tabellen), men slipper bare gjennom rader i husene brukeren er med i.
revoke all on public.cal_events_pub from public, anon;
grant select on public.cal_events_pub to authenticated;

-- 2. Henvendelser fra den offentlige ønskelista (navn og e-post/telefon til givere): bare ansatte
drop policy if exists "medlemmer: henvendelser" on public.purchase_contacts;
drop policy if exists "ansatte: henvendelser" on public.purchase_contacts;
create policy "ansatte: henvendelser" on public.purchase_contacts for all
  using (public.is_staff(house_id)) with check (public.is_staff(house_id));

-- 3. Opprydding: hjelpefunksjoner som ikke skal kunne kalles uten innlogging
revoke execute on function public.has_perm(uuid, text) from anon, public;
revoke execute on function public.is_staff(uuid) from anon, public;
revoke execute on function public.set_my_departments(uuid[]) from anon, public;
grant execute on function public.has_perm(uuid, text) to authenticated;
grant execute on function public.is_staff(uuid) to authenticated;
grant execute on function public.set_my_departments(uuid[]) to authenticated;
