# Før designoverhaulen

Vedtatt 12. desember 2026. Dette er grunnmuren som bygges før designpiloten, så designet ikke må tegnes om senere.

## Rekkefølge
0. **Avdelinger som tåler endring** – ferdig 12.12 (`017`):
   - Det som henger sammen med en avdeling, skal peke på avdelingens id, ikke navnet. Innkjøp bruker i dag navnet og flyttes over.
   - Historiske månedsrapporter får en fast kopi av avdelingsnavnet slik det var den måneden.
   - En avdeling med historikk kan bare arkiveres, ikke slettes. I dag sletter databasen rapportene når en avdeling slettes; det sperres.
   - Funksjonspakkene (Kjøkken, Drift, Søknader osv.) velges på avdelingskortet, ikke ut fra navnet.
   - Verktøy for daglig leder og systemadmin: ny, gi nytt navn, del opp (velg hva som flyttes), slå sammen og arkiver.
   - Sammenhengen lagres (`split_from`, `merged_into`, gyldig fra og til), så statistikk over tid kan følge en avdeling gjennom endringer.
   - Alt logges.
1. **Tilganger per bruker** – ferdig 12.12 (`017`). Fanen «Admin» på personkortet får brytere for tilganger, blant annet «Lås dashbord» (for felleskontoen i resepsjonen).
2. **Oppskrift for widgets** – ferdig 12.12 (`018`, `js/widgets.js`, `js/mydash.js`). Dashbordet har ingen egne funksjoner, bare widgets som henter data fra modulene.
   - Hver widget har tittel, tillatte størrelser og en kilde.
   - Avdelingssidene bygges av de samme widgetene.
   - Oppsettet er personlig, med en standard per rolle eller avdeling, og kan låses.
3. **Sett på tavla** – ferdig 12.12 (`018`, `js/board.js`). Oppgaver, møter og aktiviteter kan merkes med tavledato, valgfritt klokkeslett og prioritet (vises med varseltrekant). Oppgaver kan slås av og på i kalenderen; de er av som standard.
4. **Søknader og prosjektfaser** – ferdig 12.12 (se under).
5. **Bedrifter som egne kort** – ferdig 12.12 (`js/orgs.js`) med kontaktpersoner under seg (punkt 1 i MOT-1.0).

Deretter: designpilot på dashbordet, så opprydding i CSS og utrulling side for side. Nye funksjoner fryses mens CSS ryddes.

## Avgjørelser
- **Steg i en søknad er oppgaver**, og de kommer fra **søknadsmaler** som daglig leder setter opp selv under Oppsett.
  - En mal er en liste med steg. Hvert steg har en tittel og en frist: ingen, «X dager før søknadsfristen» eller «X dager etter forrige steg».
  - Forslag til maler som ligger klare:
    - **Stiftelse eller fond:** Les kriterier og frist · Avklar beløp med daglig leder · Samle vedlegg (budsjett, regnskap, vedtekter) · Skriv utkast · Gjennomlesing · Send og lagre kvittering · Etterspør status (+4 uker)
    - **Kommune eller offentlig tilskudd:** som over, pluss Sjekk rapport fra i fjor og Lever rapport (etter prosjektslutt)
    - **Liten gave eller sponsor:** Ta kontakt · Send kort forespørsel · Følg opp (+2 uker) · Takk
  - Ved innvilget legges stegene Takk, Registrer beløp og Rapporter bruk til. Ved avslag legges Be om tilbakemelding til.
  - Man kan alltid legge til egne steg i en søknad. Frist er valgfri, og et lite klokkesymbol ved innføring legger til tid.
  - I søknaden vises stegene som en enkel sjekkliste og krever ikke alle oppgavefelt. Klikk på tittelen åpner oppgavepopupen med notat og personer.
  - Siden stegene er oppgaver, kommer de med på tavla, i varsler og på dashbordet.
- **Status på en søknad** følger stegene: Idé · Under arbeid · Sendt · Venter på svar · Innvilget · Avslått · Rapportert.
- **Søknader** får også et arkiv over hvor man kan søke: beløp fra–til (tomt «til» betyr fast sum), kriterier, interne notater, vedlegg (lenke til OneDrive) og kontaktperson fra kontaktsystemet. En oppføring i arkivet gjøres om til en aktiv søknad.
- **Prosjekter får faser**, ikke to prosjekttyper. En oppgave kan høre til en fase. Neste fase vises når forrige er ferdig, eller når noen slår den på.

## I designfasen
- faner på person-, bedrifts-, prosjekt- og søknadskort
- popup-kort for personer og oppgaver
- brødsmulesti under headeren
- høyreklikkmeny med «Sett på tavla»
- møter som faner (planlegging → møtet → eksport), med advarsel i stedet for sperre
- ny tavle: bursdager øverst, husplan med bryter for faste oppgaver, avdelinger med noe på tavla eller frist i dag
- PC-stil inspirert av SuperOffice: hurtigtaster, Ctrl+K-søk, dra og slipp, to paneler

## Venter til etter
- «Neste å snakke med»: bare plassholder til medlemsrolle og samtykke finnes (regel 6).
- Finpuss på Kjøkken og Nørds.

## Status etter grunnmuren (12.12)
Alt over punkt «I designfasen» er bygget. Til designrunden ligger dette klart:
- **Mitt dashbord** (`#/dashbord`) bruker et enkelt rutenett (liten/middels/bred) og knapper for å flytte. Dra og slipp, og hvorvidt Oversikt skal bli dette dashbordet, avgjøres i designpiloten.
- **Tavlevisningen** viser «På tavla i dag» øverst. Ny rekkefølge (bursdager, husplan med bryter for faste oppgaver, avdelinger) tas i designrunden.
- **Faner** er brukt på søknader, bedriftskort og personkort (Tilgang). De blir mønsteret for resten.
- Steg i søknader som krysses av fra Oppgaver (ikke fra søknaden), flytter ikke neste frist eller status ennå.
