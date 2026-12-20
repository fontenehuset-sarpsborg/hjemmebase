#!/usr/bin/env bash
# Kjører hele RLS-testen lokalt: lager testdatabasen på nytt og prøver alle roller mot alle sensitive data.
#   bash tools/rls/run.sh            – skriver tabellen i terminalen
#   bash tools/rls/run.sh --md f.md  – skriver også tabellen som Markdown til f.md
# Avslutter med kode 1 hvis noe ikke er som forventet. Rører ALDRI produksjonen.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
bash "$HERE/setup.sh" > /dev/null
python3 "$HERE/test.py" "$@"
