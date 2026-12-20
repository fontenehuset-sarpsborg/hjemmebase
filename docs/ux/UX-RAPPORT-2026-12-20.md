# UX-rapport 20.12.2026 – meny, forside, orientering, omvisning, besøksdag og e-post

Testet med `tools/ux/run.py` (nye oppgaver: `sidemeny`, `dashbord`, `orientering`, `omvisning`, `besoksdag`, `epost`) og fire `ux-tester`-agenter: Ahmed (ny ansatt), Jonas (resepsjon/fellesbruker), Turid (daglig leder) og tilgjengelighetsspesialisten.

**E-post:** testene bruker en falsk postkasse i `tools/ux/fake-supabase.js` med tre oppdiktede e-poster. Ingen ekte e-post er lest, besvart eller sendt. Testene trykker aldri «Send». Hvis de likevel gjør det, merkes kjøringen med en advarsel (`window.__mailSent`).

## Rettet (samme dag)
| Funn (hvem) | Retting |
|---|---|
| «Svar» på skjema fra nettsiden går til nettsiden, ikke til personen (Jonas, Ahmed) | Gul merknad over knappene. «Svar» er tatt bort på skjema uten svaradresse. «Skriv til …» vises når skjemaet har e-post. «Book omvisning» er hovedknapp først i raden. Meldingen etter booking ber deg ringe personen og har knappen «Arkiver e-posten». |
| Engelsk emne «Form submission from:» (Ahmed) | Vises som «Skjema fra nettsiden: …» i lista, i lesevinduet og i oppgavetittelen. |
| «Sendt» sier ikke til hvem (Jonas) | «Sendt til Kari B. fra post@…». |
| Vinduet lukkes etter «Kom», og man glemmer neste steg (Jonas) | Meldingen etter «Kom» har knappen «Book 1. besøksdag». «Møtte ikke» har «Angre». |
| Booking av besøksdag gikk bare med mus/finger i rutenettet (tilgjengelighet, Ahmed) | Bookingstripa har «Velg dag og tid …» med datofelt. Stripa er `role="status"` og får fokus. Det står «trykk» og ikke «(Esc)» på berøringsskjerm. Bookingen starter på neste hverdag. |
| «Lagt inn» sier ikke hva (Jonas, Ahmed) | «Omvisning for Lise E. er lagt inn mandag 21. desember kl. 09:30». Lange meldinger står lenger. |
| **Knapper i meldingen nederst («Angre» o.l.) kunne ikke trykkes** (funnet av testen) | `.toast` hadde `pointer-events: none`. Knappen tar nå imot trykk, og meldingen ligger over vinduer og bunnmenyen. |
| «+ Ny avtale» ødelagt på mobil (alle) | Bare «+» i en rund knapp på 44 px på mobil, med `aria-label="Ny avtale"`. |
| Kalendervinduene slapp fokus og forkastet utfylt skjema på Esc (tilgjengelighet) | `aria-modal`, navn, fokusfelle og fokus tilbake. Esc eller klikk utenfor spør først hvis noe er endret. |
| Minikalenderen: 42 tabulatorstopp, «21, knapp», lav kontrast (tilgjengelighet) | Ett stopp med piltaster, navn som «mandag 21. desember, fullt», `aria-pressed`, mørk valgt dag og mørkere passerte dager. |
| «no-show» (Ahmed, Jonas) | «Kan kontaktes hvis personen ikke kommer». «Skjul i Kontor» har en forklaring. |
| Midlertidig medlem ser «Ikke møtt», «Besøkende og statistikk», «Telefonbok» (Turid) | Tatt ut av menyen og snarveiene for `medlem`. Egen avdeling ligger øverst og ikke under «Flere sider». |
| «Endre forsiden» manglet på mobil (Turid, Ahmed, tilgjengelighet) | Synlig på mobil. Kortene kan flyttes med ↑ ↓ (uten å dra). «×» har navn som «Fjern «Mine oppgaver»». |
| Forsiden for admin: «I dag på huset» nederst (Turid) | Standardoppsettet for admin har den rett etter kalenderen. Har du lagret ditt eget oppsett, trykker du «Tilbakestill min forside» for å få det. |
| «Legg til på dashbordet», «(bare admin)», kort som ikke er ferdige (Turid, Ahmed) | «Legg til på forsiden». Kort bare for ledere vises ikke for andre, og «Neste å snakke med» er skjult til den er ferdig. Knappene heter «Bruk for alle …» og «Tilbakestill min forside». |
| «Handleliste» og «Handlelister» (Turid, Ahmed) | «Handlelister» overalt. |
| «Ctrl K» på telefon (Turid, Ahmed, tilgjengelighet) | Tastekombinasjoner skjules på berøringsskjerm. |
| Skjermleser: sidetittel, hopp til innhold, uleste e-poster (tilgjengelighet) | `document.title` følger brødsmulen, «Hopp til innholdet», `lang="nb"`, «Ulest:» for skjermleser, `aria-current`, svarfeltet har navn, «Svaret er sendt» leses opp. |
| Små trykkflater på mobil (tilgjengelighet) | ✓/× for oppmøte, «Forkast svaret», pilene i minikalenderen og kalenderkortet og «Tilbake til innboks» er minst 44 px. Det er 8 px mellom ✓ og ×. |

## Gjenstår (forslag, ikke gjort)
- **Besøksdag i det enkle skjemaet** (Jonas, Ahmed): gjenbruke omvisningsskjemaet (minikalender og første ledige tid) for 1. og 2. besøksdag i stedet for bookingmodusen. Middels.
- **Fellesbruker skriver navn i kalenderen** (Jonas): «Lagt inn av» blir kontor@. Samme felt og huskeregel som i e-post. Middels.
- **Færre knapper i e-post** (Ahmed): Flytt, Merk som ulest og Slett under «Mer ▾». «Angre» etter Slett.
- **Sidemenyen med tastatur** (tilgjengelighet): `role="menu"` uten piltaster, mange tabulatorstopp i utrekkene, fokus til `h1` etter sidebytte.
- **Navn på snarveimenyen** (Ahmed, tilgjengelighet): «Snarveier», «Mer» og «Snarvei» i bunnmenyen er tre ord for to ting. Synlig navn og `aria-label` bør stemme overens.
- **Avdelingsvalget i headeren** (Turid, Ahmed): leses som «du er i Kjøkken og drift» på alle sider. Forslag: «Din avdeling: …» eller lettere skrift.
- **Avdelingsfaner på mobil** (Turid): brytes over flere linjer. Bør være én rad som rulles.
- **Kontrast og skriftstørrelse** (tilgjengelighet): klokkeslett i hendelser og e-postlista, tallet på Innboks og 9,5–11 px i kalenderrutenettet.
- `popup()` i `js/modal.js` trenger samme fokusfelle og fokus tilbake som kalendervinduene har fått nå.
- Den nye stilen på forsiden for admin gjelder bare dem som ikke har lagret sitt eget oppsett.

## Testen
- Nye stegtyper i `run.py`: `hover`, `scroll`, `clicktext`, `clicksel?`. `--only` tar en kommaliste.
- Den falske klienten har en omvisning med besøkende (Per Prøve, oppdiktet) forrige hverdag, `removed: false` på nye kalenderrader og en falsk `Epost`.
- `omvisning` og `epost` kjøres også som fellesbruker (kontor@).
- Mulig neste: rene tastaturtester (Tab fra Navn til «Legg inn», besøksdag bare med tastatur, fokus ikke på `body` etter at en popup er lukket).
