-- Møter, oppgaver, innsendte saker og papirkurv, pluss innstillinger for møtene.
-- Kjør i Supabase › SQL Editor.
--
-- Alt lagres som JSON per element (møte, oppgave, sak), så appen kan utvikles uten nye migreringer.
-- Tilgang: alle med tilgang til huset kan lese og skrive. Papirkurven ser og tømmer bare admin.
-- Innmelding av saker uten innlogging (QR) går gjennom funksjonen submit_case, som sjekker innholdet.

create table if not exists public.meet_items (
  house_id   uuid not null references public.houses(id) on delete cascade,
  kind       text not null check (kind in ('meeting', 'task', 'inbox', 'trash')),
  id         text not null check (length(id) between 1 and 64),
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (house_id, kind, id)
);
create index if not exists meet_items_house_kind on public.meet_items (house_id, kind);

create table if not exists public.meet_settings (
  house_id   uuid primary key references public.houses(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.meet_items enable row level security;
alter table public.meet_settings enable row level security;
revoke all on public.meet_items, public.meet_settings from anon;
grant select, insert, update, delete on public.meet_items, public.meet_settings to authenticated;

create policy "medlemmer leser" on public.meet_items for select
  using (public.is_member(house_id) and (kind <> 'trash' or public.is_house_admin(house_id)));
create policy "medlemmer legger til" on public.meet_items for insert
  with check (public.is_member(house_id));
create policy "medlemmer endrer" on public.meet_items for update
  using (public.is_member(house_id) and (kind <> 'trash' or public.is_house_admin(house_id)))
  with check (public.is_member(house_id));
create policy "medlemmer sletter, admin tømmer papirkurv" on public.meet_items for delete
  using (public.is_member(house_id) and (kind <> 'trash' or public.is_house_admin(house_id)));

create policy "medlemmer leser innstillinger" on public.meet_settings for select using (public.is_member(house_id));
create policy "medlemmer lagrer innstillinger" on public.meet_settings for insert with check (public.is_member(house_id));
create policy "medlemmer endrer innstillinger" on public.meet_settings for update using (public.is_member(house_id)) with check (public.is_member(house_id));

-- Holder updated_at oppdatert
create or replace function public.meet_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists meet_items_touch on public.meet_items;
create trigger meet_items_touch before update on public.meet_items for each row execute function public.meet_touch();
drop trigger if exists meet_settings_touch on public.meet_settings;
create trigger meet_settings_touch before update on public.meet_settings for each row execute function public.meet_touch();

-- ---------- Meld inn sak uten innlogging ----------
-- Det skjemaet trenger å vise: husets navn og logo, avdelinger og standardene (offentlig tekst).
create or replace function public.public_house_info(h uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', hs.name,
    'logo', hs.logos ->> 'primar',
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.sort)
                             from departments d where d.house_id = hs.id and not d.archived), '[]'::jsonb),
    'standards', coalesce((select ms.data -> 'std' from meet_settings ms where ms.house_id = hs.id), '{}'::jsonb)
  )
  from houses hs where hs.id = h;
$$;

-- Lagrer en innsendt sak. Sjekker lengder og stopper masseinnsending.
create or replace function public.submit_case(h uuid, p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  t text := coalesce(p ->> 'type', 'hus');
  new_id text := 'q' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
  recent int;
begin
  if not exists (select 1 from houses where id = h) then raise exception 'Ukjent hus'; end if;
  if t not in ('hus', 'avd', 'standard') then raise exception 'Ukjent møtetype'; end if;
  if t = 'standard' then
    if coalesce((p ->> 'std')::int, 0) not between 1 and 37 then raise exception 'Velg en standard'; end if;
  elsif length(coalesce(trim(p ->> 'title'), '')) not between 1 and 200 then raise exception 'Skriv en tittel (maks 200 tegn)';
  end if;
  if length(coalesce(p ->> 'desc', '')) > 3000 or length(coalesce(p ->> 'from', '')) > 100 or length(coalesce(p ->> 'reason', '')) > 3000 then
    raise exception 'Teksten er for lang';
  end if;
  if t = 'avd' and not exists (select 1 from departments where id = (p ->> 'deptId')::uuid and house_id = h) then
    raise exception 'Velg en avdeling';
  end if;
  select count(*) into recent from meet_items
    where house_id = h and kind = 'inbox' and updated_at > now() - interval '10 minutes';
  if recent >= 30 then raise exception 'Mange saker på kort tid – prøv igjen litt senere'; end if;

  insert into meet_items (house_id, kind, id, data, updated_by) values (h, 'inbox', new_id, jsonb_build_object(
    'id', new_id,
    'title', case when t = 'standard' then 'Ønske: standard ' || (p ->> 'std') else trim(p ->> 'title') end,
    'desc', coalesce(case when t = 'standard' then p ->> 'reason' else p ->> 'desc' end, ''),
    'from', coalesce(trim(p ->> 'from'), ''),
    'created', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'snoozedFor', null,
    'target', jsonb_build_object('type', t, 'deptId', p ->> 'deptId', 'std', (p ->> 'std')::int)
  ), auth.uid());
  return new_id;
end $$;

grant execute on function public.public_house_info(uuid) to anon, authenticated;
grant execute on function public.submit_case(uuid, jsonb) to anon, authenticated;
