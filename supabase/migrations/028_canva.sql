-- 028 Canva (TILLEGG, fjernes med 028_canva_fjern.sql). Se CANVA.md.
-- Hver person kobler sin egen Canva-konto til Kontor én gang. Her ligger tilgangsnøklene og den korte
-- innloggingen som pågår (state + PKCE-verifier). Bare serverfunksjonen «Canva» (service_role) slipper til.
create table if not exists public.canva_tokens (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  house_id       uuid not null references public.houses(id) on delete cascade,
  access_token   text,
  refresh_token  text,
  expires_at     timestamptz,
  pending_state  text,
  pending_verifier text,
  pending_at     timestamptz,
  return_to      text,
  updated_at     timestamptz not null default now()
);
create index if not exists canva_tokens_state on public.canva_tokens (pending_state);
alter table public.canva_tokens enable row level security;
revoke all on public.canva_tokens from anon, authenticated;
-- ingen policyer: bare service_role slipper til
