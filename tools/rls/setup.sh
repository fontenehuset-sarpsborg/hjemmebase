#!/usr/bin/env bash
# Lager den lokale testdatabasen kontor_rls på nytt: shim + alle migrasjoner i rekkefølge + oppdiktede testdata.
# Rører ALDRI produksjonen. Kjøres fra hvor som helst:  bash tools/rls/setup.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
DB="${KONTOR_RLS_DB:-kontor_rls}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Start PostgreSQL 16 om den ikke går
if command -v pg_lsclusters >/dev/null && ! pg_lsclusters | grep -q "16 *main.*online"; then
  pg_ctlcluster 16 main start
fi

psql_pg() { if [ "$(id -un)" = postgres ]; then psql "$@"; else su postgres -c "psql $(printf '%q ' "$@")"; fi; }

psql_pg -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB"

run() {  # run <fil> : kjører en SQL-fil (kopieres til /tmp så postgres-brukeren kan lese den)
  local f="$1" name; name="$(basename "$f")"
  # pg_cron og pg_net finnes ikke lokalt – shim.sql har laget det migrasjonene bruker
  sed -E '/create extension if not exists (pg_cron|pg_net)/Id' "$f" > "$TMP/$name"
  chmod 644 "$TMP/$name"; chmod 755 "$TMP"
  if ! out="$(psql_pg -q -X -v ON_ERROR_STOP=1 -o /dev/null -d "$DB" -f "$TMP/$name" 2>&1)"; then
    echo "FEIL i $name:"; echo "$out"; exit 1
  fi
  echo "$out" | grep -v -E '^(NOTICE|WARNING:.*wal_level|$)' | grep -v 'does not exist, skipping' || true
  echo "  ok  $name"
}

echo "Database: $DB"
run "$HERE/shim.sql"
for f in $(ls "$ROOT"/supabase/migrations/[0-9][0-9][0-9]_*.sql | sort); do
  case "$f" in *_fjern.sql) continue ;; esac
  run "$f"
done
run "$HERE/test.sql"
run "$HERE/seed.sql"
echo "Ferdig: $DB er klar. Kjør tools/rls/run.sh for testen."
