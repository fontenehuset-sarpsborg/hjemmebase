# SoMe-statistikk – oppsett og fjerning

SoMe-statistikken er et **tillegg**. Den har egne tabeller (`some_stats`, `some_daily`), en egen serverfunksjon (`Some`) og egne filer (`js/somestats.js`, `supabase/functions/some/`). Den kan fjernes uten at noe annet i Kontor endres.

**Det den gjør:** Kontor henter de offentlige tallene for husets egne kanaler hver time: følgere, visninger, antall innlegg og når siste innlegg kom. Tallene vises på SoMe-kortet hos avdelingen, med utvikling de siste 30 dagene. «Dager siden siste post» regnes da ut automatisk.

**Personvern:** bare tall om husets egne kontoer. Ingen kommentarer, følgerlister eller personopplysninger hentes.

**Plattformer:**

| Plattform | Status |
|---|---|
| YouTube | ✅ automatisk (denne veiledningen) |
| Facebook, Instagram | kommer: krever en app hos Meta |
| TikTok | kommer: krever en app hos TikTok |
| LinkedIn | kommer: krever godkjenning hos LinkedIn |
| Snapchat | registreres for hånd («Postet i dag») |

Ingen nøkler skal inn i chatten.

---

## YouTube (ca. 15 minutter, gratis)

### 1. Lag en API-nøkkel hos Google
1. Gå til **console.cloud.google.com** og logg inn med husets Google-konto (gjerne den som eier YouTube-kanalen, men det er ikke nødvendig).
2. Øverst: **Velg et prosjekt** › **Nytt prosjekt** › navn `Kontor` › **Opprett**. Sørg for at `Kontor` er valgt øverst.
3. Meny › **API-er og tjenester** › **Bibliotek** › søk `YouTube Data API v3` › **Aktiver**.
4. Meny › **API-er og tjenester** › **Legitimasjon** › **Opprett legitimasjon** › **API-nøkkel**. Kopier nøkkelen.
5. Trykk **Rediger API-nøkkel** (eller blyanten ved nøkkelen):
   - Navn: `Kontor SoMe`
   - **API-begrensninger** › **Begrens nøkkelen** › kryss av bare `YouTube Data API v3`
   - «Programbegrensninger» kan stå på **Ingen** (Supabase har ingen fast IP-adresse)
   - **Lagre**

Det trengs ikke betalingskort. YouTube gir 10 000 enheter per dag gratis; Kontor bruker rundt 100 per kanal per døgn.

### 2. Legg nøkkelen inn i Supabase
Supabase › **Edge Functions** › **Secrets** › legg til:

| Navn | Verdi |
|---|---|
| `YOUTUBE_API_KEY` | nøkkelen fra steg 1 |

### 3. Legg inn funksjonen
Supabase › **Edge Functions** › **Deploy a new function** › **Via Editor**
- Navn: `Some` (med stor S)
- Lim inn hele innholdet i `supabase/functions/some/index.ts` › **Deploy function**
- Åpne funksjonen › **Details**, slå **av** «Verify JWT» / «Enforce JWT verification» og lagre. Funksjonen sjekker selv at det er noen i huset eller den faste tidsplanen som kaller.

### 4. Kjør SQL
Supabase › **SQL Editor** › lim inn `supabase/migrations/023_some_statistikk.sql` › **Run**.
Den lager tabellene og henting hver time (kl. xx:07).

### 5. Legg inn kanalen i Kontor
Nørds › **SoMe og idébank** › **+ Kanal** › Plattform **YouTube** › lim inn lenken til kanalen (`https://www.youtube.com/@kanalnavn`) › **Legg til**.
Tallene kommer etter noen sekunder. Knappen **↻** henter på nytt (høyst hvert 5. minutt).

**Feil du kan se på kortet:**
- «YouTube er ikke koblet til ennå» – nøkkelen mangler under Secrets (steg 2).
- «YouTube Data API v3 er ikke slått på» – steg 1.3.
- «Fant ikke kanalen» / «Bruk lenken til kanalen» – lim inn lenken til selve kanalen, ikke til en video.
- «abonnenter skjult» – kanalen har skjult antall abonnenter i YouTube Studio. Resten vises likevel.

---

## Fjerne tillegget
1. Supabase › SQL Editor › kjør `supabase/migrations/023_some_fjern.sql`.
2. Supabase › Edge Functions › slett `Some`, og slett `YOUTUBE_API_KEY` under Secrets.
3. Google Cloud › slett API-nøkkelen.
Kanalene (navn og lenke) blir stående på SoMe-kortet og registreres for hånd som før.
