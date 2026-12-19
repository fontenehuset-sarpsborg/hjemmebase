# UX-rapport 19.12.2026

Første kjøring av UX-agentene (se `docs/UX-AGENTER.md`). 90 skjermbilder fra 16 vanlige oppgaver, som admin, ansatt og medlem, på mobil (390 px) og PC (1366 px). De er vurdert av fem agenter:
- **Randi:** medlem på mobil
- **Ahmed:** ny ansatt
- **Turid:** daglig leder
- **Jonas:** medlem i resepsjonen på felles PC
- **Fag:** en fagperson på tilgjengelighet og design

Testen ble kjørt en lørdag med oppdiktede data.

**Inntrykket samlet:** Kontor ser ryddig og helhetlig ut. Kortene, brødsmulestien, bunnmenyen på mobil og skjemaet «Meld inn en sak» får ros fra alle. Men de som er nye eller ikke vant med data, står fast på noen få, gjentatte ting:
- hovedknapper er gjemt på mobil
- Hjelp handler om noe annet enn det de trenger
- tomme visninger i helgen
- feilmeldinger som bare blinker nederst på skjermen
- husets egne ord brukes uten forklaring
- svak kontrast på nettopp de knappene man skal trykke på

## Gjort 19.12 (kveld)
- **Hele gruppe A** (punkt 1–10):
  - Hovedknapper vises alltid på mobil (`[data-mob-more]:not(.primary)`), og ⚡ heter «Mer».
  - I helgen viser kalenderen uka som kommer, og tomme dager får «Ingenting avtalt».
  - Beskjeder: «Til hvem?», og feilen vises ved valget.
  - Kontrast: `--primary-strong` på primærknapper, `--secondary-ink` på «+ Ny», tydelig fokus og kant på felt.
  - Oppgaver har etiketter.
  - Ny avtale starter på Møte, og kalendertypen «Beskjed» heter nå «Påminnelse».
  - Utrekk i menyen lukkes etter klikk.
  - Headeren på mobil har trykkflater på 44 px.
  - Fanene i Innkjøp går ikke lenger ut av skjermen.
- **Medlemmer kan sette ting på tavla** (migrasjon `030`). Fellesbrukeren skriver navnet sitt.
- **Enkel forside** (`js/start.js`) for midlertidige medlemmer og fellesbrukere: store knapper og «I dag på huset». «Vis hele forsiden» og «Enkel forside» bytter mellom dem.
- **Gruppe B og C** (samme kveld):
  - Hjelp er nå «Kom i gang» med korte forklaringer og knapper. Ansatte får flere punkter. Utvidelsen for WinOrg ligger nederst, lukket, bare for ansatte.
  - Klarspråk: «over fristen», «som gjentas», «Endre forsiden», «Feil og mangler», «noen gir deg en oppgave». Avdelingene har undertittel som verktøytips når man velger mottaker for en beskjed.
  - Grå tekst: 82 faste grå farger er byttet til `--mut` (5,5:1). Fokuskanten er tydeligere i kalender, arrangementer, møter og Backoffice.
  - Oppgaver: «Mine · Min avdeling · Alle», med «Mine» som standard. Valget huskes.
  - Møter for midlertidige medlemmer: «+ Meld inn en sak» er hovedknapp, og «+ Nytt møte» er skjult.
  - Avdelingssiden: I dag, pakkefanene, Kalender, Oppgaver og Beskjeder vises. Resten ligger under «Mer ▾».
  - Fellesbruker: navnefelt i «Ny handleliste». Mappe, ansvar og dato ligger under «Flere valg».
  - Like navn: «+ Ny kontakt», «+ Nytt møte» og «+ Ny avtale».
  - Mindre:
    - «Angre» i 5 sekunder etter «Gjort» på beskjeder (`toast(msg, { label, run })`).
    - Innloggingen forklarer koden og har eksempel «din@epost.no».
    - Ingen hint om hurtigtaster på berøringsskjerm eller for midlertidige medlemmer.
    - Det røde «!» på Samtykker vises ikke på nye kontakter.
    - «Din avdeling» står øverst og er merket i månedsrapporten.
- **Ikke gjort:**
  - Rulle til en ny oppgave uten frist etter lagring.
  - «Snarveier» heter fortsatt det på PC.
  - Fargekoder på merker og hendelser.
  - Søk på mobil i testen (testen trykker feil).

## Prioritert liste

Kolonnen «Hvem» viser hvilke agenter som fant det. Funn som flere fant uavhengig av hverandre står øverst.

### A. Rask gevinst: liten innsats, stor effekt
| # | Funn | Hvem | Forslag |
|---|---|---|---|
| 1 | **På mobil mangler knappen for å skrive en ny beskjed eller lage et nytt arrangement.** Den ligger bare i lyn-menyen ⚡, og den har ikke noe navn. | Randi, Ahmed, Fag (Jonas på PC er ikke berørt) | Fjern `data-mob-more` fra hovedknappene (`#bm-new` i `js/deptmsg.js`, `js/events.js`). Regel: hovedhandlingen på en side gjemmes aldri. Gi ⚡ et synlig navn («Mer») og `aria-label`. |
| 2 | **Kalenderen på Hjem og Kalender (Man–fre) viser forrige, tomme uke i helgen**, mens Tavla viser det som skjer i dag. | Ahmed, Turid, Jonas | Vis neste uke på lørdag og søndag (`js/calendar.js`, kalenderkortet i `js/widgets.js`). Skriv «Ingenting avtalt» på tomme dager. |
| 3 | **Beskjed uten valgt mottaker blir ikke sendt.** Feilen vises bare som en liten melding nederst, og man tror den er sendt. | Jonas, Turid | Velg avdelingen man står i, eller sin egen, på forhånd. Skriv «Til hvem? (velg minst én)» over knappene. Vis feilen ved knappene, ikke som toast. |
| 4 | **Hvit tekst på oransje primærknapper har 2,98:1 i kontrast. «+ Ny» i headeren har 2,19:1 og ser avslått ut.** | Fag, Jonas, Ahmed, Turid | `--primary-strong` (#b25527, 4,97:1) som bakgrunn på `.btn.primary`. `.hd-new` får `--secondary-ink`. Oransje lenketekst skal bruke `--primary-ink`. Oransje kan fortsatt brukes til ikoner, kanter og merker. |
| 5 | **«Ny oppgave» mangler etiketter.** Ledeteksten forsvinner når man skriver. «Personer» og «Legg til · eller skriv /» er uforståelig. | Ahmed, Turid, Fag | Synlige etiketter: «Hva skal gjøres?», «Hvem skal gjøre det?», «Frist». Plassholder «Skriv navnet til en kollega». Skjul /-linja til man trenger den. |
| 6 | **Kalenderskjemaet starter på typen «Beskjed».** Det forveksles med Beskjeder, og ordet «avtale» finnes ikke blant typene. | Ahmed, Turid, Jonas | Standardtype «Avtale» eller «Møte». Gi kalendertypen «Beskjed» et annet navn («Påminnelse»). Én forklarende linje under valgt type. Samme navn overalt («+ Ny avtale»). |
| 7 | **Medlemmer får tilbud om «Sett på tavla …» i menyen, og så et nei med teksten «Midlertidige medlemmer kan ikke …».** Teksten er feil for vanlige medlemmer. | Randi, Jonas | Skjul tilbudet når man ikke har lov (`js/shell.js`, `js/tavla.js`, `js/board.js`), og rett teksten. **Håkon avgjør:** skal medlemmer kunne sette ting på tavla, eller foreslå en lapp? |
| 8 | **Utrekkene i sidemenyen blir liggende over innholdet etter klikk** (PC). Det dekker Beskjeder på Tavla og møtenavnene på Møter. | Jonas, Turid | Lukk utrekket ved klikk på menypunktet, og ikke åpne det igjen før musa har vært utenfor (`js/shell.js`). |
| 9 | **For små trykkflater i headeren på mobil:** meny 40×36, ⚡ 40×36, avatar 36×36 og pila for avdeling 20×34. Også ‹ › i kalenderkortet og «Gjort». | Randi, Fag | 44×44 på mobil. Avdelingsnavn og pil blir én knapp. Usynlig trykkflate på små ikoner. |
| 10 | **«Ny handleliste» går ut av skjermen på mobil.** Lagre-knappen og avataren blir kuttet, og fanene i Innkjøp går ut til høyre. | Fag, Randi | `max-width: 100%` og `box-sizing` på arket, og `min-width: 0` på feltene. Fanene brytes eller blir en nedtrekksliste på mobil. |

### B. Viktig, middels innsats
| # | Funn | Hvem | Forslag |
|---|---|---|---|
| 11 | **Hjelp handler bare om Chrome-utvidelsen** (zip, `chrome://extensions`, Utviklermodus). Det finnes ingen hjelp til å bruke Kontor. | Alle fire personer | Ny «Kom i gang» på `#/hjelp` etter rolle: 5–6 korte punkter med lenke («Se oppgavene dine», «Legg igjen en beskjed», «Sett noe på tavla», «Meld inn sak», «Skriv avdelingens tekst i rapporten», «Legg inn en avtale»), og «Spør en ansatt» nederst. Utvidelsen flyttes til Nedlastinger. |
| 12 | **Husets egne ord står uten forklaring:** Søkologene, Nørds, Avvik, Prepp, forfalt, «(4 faste)», tagget, «Endre dashbordet», «Snarveier». | Ahmed, Turid, Randi | Vis avdelingens undertittel (`subtitle`) under navnet i velgere, tavla og beskjeder. Merk «Din avdeling». Klarspråk: «har gått over fristen», «gjentas», «nevnt», «Endre forsiden», «Feil og mangler», «På denne siden». |
| 13 | **Mye liten og lys grå tekst.** Nesten 1000 tekstbiter er under 14 px på mobil. Omtrent 90 faste grå fargekoder i CSS har 2,4–3,7:1 i kontrast, mest i `meet.css` og `calendar.css`. | Fag, Randi | Bytt til `var(--mut)` (5,5:1). Nye størrelser `--fs-meta` (13/14 px), `--fs-label` (14 px) og `--fs-body` (15 px). Overlinjer i 11 px med store bokstaver tas bort eller gjøres større. |
| 14 | **Hjem er for ansatte**, også for medlemmer og fellesbrukeren (rapportfrist, «Endre dashbordet», «Kun min avd.»). Det som skjer i dag vises ikke øverst. | Randi, Jonas, Turid | Standardoppsett for `medlem` og fellesbrukere: «I dag på huset» (utdrag av tavla) først, så store knapper (Legg igjen en beskjed · Se tavla · Meld inn sak · Ny handleliste). **Håkon avgjør.** |
| 15 | **Oppgaver viser hele huset.** Man må lete etter sine egne. | Randi, Ahmed, Turid | Fanene «Mine · Avdelingen · Alle», med «Mine» som standard (`js/tasks.js`). |
| 16 | **Møter for medlemmer:** «+ Meld inn sak» står langt nede, mens «Planlegg», «+ Møte» og ⋮ står øverst. | Randi, Jonas | For rollen `medlem`: «Meld inn sak» blir hovedknappen og står på hvert møtekort, og planleggingsknappene skjules. Lenke fra kortet «Kommende møter» på Hjem. |
| 17 | **Avdelingssiden har 13 faner.** Den siste er kuttet på PC, og på mobil vises det ikke at det finnes flere. | Ahmed, Turid, Fag | Pakkefanene og I dag vises, resten under «Mer ▾» (`js/dept.js`). |
| 18 | **Fellesbrukeren (kontor@):** Tavla og handleliste lagres med fellesbrukerens navn, og det finnes ikke noe navnefelt. | Jonas | Samme navnefelt som i beskjeder (`isShared`) i `js/tavla.js` og `js/shopping.js`. |
| 19 | **Skjemaene følger tre mønstre:** etiketter grå, fete eller ingen, og primærknappene heter ulike ting. Samme handling har ulike navn: «+ Opprett kontakt» og «Ny kontakt», «+ Legg inn» og «Ny avtale», «+ Møte» og «+ Nytt møte». | Fag, Turid, Ahmed | `kp-form` også i kalender og oppgave. Fast regel: «+ Ny <ting>» på knappen og i menyen. Avbryt til venstre, verb + ting til høyre. |
| 20 | **Fokusmarkering og feltkanter er svake** (rundt 2:1 og 1,4:1). Flere steder har `outline:none`. | Fag | Felles `:focus-visible` med `--primary-ink`. `--line-field` (#8b857d) på felt. Fjern `outline:none` i `calendar.css`, `events.css`, `app.css` og `backoffice.css`. |

### C. Mindre
- **Hint om hurtigtaster** (Ctrl+klikk, Shift+klikk, ⌘, høyreklikk) i utrekk, popuper og tomme lister, også på mobil. Skjul dem for medlemmer og på berøringsskjerm, og flytt dem til «Snarveier og hurtigtaster». En tom tavle får en vanlig knapp. *(Jonas, Ahmed, Turid, Fag)*
- **«Gjort» på beskjeder er lett å trykke på ved et uhell.** Vis «Angre» i 5 sekunder. *(Randi)*
- **Ny kontakt viser et rødt «!» på Samtykker før noe er skrevet.** «Tilknytning» og «Skjermet» er vanskelige ord. *(Ahmed)*
- **Månedsrapporten:** et kort øverst med «Din avdeling → Skriv teksten for november», dato på «Sist endret» og «dager» i stedet for «d». *(Ahmed)*
- **«Ny oppgave» uten frist havner langt nede etter lagring.** Rull dit og marker den. *(Turid)*
- **Innloggingen:** én linje om at koden kommer på e-post, eksempel «din@epost.no», knapp på 44 px, og samme navn som i headeren. *(Randi, Turid)*
- **Farger på merker og hendelser** har ingen fast betydning. Hvit tekst på sennep har 2,9:1. *(Fag)*
- **«Ny handleliste»:** vis bare navnet og legg resten under «Flere valg». *(Jonas)*

### Ikke funn (feil i testen)
- **«– – Kari» med dobbel strek** kom fra testdataene. Appen legger selv til streken.
- **To «Nørds» og «Drift» ved siden av «Kjøkken og drift»** kom fra testdataene.
- **Kontrast 1,1 i sidemenyen** var feilmålt (`color-mix` ble ikke lest).
- **mm/dd/åååå i datofelt på mobil** kom av at testnettleseren ikke var satt til norsk.

Testverktøyet er rettet for alle disse (`tools/ux/`).

## Det som fungerer bra (bør beholdes)
- **«Meld inn en sak»** er forbildet alle fem trekker fram: spørsmål som etiketter, store valg, «(valgfritt)» skrevet ut og lite på skjermen.
- **Tavla** er rolig og lett å lese: Husplan, Besøksdager og bursdager, og avdelingene i egne bokser.
- **Bunnmenyen på mobil** og **sidemenyen** har ikon og tekst og vanlige norske ord.
- **Kortene** er like overalt, med brødsmulesti og like sidetopper, så man kjenner igjen mønsteret.
- **Popupene** har tittel, × og primærknapp med verb. Eksempler i feltene («F.eks. Julebord 18.12.») hjelper.
- **«Lagres med navnet ditt»** og «Sett på tavla» viser hva som står der fra før. Det gir trygghet.
- **Varsler og Ny kontakt** forklarer med klarspråk hva som skjer med opplysningene.
- **Søket** svarer med en gang, med uthevede treff.

## Neste kjøring
- Kjør på en hverdag, eller legg inn kalenderhendelser i dag i `seed.js`.
- Legg til en rolle for fellesbrukeren (kontor@).
- Fullfør oppgavene (lagre arrangement, skriv ut, krysse av en oppgave, se lista etter «Lag handlelista»).
- Mål også mens en popup er åpen.
