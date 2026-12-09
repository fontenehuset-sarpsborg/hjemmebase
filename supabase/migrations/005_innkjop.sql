-- Innkjøp: felles innkjøpsliste med budsjett, ønsker fra QR-skjema og en offentlig ønskeliste.
-- Kjør i Supabase › SQL Editor.
--
-- Tilgang:
--   * Innloggede i huset ser og endrer listen og budsjettet.
--   * Uten innlogging kan man bare sende inn et ønske (submit_wish), lese den offentlige ønskelisten
--     (public_wishlist: bare offentlig navn, bilde og prioritet) og sende en kontaktmelding (submit_wish_contact).

create table if not exists public.purchase_items (
  id                uuid primary key default gen_random_uuid(),
  house_id          uuid not null references public.houses(id) on delete cascade,
  status            text not null default 'aktiv' check (status in ('ny', 'aktiv', 'kjopt', 'avvist')),
  name              text not null check (length(name) between 1 and 300),
  description       text not null default '',            -- «Begrunnelse»
  price_ex          numeric(12,2) check (price_ex >= 0),   -- enhetspris eks. mva (kan mangle på ønsker fra QR)
  original_price_ex numeric(12,2) check (original_price_ex >= 0),
  quantity          integer not null default 1 check (quantity >= 1),
  priority          integer not null default 5 check (priority between 1 and 10),
  department        text not null default '',
  proposed_by       text not null default '',
  updated_by        text not null default '',
  image_url         text not null default '',
  product_url       text not null default '',
  selected          boolean not null default false,
  public_show       boolean not null default false,        -- vises på den offentlige ønskelisten
  public_name       text not null default '',              -- f.eks. «Videokamera»
  public_note       text not null default '',              -- kort, valgfri linje på ønskelisten
  legacy_id         text,                                   -- id fra den gamle innkjøpsportalen (import)
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists purchase_items_house on public.purchase_items (house_id, status);
create unique index if not exists purchase_items_legacy on public.purchase_items (house_id, legacy_id) where legacy_id is not null;

create table if not exists public.purchase_budget (
  house_id uuid primary key references public.houses(id) on delete cascade,
  amount   numeric(12,2) not null default 0 check (amount >= 0),
  settings jsonb not null default '{}'::jsonb,               -- f.eks. kontakt-e-post og tekst for ønskelisten
  updated_at timestamptz not null default now()
);

create table if not exists public.purchase_contacts (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.houses(id) on delete cascade,
  name       text not null default '',
  contact    text not null default '',                     -- e-post eller telefon
  message    text not null default '',
  item_ids   uuid[] not null default '{}',
  handled    boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.purchase_items enable row level security;
alter table public.purchase_budget enable row level security;
alter table public.purchase_contacts enable row level security;
revoke all on public.purchase_items, public.purchase_budget, public.purchase_contacts from anon;
grant select, insert, update, delete on public.purchase_items, public.purchase_budget, public.purchase_contacts to authenticated;

create policy "medlemmer: innkjøp" on public.purchase_items for all
  using (public.is_member(house_id)) with check (public.is_member(house_id));
create policy "medlemmer: budsjett" on public.purchase_budget for all
  using (public.is_member(house_id)) with check (public.is_member(house_id));
create policy "medlemmer: henvendelser" on public.purchase_contacts for all
  using (public.is_member(house_id)) with check (public.is_member(house_id));

create or replace function public.purchase_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists purchase_items_touch on public.purchase_items;
create trigger purchase_items_touch before update on public.purchase_items for each row execute function public.purchase_touch();
drop trigger if exists purchase_budget_touch on public.purchase_budget;
create trigger purchase_budget_touch before update on public.purchase_budget for each row execute function public.purchase_touch();

-- Bilder lastet opp i Kontor
insert into storage.buckets (id, name, public) values ('innkjop', 'innkjop', true) on conflict (id) do nothing;
drop policy if exists "innkjøp-bilder leses" on storage.objects;
create policy "innkjøp-bilder leses" on storage.objects for select using (bucket_id = 'innkjop');
drop policy if exists "innkjøp-bilder lastes opp" on storage.objects;
create policy "innkjøp-bilder lastes opp" on storage.objects for insert
  with check (bucket_id = 'innkjop' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "innkjøp-bilder endres" on storage.objects;
create policy "innkjøp-bilder endres" on storage.objects for update
  using (bucket_id = 'innkjop' and public.is_member(((storage.foldername(name))[1])::uuid));

-- ---------- uten innlogging ----------
-- Ønske fra QR-skjemaet. Havner som «ny» og må godkjennes i Kontor.
create or replace function public.submit_wish(h uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid; recent int;
  price numeric := nullif(p ->> 'price_ex', '')::numeric;
  url text := coalesce(trim(p ->> 'product_url'), '');
  img text := coalesce(trim(p ->> 'image_url'), '');
begin
  if not exists (select 1 from houses where id = h) then raise exception 'Ukjent hus'; end if;
  if length(coalesce(trim(p ->> 'name'), '')) not between 1 and 300 then raise exception 'Skriv hva du ønsker (maks 300 tegn)'; end if;
  if length(coalesce(p ->> 'description', '')) > 3000 or length(coalesce(p ->> 'proposed_by', '')) > 100
     or length(url) > 1000 or length(img) > 1000 then raise exception 'Teksten er for lang'; end if;
  if url <> '' and url !~* '^https?://' then raise exception 'Lenken må starte med https://'; end if;
  if img <> '' and img !~* '^https?://' then img := ''; end if;
  if price is not null and (price < 0 or price > 10000000) then raise exception 'Ugyldig pris'; end if;
  select count(*) into recent from purchase_items where house_id = h and status = 'ny' and created_at > now() - interval '10 minutes';
  if recent >= 30 then raise exception 'Mange ønsker på kort tid – prøv igjen litt senere'; end if;
  insert into purchase_items (house_id, status, name, description, price_ex, quantity, priority, department, proposed_by, product_url, image_url)
  values (h, 'ny', trim(p ->> 'name'), coalesce(p ->> 'description', ''), price,
          greatest(1, least(999, coalesce(nullif(p ->> 'quantity', '')::int, 1))), 5,
          left(coalesce(p ->> 'department', ''), 100), trim(coalesce(p ->> 'proposed_by', '')), url, img)
  returning id into new_id;
  return new_id;
end $$;

-- Den offentlige ønskelisten: bare enkelt navn, bilde og prioritet. Ingen pris, begrunnelse eller navn på personer.
create or replace function public.public_wishlist(h uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', hs.name,
    'logo', hs.logos ->> 'primar',
    'intro', coalesce((select b.settings ->> 'wishIntro' from purchase_budget b where b.house_id = hs.id), ''),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', coalesce(nullif(i.public_name, ''), i.name),
                         'note', i.public_note, 'image', i.image_url, 'priority', i.priority) order by i.priority desc, i.created_at)
                       from purchase_items i where i.house_id = hs.id and i.status = 'aktiv' and i.public_show), '[]'::jsonb))
  from houses hs where hs.id = h;
$$;

-- «Ta kontakt» fra ønskelisten
create or replace function public.submit_wish_contact(h uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare recent int; ids uuid[];
begin
  if not exists (select 1 from houses where id = h) then raise exception 'Ukjent hus'; end if;
  if length(coalesce(trim(p ->> 'name'), '')) not between 1 and 150 then raise exception 'Skriv navnet ditt'; end if;
  if length(coalesce(trim(p ->> 'contact'), '')) not between 3 and 200 then raise exception 'Skriv e-post eller telefon, så vi kan svare'; end if;
  if length(coalesce(p ->> 'message', '')) > 3000 then raise exception 'Meldingen er for lang'; end if;
  select count(*) into recent from purchase_contacts where house_id = h and created_at > now() - interval '10 minutes';
  if recent >= 20 then raise exception 'Mange henvendelser på kort tid – prøv igjen litt senere'; end if;
  select coalesce(array_agg(i.id), '{}') into ids from purchase_items i
    where i.house_id = h and i.public_show and i.id::text in (select jsonb_array_elements_text(coalesce(p -> 'items', '[]'::jsonb)));
  insert into purchase_contacts (house_id, name, contact, message, item_ids)
  values (h, trim(p ->> 'name'), trim(p ->> 'contact'), coalesce(p ->> 'message', ''), ids);
end $$;

grant execute on function public.submit_wish(uuid, jsonb) to anon, authenticated;
grant execute on function public.public_wishlist(uuid) to anon, authenticated;
grant execute on function public.submit_wish_contact(uuid, jsonb) to anon, authenticated;
