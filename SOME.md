# SoMe-statistikk – oppsett og fjerning

SoMe-statistikken er et **tillegg**. Den har egne tabeller (`some_stats`, `some_daily`), en egen serverfunksjon (`Some`) og egne filer (`js/somestats.js`, `supabase/functions/some/`). Den kan fjernes uten at noe annet i Kontor endres.

**Det den gjør:** Kontor henter de offentlige tallene for husets egne kanaler hver time: følgere, visninger, antall innlegg og når siste innlegg kom. Tallene vises på SoMe-kortet hos avdelingen, med utvikling de siste 30 dagene. Kanaler som ikke er koblet til ennå, viser det på kortet og kan registreres for hånd så lenge. «Dager siden siste post» regnes da ut automatisk.

**Personvern:** bare tall om husets egne kontoer. Ingen kommentarer, følgerlister eller personopplysninger hentes.

**Plattformer:**

| Plattform | Hva som hentes | Hva du trenger | Tid |
|---|---|---|---|
| YouTube | abonnenter, visninger, videoer, siste videoer | API-nøkkel hos Google | 15 min |
| Facebook | følgere, siste innlegg med reaksjoner | app hos Meta + sidetoken | 30 min |
| Instagram | følgere, antall innlegg, siste innlegg med likerklikk | samme som Facebook (kontoen må være bedrift/skaper og koblet til siden) | – |
| TikTok | følgere, videoer, siste videoer med visninger | app hos TikTok, så «Koble til» i Kontor | 30 min + godkjenning |
| LinkedIn | følgere, siste innlegg | app hos LinkedIn med *Community Management API* (må søkes om) | uker, kan bli avslått |
| Spotify (podkast) | antall episoder, siste episoder (Spotify deler ikke følgere eller lyttere) | app hos Spotify for Developers | 10 min |
| Snapchat | – | har ingen åpen statistikk; registreres med «Postet i dag» | – |

Steg 1–4 under YouTube (funksjonen og SQL) gjøres bare én gang. De andre plattformene legger bare til nøkler, og funksjonen limes inn på nytt hvis den er endret.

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
Supabase › **SQL Editor** › kjør disse, én etter én:
- `supabase/migrations/023_some_statistikk.sql` – tabellene og henting hver time (kl. xx:07)
- `supabase/migrations/024_some_tilkoblinger.sql` – plass til innloggingen for TikTok og LinkedIn (bare serverfunksjonen kan lese den)

### 5. Legg inn kanalen i Kontor
Nørds › **SoMe og idébank** › **+ Kanal** › Plattform **YouTube** › lim inn lenken til kanalen (`https://www.youtube.com/@kanalnavn`) › **Legg til**.
Tallene kommer etter noen sekunder. Knappen **↻** henter på nytt (høyst hvert 5. minutt).

**Feil du kan se på kortet:**
- «YouTube er ikke koblet til ennå» – nøkkelen mangler under Secrets (steg 2).
- «YouTube Data API v3 er ikke slått på» – steg 1.3.
- «Fant ikke kanalen» / «Bruk lenken til kanalen» – lim inn lenken til selve kanalen, ikke til en video.
- «abonnenter skjult» – kanalen har skjult antall abonnenter i YouTube Studio. Resten vises likevel.

---

## Facebook og Instagram (Meta)

Kontor bruker et **sidetoken** som ikke utløper. Det gir bare lesetilgang til den ene Facebook-siden og Instagram-kontoen som er koblet til den. Du må være administrator for Facebook-siden.

**Før du starter:** Instagram-kontoen må være en *bedriftskonto* eller *skaperkonto* og være koblet til Facebook-siden (Instagram › Innstillinger › Kontotype og verktøy, og Meta Business Suite › Innstillinger › Kontoer).

1. Gå til **developers.facebook.com** › **Mine apper** › **Opprett app**.
   - Brukstilfelle: **Annet** › apptype **Bedrift** › navn `Kontor SoMe` › **Opprett app**.
   - Appen kan bli stående i *utviklingsmodus*. Den trenger ikke godkjenning, fordi bare du (som har rolle i appen) bruker den.
2. Åpne **Verktøy** › **Graph API Explorer**.
   - Velg appen `Kontor SoMe` øverst til høyre, og **Brukertoken**.
   - Under **Tillatelser**, legg til: `pages_show_list`, `pages_read_engagement`, `instagram_basic`, `business_management`.
   - Trykk **Generate Access Token**, logg inn, og velg husets Facebook-side **og** Instagram-kontoen når du blir spurt.
3. Gjør tokenet langvarig: trykk **i**-ikonet ved tokenet › **Åpne i tilgangstokenverktøyet** › **Forleng tilgangstoken** nederst › kopier det nye tokenet.
4. Tilbake i Graph API Explorer: lim inn det langvarige tokenet i feltet øverst, skriv `me/accounts` i adressefeltet og trykk **Send**.
   I svaret finner du husets side. Kopier **`access_token`** for den siden – det er sidetokenet.
5. Sjekk det: lim sidetokenet inn i **Tilgangstokenverktøyet** (developers.facebook.com/tools/debug/accesstoken). Det skal stå **Utløper: Aldri** og type **Side**.
6. Supabase › Edge Functions › **Secrets** › legg til `META_PAGE_TOKEN` = sidetokenet.
7. I Kontor: **+ Kanal** › Facebook og Instagram med lenkene til husets profiler. Tallene kommer etter noen sekunder (eller ved neste hele time).

**Hvis det slutter å virke** («Tilgangen til Facebook er utløpt»): tokenet faller bort hvis passordet byttes, du fjernes som administrator for siden, eller appen slettes. Gjør steg 2–6 på nytt.

---

## TikTok

TikTok bruker innlogging: admin trykker **Koble til TikTok** i Kontor og logger inn med husets TikTok-konto. Kontor får bare lese profiltall og videoliste.

1. Gå til **developers.tiktok.com** › logg inn › **Manage apps** › **Connect an app**.
   - Navn `Kontor`, kategori *Business*, plattform **Web**, nettside `https://kontor.fontenehusetsarpsborg.no`.
2. Under **Products**: legg til **Login Kit** og **Display API**.
3. Under **Scopes**: kryss av `user.info.basic`, `user.info.stats` og `video.list`.
4. Under **Login Kit › Redirect URI** (web): `https://kwivrfxmjyeuuaewsmpw.supabase.co/functions/v1/Some/cb/tiktok`
5. Kopier **Client key** og **Client secret** til Supabase › Secrets:

| Navn | Verdi |
|---|---|
| `TIKTOK_CLIENT_KEY` | Client key |
| `TIKTOK_CLIENT_SECRET` | Client secret |

6. **Godkjenning:** appen må sendes til gjennomgang hos TikTok (**Submit for review**). Forklar at den viser statistikk for organisasjonens egen konto i et internt verktøy. Mens dere venter, kan dere bruke **Sandbox**: legg til husets TikTok-konto som *target user*, så virker innloggingen for den.
7. I Kontor: **+ Kanal** › TikTok › lenken. Som admin ser du **Koble til TikTok** på kortet. Trykk, logg inn med husets konto, og godta. Du kommer tilbake til Kontor, og tallene hentes.

Tilgangen fornyes av seg selv. Etter ett år uten bruk, eller hvis noen trekker den tilbake i TikTok, må admin trykke **Koble til** på nytt.

---

## LinkedIn

LinkedIn gir bare tall for bedriftssider gjennom **Community Management API**, og den må det søkes om. LinkedIn krever bekreftet organisasjon, og små organisasjoner får noen ganger avslag. Prøv gjerne – Kontor er klart når svaret kommer.

1. Gå til **linkedin.com/developers/apps** › **Create app**.
   - Navn `Kontor`, LinkedIn Page: husets side, logo: Fontenehus-piktogrammet. En administrator for siden må bekrefte koblingen (**Settings › Verify**).
2. **Products** › be om **Community Management API**. Fyll ut skjemaet (internt verktøy for å følge egen sides statistikk). Vent på svar på e-post.
3. **Auth** › **Authorized redirect URLs**: `https://kwivrfxmjyeuuaewsmpw.supabase.co/functions/v1/Some/cb/linkedin`
4. Kopier **Client ID** og **Primary Client Secret** til Supabase › Secrets:

| Navn | Verdi |
|---|---|
| `LINKEDIN_CLIENT_ID` | Client ID |
| `LINKEDIN_CLIENT_SECRET` | Primary Client Secret |

5. I Kontor: **+ Kanal** › LinkedIn › lenken (`linkedin.com/company/…`). Som admin trykker du **Koble til LinkedIn** og logger inn med en konto som er administrator for siden.

Uten godkjent API får du meldingen «LinkedIn: mangler tillatelse» på kortet. Tilgangen varer i 60 dager og fornyes av seg selv der LinkedIn tillater det; ellers ber kortet admin koble til på nytt.

---

## Spotify (podkast, ca. 10 minutter, gratis)

Spotify har ikke tall for følgere eller lyttere i API-et sitt (de finnes bare inne i Spotify for Creators). Kontor henter derfor navnet på podkasten, antall episoder og de siste episodene, så kortet viser «x episoder» og dager siden siste episode.

1. Gå til **developer.spotify.com/dashboard** og logg inn med husets Spotify-konto › **Create app**.
   - Navn `Kontor`, beskrivelse «Viser husets egen podkast i et internt verktøy».
   - Redirect URI: `https://kontor.fontenehusetsarpsborg.no/` (brukes ikke, men må fylles ut).
   - Kryss av for **Web API** og godta vilkårene.
2. Åpne appen › **Settings** › kopier **Client ID**, og trykk **View client secret**.
3. Legg dem inn i Supabase › Edge Functions › Secrets:

| Navn | Verdi |
|---|---|
| `SPOTIFY_CLIENT_ID` | Client ID |
| `SPOTIFY_CLIENT_SECRET` | Client secret |

4. I Kontor: **+ Kanal** › Spotify (podkast) › lim inn lenken til podkasten (`open.spotify.com/show/…`, ikke en episode).

---

## Fjerne tillegget
1. Supabase › SQL Editor › kjør `supabase/migrations/023_some_fjern.sql`.
2. Supabase › Edge Functions › slett `Some`, og slett nøklene under Secrets (`YOUTUBE_API_KEY`, `META_PAGE_TOKEN`, `TIKTOK_…`, `LINKEDIN_…`).
3. Slett appene/nøkkelen hos Google, Meta, TikTok og LinkedIn.
Kanalene (navn og lenke) blir stående på SoMe-kortet og registreres for hånd som før.
