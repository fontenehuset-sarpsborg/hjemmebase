-- Fjerner pushvarsler (029). Slett også Edge Function «Push» og js/push.js-koblingene (se PUSH.md).
drop table if exists public.push_subs;
drop table if exists public.push_keys;
