# Kontor mot 1.0 – retning og spilleregler

Kontor startet som et planleggingsverktøy og er på vei mot å bli husets fagsystem: rapporter, møter, oppgaver, prosjekter, kontakter og kalender. Kanskje også, etter hvert, et medlemssystem der medlemmene selv har innsyn og kontroll.

Dette dokumentet holder retningen, så det vi bygger nå ikke gjør veien dit vanskeligere. Det er ikke en plan med datoer.

Sist oppdatert: desember 2026.

---

## Visjonen
- **Medlemmet eier sine egne data.** En medlemsside der hver enkelt ser alt Kontor har om seg, retter det og velger hva som kan lagres.
- **Måling av aktivitet er frivillig.** Medlemmet slår det selv av og på. Huset måles alltid samlet, uten navn, som møtetid, flyt, opplæring og oppgaver.
- **Samtykke holdes oppdatert gjennom skjema** som sendes fra Kontor, i stedet for papir og regneark.
- **Ingen helseopplysninger eller diagnoser.** Aldri.

## Spilleregler fra nå
Dette gjelder alt nytt som bygges, også før 1.0.

1. **Huset før individet.** Det som kan måles samlet, måles samlet.
2. **Navn på medlemmer kommer bare inn der de trengs i det daglige.** Fornavn holder som regel.
3. **Ingen medlemsdata hentes fra WinOrg.** Bare samlede tall. WinOrg er medlemsregisteret til Kontor eventuelt overtar det, og det er en egen beslutning.
4. **Nye tillegg bygges så de kan fjernes,** med egne tabeller, egne filer og merkede koblinger. Kalenderen er mønsteret.
5. **Ingen data i koden.** GitHub-mappen er offentlig, så navn, nøkler og eksportfiler holdes utenfor.
6. **Alt huset har, skal kunne lastes ned.** Lagring og kostnad › Sikkerhetskopi.

---

## Hvor Kontor lagrer navn i dag
Oversikten er grunnlaget for en medlemsside («alt om meg»), og for sletting og retting.

| Hvor | Hva lagres | Hvem | Hvem ser det |
|---|---|---|---|
| Brukere (`memberships`) | navn, e-post, rolle, avdelinger | ansatte/brukere av Kontor | alle i huset |
| Oppgaver (`meet_items`, task) | ansvarlige som **fritekst** | ansatte og medlemmer | alle i huset |
| Møter: «Til stede» | navn som fritekst | ansatte og medlemmer | alle i huset |
| Møter: saker, orienteringer, «Oppgaver og oppfølging» | hvem som meldte inn / har ansvar, fritekst | ansatte og medlemmer | alle i huset |
| Møter: opplæring | avkrysning per person til stede | ansatte og medlemmer | alle i huset |
| Møter: transkripsjon og bilder | det som ble sagt / vist | alle i møtet | alle i huset (bilder via tidsbegrenset lenke) |
| Kontakter (`meet_items`, contact) | navn, telefon, e-post, kommentar, samtykke | eksterne og private | alle i huset |
| Prosjekter | koblede kontakter, bilder | eksterne | alle i huset |
| Innkjøp: henvendelser (`purchase_contacts`) | navn og kontaktinfo fra offentlig skjema | publikum | admin/innkjøp |
| Kalender (`cal_events`) | arrangør og inviterte fra Outlook, bursdager | ansatte (og medlemmer med samtykke) | alle i huset |
| Månedsrapport | hvem som skrev, og fritekst | ansatte | alle i huset |
| Tilbakemeldinger | hvem som sendte | brukere | superadmin |

**Svakheten:** de fleste navn er **fritekst**. Det betyr at «alt om Kari» ikke kan finnes sikkert, og at sletting av en person må gjøres for hånd overalt.

---

## Teknisk retning (i den rekkefølgen det gir mening)

### 1. Personer som egne oppføringer
En tabell `people`: id, visningsnavn, type (ansatt / medlem / ekstern), koblet bruker (valgfritt) og samtykker.
- Navnelappene (pills) lagrer `{ id, navn }` i stedet for bare tekst. Navnet beholdes ved siden av, så gamle data og utskrifter virker.
- Overgang: eksisterende fritekst kobles til en person der det er entydig. Resten blir stående som tekst.
- Gir: «alt om meg», sletting og retting ett sted, og riktig navn overalt når noen bytter navn.

### 2. Samtykke per type data
Feltet `consents` på personen, f.eks. `{ kontakt: '2026-12-01', bursdag: true, aktivitet: false }`, med dato og kilde («skjema», «papir»).
- Kontor sjekker samtykket før noe lagres eller vises (f.eks. bursdag i dagsplanen).
- Skjema fra Kontor oppdaterer feltet. Samme mønster som kontaktskjemaet og ønskeskjemaet, med en lenke per person.

### 3. Medlemsrolle og medlemsside
En ny rolle `medlem` ved siden av `admin` og `member` (som i dag betyr ansatt/bruker).
- Databasen (RLS) gir et medlem bare tilgang til raden sin og det som er koblet til personen. Aldri til andres data.
- Medlemssiden har tre deler: Mine opplysninger, Mine samtykker (av/på) og Min aktivitet (bare hvis slått på).
- Innloggingen med e-postkode finnes allerede.

### 4. Logg over innsyn
En tabell `access_log`: hvem som så eller endret hva om en person, og når. Den vises på medlemssiden. Det gjør innsynet troverdig.

### 5. Sletting og lagringstid
- Faste regler, f.eks. at «Til stede» i møter anonymiseres etter 24 måneder.
- Når et medlem slutter: én knapp sletter eller anonymiserer alt koblet til personen. Samlede tall beholdes.
- Kjøres som en fast jobb (pg_cron), slik varslene gjør i dag.

### 6. Drift som tåler et fagsystem
- Sikkerhetskopi: knappen finnes. Neste steg er automatisk ukentlig kopi, eller Supabase Pro med daglige kopier.
- Databehandleravtale med Supabase (DPA). Sjekk at prosjektet ligger i en EU-region.
- Vurdering av personvernkonsekvenser (DPIA) før medlemsdata og aktivitetsmåling tas i bruk.
- Minst én person til, ved siden av Håkon, som kjenner oppsettet. Hjelp-siden og OPPSETT-filene er starten.

---

## Før 1.0 må dette være besluttet (ikke teknisk)
- Skal Kontor erstatte WinOrg som medlemsregister, eller ligge ved siden av?
- Hva sier medlemmene? Ta det opp på husmøtet før aktivitetsmåling bygges.
- Hvem er behandlingsansvarlig, og hvem i huset følger opp personvernet?
