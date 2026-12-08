# Hjemmebase

Felles verktøy for fontenehus: månedsrapport nå, og møter og innsjekk etter hvert.

- **Adresse:** https://kontor.fontenehusetsarpsborg.no
- **Teknikk:** Statisk nettside (GitHub Pages) + Supabase (database og innlogging i EU). Ingen byggesteg: filene her er nettsiden.
- **Oppsett:** se [OPPSETT.md](OPPSETT.md)

## Grunnregler
1. **Alt tilhører ett hus.** Databasen selv (Row Level Security) hindrer at noen ser eller endrer et annet hus sine data.
2. **Roller:** superadmin (hele tjenesten), admin (sitt hus) og bruker.
3. **Tilgang:** via invitasjon, eller automatisk via husets eget e-postdomene. Vanlige e-posttjenester (Gmail o.l.) kan aldri være husdomene.
4. **Ingen navn på medlemmer** lagres her. Tall fra WinOrg kommer bare som summer.
5. **Hus-spesifikt er innstillinger, ikke kode** (avdelinger, faste punkter og domener).

## Struktur
```
index.html              inngangen
css/app.css             utseende
js/config.js            offentlig Supabase-adresse og -nøkkel
js/api.js               all kontakt med databasen
js/app.js               innlogging, hjem, folk og tilgang, alle hus
js/report.js            månedsrapporten
supabase/migrations/    databaseoppsett (kjøres i Supabase SQL Editor)
extension/              Chrome-utvidelsen (henter tall fra WinOrg)
download/               ferdig pakket utvidelse – pakk på nytt etter endringer:
                        cd extension && zip -r ../download/fontenehus-utvidelse.zip . -x '.*'
```
