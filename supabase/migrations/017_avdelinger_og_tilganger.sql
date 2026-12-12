-- =====================================================================
-- Kontor – avdelinger som tåler endring, og tilganger per bruker
--
-- 1. Avdelinger:
--    - en avdeling med historikk kan ikke slettes, bare arkiveres (før slettet databasen rapportene)
--    - månedsrapporter husker avdelingsnavnet slik det var (dept_name, låses når rapporten er ferdig)
--    - innkjøp kobles med id i stedet for navn (department_id); navnet følger med automatisk
--    - funksjonspakker (packs) velges på avdelingen i stedet for å gjettes fra navnet
--    - slektskap: gyldig fra/til, delt fra (split_from), slått sammen med (merged_into)
--    - et arkivert navn kan brukes på nytt
--    - verktøy: dept_usage, dept_split, dept_merge (alt logges)
-- 2. Tilganger per bruker (memberships.permissions) med has_perm(h, nøkkel):
--    avdelinger, slette, se_logg, dashbord_last
--
-- Kjøres én gang i Supabase › SQL Editor › Run. Krever 016.
-- =====================================================================

-- ---------- 2a. Tilganger (trengs av resten) ----------
alter table public.memberships add column if not exists permissions jsonb not null default '{}';

-- Standard per rolle; lagrede verdier i permissions overstyrer. Midlertidige medlemmer får aldri slette.
create or replace function public.has_perm(h uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select is_superadmin() or exists (
    select 1 from memberships m
    where m.user_id = auth.uid() and m.house_id = h and (m.expires_at is null or m.expires_at > now())
      and case
        when k = 'slette' and m.role::text = 'medlem' then false
        else coalesce((m.permissions ->> k)::boolean,
          case k
            when 'avdelinger' then m.role::text = 'admin'
            when 'se_logg'    then m.role::text = 'admin'
            when 'slette'     then true
            else false end)
      end);
$$;
grant execute on function public.has_perm(uuid, text) to authenticated;

-- «Slette»-tilgangen styrer nå sletting (erstatter regelen fra 016, som bare gjaldt midlertidige medlemmer)
do $$ declare t text; begin
  foreach t in array array['meet_items', 'meet_settings', 'purchase_items', 'purchase_contacts', 'departments', 'cal_events', 'cal_visitors', 'cal_sources', 'report_sections', 'report_numbers', 'faults', 'fault_rooms', 'people'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "medlem sletter ikke" on public.%I', t);
      execute format('drop policy if exists "krever slettetilgang" on public.%I', t);
      execute format('create policy "krever slettetilgang" on public.%I as restrictive for delete using (public.has_perm(house_id, %L))', t, 'slette');
    end if;
  end loop;
end $$;

-- Loggen kan leses av dem som har «se_logg» (admin som standard)
drop policy if exists "admin leser logg" on public.audit_log;
create policy "admin leser logg" on public.audit_log for select using (public.has_perm(house_id, 'se_logg'));

-- Bare admin endrer tilganger, rolle og utløp (vanlige brukere kan fortsatt endre eget visningsnavn via set_my_name)
create or replace function public.memberships_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.permissions is distinct from old.permissions or new.role is distinct from old.role or new.expires_at is distinct from old.expires_at)
     and auth.uid() is not null and not is_house_admin(old.house_id) then
    raise exception 'Bare admin kan endre tilganger';
  end if;
  return new;
end $$;
drop trigger if exists memberships_guard on public.memberships;
create trigger memberships_guard before update on public.memberships for each row execute function public.memberships_guard();

-- claim_access gir også tilgangene, så appen kan vise og skjule riktig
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
      'expired', coalesce(m.expires_at <= now(), false),
      'permissions', coalesce(m.permissions, '{}'::jsonb)
    )
    from (select 1) x
    left join memberships m on m.user_id = uid
    left join houses hs on hs.id = m.house_id
  );
end $$;

-- ---------- 1a. Avdelingene får slektskap og pakker ----------
alter table public.departments add column if not exists valid_from   date;
alter table public.departments add column if not exists valid_to     date;
alter table public.departments add column if not exists split_from   uuid references public.departments (id) on delete set null;
alter table public.departments add column if not exists merged_into  uuid references public.departments (id) on delete set null;
alter table public.departments add column if not exists packs        text[];
alter table public.purchase_items add column if not exists department_id uuid references public.departments (id) on delete set null;
alter table public.report_sections add column if not exists dept_name text;

-- Pakker settes én gang ut fra dagens navn; etterpå styres de på avdelingen
update public.departments d set packs = array_remove(array[
    case when lower(d.name) ~ '(kjøkken|kjokken|kantine)' then 'kjokken' end,
    case when lower(d.name) ~ '(søkolog|sokolog)' then 'sokolog' end,
    case when lower(d.name) ~ '(nørd|nord)' then 'nord' end,
    case when lower(d.name) ~ '(drift|vaktmest)' then 'drift' end,
    case when lower(d.name) ~ '(jobb|studie|utdann)' then 'jobb' end
  ], null)
where d.packs is null;

-- Et arkivert navn kan brukes på nytt (unikt bare blant aktive)
alter table public.departments drop constraint if exists departments_house_id_name_key;
create unique index if not exists departments_house_name_active on public.departments (house_id, lower(name)) where not archived;

-- Rapportene slettes ikke lenger sammen med avdelingen (sjekkes ved slutten av setningen, så sletting av hele hus virker)
alter table public.report_sections drop constraint if exists report_sections_department_id_fkey;
alter table public.report_sections add constraint report_sections_department_id_fkey
  foreign key (department_id) references public.departments (id) on delete no action;

-- Struktur (navn, arkiv, pakker, slektskap) krever tilgangen «avdelinger»; undertittel, faste punkter og rekkefølge er åpent som før
create or replace function public.departments_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then
    if not has_perm(new.house_id, 'avdelinger') then raise exception 'Du har ikke tilgang til å opprette avdelinger'; end if;
    new.valid_from := coalesce(new.valid_from, current_date);
  elsif tg_op = 'UPDATE' then
    if (new.name, new.archived, new.packs, new.valid_from, new.valid_to, new.split_from, new.merged_into)
       is distinct from (old.name, old.archived, old.packs, old.valid_from, old.valid_to, old.split_from, old.merged_into)
       and not has_perm(old.house_id, 'avdelinger') then
      raise exception 'Du har ikke tilgang til å endre avdelinger';
    end if;
    if new.archived and not old.archived then new.valid_to := coalesce(new.valid_to, current_date); end if;
    if not new.archived and old.archived then new.valid_to := null; new.merged_into := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists departments_guard on public.departments;
create trigger departments_guard before insert or update on public.departments for each row execute function public.departments_guard();

-- Hva som henger på en avdeling (brukes av sletting, oppdeling og sammenslåing)
create or replace function public.dept_refs(d uuid) returns table (tbl text, id text, kind text, title text)
language sql stable security definer set search_path = public as $$
  select 'meet_items', mi.id, mi.kind,
         coalesce(nullif(mi.data ->> 'title', ''), nullif(mi.data ->> 'name', ''), left(regexp_replace(coalesce(mi.data ->> 'html', mi.data ->> 'text', ''), '<[^>]+>', ' ', 'g'), 80), '')
    from meet_items mi
    join departments dd on dd.id = d and dd.house_id = mi.house_id
   where mi.kind <> 'trash' and mi.data::text like '%' || d::text || '%'
  union all
  select 'purchase_items', p.id::text, p.status, p.name from purchase_items p where p.department_id = d
  union all
  select 'people', pe.id::text, 'ansatt', pe.full_name from people pe where d = any (pe.department_ids)
  union all
  select 'memberships', m.user_id::text, m.role::text, coalesce(m.display_name, m.email) from memberships m where d = any (m.department_ids)
  union all
  select 'report_sections', r.id::text, r.month, coalesce(r.dept_name, '') from report_sections r where r.department_id = d;
$$;
revoke all on function public.dept_refs(uuid) from public, anon, authenticated;

create or replace function public.dept_usage(d uuid) returns table (tbl text, id text, kind text, title text)
language plpgsql stable security definer set search_path = public as $$
declare h uuid;
begin
  select house_id into h from departments where departments.id = d;
  if h is null or not has_perm(h, 'avdelinger') then raise exception 'Ingen tilgang'; end if;
  return query select * from dept_refs(d);
end $$;
revoke all on function public.dept_usage(uuid) from public, anon;
grant execute on function public.dept_usage(uuid) to authenticated;

-- Sletting bare av tomme avdelinger (og når hele huset slettes)
create or replace function public.departments_no_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from houses where id = old.house_id) then return old; end if;
  if exists (select 1 from dept_refs(old.id)) then
    raise exception 'Avdelingen har historikk eller innhold. Arkiver den i stedet.';
  end if;
  return old;
end $$;
drop trigger if exists departments_no_delete on public.departments;
create trigger departments_no_delete before delete on public.departments for each row execute function public.departments_no_delete();

-- ---------- 1b. Rapportene husker navnet ----------
update public.report_sections r set dept_name = d.name from public.departments d where d.id = r.department_id and r.dept_name is null;

create or replace function public.report_sections_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- navnet følger avdelingen for inneværende måned til rapporten er ferdig; deretter er det låst
  if tg_op = 'INSERT' or new.dept_name is null or (not coalesce(old.done, false) and new.month >= to_char(current_date, 'YYYY-MM')) then
    select name into new.dept_name from departments where id = new.department_id;
  end if;
  return new;
end $$;
drop trigger if exists report_sections_name on public.report_sections;
create trigger report_sections_name before insert or update on public.report_sections for each row execute function public.report_sections_name();

-- ---------- 1c. Innkjøp med id ----------
update public.purchase_items p set department_id = d.id
  from public.departments d
 where p.department_id is null and p.department <> '' and d.house_id = p.house_id and lower(d.name) = lower(p.department) and not d.archived;

create or replace function public.purchase_dept() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- appen velger avdeling med navn: byttes navnet, følger id-en etter
  if tg_op = 'UPDATE' and new.department is distinct from old.department and new.department_id is not distinct from old.department_id then
    new.department_id := null;
  end if;
  if new.department_id is null and coalesce(new.department, '') <> '' then
    select id into new.department_id from departments
     where house_id = new.house_id and lower(name) = lower(new.department) and not archived limit 1;
  end if;
  if new.department_id is not null then
    select name into new.department from departments where id = new.department_id;
  end if;
  new.department := coalesce(new.department, '');
  return new;
end $$;
drop trigger if exists purchase_dept on public.purchase_items;
create trigger purchase_dept before insert or update on public.purchase_items for each row execute function public.purchase_dept();

-- Navnet følger med når avdelingen får nytt navn (ferdige og tidligere måneder beholder sitt)
create or replace function public.departments_renamed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.name is distinct from old.name then
    update purchase_items set department = new.name where department_id = new.id;
    -- bare inneværende og kommende måneder; tidligere måneder beholder navnet de hadde
    update report_sections set dept_name = new.name where department_id = new.id and not coalesce(done, false) and month >= to_char(current_date, 'YYYY-MM');
  end if;
  return new;
end $$;
drop trigger if exists departments_renamed on public.departments;
create trigger departments_renamed after update on public.departments for each row execute function public.departments_renamed();

-- ---------- 1d. Logg ----------
-- Loggen hoppes over når hele huset slettes (ellers stoppet loggen slettingen)
create or replace function public.audit_write(h uuid, act text, ent text, eid text, lbl text, flds text[]) returns void
language sql security definer set search_path = public as $$
  insert into audit_log (house_id, user_id, user_name, action, entity, entity_id, label, fields)
  select h, auth.uid(), coalesce((select coalesce(display_name, email) from memberships where user_id = auth.uid() limit 1), ''), act, ent, coalesce(eid, ''), left(coalesce(lbl, ''), 160), coalesce(flds, '{}')
  where exists (select 1 from houses where id = h);
$$;
revoke all on function public.audit_write(uuid, text, text, text, text, text[]) from public, anon, authenticated;
alter table public.audit_log drop constraint if exists audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('opprettet', 'endret', 'slettet', 'så', 'delt opp', 'slått sammen', 'flyttet', 'tilgang'));
drop trigger if exists audit_departments on public.departments;
create trigger audit_departments after insert or update or delete on public.departments for each row execute function public.audit_trg('avdeling');

create or replace function public.memberships_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare f text[];
begin
  f := array_remove(array[
    case when new.role is distinct from old.role then 'rolle' end,
    case when new.expires_at is distinct from old.expires_at then 'utløper' end,
    case when new.department_ids is distinct from old.department_ids then 'avdelinger' end]
    || coalesce((select array_agg('tilgang:' || key) from jsonb_each(new.permissions) where (old.permissions -> key) is distinct from value), '{}'), null);
  if coalesce(array_length(f, 1), 0) > 0 then
    perform audit_write(new.house_id, 'tilgang', 'bruker', new.user_id::text, coalesce(new.display_name, new.email), f);
  end if;
  return new;
end $$;
drop trigger if exists memberships_audit on public.memberships;
create trigger memberships_audit after update on public.memberships for each row execute function public.memberships_audit();

-- ---------- 1e. Flytting, oppdeling og sammenslåing ----------
-- Flytter valgte ting fra én avdeling til en annen. items: {"meet":[{"kind":..,"id":..}], "purchase":[uuid], "people":[uuid], "members":[uuid]}
-- items = null betyr alt.
create or replace function public.dept_move(src uuid, dst uuid, items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare h uuid; n int := 0; c int;
begin
  select house_id into h from departments where id = src;
  if h is null or h <> (select house_id from departments where id = dst) then raise exception 'Ukjent avdeling'; end if;
  if not has_perm(h, 'avdelinger') then raise exception 'Ingen tilgang'; end if;
  if src = dst then return 0; end if;

  update meet_items mi set data = replace(mi.data::text, src::text, dst::text)::jsonb, updated_at = now()
   where mi.house_id = h and mi.data::text like '%' || src::text || '%'
     and (items is null or exists (select 1 from jsonb_array_elements(coalesce(items -> 'meet', '[]')) e
                                    where e ->> 'kind' = mi.kind and e ->> 'id' = mi.id));
  get diagnostics c = row_count; n := n + c;

  update purchase_items set department_id = dst
   where department_id = src and (items is null or id::text in (select jsonb_array_elements_text(coalesce(items -> 'purchase', '[]'))));
  get diagnostics c = row_count; n := n + c;

  update people set department_ids = (select coalesce(array_agg(distinct x), '{}') from unnest(array_replace(department_ids, src, dst)) x)
   where src = any (department_ids) and (items is null or id::text in (select jsonb_array_elements_text(coalesce(items -> 'people', '[]'))));
  get diagnostics c = row_count; n := n + c;

  update memberships set department_ids = (select coalesce(array_agg(distinct x), '{}') from unnest(array_replace(department_ids, src, dst)) x)
   where house_id = h and src = any (department_ids) and (items is null or user_id::text in (select jsonb_array_elements_text(coalesce(items -> 'members', '[]'))));
  get diagnostics c = row_count; n := n + c;

  if items is null then update invitations set department_id = dst where department_id = src; end if;
  perform audit_write(h, 'flyttet', 'avdeling', dst::text, (select name from departments where id = dst), array['fra:' || (select name from departments where id = src), 'antall:' || n]);
  return n;
end $$;
revoke all on function public.dept_move(uuid, uuid, jsonb) from public, anon;
grant execute on function public.dept_move(uuid, uuid, jsonb) to authenticated;

-- Del opp: lager en ny avdeling fra src, gir eventuelt src nytt navn, og flytter det som er valgt.
-- Historikken (månedsrapportene) blir hos src.
create or replace function public.dept_split(src uuid, new_name text, new_subtitle text, new_packs text[], src_name text, src_packs text[], items jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid; s record; nid uuid;
begin
  select * into s from departments where id = src;
  h := s.house_id;
  if h is null or not has_perm(h, 'avdelinger') then raise exception 'Ingen tilgang'; end if;
  if coalesce(trim(new_name), '') = '' then raise exception 'Den nye avdelingen må ha et navn'; end if;
  if coalesce(trim(src_name), '') <> '' and src_name <> s.name then
    update departments set name = trim(src_name) where id = src;
  end if;
  if src_packs is not null then update departments set packs = src_packs where id = src; end if;
  insert into departments (house_id, name, subtitle, sort, fixed_blocks, packs, split_from, valid_from)
  values (h, trim(new_name), coalesce(new_subtitle, ''), s.sort + 1, s.fixed_blocks, coalesce(new_packs, '{}'), src, current_date)
  returning id into nid;
  perform dept_move(src, nid, coalesce(items, '{}'::jsonb));
  perform audit_write(h, 'delt opp', 'avdeling', src::text, s.name, array['ny:' || trim(new_name)]);
  return nid;
end $$;
revoke all on function public.dept_split(uuid, text, text, text[], text, text[], jsonb) from public, anon;
grant execute on function public.dept_split(uuid, text, text, text[], text, text[], jsonb) to authenticated;

-- Slå sammen: alt i bruk flyttes fra src til dst, src arkiveres med «slått sammen med».
create or replace function public.dept_merge(src uuid, dst uuid) returns int
language plpgsql security definer set search_path = public as $$
declare h uuid; n int; p text[];
begin
  select house_id into h from departments where id = src;
  if h is null or not has_perm(h, 'avdelinger') then raise exception 'Ingen tilgang'; end if;
  n := dept_move(src, dst, null);
  select array(select distinct unnest(coalesce(a.packs, '{}') || coalesce(b.packs, '{}'))) into p
    from departments a, departments b where a.id = dst and b.id = src;
  update departments set packs = p where id = dst;
  update departments set archived = true, merged_into = dst, valid_to = current_date where id = src;
  perform audit_write(h, 'slått sammen', 'avdeling', dst::text, (select name from departments where id = dst), array['med:' || (select name from departments where id = src)]);
  return n;
end $$;
revoke all on function public.dept_merge(uuid, uuid) from public, anon;
grant execute on function public.dept_merge(uuid, uuid) to authenticated;
