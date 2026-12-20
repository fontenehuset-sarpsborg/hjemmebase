# RLS-test (tilgangsregler i databasen)

Tester at databasens tilgangsregler (Row Level Security) gjør det CLAUDE.md lover: hvem som kan **lese, skrive, endre og slette** hva.
Alt kjøres **lokalt** mot en egen testdatabase med oppdiktede data. Produksjonen røres aldri.

## Kjør
```
bash tools/rls/run.sh                 # tabellen i terminalen
bash tools/rls/run.sh --md /tmp/rls.md   # også som Markdown (til rapporter)
```
Krever lokal PostgreSQL 16 (startes av skriptet om den står stille) og Python 3. Avslutter med kode 1 hvis noe ikke er som forventet.

## Hva som skjer
1. `setup.sh` lager databasen `kontor_rls` på nytt og kjører
   - `shim.sql`: det minste av Supabase som migrasjonene trenger (rollene `anon`/`authenticated`/`service_role`, `auth.uid()`/`auth.role()`/`auth.jwt()` som leser `request.jwt.claims`, `storage`, `vault`, `cron`, publikasjonen `supabase_realtime` og Supabase sine standardrettigheter i `public`),
   - alle `supabase/migrations/NNN_*.sql` i rekkefølge (ikke `*_fjern.sql`; linjene `create extension pg_cron/pg_net` tas bort fordi de ikke finnes lokalt),
   - `test.sql` (hjelpefunksjonen `rls_test.try`) og `seed.sql` (oppdiktede data: ett hus, et annet hus, avdelinger og én rad i hver sensitiv tabell/type).
2. `test.py` logger inn som hver rolle (`set role authenticated` + `request.jwt.claims`, som PostgREST), prøver hver operasjon, ruller alltid tilbake og sammenligner med forventningen.

Rollene: admin, ansatt (`member`), midlertidig medlem (`medlem` med utløpsdato), utløpt midlertidig medlem, fellesbrukeren `kontor@eksempel.no` (`member`), admin i et annet hus, og `anon` (ikke innlogget).

## Legge til en test
Ny tabell eller ny `kind` i `meet_items`: legg en linje i `CASES` i `test.py` (`mi(...)` for typer i møtelageret, `tbl(...)` for tabeller) med hvem som skal ha lov (`ADMIN`, `STAFF`, `MEMBER`, `NONE`), og en rad i `seed.sql` så det finnes noe å lese.

«Tillatt» betyr at operasjonen gikk og traff minst én rad. «Nektet» betyr at databasen avviste (42501/RLS eller en trigger) eller at reglene skjulte radene (0 rader).
