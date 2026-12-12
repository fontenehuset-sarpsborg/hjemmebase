# Avdelinger i Kontor

Bygget 12. desember 2026. Migrasjon: `016_personer_tilgang_avdelinger.sql`.

## Slik henger det sammen
- Hver avdeling (tabellen `departments`) får en side på `#/avd/<id>` med kort, kalt moduler.
- Hvilke moduler en avdeling får første gang, avgjøres av navnet: kjøkken, søkolog, nørd, drift eller jobb/studie. En avdeling som heter «Kjøkken og drift» får begge settene.
- Avdelingsadmin (eller husadmin) endrer moduler og rekkefølge under **Tilpass**. Det lagres i `meet_settings` → `depts[<id>]`.
- Hver person kan skjule moduler for seg selv. Det lagres bare i nettleseren.
- **Avdelingskort** viser folk som er koblet til avdelingen, og hvem som er avdelingsadmin.
- **Tildel møter og besøk** (bare admin) viser frie møter og Teams-møter uten avdeling, og besøk uten vert.

## Moduler
| Modul | Innhold |
|---|---|
| kalender | denne uka fra kalenderen og ukesmenyen |
| oppgaver, notater, møter, prosjekter, kontakter | filtrert på avdelingen |
| personer | folk i avdelingen (personkort) |
| innkjøp | ønsker for avdelingen; «Legg til» setter avdelingen automatisk |
| oppskrifter, ukesmeny | Kjøkken (`js/kitchen.js`) |
| soknader | Søkologene (`js/grants.js`) |
| some, besok, podcast, nettside | Nørds |
| feil | Drift (`js/faults.js`) |

## Personkort og tilgang
- **Personkort:** finnes for hver ansatt-e-post, under Kontakter › Ansatte. Private telefonnumre og e-poster ligger i en egen tabell (`people_private`) som bare ansatte kan lese.
- **Medlem (midlertidig):** gis med utløpsdato ved invitasjon eller under Brukere.
  - Medlemmet slipper inn selv uten @fontenehusetsarpsborg-adresse.
  - Medlemmet kan lese og skrive, men kan ikke slette noe. Det er sperret i databasen.
  - Etter utløpsdatoen stenges tilgangen.
- **Logg (`audit_log`):** registrerer hvem som opprettet, endret eller åpnet et personkort eller besøkskort, og når.
  - Bare navnet på feltet lagres, aldri innholdet.
  - Bare admin kan lese loggen.
  - Samme person som åpner samme kort, logges høyst én gang per 10 minutter.

## Feil og mangler
- Skjemaet er offentlig og trenger ingen innlogging. Det har tittel, rom, bilde (valgfritt), beskrivelse, prioritet 1–5 og «registrert av».
- QR-koden lages lokalt i nettleseren. Plakat kan skrives ut for hele huset eller én per rom.
- Skjemaet tar imot høyst 30 innsendinger i timen per hus.

## Ikke bygget – og hvorfor
- **Passordliste:** et delt passord i en nettapp er en risiko vi ikke bør ta selv. Anbefalt: Bitwarden (gratis for små lag, eller rabatt for ideelle organisasjoner). Alternativet er kryptering i nettleseren med et felles hovedpassord, men det kan ikke gjenopprettes hvis det glemmes.
- **«Prosjektversjon»:** uklart hva som menes. Må avklares.
- **E-posthistorikk fra Outlook på kontakter:** krever tillatelsen Mail.Read og en egen RBAC-gruppe i Exchange, tilsvarende kalenderen. Lagres i så fall bare som emne, dato og retning.
- **SoMe-statistikk:** Meta og TikTok krever en godkjent app. Det er gratis, men tar tid. Foreløpig føres «dager siden siste post» for hånd.
- **Norsk produktkatalog for allergener:** Kassalapp og Matvaretabellen krever API-nøkkel og et lite mellomledd (Edge Function). Foreløpig foreslås allergener ut fra ingrediensnavnet, og de kan rettes for hånd.
- **Personlig dashbord:** foreløpig kan hver person bare skjule moduler, ikke legge til egne.

## Endre avdelinger (017)
- Siden **Endre avdelinger** (menyen under Avdelinger) krever tilgangen «Endre avdelinger». Admin har den som standard.
- **Endre:** navn, undertittel og funksjonspakker. Nytt navn gjelder fra denne måneden.
- **Del opp:** lag en ny avdeling, gi eventuelt den gamle nytt navn, og huk av hva som skal flyttes. Kontor foreslår ut fra ordene i titlene. Månedsrapportene blir hos den gamle.
- **Slå sammen:** alt i bruk flyttes; den ene arkiveres med «slått sammen med …».
- **Arkiver / gjenopprett / slett:** bare helt tomme avdelinger kan slettes.
- Månedsrapporten og PDF-en viser avdelingene som fantes den måneden, med navnet de hadde.

## Fjerne
Avdelingssidene er et tillegg. For å fjerne dem:
1. Ta bort ruten `avd` og menygruppen «Avdelinger» i `js/app.js`. Linjene er merket `AVDELINGER`.
2. Slett filene `dept.js`, `deptadmin.js`, `kitchen.js`, `grants.js`, `faults.js`, `qr.js` og `dept.css`.

Tabellene `faults` og `fault_rooms` kan slettes uten å påvirke resten.
