-- Invitasjoner med navn og hovedgruppe (avdeling). Når personen logger inn første gang,
-- får de navnet og avdelingen med en gang. Kjør i Supabase › SQL Editor.
alter table public.invitations add column if not exists display_name text;
alter table public.invitations add column if not exists department_id uuid references public.departments(id) on delete set null;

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
    select * into inv from invitations where email = mail and accepted_at is null order by created_at desc limit 1;
    if found then
      insert into memberships (user_id, house_id, role, email, display_name, department_ids)
      values (uid, inv.house_id, inv.role, mail, nullif(trim(inv.display_name), ''),
              case when inv.department_id is null then '{}'::uuid[] else array[inv.department_id] end);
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

-- Alle i huset kan sende tilbakemelding (f.eks. fra referatsiden). Bare superadmin kan lese dem.
drop policy if exists "medlemmer sender tilbakemelding" on public.feedback;
create policy "medlemmer sender tilbakemelding" on public.feedback for insert
  with check (house_id is not null and public.is_member(house_id));
