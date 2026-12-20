-- Hjelpefunksjon for RLS-testen (lages av setup.sh i den lokale testdatabasen, aldri i produksjonen).
-- rls_test.try(op, sql) kjører én operasjon som den rollen som er satt (set role + request.jwt.claims),
-- og ruller den alltid tilbake. Svar:
--   ok:<antall rader>        – operasjonen gikk (for les: antall rader rollen ser; for skriv/endre/slett: berørte rader)
--   feil:<sqlstate>:<tekst>  – databasen nektet (42501 = mangler rettighet/RLS, P0001 = stoppet av trigger) eller annen feil
create schema if not exists rls_test;
grant usage on schema rls_test to anon, authenticated, service_role;

create or replace function rls_test.try(op text, q text) returns text
language plpgsql security invoker as $$
declare n bigint;
begin
  begin
    if op = 'les' then
      execute 'select count(*) from (' || q || ') x' into n;
    else
      execute q;
      get diagnostics n = row_count;
    end if;
    raise exception using errcode = 'P0099', message = n::text;   -- rull tilbake det som ble gjort
  exception
    when sqlstate 'P0099' then return 'ok:' || sqlerrm;
    when others then return 'feil:' || sqlstate || ':' || replace(sqlerrm, E'\n', ' ');
  end;
end $$;
grant execute on function rls_test.try(text, text) to anon, authenticated, service_role;
