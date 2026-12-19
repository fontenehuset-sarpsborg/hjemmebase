# UX-agenter: test av brukeropplevelsen

Kontor skal kunne læres av hvem som helst, også de som ikke er vant med data. Dette oppsettet lar Claude gå gjennom appen som ulike typer brukere og komme med konkrete forbedringer.

## Slik kjøres det
1. **Ta skjermbilder og mål** (fra repo-roten):
   ```
   python3 tools/ux/run.py --out tools/ux/out
   ```
   Går gjennom vanlige oppgaver (lage oppgave, legge igjen beskjed, handleliste, tavla …) som admin, ansatt og medlem, på mobil og PC, mot en falsk Supabase med oppdiktede data. Resultat: `tools/ux/out/index.html` (bildegalleri) og `report.json`. Mappen `out/` sjekkes ikke inn.
2. **Be Claude kjøre agentene**, for eksempel: «Kjør UX-agentene på tools/ux/out». Claude starter én `ux-tester`-agent (`.claude/agents/ux-tester.md`) per persona under, og slår funnene sammen til en rapport i `docs/ux/UX-RAPPORT-<dato>.md` med en prioritert liste.
3. **Velg hva som skal fikses.** Rapporten er forslag; Håkon bestemmer.

Kjør gjerne på nytt etter en større endring, og sammenlign med forrige rapport.

## Personaene
Oppdiktede personer. De beskriver erfaring og situasjon, aldri helse eller diagnoser.

### 1. Randi, 61 – medlem, mobil
Har vært medlem i mange år og er trygg på huset, men ikke på data. Bruker telefonen til SMS, Facebook og bilder. Har lesebriller, og små knapper er vanskelige å treffe. Kjenner ikke engelske ord eller fagord, og blir usikker når det skjer noe uventet. Er redd for å «ødelegge noe» og trykker heller ikke enn å prøve.
Vil: se hva som skjer i dag, legge igjen en beskjed, se tavla, melde inn en sak til husmøtet.

### 2. Ahmed, 34 – ny ansatt (første uke), PC og mobil
Vant med smarttelefon og vanlige apper, men har aldri brukt et fagsystem. Norsk er andrespråket hans: han forstår godt, men lange setninger og sammensatte ord tar tid. Vil gjerne gjøre ting riktig og spør heller enn å gjette.
Vil: finne sine oppgaver, lage en oppgave til en kollega, finne en kontakt, skrive avdelingens tekst til månedsrapporten, legge inn en avtale.

### 3. Turid, 55 – daglig leder, PC
Travel, bruker Outlook og Word hver dag. Vil ha oversikt raskt og liker ikke å lete. Tenker på personvern og på at nye ansatte og medlemmer skal komme raskt i gang. Har lite tålmodighet med ting som ser rotete ut eller har mange valg.
Vil: få oversikt over huset på Hjem, se oppgaver og frister, månedsrapporten, møter, vurdere om Kontor er lett nok å lære bort.

### 4. Jonas, 24 – medlem i resepsjonen, felles PC
Rask og vant med spill og mobil, men blir lett distrahert og mister tråden når det er mange valg eller lange skjema. Bruker en felles innlogging (kontor@) ved resepsjonen, så Kontor vet ikke hvem han er.
Vil: legge igjen en beskjed, sette noe på tavla, lage en handleliste, se kalenderen.

### 5. Tilgjengelighet og design – fagperson
Ikke en bruker, men en UX-designer som ser på helheten: kontrast og tekststørrelse (WCAG 2.2 AA), trykkflater, knapper uten navn, felt uten etikett, samme mønster overalt, visuell ro og hierarki. Bruker målingene i `report.json` mest.

## Legge til flere oppgaver eller personaer
- Oppgaver: lista `TASKS` øverst i `tools/ux/run.py` (steg som «trykk på det som står», så det tester om ting er lette å finne).
- Ord som kan være vanskelige: `tools/ux/jargon.txt`.
- Eksempeldata: `tools/ux/seed.js` (bare oppdiktede navn).
- Personaer: nytt avsnitt her; agenten leser denne fila.
