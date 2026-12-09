-- Tilbakemeldinger fra den flytende lyspæren (midlertidig, bare superadmin).
-- Kjør i Supabase › SQL Editor.
create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid not null default auth.uid(),
  user_name   text,
  house_id    uuid references public.houses(id) on delete set null,
  status      text not null default 'ny' check (status in ('ny', 'spørsmål', 'løst')),
  scope       text,            -- 'her' | 'alle' | 'usikker'
  text        text not null check (length(text) between 1 and 4000),
  route       text,            -- f.eks. #/moter/m/abc/live
  context     jsonb,           -- side, seksjon, sak, skjermstørrelse …
  element     jsonb,           -- tekst, selektor, plassering
  shot        text,            -- lite JPEG-bilde (data-URL) av området
  answer      text             -- svar/spørsmål fra Claude
);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon;
grant select, insert, update, delete on public.feedback to authenticated;
create policy "superadmin: alt med tilbakemeldinger" on public.feedback
  for all using (public.is_superadmin()) with check (public.is_superadmin());
