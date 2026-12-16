# Kalender – oppsett og fjerning

Kalenderen er et **tillegg**. Den har egne tabeller, en egen serverfunksjon og egne filer. Den kan slås av eller fjernes helt uten at noe annet i Kontor endres.

**Det den gjør:** Kontor henter avtalene fra de Outlook-kalenderne dere velger, hvert 15. minutt, og endrer ingenting i dem. Etter steg 7 kan Kontor også legge avtaler inn i én fast kalender. Samme avtale i flere kalendere vises én gang. Avtaler uten andre inviterte vises som *beskjed* og ikke som møte, og typen kan rettes i Kontor. I Kontor kan dere i tillegg legge inn beskjeder, omvisninger, prøvedager og bursdager, og se en dagsplan som kan stå på en skjerm i huset.

**Personvern:**
- Avtaler som er merket «Privat» i Outlook lagres bare som «Opptatt», uten tittel, tekst eller deltakere.
- Bare de første 1 000 tegnene av avtaleteksten lagres.
- Medlemmers bursdager skal bare legges inn hvis medlemmet selv har sagt ja.

Oppsettet tar omtrent 30 minutter. Ingen nøkler eller passord skal inn i chatten.

---

## 1. Registrer Kontor i Microsoft (Entra)
1. Gå til **entra.microsoft.com** › **Applikasjoner** › **Appregistreringer** › **Ny registrering**.
   - Navn: `Kontor kalender`
   - Kontotyper: **Bare kontoer i denne organisasjonskatalogen** (single tenant)
   - Omdirigerings-URI: la stå tom › **Registrer**
2. På oversiktssiden, noter:
   - **Program-ID (klient)** – blir `MS_CLIENT_ID`
   - **Katalog-ID (leietaker)** – blir `MS_TENANT_ID`
3. **Sertifikater og hemmeligheter** › **Ny klienthemmelighet**
   - Beskrivelse: `Kontor`, utløper: **24 måneder**
   - Kopier **Verdi** (ikke «Hemmelighets-ID»). Den vises bare én gang. Blir `MS_CLIENT_SECRET`.
   - Sett en påminnelse i kalenderen om å lage en ny før den utløper.

## 2. Gi tilgang til kalenderne – velg én av to måter

### A. Streng (anbefalt): Kontor får bare lese kalenderne i én gruppe
Krever PowerShell én gang, men da kan Kontor aldri se andre postkasser.

1. Gruppen må være en **e-postaktivert sikkerhetsgruppe** (ikke Teams, Microsoft 365-gruppe eller vanlig sikkerhetsgruppe). Den lages enklest i PowerShell i steg 3 under. Vil du heller klikke:
   **admin.exchange.microsoft.com** › **Mottakere** › **Grupper** › **Legg til en gruppe** › **E-postaktivert sikkerhet**.
   - Navn: `Kontor kalender`, e-post: `kontor-kalender@fontenehusetsarpsborg.no`
   - Medlemmer: de som har kalendere som skal inn i Kontor (f.eks. daglig leder og en felles postkasse)
2. **entra.microsoft.com** › **Bedriftsapplikasjoner** › `Kontor kalender` › noter **Program-ID** og **Objekt-ID**.
   Bruk ID-ene fra **Bedriftsapplikasjoner**, ikke fra Appregistreringer. Objekt-ID-en er forskjellig de to stedene.
3. Åpne PowerShell som administrator og kjør (bytt ut `<...>`):
   ```powershell
   Install-Module ExchangeOnlineManagement -Scope CurrentUser   # bare første gang
   Connect-ExchangeOnline
   # Lag gruppen (hopp over hvis du laget den i Exchange admin center). Bytt ut e-postene med de som skal inn:
   New-DistributionGroup -Name "Kontor kalender" -Alias "kontor-kalender" -Type Security -PrimarySmtpAddress "kontor-kalender@fontenehusetsarpsborg.no" -Members "person1@fontenehusetsarpsborg.no","person2@fontenehusetsarpsborg.no"
   New-ServicePrincipal -AppId <Program-ID> -ObjectId <Objekt-ID> -DisplayName "Kontor kalender"
   $g = Get-DistributionGroup "kontor-kalender@fontenehusetsarpsborg.no"
   New-ManagementScope -Name "Kontor kalender" -RecipientRestrictionFilter "MemberOfGroup -eq '$($g.DistinguishedName)'"
   New-ManagementRoleAssignment -App <Program-ID> -Role "Application Calendars.Read" -CustomResourceScope "Kontor kalender"
   ```
4. Sjekk (kan ta opptil en time før det slår inn):
   ```powershell
   Test-ServicePrincipalAuthorization -Identity <Program-ID> -Resource <en e-post i gruppen>
   ```
   **I måte A skal du IKKE legge til «Calendars.Read» under API-tillatelser i Entra.** Da får appen tilgang til alle postkassene og begrensningen virker ikke.

Senere legger du nye personer til i gruppen `Kontor kalender` og deretter inn i Kontor.

### B. Enkel: Kontor får lov til å lese alle kalendere i organisasjonen
Raskere, men appen *kan* da lese alle kalendere. Kontor henter likevel bare de dere legger inn under Oppsett.
1. Appregistreringen › **API-tillatelser** › **Legg til en tillatelse** › **Microsoft Graph** › **Programtillatelser** › `Calendars.Read` › **Legg til**
2. Trykk **Gi administratorsamtykke for Fontenehuset Sarpsborg**

## 3. Legg nøklene inn i Supabase
Supabase › **Edge Functions** › **Secrets** › legg til:

| Navn | Verdi |
|---|---|
| `MS_TENANT_ID` | Katalog-ID (leietaker) |
| `MS_CLIENT_ID` | Program-ID (klient) |
| `MS_CLIENT_SECRET` | verdien fra steg 1.3 |

## 4. Legg inn funksjonen
Supabase › **Edge Functions** › **Deploy a new function** › **Via Editor**
- Navn: `Kalender` (med stor K)
- Lim inn hele innholdet i `supabase/functions/kalender/index.ts` › **Deploy function**
- Åpne funksjonen › **Details**, slå **av** «Verify JWT» / «Enforce JWT verification» og lagre. Funksjonen sjekker selv at det er admin eller den faste tidsplanen som kaller.

## 5. Kjør SQL
Supabase › **SQL Editor** › lim inn `supabase/migrations/011_kalender.sql` › **Run**.
Den lager tabellene og henting hvert 15. minutt.

## 6. I Kontor
1. **Kalender** › **Oppsett** › **Test koblingen**.
2. Legg til e-postadressene til kalenderne som skal inn › **Test** på hver › **Hent nå**.
3. Se over uka. Rett typen på det som er feil. Kontor husker valget ved neste henting.
4. Når det ser bra ut: kryss av **Vis Kalender i menyen for alle i huset**. Til da ser bare admin den.

**Tavlevisning:** Kalender › Dagsplan › **Tavlevisning** gir en fullskjerm til en skjerm i huset. Den oppdaterer seg selv hvert 5. minutt.

## 7. Legge inn i Outlook fra Kontor (valgfritt)
Avtaler som legges inn i Kontor kan også havne i én fast Outlook-kalender, f.eks. `kontor@fontenehusetsarpsborg.no`. Kontor skriver **bare** i den kalenderen. Lesingen av de andre kalenderne er uendret.

1. PowerShell (som i steg 2A: `Import-Module ExchangeOnlineManagement` og `Connect-ExchangeOnline` først):
   ```powershell
   New-ManagementScope -Name "Kontor kalender skriv" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'kontor@fontenehusetsarpsborg.no'"
   New-ManagementRoleAssignment -App <Program-ID> -Role "Application Calendars.ReadWrite" -CustomResourceScope "Kontor kalender skriv"
   ```
   Sjekk: `Test-ServicePrincipalAuthorization -Identity <Program-ID> -Resource kontor@fontenehusetsarpsborg.no` skal vise **Application Calendars.ReadWrite … True**. For en annen e-post skal ReadWrite vise **False**.
2. Supabase › SQL Editor › kjør `supabase/migrations/012_kalender_skriv.sql`.
3. Supabase › Edge Functions › `Kalender` › lim inn den nye `supabase/functions/kalender/index.ts` › **Deploy**.
4. Kontor › Kalender › Oppsett: legg til `kontor@` hvis den ikke er der, kryss av **Fast** på den, og trykk **Test skriving**.

Når du legger inn noe i Kontor, er «Legg også i Outlook-kalenderen» krysset av (ikke for bursdager). Du kan invitere ansatte, og de får en vanlig Outlook-invitasjon. Endrer du i Kontor, oppdateres Outlook. Sletter du i Kontor, slettes den i Outlook, og de inviterte får beskjed om at den er avlyst.

## 8. Besøkende, oppmøte og møter (013)
1. Supabase › SQL Editor › kjør `supabase/migrations/013_kalender_besok.sql`.
   - Den lager besøkskort (navn med initialer, telefon og samtykke) og oppmøte («Kom» / «Møtte ikke»).
   - Den kobler møter fra Kontor til kalenderen.
   - Den sletter besøkskort automatisk etter 90 dager uten aktivitet.
2. Supabase › Edge Functions › `Kalender` › lim inn den nye `index.ts` › **Deploy**. Den kjenner nå igjen «1. prøvedag» og «2. prøvedag» i Outlook.
3. Møter som lagres i Kontor legges automatisk i den faste kalenderen, med sted og inviterte. Dette kan slås av under Kalender › Oppsett.

## 9. Veien til medlem og innsjekkliste (014)
1. Supabase › SQL Editor › kjør `supabase/migrations/014_kalender_reise.sql`.
   - Den lager anonym statistikk: bare datoer og utfall, ingen navn eller telefon.
   - Den legger til vert per besøk.
2. **Chrome-utvidelsen 2.3.0** (mappen `extension/`): last den inn på nytt i `chrome://extensions`. Da åpner «Mer › Skriv ut innsjekkliste» WinOrg og lager lista selv.
   - Første gang må du gå til Medlemmer i WinOrg selv. Utvidelsen husker adressen etterpå.

## 10. Live fra Outlook (015)
1. Supabase › SQL Editor › kjør `supabase/migrations/015_kalender_live.sql`.
2. Legg inn den nye `index.ts` i funksjonen `Kalender` og trykk **Deploy**. «Verify JWT» skal fortsatt være av, fordi Microsoft kaller funksjonen uten innlogging. Varslene sjekkes med en hemmelig kode per kalender.
3. Kalender › Oppsett › **Hent nå**. Hver kalender skal da vise **● Live**.

Microsoft sier fra med en gang noe endres, og åpne Kontor-sider (også tavla) oppdaterer seg i løpet av sekunder. Abonnementene fornyes automatisk av den faste hentingen. Det koster ingenting ekstra.

## 11. Gruppekalender (f.eks. fhs@)
En Microsoft 365-gruppe har sin egen kalender (i Outlook under «Grupper»). Kontor kan lese den som en vanlig kalender:
1. **Entra** › App-registreringen til Kontor › API-tillatelser › Legg til › Microsoft Graph › *Application* › **Group.Read.All** › «Grant admin consent». Den trengs for å finne gruppen fra e-postadressen.
2. Bruker dere den strenge måten (A i punkt 2): gruppens postkasse må også være innenfor omfanget, ellers svarer Microsoft «ingen tilgang». Enklest er et eget omfang bare for gruppen: `New-ManagementScope -Name "Kontor fhs" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'fhs@fontenehusetsarpsborg.no'"` og `New-ManagementRoleAssignment -App <Program-ID> -Role "Application Calendars.Read" -CustomResourceScope "Kontor fhs"`.
3. Kalender › Oppsett › legg til adressen (f.eks. `fhs@…`) › **Test koblingen** › **Hent nå**.

Er adressen en vanlig distribusjonsliste, har den ingen egen kalender: avtaler sendt dit havner hos medlemmene, og testen sier fra om det. En gruppekalender oppdateres hvert 15. minutt (ikke live).

---

## Slå av eller fjerne kalenderen

**Bare skjule:** Kalender › Oppsett › ta bort krysset «Vis Kalender i menyen for alle». Da ser bare admin den.

**Fjerne alt** (det som er lagt inn i Kontor-kalenderen slettes):
1. Supabase › SQL Editor › kjør `supabase/migrations/011_kalender_fjern.sql`.
2. Supabase › Edge Functions › slett `Kalender`, og slett de tre `MS_...`-nøklene under Secrets.
3. Microsoft:
   - Slett appregistreringen `Kontor kalender` i Entra.
   - Hvis du brukte måte A, kjør i tillegg:
     ```powershell
     Get-ManagementRoleAssignment -RoleAssignee <Program-ID> | Remove-ManagementRoleAssignment
     Remove-ManagementScope "Kontor kalender"
     Remove-ManagementScope "Kontor kalender skriv"   # hvis du gjorde steg 7
     Remove-ServicePrincipal <Program-ID>
     ```
4. I koden (be Claude om det, eller gjør det selv):
   - slett `js/calendar.js` og `css/calendar.css`
   - fjern linjene merket `KALENDER` i `js/app.js` (4 linjer)
   - fjern `export const client` i `js/api.js` hvis ingenting annet bruker den

Resten av Kontor – møter, oppgaver, rapporter og innkjøp – bruker ikke noe fra kalenderen.
