-- 029: Pushvarsler (tillegg, se PUSH.md). Fjernes med 029_push_fjern.sql.
-- Bare Edge Function «Push» (service role) leser og skriver her; nettleseren har ingen tilgang.

-- Enhetene som har slått på varsler (én rad per nettleser/telefon)
create table if not exists public.push_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  house_id uuid not null references public.houses(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id, house_id);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;

-- VAPID-nøkkelparet (lages av funksjonen første gang; den private nøkkelen forlater aldri serveren)
create table if not exists public.push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_jwk jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;
