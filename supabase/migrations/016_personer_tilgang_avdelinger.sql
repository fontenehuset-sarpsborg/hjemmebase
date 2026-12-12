-- =====================================================================
-- Kontor – personkort, midlertidig medlemstilgang, logg og avdelinger
--
-- 1. Midlertidig tilgang for medlemmer (rolle «medlem»): kan inviteres med hvilken som helst e-post,
--    har en sluttdato, og kan ikke slette noe permanent eller se private opplysninger.
-- 2. Personkort for ansatte (people) med private felt i egen tabell (people_private) som bare ansatte ser.
-- 3. Logg (audit_log): hvem som har opprettet, endret, slettet og sett personkort. Bare admin kan lese loggen.
--    Loggen lagrer hvilke FELT som ble endret, ikke selve verdiene.
-- 4. Nye typer i møtelageret: oppskrift, ukesmeny, søknad.
-- 5. Feil og mangler (drift) med offentlig skjema via QR-kode, og romliste.
--
-- Kjøres én gang i Supabase › SQL Editor › Run.
-- =====================================================================

-- ---------- 1. Midlertidig medlemstilgang ----------
alter type public.house_role add value if not exists 'medlem';
alter table public.memberships add column if not exists expires_at timestamptz;
alter table public.invitations add column if not exists expires_at timestamptz;

-- Utløpt tilgang = ingen tilgang
create or replace function public.is_member(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_superadmin() or exists (
    select 1 from memberships where user_id = auth.uid() and house_id = h and (expires_at is null or expires_at > now()));
$$;
-- Ansatt/bruker med full tilgang (ikke midlertidig medlem)
create or replace function public.is_staff(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_superadmin() or exists (
    select 1 from memberships where user_id = auth.uid() and house_id = h and role::text <> 'medlem' and (expires_at is null or expires_at > now()));
$$;

create or replace function public.claim_access() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
  dom text := split_part(lower(coalesce(auth.jwt() ->> 'email', '')), '@', 2);
  inv record;
  h uuid;
begin
  if uid is null then raise exception 'Ikke innlogget'; end if;
  if not exists (select 1 from memberships where user_id = uid) then
    select * into inv from invitations where email = mail and accepted_at is null and (expires_at is null or expires_at > now()) order by created_at desc limit 1;
    if found then
      insert into memberships (user_id, house_id, role, email, display_name, department_ids, expires_at)
      values (uid, inv.house_id, inv.role, mail, nullif(trim(inv.display_name), ''),
              case when inv.department_id is null then '{}'::uuid[] else array[inv.department_id] end, inv.expires_at);
      update invitations set accepted_at = now() where id = inv.id;
    else
      select id into h from houses where dom <> '' and dom = any (domains) order by created_at limit 1;
      if h is not null then
        insert into memberships (user_id, house_id, role, email) values (uid, h, 'member', mail);
      end if;
    end if;
  end if;
  return (
    select json_build_object(
      'superadmin', is_superadmin(),
      'house_id', case when m.expires_at is not null and m.expires_at <= now() then null else m.house_id end,
      'house_name', hs.name,
      'role', m.role,
      'display_name', m.display_name,
      'expires_at', m.expires_at,
      'expired', coalesce(m.expires_at <= now(), false)
    )
    from (select 1) x
    left join memberships m on m.user_id = uid
    left join houses hs on hs.id = m.house_id
  );
end $$;

-- Midlertidige medlemmer kan ikke slette noe permanent (gjelder i tillegg til reglene som finnes)
do $$ declare t text; begin
  foreach t in array array['meet_items', 'meet_settings', 'purchase_items', 'purchase_contacts', 'departments', 'cal_events', 'cal_visitors', 'cal_sources', 'report_sections', 'report_numbers'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "medlem sletter ikke" on public.%I', t);
      execute format('create policy "medlem sletter ikke" on public.%I as restrictive for delete using (public.is_staff(house_id))', t);
    end if;
  end loop;
end $$;

-- ---------- 2. Personkort ----------
create table if not exists public.people (
  id               uuid primary key default gen_random_uuid(),
  house_id         uuid not null references public.houses (id) on delete cascade,
  kind             text not null default 'ansatt' check (kind in ('ansatt')),
  full_name        text not null check (length(trim(full_name)) > 1 and length(full_name) <= 120),
  email            text not null default '' check (email = lower(email) and length(email) <= 160),  -- jobb-e-post = innlogging i Kontor
  phone_work       text not null default '' check (length(phone_work) <= 30),
  title            text not null default '' check (length(title) <= 120),
  department_ids   uuid[] not null default '{}',
  staff_type       text not null default 'avdeling' check (staff_type in ('generalist', 'avdeling')),
  project_position boolean not null default false,
  project_note     text not null default '' check (length(project_note) <= 300),
  workdays         jsonb not null default '{"days": [1, 2, 3, 4, 5], "note": ""}',
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists people_house_email on public.people (house_id, email) where email <> '';
alter table public.people enable row level security;
grant select, insert, update, delete on public.people to authenticated;
drop policy if exists "alle i huset ser personkort" on public.people;
drop policy if exists "ansatte lager personkort" on public.people;
drop policy if exists "ansatte endrer personkort" on public.people;
drop policy if exists "admin sletter personkort" on public.people;
create policy "alle i huset ser personkort" on public.people for select using (public.is_member(house_id));
create policy "ansatte lager personkort"    on public.people for insert with check (public.is_staff(house_id));
create policy "ansatte endrer personkort"   on public.people for update using (public.is_staff(house_id)) with check (public.is_staff(house_id));
create policy "admin sletter personkort"    on public.people for delete using (public.is_house_admin(house_id));

-- Private opplysninger: bare ansatte (ikke midlertidige medlemmer)
create table if not exists public.people_private (
  person_id     uuid primary key references public.people (id) on delete cascade,
  house_id      uuid not null references public.houses (id) on delete cascade,
  phone_private text not null default '' check (length(phone_private) <= 30),
  email_private text not null default '' check (length(email_private) <= 160),
  updated_at    timestamptz not null default now()
);
alter table public.people_private enable row level security;
grant select, insert, update, delete on public.people_private to authenticated;
drop policy if exists "ansatte ser private felt" on public.people_private;
drop policy if exists "ansatte endrer private felt" on public.people_private;
create policy "ansatte ser private felt"    on public.people_private for select using (public.is_staff(house_id));
create policy "ansatte endrer private felt" on public.people_private for all using (public.is_staff(house_id)) with check (public.is_staff(house_id));

-- ---------- 3. Logg ----------
create table if not exists public.audit_log (
  id        bigint generated always as identity primary key,
  house_id  uuid not null references public.houses (id) on delete cascade,
  at        timestamptz not null default now(),
  user_id   uuid,
  user_name text not null default '',
  action    text not null check (action in ('opprettet', 'endret', 'slettet', 'så')),
  entity    text not null,
  entity_id text not null default '',
  label     text not null default '',
  fields    text[] not null default '{}'
);
create index if not exists audit_log_lookup on public.audit_log (house_id, entity, entity_id, at desc);
alter table public.audit_log enable row level security;
grant select on public.audit_log to authenticated;
drop policy if exists "admin leser logg" on public.audit_log;
create policy "admin leser logg" on public.audit_log for select using (public.is_house_admin(house_id));

create or replace function public.audit_write(h uuid, act text, ent text, eid text, lbl text, flds text[]) returns void
language sql security definer set search_path = public as $$
  insert into audit_log (house_id, user_id, user_name, action, entity, entity_id, label, fields)
  values (h, auth.uid(), coalesce((select coalesce(display_name, email) from memberships where user_id = auth.uid()), ''), act, ent, coalesce(eid, ''), left(coalesce(lbl, ''), 160), coalesce(flds, '{}'));
$$;
revoke all on function public.audit_write(uuid, text, text, text, text, text[]) from public, anon, authenticated;

-- Endringer logges automatisk av databasen (kan ikke hoppes over fra appen)
create or replace function public.audit_trg() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else '{}'::jsonb end;
  n jsonb := case when tg_op in ('UPDATE', 'INSERT') then to_jsonb(new) else '{}'::jsonb end;
  r jsonb := case when tg_op = 'DELETE' then o else n end;
  f text[];
  lbl text;
begin
  select array_agg(key order by key) into f from jsonb_each(n) where key not in ('updated_at', 'created_at') and (o -> key) is distinct from value;
  if tg_op = 'UPDATE' and coalesce(array_length(f, 1), 0) = 0 then return new; end if;
  lbl := coalesce(r ->> 'full_name', r ->> 'name', r ->> 'title', '');
  if tg_argv[0] = 'personkort-privat' then lbl := coalesce((select full_name from people where id = (r ->> 'person_id')::uuid), ''); end if;
  perform audit_write((r ->> 'house_id')::uuid,
    case tg_op when 'INSERT' then 'opprettet' when 'UPDATE' then 'endret' else 'slettet' end,
    tg_argv[0], coalesce(r ->> 'id', r ->> 'person_id', ''), lbl, case when tg_op = 'DELETE' then '{}' else f end);
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists audit_people on public.people;
create trigger audit_people after insert or update or delete on public.people for each row execute function public.audit_trg('personkort');
drop trigger if exists audit_people_private on public.people_private;
create trigger audit_people_private after insert or update or delete on public.people_private for each row execute function public.audit_trg('personkort-privat');
do $$ begin
  if to_regclass('public.cal_visitors') is not null then
    drop trigger if exists audit_visitors on public.cal_visitors;
    create trigger audit_visitors after insert or update or delete on public.cal_visitors for each row execute function public.audit_trg('besøkskort');
  end if;
end $$;

-- Hvem har sett et kort (kalles fra appen når et kort åpnes; samme person/kort logges høyst hvert 10. minutt)
create or replace function public.log_view(h uuid, ent text, eid text, lbl text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(h) then raise exception 'Ingen tilgang'; end if;
  if exists (select 1 from audit_log where house_id = h and user_id = auth.uid() and action = 'så' and entity = ent and entity_id = coalesce(eid, '') and at > now() - interval '10 minutes') then return; end if;
  perform audit_write(h, 'så', left(ent, 40), eid, lbl, '{}');
end $$;
revoke all on function public.log_view(uuid, text, text, text) from public, anon;
grant execute on function public.log_view(uuid, text, text, text) to authenticated;

-- ---------- 4. Nye typer i møtelageret ----------
alter table public.meet_items drop constraint if exists meet_items_kind_check;
alter table public.meet_items add constraint meet_items_kind_check
  check (kind in ('meeting', 'task', 'inbox', 'trash', 'note', 'contact', 'project', 'recipe', 'menu', 'grant'));

-- ---------- 5. Feil og mangler ----------
create table if not exists public.fault_rooms (
  id       uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses (id) on delete cascade,
  name     text not null check (length(trim(name)) > 0 and length(name) <= 60),
  sort     int not null default 0,
  unique (house_id, name)
);
alter table public.fault_rooms enable row level security;
grant select, insert, update, delete on public.fault_rooms to authenticated;
drop policy if exists "alle i huset ser rom" on public.fault_rooms;
drop policy if exists "admin endrer rom" on public.fault_rooms;
create policy "alle i huset ser rom" on public.fault_rooms for select using (public.is_member(house_id));
create policy "admin endrer rom"     on public.fault_rooms for all using (public.is_house_admin(house_id)) with check (public.is_house_admin(house_id));

create table if not exists public.faults (
  id          uuid primary key default gen_random_uuid(),
  house_id    uuid not null references public.houses (id) on delete cascade,
  title       text not null check (length(trim(title)) > 0 and length(title) <= 120),
  room        text not null default '' check (length(room) <= 60),
  description text not null default '' check (length(description) <= 2000),
  priority    int not null default 3 check (priority between 1 and 5),
  reported_by text not null default '' check (length(reported_by) <= 80),
  image_path  text,
  status      text not null default 'ny' check (status in ('ny', 'pågår', 'fikset')),
  note        text not null default '' check (length(note) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  fixed_at    timestamptz
);
create index if not exists faults_house on public.faults (house_id, status, created_at desc);
alter table public.faults enable row level security;
grant select, insert, update, delete on public.faults to authenticated;
drop policy if exists "alle i huset ser feil" on public.faults;
drop policy if exists "alle i huset melder og endrer feil" on public.faults;
drop policy if exists "ansatte sletter feil" on public.faults;
create policy "alle i huset ser feil" on public.faults for select using (public.is_member(house_id));
create policy "alle i huset melder og endrer feil" on public.faults for insert with check (public.is_member(house_id));
drop policy if exists "alle i huset endrer feil" on public.faults;
create policy "alle i huset endrer feil" on public.faults for update using (public.is_member(house_id)) with check (public.is_member(house_id));
create policy "ansatte sletter feil" on public.faults for delete using (public.is_staff(house_id));

-- Offentlig skjema (QR-kode): husnavn og romliste, og innsending uten innlogging
create or replace function public.public_fault_info(h uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('name', hs.name, 'rooms', coalesce((select json_agg(r.name order by r.sort, r.name) from fault_rooms r where r.house_id = hs.id), '[]'::json))
  from houses hs where hs.id = h;
$$;
grant execute on function public.public_fault_info(uuid) to anon, authenticated;

create or replace function public.submit_fault(h uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare id uuid; img text := nullif(p ->> 'image_path', '');
begin
  if not exists (select 1 from houses where houses.id = h) then raise exception 'Ukjent hus'; end if;
  if length(trim(coalesce(p ->> 'title', ''))) = 0 then raise exception 'Skriv hva feilen eller mangelen er'; end if;
  -- enkel vern mot spam: høyst 30 meldinger per time per hus
  if (select count(*) from faults where house_id = h and created_at > now() - interval '1 hour') >= 30 then raise exception 'For mange meldinger akkurat nå. Prøv igjen senere.'; end if;
  if img is not null and img not like h::text || '/feil/%' then img := null; end if;
  insert into faults (house_id, title, room, description, priority, reported_by, image_path)
  values (h, left(trim(p ->> 'title'), 120), left(coalesce(p ->> 'room', ''), 60), left(coalesce(p ->> 'description', ''), 2000),
          greatest(1, least(5, coalesce((p ->> 'priority')::int, 3))), left(coalesce(p ->> 'reported_by', ''), 80), img)
  returning faults.id into id;
  return id;
end $$;
grant execute on function public.submit_fault(uuid, jsonb) to anon, authenticated;

-- Bilde fra det offentlige skjemaet: kan lastes opp (ikke leses) til prosjekt/<hus>/feil/ uten innlogging
drop policy if exists "feilbilder lastes opp" on storage.objects;
create policy "feilbilder lastes opp" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'prosjekt' and (storage.foldername(name))[2] = 'feil'
              and exists (select 1 from public.houses where houses.id::text = (storage.foldername(name))[1]));
