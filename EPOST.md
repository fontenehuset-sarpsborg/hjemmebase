# E-post i Kontor (tillegg)

Kontor kan lese og svare på husets fellespostkasse (`post@fontenehusetsarpsborg.no`) under menypunktet **E-post**.
Den som svarer fyller inn navnet sitt under «Med vennlig hilsen», og signaturen bygges av husets mal (E-post › Oppsett).
Ctrl/⌘+klikk på E-post i menyen åpner den gamle forhåndsvisningen av Backoffice.

**Personvern:** ingenting fra e-postene lagres i Kontor – ikke i databasen, ikke i nettleseren og ikke i loggene.
Alt hentes direkte fra Microsoft gjennom serverfunksjonen `Epost`, og bare ansatte (ikke medlemmer med midlertidig tilgang) kan bruke den.
Fellespostkassen kan inneholde helseopplysninger som folk selv har skrevet; de vises bare, akkurat som i Outlook, og kopieres ingen steder.
«Lag oppgave» tar bare med emnet og avsenderen, ikke innholdet.

## 1. Gi Kontor tilgang til bare post@ (PowerShell, én gang)
Bruk **samme app** som kalenderen (`Kontor kalender`, se KALENDER.md punkt 2A for Program-ID).

**Ikke** legg til `Mail.ReadWrite` eller `Mail.Send` under API-tillatelser i Entra. Da kan appen lese og sende fra *alle* postkasser.
Tilgangen gis i Exchange og låses til én postkasse:

```powershell
Connect-ExchangeOnline
New-ManagementScope -Name "Kontor post" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'post@fontenehusetsarpsborg.no'"
New-ManagementRoleAssignment -App <Program-ID> -Role "Application Mail.ReadWrite" -CustomResourceScope "Kontor post"
New-ManagementRoleAssignment -App <Program-ID> -Role "Application Mail.Send" -CustomResourceScope "Kontor post"
# sjekk (kan ta opptil en time):
Test-ServicePrincipalAuthorization -Identity <Program-ID> -Resource post@fontenehusetsarpsborg.no
```

## 2. Supabase
- Funksjonen heter `Epost` (koden ligger i `supabase/functions/epost/index.ts`). «Verify JWT» kan stå **på**.
- Den bruker de samme hemmelighetene som kalenderen: `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`.
- Valgfritt: `EPOST_POSTKASSE` hvis en annen postkasse skal brukes (standard `post@fontenehusetsarpsborg.no`).
- Ingen tabeller og ingen migrasjon.

## 3. I Kontor
E-post › **Oppsett** (admin) › **Test tilgangen**. Der endres også signaturen (`{navn}` = navnet i «Med vennlig hilsen»).

## Signatur
Som Word-malen til huset: «Med vennlig hilsen», navn (fet), «tittel, Fontenehuset Sarpsborg», logo, adresse, kontortelefon og «Følg oss» med ikoner.
Navn og tittel skrives ved siden av hverandre når man svarer; tittelen er valgfri (forslag: Medlem, Medarbeider, Daglig leder).
Logo og ikoner ligger i `assets/mail/` og vises fra Kontor-adressen (noen e-postprogrammer viser bildene først når mottakeren tillater det).
Malen endres under E-post › Oppsett: `{navn}`, `{tittel}`, `[logo]`, `[følg]`.

## Hva som kan gjøres
Innboks, Sendt, Arkiv og alle andre mapper · søk · les (bilder fra internett er skjult til du trykker «Vis bilder») · vedlegg lastes ned ·
Svar, Svar alle og Videresend (den gamle e-posten siteres under, som i Outlook) · Send og arkiver · Flytt · Merk som ulest · Slett (til Slettede elementer) ·
Ny e-post · «Book omvisning» (skjemaet fra nettsiden fylles inn) · «Lag arrangement» (dato, tid, sted og lenke gjettes, `js/datesniff.js`) · «Lag oppgave».
Ikke ennå: legge ved egne filer, og se hvem som allerede svarer på samme e-post.

## Fjerne
Slett menypunktet `epost` i `js/shell.js` (merket E-POST), linja `page === 'epost'` i `js/app.js`, filene `js/mail.js` og `css/mail.css`,
funksjonen `Epost` i Supabase og rolletildelingene i Exchange (`Remove-ManagementRoleAssignment`). Backoffice-menyen kan settes tilbake fra git.
