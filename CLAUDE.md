# Kontor – oversikt for Claude (og for nye utviklere)

Les denne først i hver ny samtale om Kontor. Den er husets felles hukommelse. **Når noe blir ferdig, oppdateres denne filen** (avsnittet «Status»), så ingenting bare lever i en chat.

## Hva Kontor er
Kontor er arbeidsverktøyet til Fontenehuset Sarpsborg, et fontenehus (Clubhouse).
- **Hvem:** Håkon Leth-Olsen er admin og eier av prosjektet.
- **Adresse:** https://kontor.fontenehusetsarpsborg.no
- **Språk:** appen er på norsk bokmål. Svar Håkon på norsk.
- **Retning mot et fullverdig fagsystem:** se `docs/MOT-1.0.md`.

## Faste regler (brytes aldri)
1. **Navn fra WinOrg:** Kontor leser eller sender aldri navn på medlemmer fra WinOrg (medlemsregisteret). Bare samlede tall går til skyen.
2. **Helse:** ingen helseopplysninger eller diagnoser noe sted.
3. **Hemmeligheter:** ingen hemmelige nøkler eller passord i chatten. Supabase service_role, DB-passord, RESEND_API_KEY og MS_CLIENT_SECRET legges av Håkon direkte i Supabase › Secrets.
4. **Offentlig repo:** ingen navn, nøkler, eksportfiler eller Futura-fonter i koden. Importfiler med navn ligger utenfor repoet.
5. **Tillegg skal kunne fjernes:** de får egne tabeller og egne filer, og koblinger merket med kommentar. Kalenderen er mønsteret (`KALENDER.md`).
6. **Fontenehusånd:** huset måles samlet. Måling av enkeltmedlemmer skjer bare frivillig, med innsyn for medlemmet.

## Teknikk
- **Frontend:** statisk SPA med ES-moduler og ingen byggesteg (`index.html`, `js/*.js`, `css/*.css`), på GitHub Pages. Repo: `fontenehuset-sarpsborg/hjemmebase`, gren `main`.
- **Backend:** Supabase, prosjekt `kwivrfxmjyeuuaewsmpw`.
  - Innlogging med e-postkode.
  - RLS med hjelpefunksjonene `is_member(h)`, `is_house_admin(h)` og `is_superadmin()`.
  - Lagring: bøtte `innkjop` (offentlig) og `prosjekt` (privat, signerte lenker).
  - Edge Functions: `varsler` (e-post via Resend), `Kalender` (Microsoft Graph), `Some` (SoMe-statistikk), `Epost` (fellespostkassen, Microsoft Graph), `Canva` (påmeldingslister til Canva) og `Push` (pushvarsler).
- **Migrasjoner:** `supabase/migrations/NNN_navn.sql`. Claude kan kjøre dem selv via Supabase-koblingen (`apply_migration`), men spør Håkon først. Uten koblingen kjører Håkon dem i SQL Editor; si alltid tydelig fra når en ny må kjøres.
- **Supabase-koblingen (fra 15.12):** Claude har tilgang til prosjektet. Regel: brukes til oppsett, feilsøking (cron, `net._http_response`, logger), migrasjoner og utlegging av Edge Functions; **ikke** til å lese persondata (kontakter, samtaler, personkort, notater). Spør før noe endres i databasen. Edge Functions legges ut med samme kode som i repoet; `Kalender`, `Some` og `Canva` har «Verify JWT» av.
- **Chrome-utvidelse for WinOrg:** `extension/`. Den henter bare samlede tall.
- **Outlook-tillegg «Legg i Kontor»:** `outlook/` (manifest.xml, taskpane). Det gjør en Teams-invitasjon om til et møte i Kontor.

## Arbeidsrutine
- **Før hver commit:** `python3 tools/bump.py`. Den setter cache-busting `?v=` og importmap, også i `outlook/taskpane.html`.
- **Commit:** meldinger på norsk, og push direkte til `main`.
- **Testing:** Playwright med Chrome mot en falsk Supabase-klient som rutes inn for `**/js/config.js*`, pluss lokal Postgres for SQL og RLS. Ta skjermbilder og se på dem før du sier at noe er ferdig.
- **Røyktest før hver push:** `python3 tools/ux/run.py --smoke` (ca. 4 min): alle oppgavene som admin, ansatt, midlertidig medlem og fellesbruker, mobil og PC; skal være GRØNN (feilkode 1 ved feilede steg eller feil i konsollen).
- **RLS-test:** `bash tools/rls/run.sh` bygger en lokal kopi av databasen fra migrasjonene med oppdiktede data og prøver lese/skrive/endre/slette for hver rolle (se `tools/rls/README.md`); kjøres etter hver ny migrasjon. Rapporter med sårbarheter legges **ikke** i repoet (det er offentlig).
- **UX-test:** `python3 tools/ux/run.py` tar skjermbilder av vanlige oppgaver (admin, ansatt, medlem; mobil og PC) og måler trykkflater, tekststørrelse, kontrast og vanskelige ord; agenten `ux-tester` (`.claude/agents/`) vurderer dem som personaene i `docs/UX-AGENTER.md`. Rapporter i `docs/ux/`.
- **Edge Functions:** typesjekk med `tsc` og test logikken i node med en falsk Graph- og Supabase-klient.
- **Tilbakemeldinger** kommer fra lyspære-knappen i appen som lister med «Tilbakemeldinger fra Kontor (N)».
  - Svar med én kort linje per punkt, med grønn hake (ferdig), gul trekant (ferdig, men se over) eller rødt stopp (trenger info).
  - Er et punkt sendt og fikset før, røres det ikke.

## Moduler (hvor ting bor)
| Område | Filer |
|---|---|
| Skall: header, verktøymeny, søk, snarveier (designpilot) | `js/shell.js`, `css/shell.css`, farger i `css/tokens.css`, se `docs/DESIGN.md` |
| Popup-standard | `js/modal.js` (`popup()`) |
| Norsk dato i alle datofelt (dd.mm.åååå, tekstfelt oppå `input[type=date]`, `.value` er fortsatt ISO; av med `data-nd="off"`; ikke på berøringsskjerm) | `js/datefield.js`, startes i `js/app.js`, stil `.nd` i `css/app.css` |
| Ruter, innlogging, admin | `js/app.js`, `js/ui.js` |
| Nedlastinger | `js/downloads.js` (`#/nedlastinger`) |
| Månedsrapport, statistikk, utskrift, PDF-import | `js/report.js`, `js/stats.js`, `js/trend.js`, `js/print.js`, `js/pdfreport.js`, `js/reportimport.js` |
| Møter (hus, avdeling, standard, fri, Teams) | `js/meetings.js`, `js/freemeet.js`, `js/meetconfig.js`, `js/meetprint.js` |
| Oppgaver, notater, prosjekter, kontakter | `js/tasks.js`, `js/notes.js`, `js/projects.js`, `js/projpick.js`, `js/contacts.js` |
| Felles lager for møter, oppgaver og så videre (`meet_items`, `meet_settings`) | `js/meetstore.js` |
| Tekstredigering | `js/richtext.js`, `js/blockdoc.js` |
| Navnelapper og brukere | `js/pills.js`, `js/people.js` |
| Innkjøp (faner: Handleliste, Ønskeliste, Nye ønsker, Til nettsiden) og offentlig skjema | `js/purchase.js`, `js/shopping.js` (handlelista, `meet_items` kind `handel`, 027), `js/submit.js` |
| Standardheftet | `js/standards.js`, `js/booklet.js`, `js/documents.js` |
| Kalender (tillegg) | `js/calendar.js`, `css/calendar.css`, `supabase/functions/kalender/`, `011`–`015`-migrasjonene, `KALENDER.md`, plan: `docs/KALENDER-PLAN.md` |
| Lagring, kostnad og sikkerhetskopi | `js/usage.js`, `api.exportHouse` |
| Avdelinger (faner: I dag, pakkenes sider, Kalender, Oppgaver, Beskjeder, Kontakter, Prosjekter, Notater, Regnskap, Om avdelingen; tildel møter) | `js/dept.js`, `css/dept.css`, plan: `docs/AVDELINGER.md` |
| Avdelingsikoner (outline i menyen, fylt foran navnet; følger avdelingsfargen) | `js/depticons.js`, valg i «Om avdelingen» › Utseende (`settings.deptIcons`, `settings.deptColors`) |
| Varsel når en avdeling er tagget i noe nytt (beskjed, oppgave, notat): tall i sidemenyen, forsvinner når saken har vært synlig (`data-nid`) | `js/deptnew.js` (personlig sett-liste i `user_prefs` 'dnew', følger brukeren mellom nettlesere; lokal kopi i nettleseren), `deptBadges()` i `js/shell.js`, `S.setMe` gir nye oppgaver `by` |
| Beskjeder til avdelinger (egen side `#/beskjeder` og menypunkt under Notater, ny i popup «Legg igjen en beskjed», signatur, fellesbrukere må skrive navn) | `js/deptmsg.js`, `meet_items` kind `beskjed` (022) |
| Faste oppgaver med frister (Nørds): kryss av for runden, navnet lenker dit jobben gjøres (`linkOf`) | `js/routines.js`, `settings.depts[id].routines` |
| SoMe-statistikk (tillegg: YouTube, Facebook, Instagram, TikTok, LinkedIn, Spotify) | `js/somestats.js`, `supabase/functions/some/` (Edge Function `Some`, én «henter» per plattform i `FETCHERS`), migrasjon `023` og `024`, oppsett og fjerning i `SOME.md` |
| Arrangementer (tillegg): påmeldingsliste på A4 med maler, reserveplasser og QR, «Hvem deltok» (bare ansatte); kan lages fra e-post (E-post og Outlook-tillegget) | `js/events.js`, `css/events.css`, `meet_items` kind `arr` og `arr_p` (025), menypunkt Arrangementer |
| Canva (tillegg): «Åpne i Canva» på et arrangement – påmeldingslista som redigerbar PowerPoint (pptxgenjs) importert i Canva, eller lastet ned for import | `js/canva.js`, `sheetParts()` i `js/events.js`, Edge Function `Canva` (`supabase/functions/canva/`), migrasjon `028` (`canva_tokens`), oppsett og fjerning i `CANVA.md` |
| Egne faner med fritekst på kontaktkort og bedriftskort («+» bakerst, `rec.xtabs`) | `js/xtabs.js` |
| E-post om personvern til kontakter (skrives og sendes for hånd, «Merk som sendt»; oppgave etter 7 dager) | `js/gdprmail.js`, fanen Samtykker på kontaktkortet, `settings.privacyEmail`, `settings.gdprSince` |
| Meldingsmaler (admin, `#/meldingsmaler` under Administrasjon): personvern-tekst for bedriftskontakter, privatkontakter og medlemmer, meldinger til medlemmer (+ Melding: tittel, når, kanal); «Kopier alt til Claude» / «Lim inn svar fra Claude» (===-format) | `js/msgtemplates.js` (`get()`, `fill()`, `toClaude()`, `fromClaude()`), `settings.msgTemplates`; brukes av `js/gdprmail.js` |
| Idébank (SoMe) | `js/ideas.js`, `meet_items` kind `ide` (022) |
| Endre avdelinger (ny, del opp, slå sammen, arkiver) | `js/deptadmin.js`, migrasjon `017` |
| Widgets og Mitt dashbord | `js/widgets.js` (byggeklossene, henter fra modulene), `js/mydash.js` (`#/dashbord`), personlig oppsett i `user_prefs` |
| Tavla (egen side `#/tavla/<dag|uke>/<dato>`, Ctrl/⌘+klikk i menyen = «Sett på tavla» fra hvor som helst) | `js/tavla.js`, `css/tavla.css`, `board_pins` med `category`, `note`, `by_name` (026) |
| Sett på tavla | `js/board.js` (høyreklikk/langt trykk på alt med `data-pin-kind`), tabellen `board_pins` |
| Bedrifter | `js/orgs.js`, fanen «Bedrifter» i `js/contacts.js`, `meet_items` kind `org` |
| Tilganger per bruker | `js/perms.js` (samme standarder som `has_perm()` i databasen), fanen «Tilgang» på personkortet |
| Kjøkken: oppskrifter, allergener, ukesmeny, handleliste | `js/kitchen.js` |
| Søknader (Søkologene) | `js/grants.js` |
| Feil og mangler, rom og QR | `js/faults.js`, `js/qr.js` (bunta QR-bibliotek, Apache-2.0) |
| Personkort (ansatte) og innsynslogg | `js/persons.js`, fanen «Ansatte» i `js/contacts.js` |
| Inviterte og sted i møter (Outlook) | `js/invite.js` |
| Dialog og avtaler med bedrifter og kontakter, «Hold kontakt», Følg opp | `js/dialog.js`, `css/dialog.css`, `js/mailthread.js` (deler e-posttråder), e-post i `outlook/taskpane.js`, migrasjon `020` |
| E-post (tillegg): husets fellespostkasse post@ (les, svar, svar alle, videresend, arkiver, flytt; signatur med «Med vennlig hilsen»-navn); Ctrl/⌘+klikk i menyen = Backoffice | `js/mail.js`, `css/mail.css`, Edge Function `Epost` (`supabase/functions/epost/`), `settings.mail.sig`, oppsett og fjerning i `EPOST.md` |
| Backoffice (forhåndsvisning, oppdiktede data) | `js/backoffice.js`, `css/backoffice.css`, menygruppen Backoffice i `js/shell.js` |
| Pushvarsler (tillegg): «Varsler på denne enheten» i profilmenyen; varsel når du tagges i en oppgave, en oppgave legges på avdelingen din eller avdelingen får en beskjed | `js/push.js`, `sw.js`, `S.onSaved` i `js/meetstore.js`, Edge Function `Push` (`supabase/functions/push/`, egen VAPID og kryptering uten bibliotek), migrasjon `029`, oppsett og fjerning i `PUSH.md` |
| Enkel forside for midlertidige medlemmer (store knapper, «I dag på huset»; «Vis hele forsiden»/«Enkel forside»; fellesbrukeren kontor@ er en arbeidsbruker og får hele forsiden og hele menyen, men kan velge den enkle) | `js/start.js`, kalles fra `show()` i `js/mydash.js`, stil `.st-*` i `css/shell.css` |
| Database-kall | `js/api.js` |

## Status (oppdateres når noe blir ferdig)
**I drift:**
- månedsrapport med PDF-import av gamle rapporter, og frister den 4. (tekster) og 6. (ferdig)
- møter: fri, Teams, maler, transkripsjon og bilder
- oppgaver, notater, prosjekter og drømmeprosjekter, kontakter med GDPR-samtykke
- innkjøp og Standardheftet (trykk med utfall og skjæremerker)
- lagring og sikkerhetskopi, tilbakemeldinger
- Outlook-tillegget, som venter på å dukke opp hos brukerne
- **Kalender** (desember 2026):
  - leser 9 Outlook-kalendere gjennom gruppen «Kontor kalender», låst med RBAC i Exchange
  - skriver bare i `kontor@`
  - fast henting hvert 15. minutt (cron-jobb 3), og henting når kalenderen åpnes
  - fase 1 av `docs/KALENDER-PLAN.md`: visninger (3 dager, man–fre, uke, måned), rutenett 08–17 eller liste, filter per person, dobbeltklikk for ny, typer som innstilling, standardtider og maks per dag
  - 12.12: tavle med lapper og «Endre tavla», besøkskort med samtykke, oppmøte og «Ikke møtt», møter fra Kontor legges i Outlook med inviterte (`js/invite.js`), migrasjon `013`
  - 12.12 runde 2: bookingmodus (høyreklikk/langt trykk), «Besøkende og statistikk» (anonym `cal_journeys`), vert, hurtigmøte → fritt møte, overlevering, telefonbok, innsjekkliste via utvidelsen 2.3.0, SMS-plassholder, migrasjon `014`
  - live fra Outlook: Graph-varsler (`?hook=1`, abonnement fornyes av cron) og Realtime på `cal_events`, migrasjon `015`
  - 16.12: omvisning i forenklet skjema (navn, telefon, kan kontaktes, minikalender med tid på samme linje; halv firkant = 1 omvisning, full = fullt, «Overstyr?» for å booke likevel; alltid 30 min, tittelen lages av navnet; «Flere valg» for vert/notat/Outlook; `simple: true` på typen); pek i høyre del av en dag i rutenettet så trekker hendelsene seg inn mot venstre og du kan dobbeltklikke bak dem (`squeeze`); gruppekalendere (Microsoft 365-grupper som fhs@) kan legges inn som kilde (KALENDER.md punkt 11, trenger Group.Read.All)
  - 16.12 runde 2: omvisning går til første ledige tid (hverdager, standardtid uten omvisning, under maks), tidene på én linje med «Annet tidspunkt» under og dagens hendelser under det (tatt tid er overstreket); notat vises alltid; Outlook er skjult og alltid på; fra E-post leser «Book omvisning» skjemaet fra nettsiden (`parseForm` i `js/mail.js`: navn, telefon, alder, interesser, kommentar, «for noen andre») og krysser av «kan kontaktes» (samtykket i skjemaet)
  - **Neste:** SMS (Phonero), varsel til vert, designpiloten
- **Avdelinger** (12.12, migrasjon `016`, se `docs/AVDELINGER.md`):
  - eget dashbord per avdeling med moduler; standard settes ut fra navnet, avdelingsadmin endrer rekkefølge, hver person kan skjule
  - personkort for ansatte (Kontakter › Ansatte) med private felt bare for ansatte, arbeidsdager og prosjektstilling
  - logg over endringer og innsyn i personkort og besøkskort (`audit_log`, bare felt, aldri verdier)
  - rollen «Medlem (midlertidig)» med utløpsdato: kan ikke slette noe (sperret i RLS)
  - Kjøkken: oppskrifter med allergener fra nøkkelord, bilde, vurdering, oppskriftskort, handleliste, ukesmeny
  - Søkologene: søknader med status, interne notater, kontakter og kontaktlogg
  - Nørds: SoMe-kort (dager siden post), no-show for omvisning og besøksdager, podcast, nettside-lenke
  - Drift: feil og mangler med offentlig QR-skjema (`#/feil/<hus>?rom=`) og romliste
  - «Prøvedag» heter nå «besøksdag» i appen; gamle oppføringer kjennes fortsatt igjen
- **Avdelinger som tåler endring og tilganger** (12.12, migrasjon `017`):
  - avdelinger med historikk kan bare arkiveres; rapportene husker navnet (`dept_name`, låst når ferdig og for tidligere måneder)
  - innkjøp kobles med `department_id`; funksjonspakker (`packs`) velges på avdelingen
  - «Endre avdelinger»: ny, endre, del opp (med forslag til hva som flyttes), slå sammen, arkiver, gjenopprett, slett tomme
  - rapport og PDF viser avdelingene som fantes den måneden
  - tilganger per bruker (`memberships.permissions`, `has_perm`): avdelinger, slette, se_logg, dashbord_last; endres i fanen «Tilgang» på personkortet eller «Tilganger» under Folk og tilgang
- **Grunnmur før designet** (12.12, migrasjon `018`, se `docs/FOR-DESIGN.md`):
  - widgets: felles byggeklosser for dashbord og avdelingssider; «Mitt dashbord» med størrelse, rekkefølge, legg til, standard for alle/admin, lås
  - «Sett på tavla»: høyreklikk/langt trykk på oppgaver, møter, kalenderavtaler og søknader → dag, valgfri tid, prioritet (varseltrekant); vises i dagsplan, tavlevisning, uke/måned og widget; live
  - oppgavefrister i kalenderen er av som standard (kan slås på under «Vis»)
  - søknader: arkiv «Hvor vi kan søke» (beløp fra–til, kriterier, notater, vedlegg, kontakter) → «Gjør om til søknad»; steg er oppgaver fra søknadsmaler med relative frister; ekstra steg ved innvilget/avslått
  - prosjektfaser: oppgavelister i faner; neste fase vises i Oppgaver når forrige er ferdig eller slås på
  - bedrifter som egne kort med kontaktpersoner (faner: Oversikt, Kontaktpersoner, Notater)

- **Designpilot** (12.12, se `docs/DESIGN.md`):
  - farger som variabler (`--primary`, `--secondary`, `--tertiary`, `--surface`), avledede nyanser med `color-mix`
  - ny header (avdelingsvelger, søk Ctrl+K, «Snarveier: <side>», + Ny, profilmeny) og verktøymeny med utrekk og smal modus
  - regel: Ctrl/⌘+klikk = ny, Shift+klikk = søk i området, langt trykk = ny; tastene `/`, `N`, `?`, `Esc`
  - mobil: bunnmeny, avdelinger i menyen
  - Hjem = dashbordet (hele huset), kalender med «Kun <avdeling>», møter med åpent neste møte; gammel oversikt på `#/oversikt`
  - Nedlastinger samler Standardheftet, utvidelsen, Outlook-tillegget og husets maler
  - runde 1 med tilbakemeldinger: merke for usette tilbakemeldinger på profilknappen, kalender 08–18 fast (før 08 legges på 08, etter 18 i rad under), dashbord med dra og slipp og størrelse i hjørnet, kalender-widget med «Vis kun»-bryter, segmentknapper i samme stil overalt
  - runde 2: møter som hvite linjer med prikkmeny (Åpne planen, Start møtet, Meld inn sak, Sett på tavla), avdelingsnavn med vanlig skrift overalt (`api.prettyDept`; PDF-titlene er fortsatt store), dager som har vært er grå i kalenderkortet, personkortet spør før ulagrede endringer forsvinner (`guard()` i `js/modal.js`)
  - runde 3: brødsmulesti under headeren på alle sider (erstatter «‹ Tilbake» og overlinjene), samme sidetopp og primærknapper overalt, oppgaver åpnes og opprettes som popup
  - møter har faner for stegene Planlegging → Møtet → Referat og eksport (`#msteps`); hopper du over et steg, kommer en advarsel i stedet for sperre
  - Ctrl/⌘+klikk på Oppgaver, Notater og Kontakter lager ny i popup der du står (`INPLACE` i `js/shell.js`); utrekkene i menyen styres med JS (åpner etter 90 ms, bytter med en gang, lukker 160 ms etter at musa går)
  - kalenderkortet har piler for å bla i uker og «I dag»; søknadssteg som krysses av i Oppgaver eller på dashbordet flytter neste frist og status (`grants.stepDone`)
  - søket er et felt i headeren med nedtrekk under (mobil: eget søkevindu); «Din avdeling»: fast knapp i headeren til hovedavdelingen og pil for å bytte (lagres per bruker, `user_prefs` `main_dept`), og eget menypunkt under Hjem (Hjem med fylt hvitt hus-ikon; utrekk med alle avdelinger; Ctrl/⌘+klikk = avdelingskortet)
  - flere Ctrl/⌘+klikk i menyen (`CTRL` i `js/shell.js`): Innkjøp = ny vare i popup for din avdeling (`purchase.quickAdd`), Nedlastinger = popup (`downloads.openPopup`), Månedsrapport = rett til din avdelings tekst i rapporten
  - mobil forenklet (13.12): headeren har bare avdelingsknappen, snarveier og personkortet (meny, søk og «+ Ny» ligger i bunnmenyen og snarveimenyen); sidemenyen viser ikke lenger avdelingene øverst; brødsmuler bare når stien er dypere enn «Hjem › side»
  - mobil-mønstre: `data-mob-more="Tekst"` skjuler en knapp på mobil og legger den under «På denne siden» i snarveimenyen; `mob-hide`/`mob-only`; filterrader med `mf-fold` (og `mf-keep` på søkefeltet) brettes sammen bak en «Filter»-knapp; kalenderen har visning i nedtrekk og rutenett/liste/vis bak filterknappen
  - mobil runde 2 (13.12): menyknappen helt til venstre i headeren, avdelingsvalget uten boks (vanlig vekt); bunnmenyen er større og løftet fra kanten (iOS); siste knapp er «Din snarvei» (velg første gang, hold inne 3 sek for å bytte; lagres i nettleseren)
  - runde 3 (13.12): bunnmenyen lavere; kalenderkortet har bryteren «Kun min avd.» helt til høyre (følger hovedavdelingen, uten avdelingsnavn); søkevinduet på mobil har X og får tastaturet med en gang; søketreff med vanlig hovedpunkt, tynn resten og fet der det treffer
  - «Legg på hjemskjermen» (ikonet er Fontenehus-piktogrammet på hvitt, laget fra `assets/logos/sarpsborg/ikon.svg`; `js/install.js`, `manifest.webmanifest`, tom `sw.js`, ikoner i `assets/app/`): popup på mobil i vanlig nettleser; Android får installeringsknapp, iPhone får forklaring; «Ikke nå» = 14 dager
  - innkjøpsvinduet spør også før ulagrede endringer forsvinner (`guard()`); korte dialoger (tavla, widgets, avdelinger) lukker som før
  - kontaktkortet som popup med faner (Kontaktinformasjon, Bedrift, Samtykker, Notater) og «Skjermet»: telefon, e-post og notat i `contact_p`, som bare ansatte kan lese (migrasjon `019`)

- **Dialog og avtaler** (13.12, migrasjon `020`):
  - bedriftskortet har fanene Oversikt · Kontaktpersoner · Dialog · Avtaler · Notater; kontaktkortet har Dialog (bare ansatte)
  - Outlook-tillegget lagrer en e-post med hele tråden (sitatene deles opp i meldinger) på en kontaktperson, og som standard også på bedriften; samme tråd igjen legger bare til nye meldinger; ukjent avsender kan bli ny kontakt (bedrift gjettes fra e-postdomenet)
  - «Registrer kontakt» (telefon, møte, e-post, besøk) med kort notat; samtalen vises som chat, og «Vises også på bedriften» kan slås av
  - «Hold kontakt» (måned … år) på bedrift (hvem som helst der teller) og på person (bare den personen); «Bør kontaktes» på dashbordet for admin og fanen Kontakter › Følg opp
  - skriftlige avtaler: type, fra–til, påminnelse om fornyelse, lenke til dokumentet, notat
  - `convo` og `avtale` kan bare leses av ansatte; samtaler lagres aldri i nettleseren
  - e-post runde 2 (13.12): bare knappen (ingen automatisk lesing av postkasser, for å skjerme private tråder); hver melding lagres med Fra/Til/Kopi og tid, bare den nye teksten (sitater som ikke finnes fra før tas med én gang), vedlegg som navn + «Åpne i Outlook» for den som lagret; samme tråd (conversationId) får nye meldinger
  - tråden legges på alle person- og bedriftskort med en av adressene (`contactIds`, `orgIds`, `matchCards`/`relinkAll` i `js/dialog.js`); resten vises som navnelapper (+x etter to linjer); trykk/høyreklikk på en lapp = navn, e-post og «Opprett kontakt»
  - ingen treff → Kontakter › «Venter på behandling» (bare admin): lag kort fra lappene, legg på en kontakt eller forkast; e-posten flyttes når et kort får adressen
  - kontaktkortet: «Bedriftskontakt» er en avkrysning (ny kontakt starter uten), fanen Bedrift vises først da, med «+ Ny bedrift»
  - senere, hvis daglig leder sier ja: automatisk følging av lagrede tråder via Microsoft Graph (bare tråder som allerede er lagret, alle ansattes postkasser)

- **Backoffice – forhåndsvisning** (13.12, `#/backoffice/<fane>`, egen menygruppe «Backoffice», bare ansatte):
  - tydelig merket «ikke i bruk ennå»; ingen kobling til WinOrg, Phonero, e-post eller rapporter; medlemmer, samtaler og e-poster er oppdiktet (adresser på eksempel.no)
  - Sentralbord: «Kalender»-knapp som åpner den ekte uka i popup, «+ Legg til ny» med kalendertypene (åpner kalenderens eget skjema, `calendar.quickNew`), oppdiktet sentralbord (kø, svar, overfør direkte/med forvarsel til ansatt, parker, ta beskjed, ring ut, logg) og snarveier (Telefonbok, Dagsplan, Tavla, Ikke møtt, Besøkende)
  - mobil: fanene på to linjer, forhåndsvisnings-merket er én linje som kan åpnes, «Registrer nytt medlem» og «Ansatte og roller» ligger i snarveimenyen, Reachout vises som kort, ingen automatisk fokus (tastaturet spretter ikke opp)
  - Oppmøteregistrering: for å skrive av papirlista med bare tastaturet (Tab bare mellom tekstfelt, Tab fra siste felt = ny linje, Tab fra tomt navn = Omvisninger/Besøkende/Lunsj/Praksis, Ctrl+Enter lagrer; «920» blir 09:20); ansatte merkes med rollefarge og telles ikke; Oppmøterapport med filtre, nøkkeltall og tabell; registreringer bare i minnet
  - Reachout: medlemmer over sin egen grense (7–30 dager), dager siden oppmøte og dager over grensen; trykk på ønsket måte = SMS/telefon/e-post i popup, høyreklikk = annen måte; «Gjennomført» → «Lagre registrert reachout på X?» med måte, tid, hvem, resultat og notat → logg
  - E-post (fellespostkasse), Oppgaver (egne daglige for Backoffice) og Beskjeder (til ansatt på SMS/e-post, eller ligger til de er merket løst)
  - «Registrer nytt medlem» etter papirskjemaet og taushetserklæringen; lagres ingen steder
  - det eneste ekte: kalenderen og «Ansatte og roller» (`settings.backofficeStaff`)
  - Notater-fanen er tatt bort (ikke med i lista over faner)

- **Avdelinger med faner** (13.12, migrasjon `022`): `#/avd/<id>/<fane>`; navn og faner står fast øverst (`deptTabs`, `PACK_TABS`, `COMMON_TABS`, `TABS` i `js/dept.js`)
  - første fane «I dag» (hva skjer i dag) med kort etter pakkene: Kjøkken = Dagens rett med «Start planlegging» (oppskriften: handleliste, fremgangsmåte, bilde, lenke til oppskrift på nett); Kommunikasjon (Nørds) = SoMe-aktivitet, Faste oppgaver, Besøk og no-show; Drift = Avvik og Telefonbok for drift; Søknader = søknadsstatus, Bør kontaktes og Budsjett (forhåndsvisning med oppdiktede tall); Jobb og studie = læreplaner og MinPlan (plassholder); alle = møter/frister i dag, Beskjeder og Oppgaver (utdrag)
  - pakkefaner: Ukesmeny, Oppskrifter · Avvik · SoMe og idébank, Faste oppgaver, Besøk og no-show · Søknader · Læreplaner og MinPlan
  - alle har Kalender (uka + møter), Oppgaver, Beskjeder, Kontakter (dager siden kontakt og ↻ rask logg for ansatte), Prosjekter, Notater, Regnskap (innkjøp i år + budsjett-forhåndsvisning) og Om avdelingen
  - Beskjeder: plattformens meldinger til avdelinger; signatur «– fornavn», på fellesbrukere (kontor@ og `settings.sharedAccounts`) tom og påkrevd
  - Faste oppgaver (16.12: fane for alle avdelinger, ikke bare Nørds; vises også i Oppgaver med ↻ og avdelingsnavn, kan krysses av der, «Skjul faste oppgaver» under Vis): nyhetsbrev hver fredag, prepp før husmøtet og standardmøtet, månedsrapport innen den 6.; «x dager igjen», delmål som krysses av og kan endres
  - den gamle modul-oversikten finnes fortsatt på `#/avd/<id>/oversikt` (og som widgets på dashbordet)
- **Avdelingsikoner** (13.12): plassholder-ikon per type (kjøkken, drift, data og kommunikasjon (laptop med </>, Nørds), markedsføring (megafon), søknader, jobb og studie, ledelse, annen) som SVG med `currentColor`; strek-variant i sidemenyen i samme farge som resten av menyen (ikonet foran navnet på avdelingssiden er tatt bort igjen); ikon og farge velges under «Om avdelingen» › Utseende, ellers settes ikonet ut fra pakken eller navnet
- **SoMe-statistikk** (13.12, tillegg, migrasjon `023` og `024`, se `SOME.md`): «+ Kanal» med plattformvalg; tall hentes hver time (følgere, +x siste 30 dager, siste innlegg) for YouTube (`YOUTUBE_API_KEY`), Facebook og Instagram (`META_PAGE_TOKEN`, sidetoken som ikke utløper), TikTok og LinkedIn (admin trykker «Koble til» → innlogging → `…/Some/cb/<plattform>`, token i `some_tokens` som bare serverfunksjonen leser; state signert med HMAC). Snapchat registreres for hånd. Bygget og testet mot falske API-svar; venter på at Håkon setter opp nøklene
- **Gamle rapporter etter oppdeling** (migrasjon `021`): importen lagrer avdelingsnavnet slik det sto i PDF-en (`dept_name`), så en importert måned fra før en oppdeling ikke får dagens navn

- **Tilbakemeldinger 13.12 kveld:**
  - SoMe-kortene: uten bokser, stort plattformikon (favicon via Google), tittel og følgere/abonnenter (+x siste 30 d), «x d» høyrestilt; visninger og antall innlegg vises ikke før tallene er større; navn og ikon lenker til profilen, ✓/× ved peking, dra ⋮⋮ for rekkefølge
  - skjema i popup har felles stil: `cls: 'kp-form'` på `popup()` (brukt i ny kanal, beskjed, faste oppgaver, idé)
  - avdelingsikonene i sidemenyen (også i utrekket) har samme farge som de andre menyikonene; Beskjeder er eget menypunkt med fjærpenn-ikon
  - faste oppgaver uten delmål; «I dag» viser de tre nærmeste som ikke er gjort; Oppgaver-kortet står over Faste oppgaver
  - notater: «Mapper / Tabell» (sorter på kolonner, filter på mappe, avdeling, person, «Mangler»), antall ord, «Hører til» (Huset eller én avdeling, `n.scope = 'hus'`) og personer er påkrevd og fylles inn med deg og din avdeling
  - Teams-møter: «Er ikke et Teams-møte likevel» gjør om til fritt møte; i møtelista vises Teams-ikonet (klikkbart med lenke, varseltrekant uten)
  - «+ Ny» i headeren: sekundærfargen med hvit tekst
  - headeren: avdelingen uten boks og bakgrunn (chevron til venstre, hele navnet), søket midt i headeren (fra 1100 px)
  - møtesiden: tre toner på knappene (nøytral = planlegg/referat, sekundær = start, primær = pågår/pause), statuspiller grå (bare «pågår» i primærfarge), én linje per knapp (kortere navn), gjennomførte møter litt mørkere
  - varsel i sidemenyen når en avdeling er tagget i noe nytt (`js/deptnew.js`)
  - notat-tabellen (`tableOnly` i `js/notes.js`) i samme stil som kortene; tomt felt når avdeling/person mangler; «Sist endret» under mappene viser de 10 siste i samme tabell, med «Se alle»

- **Arrangementer** (14.12, tillegg, migrasjon `025`): eget menypunkt (`#/arrangementer`, Ctrl/⌘+klikk = nytt); tittel, dato, start/slutt, påmeldingsfrist, plasser, reserveplasser (4 som standard), sted, kontaktperson, informasjon, lenke; seks maler (Fest, Tur og friluft, Kultur og kino, Kurs og foredrag, Jul, Enkel) som setter farge og pynt; påmeldingslista forhåndsvises og skrives ut på A4 (én boks per plass, reserve i gult, QR til lenka når den finnes, «fornavn og forbokstav i etternavn»); «Hvem deltok» fylles inn etterpå («kari hansen» → «Kari H.»), lagres i `arr_p` som bare ansatte kan lese og aldri i nettleseren
  - runde 2: arrangementene vises i kalenderen (type «Arrangement», lilla); hver mal har egen ramme rundt arket (stiplet, dobbel, polkagris-stripe for jul …) og tonet topp; egenandel (beløp) og «Vipps-QR på lista»; husets Vipps (`settings.vipps`: nummer, navn, lenke fra Vipps-QR) legges inn på Kjøkken › Regnskap
  - runde 3 (16.12): teksten i hver boks er borte (står én gang over lista); julerammen skrives ut riktig (hvit flate oppå stripene i stedet for maske); «Last ned PDF» (A4, html2canvas + jsPDF, `downloadPdf()`)

  - runde 4 (17.12, tillegg Canva, se `CANVA.md`): «Åpne i Canva» – påmeldingslista bygges som PowerPoint (A4, ekte tekst, bokser, QR som bilder, ramme og farger fra malen) og sendes til Canva (Connect API, design import, per person «Koble til Canva» med PKCE) eller lastes ned som .pptx for import for hånd; migrasjon `028` er kjørt og funksjonen `Canva` lagt ut (17.12); **venter på** Canva-integrasjonen og hemmelighetene `CANVA_CLIENT_ID/SECRET`

- **Personvern-e-post og egne faner** (15.12):
  - kontaktkortet › Samtykker: «E-post om personvern» med status; «Skriv e-posten» lager en tekst med det vi faktisk har lagret (navn, e-post, telefon, bedrift og rolle, avdelinger, notater, samtaler, nyhetsbrev), formål og grunnlag (berettiget interesse, art. 6 nr. 1 f), lagringstid, rettigheter og Datatilsynet; «Kopier e-posten» gir HTML med knappen «Be om endring eller sletting» (mailto til `settings.privacyEmail`), eller «Åpne i e-postprogrammet»; «Merk som sendt» → `c.gdpr`
  - bedriftskontakter lagt inn etter at ordningen startet (`settings.gdprSince`) uten sendt e-post etter 7 dager gir oppgave med frist i dag til den som la dem inn (`c.gdprTask`, lages i den personens egen Kontor); oppgaven krysses av når e-posten merkes som sendt
  - «+» bakerst i fanene på kontaktkort og bedriftskort lager egne faner med fritekst (på skjermede kontakter ligger de i `contact_p`)

- **Tavla som egen side** (15.12, migrasjon `026`): menypunkt Tavla under Kalender; dag- og ukevisning med datovelger og piler; rekkefølge Beskjeder → Husplan (møter, omvisninger, arrangementer og lapper med klokkeslett) → Besøksdager og bursdager → avdelingene (oppgaver med frist den dagen + lapper for avdelingen); + eller høyreklikk i en boks/rute = sett på tavla akkurat der; «Sett på tavla» (også Ctrl/⌘+klikk på Tavla i menyen): dato øverst, kategori, klokkeslett for husplanen, tittel, mer informasjon, viktig; lagres med navnet til den som satte det på (`by_name`); for en avdeling blir det en oppgave med frist den dagen; til høyre vises det som allerede står på tavla den dagen. Den gamle skjermvisningen (`#/kalender/tavle`) er «Vis på skjerm»

  - 17.12: oppgaver står hos avdelingen de hører til (`t.dept`), ellers hos avdelingen tagget person har som hovedavdeling (`department_ids[0]`, `taskDepts()` i `js/tavla.js`), på fristen eller hver dag i perioden (`t.start`–`t.due`); dra og slipp oppgaver og avdelingslapper mellom avdelinger (og dager i ukevisningen; perioder beholder datoene) – setter `t.dept`, lapper flyttes med `board.movePin`

- **Outlook-tillegget 1.2.0.0** (15.12): to nye knapper i gruppen Kontor. «Legg til kontakt» (e-post, også mobil; `?mode=kontakt` i `outlook/taskpane.js`): velg person i e-posten, navn/telefon/rolle/bedrift gjettes fra signatur og adresse (`phoneFrom`, `roleFrom`, `orgFromSig`), finnes bedriften kobles den, ellers «Lag bedriftskort også»; finnes kontakten fra før vises lenke. «Opprett arrangement» (avtaler, egne og inviterte; `?mode=arr`): tittel, dato, tid, sted og beskrivelse fra avtalen, frist (2 dager før), plasser, egenandel, mal → `arr` i Kontor (`outlookKey` hindrer dobbelt)

- **Innkjøp i faner** (15.12, migrasjon `027`): Handlelister (`#/innkjop`, `js/shopping.js`) · Ønskeliste (`#/innkjop/onsker`, den gamle innkjøpslista med budsjett) · Nye ønsker · Til nettsiden (offentlig ønskeliste, `#/innkjop/onskeliste`)
  - handlelister er egne lister (`meet_items` kind `handel`, én post per liste med `rows`); oversikten som notatarkivet: Mapper (`settings.handelFolders`, standard Kjøkken/Drift/Arrangementer/Diverse, `#/innkjop/m/<mappe>`) eller Tabell (sorter, filter på mappe/ansvar/status), søk i lister og varer
  - én liste (`#/innkjop/l/<id>`): navn, mappe, ansvar (avdeling `d:<id>` eller person `p:<navn>`), handles innen, status, notat; tabell Vare · Antall · Butikk · Ca. pris · Lenke · Merknad med avkrysning, ny linje kommer av seg selv, lagres fortløpende; Kopier, Skriv ut (A4), Last ned (Excel)
  - «Sett som oppgave»: oppgave med frist, ansvar, lenke til lista og varene (`task.handel`), og valgfritt kalenderskjemaet ferdig utfylt (`calendar.quickNew(c, kind, after, { title, body, date })`)
  - høyreklikk/⋯ på en rad: «Flytt til ønskelista»; på et ønske: «Flytt til handlelista» (velg liste eller lag ny)
  - Ctrl/⌘+klikk på Innkjøp = «Ny handleliste» (Handleliste/Ønskeliste øverst); kjøkkenets handleliste har «Lag handleliste i Innkjøp»; eldre enkeltvarer samles automatisk i én liste

- **Tilbakemeldinger 15.12:** (?) ved «Legg til» og i tekstfeltene i møter og notater viser /-kommandoene i dokumentet; Enter i et element (Forslag, Resultat …) gir nytt tekstavsnitt under (Shift+Enter = linjeskift); ingen strek under «Legg til · eller skriv /»; norsk dato overalt (`js/datefield.js`); felt i kalenderskjemaet i samme stil som `kp-form`, dato/tid får felles stil; lenke til forvaltningssystem (Propely) ved Avvik (`settings.depts[id].ext`, settes av admin); feltene i Backoffice › Oppmøteregistrering i vanlig stil

- **Meldingsmaler** (15.12): admin-side med husets egne tekster; personvern-e-posten bruker malen for bedrift eller privat (plassholdere `{fornavn}`, `{lagret}`, `{bedrift}`, `{knapp}` …); meldingene til medlemmer sendes ikke automatisk ennå (venter på SMS/e-post)

- **Sjekket i produksjon 15.12 (Supabase-koblingen):** 025, 026 og 027 er kjørt; cron-jobbene går (kalender hvert 15. min, SoMe hver time, varsler ukentlig); `Some` lagt ut på nytt med «Verify JWT» av (cron og TikTok/LinkedIn-innlogging fikk 401); kalender- og SoMe-hentingen venter nå 30 s på svar (før 5 s, ga tidsavbrudd); YouTube, Facebook og Instagram hentes automatisk

- **Spotify i SoMe** (15.12): podkast som egen plattform (`SPOTIFY_CLIENT_ID/SECRET`, Client credentials); viser antall episoder og siste episode, fordi Spotify ikke deler følgere i API-et

- **Designgjennomgang** (15.12, se `docs/DESIGN.md`): murstein på I dag og Hjem (`masonry()` i `js/ui.js`), avdelingsfaner på én linje (også mobil), tomme lister som hvite kort (`.card.empty`), felles ramme på alle felt, kalenderskjemaet med popup-tittel, budsjettkortet holder seg i kortet, norske sidetitler, «Lenke til Propely» bare under Avvik; runde 2 (16.12): like søkefelt overalt (44 px med ikon), fanekort med ett kort i full bredde, tomme lister i Avvik/Oppskrifter/Ønskeliste som kort, avkrysningen «Egenandel» på arrangementer rettet

- **E-post** (16.12, tillegg, se `EPOST.md`): menypunktet Backoffice er byttet ut med **E-post** (`#/epost`, `#/epost/sendt`, `#/epost/arkiv`, `#/epost/m/<mappe>`, `#/epost/ny`); Ctrl/⌘+klikk = Backoffice-forhåndsvisningen, som også ligger nederst i utrekket og har brødsmule E-post › Backoffice
  - fellespostkassen post@ gjennom Edge Function `Epost` (bare `is_staff`, én fast postkasse `EPOST_POSTKASSE`, id-er sjekkes); ingenting lagres i databasen, nettleseren eller loggene
  - liste med uleste, søk, mapper; e-posten vises i en lukket ramme uten skript, bilder fra internett skjult til «Vis bilder», innebygde bilder (cid) vises; vedlegg lastes ned
  - Svar / Svar alle (i lesevinduet) og Videresend / Ny e-post (popup): «Med vennlig hilsen»-navn (husket i nettleseren; tomt og påkrevd på fellesbrukere) + husets signaturmal (`settings.mail.sig`, `{navn}`); svaret lages som Outlook-svar (createReply) så sitat og tråd blir riktige; «Send og arkiver»
  - «Book omvisning» åpner kalenderskjemaet med navnet (`quickNew(..., { visitor })`), «Lag oppgave» tar med emne og avsender
  - 17.12: signatur som husets Word-mal (navn + valgfri tittel ved siden av hverandre, logo, adresse, kontortelefon, «Følg oss» med ikoner fra `assets/mail/`; mal med `{navn}`, `{tittel}`, `[logo]`, `[følg]`); «Lag arrangement» viser arrangementsskjemaet under e-posten, med tomme felt som fylles inn for hånd (ingen gjetting – e-postene er ikke like)
  - i drift fra 16.12: Mail.ReadWrite + Mail.Send er gitt i Exchange (omfang «Kontor post», bare post@); appen «Kontor kalender» har Program-ID som begynner på 6fdc54e5 (ikke hemmelig)

- **Pushvarsler** (19.12, tillegg, se `PUSH.md`): Web Push for Android, PC/Mac og iPhone/iPad (iOS 16.4+, bare fra Hjem-skjermen); slås på per enhet i profilmenyen (med testvarsel); varsel når du tagges i en oppgave, en oppgave legges på avdelingen din (også dra og slipp på tavla) eller avdelingen får en beskjed – aldri om egne endringer; VAPID-nøkkelen lages av funksjonen selv (`push_keys`, ingen hemmeligheter); bygget og testet med falske push-tjenester (kryptering dekryptert og signatur sjekket i node). migrasjon `029` er kjørt og `Push` lagt ut (19.12, «Verify JWT» på); første ekte test er «Send et testvarsel» på en telefon

- **UX-agenter og første runde** (19.12, se `docs/UX-AGENTER.md` og `docs/ux/UX-RAPPORT-2026-12-19.md`):
  - `tools/ux/run.py` og agenten `ux-tester` med fem personaer
  - gruppe A er rettet: hovedknapper synlige på mobil (⚡ = «Mer»), kalender viser neste uke i helgen, «Til hvem?» og feil ved feltet på beskjeder, kontrast (`--primary-strong`, `--line-field`, fokus), etiketter i oppgaver, ny avtale starter på Møte («Beskjed»-typen heter «Påminnelse»), menyutrekk lukkes etter klikk, 44 px i headeren på mobil
  - alle kan sette på tavla (fellesbruker skriver navn; flytte/ta av fortsatt bare ansatte); migrasjon `030` er kjørt (19.12)
  - enkel forside for midlertidige medlemmer (`js/start.js`, valg i nettleseren); fellesbrukeren (kontor@) er en arbeidsbruker og får hele forsiden og hele menyen (Håkon 19.12), men skriver fortsatt navnet sitt og kan ikke slette beskjeder
  - gruppe B og C (samme kveld): Hjelp = «Kom i gang» (utvidelsen nederst for ansatte), klarspråk, grå tekst til `--mut`, Oppgaver «Mine · Min avdeling · Alle», «+ Meld inn en sak» for midlertidige medlemmer, avdelingsfaner med «Mer ▾», navn for fellesbruker og «Flere valg» i ny handleliste, «Angre» etter Gjort (`toast(msg, { label, run })`), hjelpetekst på innloggingen, «Din avdeling» i rapporten
  - personvern- og tilgangstest 20.12 (`tools/rls/`; rapporten er levert til Håkon, ikke lagt i repoet): ekte fornavn fjernet fra utvidelsen (2.3.1) og koden (finnes fortsatt i git-historikken); migrasjon `031` (midlertidige medlemmer sletter ikke filer, ser/endrer ikke besøkskort og husets innstillinger; QR-skjemaet for feil kan laste opp bilde uten innlogging) – RLS-testen er grønn lokalt (959/959), kjørt i produksjon 20.12 (QR-bilde uten innlogging bør prøves én gang); fellesbrukeren beholder ansatt-tilgang (arbeidsbruker)
  - runde 2 (samme kveld, `docs/ux/UX-RAPPORT-2026-12-19-runde2.md`): «På tavla i dag» fra samme kilde som tavla (`todayHtml()`), tavleboksen heter «Påminnelser» og viser åpne beskjeder i avdelingsboksene, ny oppgave får deg selv i «Hvem», `fieldErr()` for feil ved feltet, «Lukk» med spørsmål i «Sett på tavla», kort meny for midlertidige medlemmer, `.mt` overstyrer ikke lenger `--mut`, «Lagre arrangementet» øverst
  - runde 3 (20.12, `docs/ux/UX-RAPPORT-2026-12-20.md`): meny, forside, orientering, omvisning, besøksdag og e-post (falsk postkasse i testene, ingen ekte e-post røres); skjema fra nettsiden kan ikke besvares med «Svar» (gul merknad, «Book omvisning» som hovedknapp, «Arkiver e-posten» etter booking), «Kom» → «Book 1. besøksdag» i meldingen, bookingmodus med «Velg dag og tid …» (tastatur), knapper i `toast()` kunne ikke trykkes (rettet), kalendervinduene har fokusfelle og spør før utfylt skjema forkastes, minikalender med piltaster, «Endre forsiden» på mobil med ↑ ↓, midlertidige medlemmer ser ikke «Ikke møtt»/«Besøkende»/«Telefonbok», `document.title`, «Hopp til innholdet»
  - runde 4 (21.12, resten fra rapportene 19.12 og 20.12): «Book 1./2. besøksdag» i det enkle skjemaet (første ledige tid, `simple: true` på `provedag1/2`, `bookNext()`); fellesbrukeren skriver navnet sitt i kalenderen (`needName()`, huskes til fanen lukkes); e-post: «Gjør om til ▾» og «Mer ▾» (Flytt, Merk som ulest, Slett) og «Angre» etter flytting/sletting; sidemenyen med piltaster (ingen `role="menu"`), fokus til `h1` etter sidebytte med tastatur; «Din avdeling» over navnet i headeren; avdelingsfaner som nedtrekksliste på mobil; fokusfelle og fokus tilbake i `popup()`; `--fs-meta/--fs-label/--fs-body` (ingen skjermtekst under 12 px i kalender, avdeling, skall og e-post); bunnmeny for midlertidige medlemmer (Hjem, Tavla, Beskjeder, Kalender, Meny) og «Favoritt» i stedet for «Snarvei»; Oppgaver viser avdeling/person-filter bare under «Alle»; «Vis: 13 av 14»; fristlinje og «Mangler: …» i månedsrapporten; Innkjøp skjuler «Nye ønsker» og «Til nettsiden» for midlertidige medlemmer
- **Personvern, resten av testen 20.12** (21.12): migrasjon `032` (**må kjøres**): avtaler fra de ansattes Outlook kan bare ansatte lese i `cal_events`; midlertidige medlemmer leser `cal_events_pub` (uten tekst, deltakere, e-post og inviterte; `evTable()` i `js/calendar.js`); henvendelser fra ønskelista (`purchase_contacts`) bare for ansatte; `has_perm`/`is_staff`/`set_my_departments` kan ikke kalles uten innlogging. RLS-testen er grønn lokalt (987/987). `Push` sender ikke lenger fritekst: nettleseren sender `{ kind, id }`, funksjonen henter oppgaven/beskjeden og lager teksten selv; beskjeder vises som «Ny beskjed til <avdeling>» uten innhold (**må legges ut på nytt**). `varsler` lagrer bare tall i `notice_log` og logger ikke adresser (**må legges ut på nytt**). Lokal modus lagrer ikke avtaler. supabase-js er låst til 2.120.1. Gjenstår: navnene i git-historikken (Håkon: ikke omskriv), L4 (slette samtaler med kontakten), L7 (små tall i demografien), L9 (tekst ved sikkerhetskopien)

**Åpne punkter:**
- Avdelinger, ikke bygget ennå (se `docs/AVDELINGER.md`): passordliste, «prosjektversjon», kobling mot norsk produktkatalog.
- Importer alle gamle månedsrapporter.
- Historisk demografi fra WinOrg (inn- og utmeldingsdatoer). Venter på skjermbilde av kolonnene i WinOrg.
- Outlook-tillegget: manifest 1.3.1.0 (17.12: på e-post én Kontor-knapp med valgene «Send tråd til Kontor» (med «Opprett kontakt» når avsenderen er ukjent) og «Opprett arrangement» (tomme felt i sidepanelet); på avtaler som før) må lastes opp på nytt i Microsoft 365-admin (se `OPPSETT.md`) og testes.
- Mindre punkter:
  - e-post med en gang når noen tagges i en oppgave
  - bare admin kan slette møter
  - koble alle møtetyper til prosjekter
  - import av innkjøp fra Lovable
  - Propely: API-tilgang må avklares med Propely (bare lenke nå)
  - Supabase-e-postmaler sier fortsatt «Hjemmebase»

**Før designoverhaulen:** se `docs/FOR-DESIGN.md` (vedtatt rekkefølge og avgjørelser).

**Mot 1.0:** se `docs/MOT-1.0.md`. I korte trekk:
1. personer som egne oppføringer
2. samtykke per type data
3. medlemsrolle og medlemsside
4. logg over innsyn
5. sletteregler
6. drift med automatiske sikkerhetskopier og DPIA
