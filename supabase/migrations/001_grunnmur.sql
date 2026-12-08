-- =====================================================================
-- Hjemmebase – grunnmur
-- Kjøres én gang i Supabase: SQL Editor → New query → lim inn → Run.
--
-- Prinsipper:
--  * Alt tilhører ett hus (house_id). Databasen selv nekter tilgang til
--    andre hus sine data (Row Level Security), uansett hva appen gjør.
--  * Roller: superadmin (hele tjenesten), admin (sitt hus), member.
--  * Man kommer inn i et hus via invitasjon eller via husets e-postdomene.
--  * Ingen navn på medlemmer (brukere av fontenehuset) lagres her.
-- =====================================================================

-- ---------- Tabeller ----------
create table public.houses (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) > 1),
  domains          text[] not null default '{}',
  winorg_aktor_id  text,
  created_at       timestamptz not null default now()
);

create table public.superadmins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create type public.house_role as enum ('admin', 'member');

create table public.memberships (
  user_id       uuid not null references auth.users (id) on delete cascade,
  house_id      uuid not null references public.houses (id) on delete cascade,
  role          public.house_role not null default 'member',
  email         text not null,
  display_name  text,
  created_at    timestamptz not null default now(),
  primary key (user_id, house_id),
  unique (user_id)                       -- én bruker tilhører ett hus
);

create table public.invitations (
  id           uuid primary key default gen_random_uuid(),
  house_id     uuid not null references public.houses (id) on delete cascade,
  email        text not null check (email = lower(email) and email like '%@%'),
  role         public.house_role not null default 'member',
  invited_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  unique (house_id, email)
);

create table public.departments (
  id            uuid primary key default gen_random_uuid(),
  house_id      uuid not null references public.houses (id) on delete cascade,
  name          text not null,
  subtitle      text not null default '',
  sort          int not null default 0,
  fixed_blocks  jsonb not null default '[]',
  archived      boolean not null default false,
  created_at    timestamptz not null default now(),
  unique (house_id, name)
);

create table public.report_sections (
  id               uuid primary key default gen_random_uuid(),
  house_id         uuid not null references public.houses (id) on delete cascade,
  department_id    uuid not null references public.departments (id) on delete cascade,
  month            text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  blocks           jsonb not null default '[]',
  done             boolean not null default false,
  updated_at       timestamptz not null default now(),
  updated_by       uuid references auth.users (id) on delete set null,
  updated_by_name  text,
  unique (department_id, month)
);

-- Tall fra Chrome-utvidelsen (kun aggregerte tall – aldri navn)
create table public.report_numbers (
  house_id    uuid not null references public.houses (id) on delete cascade,
  month       text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  data        jsonb not null default '{}',
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users (id) on delete set null,
  primary key (house_id, month)
);

create index on public.departments (house_id);
create index on public.report_sections (house_id, month);
create index on public.invitations (email) where accepted_at is null;

-- ---------- Hjelpefunksjoner for tilgang ----------
create function public.is_superadmin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from superadmins where user_id = auth.uid());
$$;

create function public.is_member(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_superadmin() or exists (select 1 from memberships where user_id = auth.uid() and house_id = h);
$$;

create function public.is_house_admin(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_superadmin() or exists (select 1 from memberships where user_id = auth.uid() and house_id = h and role = 'admin');
$$;

-- ---------- Regler for domener ----------
-- Vanlige e-posttjenester kan aldri være et husdomene (ellers slipper alle med Gmail inn).
create function public.check_house_domains() returns trigger
language plpgsql set search_path = public as $$
declare d text;
begin
  new.domains := array(select distinct lower(trim(x)) from unnest(new.domains) x where trim(x) <> '');
  foreach d in array new.domains loop
    if d !~ '^[a-z0-9æøå-]+(\.[a-z0-9æøå-]+)+$' then
      raise exception 'Ugyldig domene: %', d;
    end if;
    if d = any (array['gmail.com','googlemail.com','outlook.com','hotmail.com','hotmail.no','live.com','live.no',
                      'msn.com','icloud.com','me.com','mac.com','yahoo.com','yahoo.no','online.no','start.no',
                      'proton.me','protonmail.com','aol.com','gmx.com','mail.com']) then
      raise exception 'Domenet % er en vanlig e-posttjeneste og kan ikke knyttes til et hus. Bruk invitasjoner.', d;
    end if;
  end loop;
  if exists (select 1 from houses where id <> new.id and domains && new.domains) then
    raise exception 'Et av domenene er allerede knyttet til et annet hus.';
  end if;
  return new;
end $$;

create trigger houses_domains before insert or update of domains on public.houses
for each row execute function public.check_house_domains();

-- ---------- Automatiske felt ----------
create function public.set_section_meta() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select house_id into new.house_id from departments where id = new.department_id;
  if new.house_id is null then raise exception 'Ukjent avdeling'; end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger report_sections_meta before insert or update on public.report_sections
for each row execute function public.set_section_meta();

create function public.set_numbers_meta() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger report_numbers_meta before insert or update on public.report_numbers
for each row execute function public.set_numbers_meta();

create function public.lower_invite_email() returns trigger
language plpgsql set search_path = public as $$
begin new.email := lower(trim(new.email)); new.invited_by := coalesce(new.invited_by, auth.uid()); return new; end $$;
create trigger invitations_lower before insert or update on public.invitations
for each row execute function public.lower_invite_email();

-- ---------- Innlogging: koble bruker til hus ----------
-- Kalles av appen rett etter innlogging. Bruker invitasjon først, deretter husdomene.
create function public.claim_access() returns json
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
    select * into inv from invitations where email = mail and accepted_at is null order by created_at desc limit 1;
    if found then
      insert into memberships (user_id, house_id, role, email) values (uid, inv.house_id, inv.role, mail);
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
      'house_id', m.house_id,
      'house_name', hs.name,
      'role', m.role,
      'display_name', m.display_name
    )
    from (select 1) x
    left join memberships m on m.user_id = uid
    left join houses hs on hs.id = m.house_id
  );
end $$;

-- Navnet ditt (vises som «skrevet av»)
create function public.set_my_name(n text) returns void
language sql security definer set search_path = public as $$
  update memberships set display_name = nullif(trim(n), '') where user_id = auth.uid();
$$;

-- ---------- Superadmin: opprett hus ----------
create function public.create_house(p_name text, p_domains text[], p_admin_email text) returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if not is_superadmin() then raise exception 'Bare superadmin kan opprette hus'; end if;
  insert into houses (name, domains) values (trim(p_name), coalesce(p_domains, '{}')) returning id into h;

  insert into departments (house_id, name, subtitle, sort, fixed_blocks) values
    (h, 'ADMIN OG LEDELSE', 'Administrasjon og økonomi', 1,
      '[{"title":"Innledning","type":"tekst","col":1},{"title":"Strategi og organisasjonsutvikling","type":"liste","col":1},{"title":"Samarbeid med kommuner og offentlig sektor","type":"liste","col":2}]'),
    (h, 'KJØKKEN OG DRIFT', 'Kjøkken, renhold og drift', 2,
      '[{"title":"Hovedaktivitet denne måneden","type":"liste","col":1},{"title":"Hovedaktiviteter neste måned","type":"liste","col":1},{"title":"Innkjøp","type":"tekst","col":1},{"title":"Oppgaver og aktive prosjekter","type":"liste","col":2}]'),
    (h, 'KONTOR OG KOMMUNIKASJON', 'Markedsføring, kontor og resepsjon', 3,
      '[{"title":"Fokusområder denne måneden","type":"liste","col":1},{"title":"Oppgaver og aktive prosjekter","type":"liste","col":2},{"title":"Fokus for neste måned","type":"liste","col":2}]'),
    (h, 'JOBB OG UTDANNING', 'Jobbsøking, studiehjelp og overgangsarbeid', 4,
      '[{"title":"Fokusområder denne måneden","type":"liste","col":1},{"title":"Oppgaver og aktive prosjekter","type":"liste","col":2},{"title":"Fokus for neste måned","type":"liste","col":2}]');

  if coalesce(trim(p_admin_email), '') <> '' then
    insert into invitations (house_id, email, role) values (h, lower(trim(p_admin_email)), 'admin');
  end if;
  return h;
end $$;

-- ---------- Row Level Security ----------
alter table public.houses          enable row level security;
alter table public.superadmins     enable row level security;
alter table public.memberships     enable row level security;
alter table public.invitations     enable row level security;
alter table public.departments     enable row level security;
alter table public.report_sections enable row level security;
alter table public.report_numbers  enable row level security;

-- hus
create policy "les eget hus"        on public.houses for select using (is_member(id));
create policy "superadmin endrer"   on public.houses for update using (is_superadmin()) with check (is_superadmin());
create policy "superadmin sletter"  on public.houses for delete using (is_superadmin());
-- (nye hus opprettes bare via create_house)

-- superadmins
create policy "se egen status"      on public.superadmins for select using (user_id = auth.uid() or is_superadmin());

-- medlemskap
create policy "se kolleger"         on public.memberships for select using (is_member(house_id));
create policy "admin endrer rolle"  on public.memberships for update using (is_house_admin(house_id)) with check (is_house_admin(house_id));
create policy "admin fjerner"       on public.memberships for delete using (is_house_admin(house_id) and user_id <> auth.uid());

-- invitasjoner
create policy "admin ser"           on public.invitations for select using (is_house_admin(house_id));
create policy "admin inviterer"     on public.invitations for insert with check (is_house_admin(house_id));
create policy "admin endrer"        on public.invitations for update using (is_house_admin(house_id)) with check (is_house_admin(house_id));
create policy "admin sletter"       on public.invitations for delete using (is_house_admin(house_id));

-- avdelinger: alle i huset kan legge til og endre (faste punkter), bare admin sletter
create policy "les avdelinger"      on public.departments for select using (is_member(house_id));
create policy "ny avdeling"         on public.departments for insert with check (is_member(house_id));
create policy "endre avdeling"      on public.departments for update using (is_member(house_id)) with check (is_member(house_id));
create policy "admin sletter avd"   on public.departments for delete using (is_house_admin(house_id));

-- rapporttekst
create policy "les rapport"         on public.report_sections for select using (is_member(house_id));
create policy "skriv rapport"       on public.report_sections for insert
  with check (exists (select 1 from departments d where d.id = department_id and is_member(d.house_id)));
create policy "endre rapport"       on public.report_sections for update using (is_member(house_id))
  with check (exists (select 1 from departments d where d.id = department_id and is_member(d.house_id)));
create policy "admin sletter rapp"  on public.report_sections for delete using (is_house_admin(house_id));

-- tall
create policy "les tall"            on public.report_numbers for select using (is_member(house_id));
create policy "skriv tall"          on public.report_numbers for insert with check (is_member(house_id));
create policy "endre tall"          on public.report_numbers for update using (is_member(house_id)) with check (is_member(house_id));

-- ---------- Rettigheter ----------
-- Anonyme (ikke innlogget) får ingenting.
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.claim_access(), public.set_my_name(text), public.create_house(text, text[], text),
  public.is_superadmin(), public.is_member(uuid), public.is_house_admin(uuid) to authenticated;
