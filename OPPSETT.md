# Oppsett av Kontor

Dette gjøres én gang. Stegene 1–4 tar ca. 20 minutter.

## 1. Database (Supabase)
1. Åpne prosjektet **hjemmebase** på supabase.com.
2. Velg **SQL Editor** i menyen til venstre og trykk **New query**.
3. Åpne filen `supabase/migrations/001_grunnmur.sql` her på GitHub, trykk kopier-ikonet («Copy raw file»), lim inn i Supabase og trykk **Run**.
4. Det skal stå **Success. No rows returned**.

## 2. Innloggingskode på e-post
I Supabase går du til **Authentication → Emails**.

1. Under **Templates → Magic Link** setter du:
   - Subject: `Din kode til Kontor: {{ .Token }}`
   - Body:
     ```html
     <h2>Din innloggingskode</h2>
     <p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
     <p>Skriv inn koden i Kontor. Den gjelder i en time.</p>
     <p>Har du ikke bedt om denne, kan du se bort fra e-posten.</p>
     ```
2. Gjør det samme under **Confirm signup**. Den brukes første gang noen logger inn.
3. Lagre begge.

Gå så til **Authentication → URL Configuration** og sett **Site URL** til `https://kontor.fontenehusetsarpsborg.no`.

## 3. Nettsiden (GitHub Pages)
1. I dette kodelageret går du til **Settings → Pages**.
2. Under **Build and deployment** velger du Source: **Deploy from a branch**, Branch: **main** og mappe **/ (root)**, og trykker **Save**.
3. Custom domain fylles ut av seg selv med `kontor.fontenehusetsarpsborg.no`, fordi filen `CNAME` ligger her.
4. Når GitHub er ferdig med sertifikatet (opptil en time), huker du av **Enforce HTTPS**.

## 4. Gjør deg selv til superadmin
1. Åpne https://kontor.fontenehusetsarpsborg.no og logg inn med e-posten din. Du får beskjed om at du ikke har tilgang ennå, og det er riktig.
2. I Supabase går du til **SQL Editor → New query** og kjører (bytt ut e-posten):
   ```sql
   insert into public.superadmins (user_id)
   select id from auth.users where email = 'din@epost.no';
   ```
3. Last siden på nytt. Nå ser du **Alle hus**.
4. Opprett **Fontenehuset Sarpsborg** med domenet `fontenehusetsarpsborg.no`, og inviter deg selv eller kontoret som admin.
5. Trykk **Jobb i dette huset**.

## 5. Ekte e-postutsending (før andre skal logge inn)
Supabase sin innebygde e-post er bare ment for testing. Den sender svært få e-poster og kanskje bare til de som er med i Supabase-prosjektet. Før andre tar appen i bruk, kobler vi på en e-posttjeneste (Resend, gratis). Det krever noen DNS-oppføringer hos Domeneshop. Vi går gjennom det sammen.

---

**Sikkerhet:**
- `js/config.js` inneholder bare den offentlige nøkkelen. Den er laget for å ligge åpent.
- **service_role**/**secret**-nøkkelen og databasepassordet skal aldri inn i koden.
- All tilgang styres av reglene i databasen. Hvert hus ser bare sine egne data.

## Outlook: knappen «Legg i Kontor»

Knappen vises på møteinvitasjoner og møter i kalenderen (lager et Teams-møte i Kontor med tittel, tid, varighet, Teams-lenke og beskrivelse) og på vanlige e-poster (lagrer tråden som samtale på en kontakt og bedrift). Første gang logger man inn i panelet med e-post og kode, som i Kontor.

På mobil (Outlook for iPhone og Android) finnes knappen bare på e-poster: åpne e-posten, trykk «…» eller app-ikonet, og velg «Legg i Kontor». Microsoft tillater ikke vanlige tillegg på avtaler i mobilappen.

Adressen til tillegget: `https://kontor.fontenehusetsarpsborg.no/outlook/manifest.xml`

### For alle på huset (anbefalt – gjøres én gang av den som er global administrator i Microsoft 365)
1. Gå til admin.microsoft.com › Innstillinger (Settings) › Integrerte apper (Integrated apps).
2. Velg «Last opp egendefinerte apper» (Upload custom apps).
3. Apptype: Office-tillegg (Office Add-in). Velg «Oppgi kobling til manifestfil» (Provide link to manifest file), lim inn adressen over og trykk «Valider».
4. Velg hvem som skal få den (hele organisasjonen eller enkeltpersoner), og fullfør.
Det kan ta noen timer før knappen dukker opp i Outlook.

### Når manifestet er endret (ny `<Version>`)
Microsoft henter ikke endringer av seg selv. Gå til admin.microsoft.com › Innstillinger › Integrerte apper › Kontor › «Oppdater tillegg» (Update add-in), og lim inn adressen over på nytt. Går ikke det, last ned filen og velg «Last opp manifestfil». Det kan ta opptil et døgn (noen ganger lenger) før endringen kommer ut, og mobilappen må ofte lukkes helt og åpnes igjen.

### Bare for deg selv
1. Åpne adressen over i nettleseren og lagre siden som fil (Cmd+S / Ctrl+S), med navnet `manifest.xml`.
2. Gå til https://aka.ms/olksideload. Outlook på nett åpner seg, og etter noen sekunder kommer vinduet «Tillegg for Outlook».
3. Velg «Mine tillegg» › nederst «Legg til et egendefinert tillegg» › «Legg til fra fil», og velg `manifest.xml`.
Knappen kommer også i Outlook-appen på Mac og Windows (i Windows kan det ta opptil et døgn).


## Outlook-tillegget 1.2.0.0 (15.12): to nye knapper
- **Legg til kontakt** (på e-post, også på mobil): lager et kontaktkort fra avsenderen eller en annen i e-posten. Navn, e-post, telefon, rolle og bedrift hentes fra signaturen og adressen, og kan rettes før lagring. Finnes kontakten fra før, får du lenke til den.
- **Opprett arrangement** (på avtaler i kalenderen, både egne og de du er invitert til): lager et arrangement i Kontor fra tittel, tid, sted og beskrivelse. Frist, plasser, egenandel og mal velges i panelet.
- Oppdater tillegget i Microsoft 365-admin på samme måte som før: admin.microsoft.com › Innstillinger › Integrerte apper › Kontor › Oppdater tillegg (last opp `outlook/manifest.xml` på nytt). Det kan ta opptil 24 timer før knappene dukker opp hos alle.

## Outlook-tillegget 1.3.1.0 (17.12): én Kontor-knapp på e-post
- På en e-post er det nå bare én knapp («Legg i Kontor»). Panelet gir to valg: **Send tråd til Kontor** og **Opprett arrangement** (pluss en liten lenke «Bare legg til en kontakt»).
- Send tråd: finnes ingen kontakt med adressene, kommer **Opprett kontakt** (navn, e-post, telefon, bedrift); tråden legges på kortet etterpå.
- Opprett arrangement: alle felt i sidepanelet, tomme (ingen gjetting), så du fyller inn fra e-posten.
- På kalenderavtaler er knappene som før («Legg i Kontor» og «Opprett arrangement»).
- Last opp `outlook/manifest.xml` på nytt i Microsoft 365-admin. Det kan ta opptil et døgn.
