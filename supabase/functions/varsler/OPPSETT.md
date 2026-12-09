# Varsler på e-post – oppsett (ca. 10 minutter)

Varslene sendes med Resend, som allerede brukes til innloggingskodene. Ingen nøkler skal inn i koden eller i chatten.

## 1. Lag en API-nøkkel i Resend
Resend › **API Keys** › **Create API Key**
- Navn: `Kontor varsler`
- Permission: **Sending access**, domene: `fontenehusetsarpsborg.no`

Kopier nøkkelen (starter med `re_`). Den vises bare én gang.

## 2. Legg inn funksjonen i Supabase
Supabase › **Edge Functions** › **Deploy a new function** › **Via Editor**
- Navn: `Varsler` (med stor V, slik den er laget)
- Slett eksempelkoden og lim inn hele innholdet i `supabase/functions/varsler/index.ts`
- Trykk **Deploy function**

Åpne funksjonen › **Details** (eller Settings), slå **av** «Verify JWT» / «Enforce JWT verification» og lagre.
Funksjonen sjekker selv hvem som kaller: innlogget admin, eller den faste tidsplanen med sin egen hemmelige nøkkel.

## 3. Hemmeligheter
Supabase › **Edge Functions** › **Secrets** › legg til:
| Navn | Verdi |
|---|---|
| `RESEND_API_KEY` | nøkkelen fra steg 1 |
| `MAIL_FROM` | `Kontor <noreply@fontenehusetsarpsborg.no>`. Bruk gjerne samme avsender som under Authentication › SMTP |

## 4. Kjør SQL
Supabase › **SQL Editor** › lim inn `supabase/migrations/007_varsler.sql` › **Run**.
Den legger til avdelinger per person, loggen over utsendinger og de faste tidspunktene (pg_cron).

## 5. I Kontor
**Folk og tilgang**:
1. Trykk på avdelingene hver person hører til.
2. Trykk **Send nå …** under «Varsler på e-post». Du ser hvem som får e-post før noe sendes.
3. Kryss av for automatiske varsler:
   - Månedsrapporten: siste torsdag i måneden kl. 09.
   - Oppgaver: mandager kl. 07:30.

## Greit å vite
- Resend gratis: 100 e-poster per dag, 3 000 per måned. Når grensen er nådd, stopper sendingen. Det kommer ingen regning.
- Supabase gratis: 500 000 kall til funksjoner per måned. Varslene bruker noen få i uka.
- Samme varsel kan ikke sendes på nytt før det har gått 5 minutter, og de automatiske sendes bare én gang per dag.
- Klokkeslettene er satt i UTC. Om sommeren kommer de én time senere norsk tid: 10:00 og 08:30.
