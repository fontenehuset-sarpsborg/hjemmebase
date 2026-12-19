# UX-rapport 19.12.2026 – runde 2

Samme fem agenter som i runde 1 (se `docs/UX-AGENTER.md`), etter at gruppe A, B og C fra [runde 1](UX-RAPPORT-2026-12-19.md) var rettet. 94 skjermbilder, og alle stegene gikk gjennom.

**Samlet:** Alle fem sier at Kontor er tydelig lettere å komme i gang med:
- den enkle forsiden, Hjelp som «Kom i gang» og «Mine» i Oppgaver får mest ros
- feilene ved feltet i beskjeder og navnene på knappene
- svak kontrast gikk fra 1333 (uten feilmålinger) til 1037 i målingen. Etter rettingene under var tallet 104.

## Det flere fant, og som er rettet (samme kveld)
| Funn | Hvem | Rettet |
|---|---|---|
| Kortet «På tavla i dag» sa «ingenting», mens tavla var full | Randi, Turid, Ahmed, Fag | Kortet henter nå fra samme kilde som tavla (`todayHtml()` i `js/tavla.js`) og brukes både på Hjem og på den enkle forsiden |
| «Beskjeder» betydde to ting (boks på tavla og beskjeder til avdelingene) | Randi, Jonas, Turid | Boksen på tavla og i dagsplanen heter «Påminnelser». Åpne beskjeder til avdelingene vises i avdelingsboksen på tavla i dag, og Hjelp er rettet |
| En lagret oppgave uten navn «forsvant» under «Mine», og telleren regnet hele huset | Turid, Ahmed | Ny oppgave får deg selv i «Hvem» (kan fjernes), og telleren følger lista («åpne til deg») |
| «Ferdig» i «Sett på tavla» lukket uten å lagre | Randi, Jonas | Knappen heter «Lukk» og spør før en skrevet lapp forsvinner. Navnefeltet for fellesbrukeren står under Tittel |
| Feil om navn eller tom tekst kom som boble nederst | Jonas | `fieldErr()` (i `js/deptmsg.js`) viser feilen ved feltet i beskjed, tavla og ny handleliste |
| Avdelingsnavn uten forklaring (Søkologene, Nørds) | Randi, Ahmed, Jonas | Undertittelen står under navnet på mottakerknappene, som er 44 px |
| Ny avtale i helgen havnet på en dag som ikke vises | Jonas | Foreslår mandag når uka som kommer vises |
| «Planlegg», ⋮ og «QR-lenke» for midlertidige medlemmer | Randi, Jonas | Møtekortene har «+ Meld inn sak», og QR-knappen er skjult («Skjema for saker (QR)» for ansatte) |
| «Lagre arrangementet» lå nederst, mens «Skriv ut» var hovedknapp | Turid, Ahmed | Lagre er hovedknapp øverst, og Skriv ut er en vanlig knapp |
| `.mt { --mut: #857f77 }` overstyrte den mørkere grå tekstfargen | Fag | Overstyringen er fjernet (rundt 500 treff på svak kontrast) |
| Dagens dato i kalenderen, «God kveld» og bryteren «på» hadde 2,6–3:1 | Fag | `--primary-strong` og `--primary-ink`. Bryteren «av» er mørkere |
| Fokus i popup-skjemaene var nesten usynlig | Fag | Kanten bruker `--secondary-ink` |
| «Gjort»/«Slett» var 41×22 px og sto tett inntil hverandre | Randi, Turid, Fag | Større, mørkere og med mer avstand. Fellesbrukeren kan ikke slette beskjeder |
| Ord: «forfalt», «13 d», «Utløpt og ikke gjort», «Mitt dashbord» | Turid, Ahmed, Fag | «over fristen», «dager», «Over fristen», «Forsiden» |
| Felt uten navn for skjermleser | Fag | `aria-label` på filtre, dag i «Sett på tavla» og søket |
| Midlertidige medlemmer så 15 menypunkter og avdelingsvelgeren | Randi, Jonas, Turid | Kort meny (Hjem, Kalender, Tavla, Møter, Oppgaver, Beskjeder, Innkjøp) og «Flere sider». Avdelingsvelgeren er skjult |
| To like ikoner for tavla på forsiden | Randi, Jonas, Turid | «Sett noe på tavla» har et eget ikon, og undertekstene forklarer forskjellen på beskjed og tavla |
| «Vis hele forsiden» ble husket for alle ved den felles PC-en | Jonas | For fellesbrukeren huskes valget bare til fanen lukkes |
| Kalenderen på mobil hadde bare «+» | Ahmed | «+ Ny avtale» med tekst |

## Gjenstår (forslag til neste runde)
- **Avgjort (Håkon 19.12):** fellesbrukeren (kontor@) er en arbeidsbruker og får hele menyen og hele forsiden.
- **Mye tekst under 14 px på mobil:**
  - Gjelder blant annet timene i kalenderen, «Hele dagen» og overlinjer.
  - Legg inn faste størrelser (`--fs-meta`, `--fs-label`, `--fs-body`) i `tokens.css`, og bytt 9–11 px i `calendar.css`, `meet.css` og `dept.css`.
- **Avdelingsvelgeren i headeren:** pil og navn er to mål, og pila er 20 px bred. Gjør dem til én knapp.
- **Popup-skjemaene følger tre mønstre:**
  - Oppgave og kalender bruker ikke `kp-form`.
  - Avbryt-knappen heter «Lukk» eller «Avbryt».
  - Rekkefølgen på knappene i oppgavevinduet er ulik på mobil og PC.
- **For midlertidige medlemmer:**
  - Bunnmenyen kan ha Hjem, Tavla, Beskjeder, Kalender og Meny i stedet for «Snarvei».
  - Kalenderen kan vise bare noen typer.
  - Innkjøp kan skjule «Nye ønsker», «Til nettsiden» og Mapper/Tabell.
- **Filtre i Oppgaver på PC:** personlista og avdelingslista følger ikke fanen. De kan legges bak «Filter».
- **Kalender:** «Vis (13/14)» kan hete «Kalendere: 13 av 14», og Fra–Til kan stå på samme linje.
- **Månedsrapporten:** en linje om fristen og hvilke avdelinger som mangler.
- **Testen:**
  - Rollen `felles` (kontor@) med tom signatur.
  - Steg som lagrer (arrangement, tavle, kalender).
  - Kontakter i eksempeldataene.
  - Hopp over lukkede `<details>` og mål inne i popupen når den er åpen.
  - Norsk klokke i testnettleseren.
