# Pushvarsler (tillegg)

Varsler på telefonen og PC-en når noe nytt gjelder deg i Kontor. Standard Web Push, ingen app-butikk.

## Hvor det virker
| Enhet | Krav |
|---|---|
| Android | Chrome, Edge, Samsung Internet eller Firefox. Virker i nettleseren og når Kontor er installert. |
| iPhone / iPad | iOS 16.4 eller nyere, og Kontor **må være lagt på Hjem-skjermen** (Del › Legg til på Hjem-skjerm). I Safari-fanen virker det ikke. |
| PC / Mac | Chrome, Edge, Firefox, Safari. |

Hver enhet slås på for seg: profilmenyen (initialene øverst til høyre) › **Varsler på denne enheten** › **Slå på varsler**. Der finnes også «Send et testvarsel» og «Slå av».

## Når det kommer varsel
- du blir tagget i en oppgave (nye navn i «Hvem»), eller en oppgave legges på avdelingen din (`t.dept`, også ved dra og slipp på tavla)
- avdelingen din får en beskjed
- aldri om noe du gjør selv; lagringer mens noen skriver samles i ett varsel (4 sek)
- trykk på varselet åpner Oppgaver eller Beskjeder

Innholdet er tittelen på oppgaven eller teksten i beskjeden (forkortet). Det krypteres ende til ende til hver enhet; Apple og Google ser bare kryptert innhold.

## Oppsett (én gang)
1. Kjør `supabase/migrations/029_push.sql` (tabellene `push_subs` og `push_keys`, bare tilgang for serveren).
2. Legg ut Edge Function **Push** fra `supabase/functions/push/` (`index.ts` og `webpush.ts`). «Verify JWT» kan stå på.
3. Ingen hemmeligheter å legge inn: VAPID-nøkkelparet lages av funksjonen første gang og lagres i `push_keys`. Valgfritt: `APP_URL` hvis adressen endres.

## Filer
- `sw.js` – viser varselet (`push`) og åpner riktig side (`notificationclick`)
- `js/push.js` – popupen, abonnementet og reglene for når det sendes (lytter på `S.onSaved` i `js/meetstore.js`)
- `supabase/functions/push/` – lagrer enheter, finner mottakere i huset (navn, avdeling) og sender
- koblinger merket `PUSHVARSLER` i `js/app.js`, `js/shell.js`, `js/meetstore.js`, `sw.js`, `css/shell.css`

## Fjerne
1. Kjør `029_push_fjern.sql` og slett Edge Function Push.
2. Slett `js/push.js` og linjene merket `PUSHVARSLER`.
(Enheter som hadde varsler på, får bare ingen flere.)
