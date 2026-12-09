# Tilbakemeldinger (lyspæren)

Midlertidig verktøy for superadmin. Den oransje lyspæren nederst til høyre kan dras dit du vil.
Trykk på den, trykk på det som skal endres, skriv ønsket og velg «Bare her / Alle lignende steder / Usikker».

Hver tilbakemelding lagres i tabellen `feedback` (se `supabase/migrations/003_tilbakemeldinger.sql`) med:
side (`route`), brødsmuler (side › seksjon › sak › elementtype), elementets tekst og CSS-sti,
skjermstørrelse, omfang og et lite JPEG-utsnitt av området.

## Slik henter Claude dem
1. Med nettleserverktøy i en innlogget Kontor-fane: `await window.kontorFeedback.list()` gir åpne tilbakemeldinger som tekst.
   `raw()` gir JSON, `shot(id)` gir bildet, `answer(id, tekst)` legger inn et spørsmål, `resolve(id, tekst)` markerer løst.
2. Ellers: Håkon trykker «Kopier til Claude» på siden Tilbakemeldinger og limer inn i chatten.

## Arbeidsflyt
- Gå gjennom hver åpne tilbakemelding, forklar hva som skal gjøres og hvor.
- Er omfanget «usikker», eller kan en endring på ett møte gjelde alle møtetyper: spør før du endrer.
- Etter endring: marker som løst (med kort forklaring).
