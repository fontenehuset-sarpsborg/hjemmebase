# Designspråket i Kontor (pilot, desember 2026)

Inspirasjon: SuperOffice. PC er stedet man skriver mye; mobil er stedet man sjekker, oppdaterer, henter info, skriver ut og deler.

## Farger (`css/tokens.css`)
- `--primary` #ee7134 (oransje): handlinger, aktivt valg, «Ny», merker.
- `--secondary` #8cb5ca (blå): informasjon, rolige flater, sidemenyen (mørk blågrå avledet av den).
- `--tertiary` #33754e (grønn): ferdig, ok, innvilget.
- `--surface` #efefef: bakgrunn. Kort og popups er hvite (`--panel`) med svak kant og skygge, så skillet er tydelig.
- Lysere og mørkere varianter (`--primary-50`, `--primary-ink` osv.) regnes ut fra de tre med `color-mix`. Endrer du én av de tre, følger hele appen etter.

## Skallet (`js/shell.js`, `css/shell.css`)
- **Header (orientering):**
  - logo
  - avdelingsvelger (Hele huset eller en avdelings hub)
  - søk i alt (Ctrl/⌘+K)
  - «Snarveier: <siden>», som endrer navn og innhold etter hvor du er
  - + Ny
  - profilmenyen: mitt personkort, mine tilganger, hurtigtaster, innstillinger, logg ut
- **Sidemeny (verktøy for hele huset):** Hjem, Kalender, Møter, Oppgaver, Notater, Kontakter, Prosjekter, Innkjøp, Månedsrapport, Nedlastinger. Nederst Administrasjon og Hjelp.
  - Hold over en knapp, så kommer en utrekksmeny med undersider og «+ Ny».
  - Menyen kan gjøres smal (bare ikoner).
- **Din avdeling:** knappen i headeren går til hovedavdelingen din; pila ved siden av bytter hvilken avdeling som er din (standard: den første du hører til). I menyen ligger «Din avdeling» rett under Hjem, med alle avdelingene i utrekket. Ctrl/⌘+klikk åpner avdelingskortet.
- **Søk** er et felt i headeren med resultater i en nedtrekksliste (Ctrl/⌘+K setter markøren der). På mobil er søket et eget vindu.
- **Én regel for snarveier:**

  | Handling | Hvordan |
  |---|---|
  | åpne | klikk |
  | opprett ny | Ctrl/⌘+klikk, eller langt trykk på mobil. Oppgave, notat og kontakt åpnes som popup der du står; resten åpner siden med «ny» |
  | søk i området | Shift+klikk |

  Tastatur: Ctrl/⌘+K eller `/` søker, `N` oppretter ny på siden du står på, `?` viser hurtigtastene, `Esc` lukker.
- **Mobil:**
  - kompakt header og bunnmeny (Hjem, Kalender, Oppgaver, Søk, Meny)
  - avdelingene øverst i menyen
  - undersidene vises under verktøyet du står i
  - popups glir opp nedenfra

## Popups (`js/modal.js`)
- Brukes for oppgaver, person- og bedriftskort, tilganger, innstillinger og hurtigtaster.
- Bakgrunnen formørkes, og klikk utenfor eller Esc lukker.
- Har du endringer som ikke er lagret, spør popupen før den lukkes.
- X-knappen er tydelig.
- Eldre vinduer har fått samme bakgrunn og X. De flyttes over til `popup()` side for side.

## Hjemskjermen
- Hjem er dashbordet med widgets (`js/widgets.js`) og starter med **hele huset**.
- Kalenderen øverst har en rask bryter for «Hele huset | Kun <avdeling>». I helgen vises uka som kommer.
- Møter: det neste møtet står åpent med saker og knapper. De andre er korte linjer med dato, tittel og et utdrag (antall saker, valgt standard eller begynnelsen av beskrivelsen). Klikk åpner dem.
- Den gamle oversikten med månedsrapport og nøkkeltall finnes på `#/oversikt`. Begge er også widgets.

## Nedlastinger (`#/nedlastinger`)
- Standardheftet, Fontenehus-utvidelsen, Outlook-tillegget og husets egne maler. Admin legger til malene som lenker.

## Brødsmulesti og sidetopp
- Under headeren står hvor du er, for eksempel Hjem › Søkologene › Søknader › Utstyr til studio. Stien erstatter «‹ Tilbake»-lenkene og de små overlinjene.
- Alle sider har samme tittel (28 px), og primærknapper har primærfargen.
- Oppgaver åpnes og opprettes som popup, også fra prosjekter og søknader.

## Møter
- Øverst på et møte står stegene Planlegging → Møtet → Referat og eksport. Man kan klikke fritt mellom dem.
- Hopper man over et steg (starte fra planleggingen, eller se referatet før møtet er avsluttet), spør Kontor først i stedet for å sperre.

## Neste etter piloten
- Tilbakemeldingsrunde på skallet: hva skal stå under «Snarveier» på hver side.
- Popup-standard på de siste eldre vinduene: tilganger, arbeidsdager og dialogene i avdelinger og innkjøp.
- Rydde CSS-en: alle sider på samme kort, knapper og avstander.
- Skrive ut og laste ned på mobil: «Last ned» lager PDF direkte, og «Skriv ut» sender til nettverksskriveren. Undersøkes mandag.

## Mobil (13.12)
- **Header:** avdelingsknappen (med pil for å bytte), snarveier (lyn) og personkortet. Alt annet ligger i bunnmenyen (Hjem, Kalender, Oppgaver, Søk, Meny).
- **Snarveimenyen på mobil** har tre deler: sidens snarveier, «På denne siden» (knapper merket `data-mob-more`) og «Opprett ny».
- **Filter:** en filterrad med klassen `mf-fold` viser bare søkefeltet (`mf-keep`) og en «Filter»-knapp med antall aktive filtre.
- **Kalenderen:** én linje med Dagsplan/Kalender, + og ⋯; én linje med blaing, visning i nedtrekk og filterknapp.
- Regel: på PC kan snarveiene ligge synlig; på mobil skal hver side vise innholdet først og samle sjeldne knapper i menyer.

## Gjennomgang av hele appen (15.12)
Alle sider ble tatt bilde av på PC og mobil og sammenlignet. Reglene som kom ut av det:
- **Murstein for kort:** kortene på avdelingenes «I dag» og på Hjem legger seg tett oppunder hverandre (`masonry()` i `js/ui.js`, klassen `.mason`). På mobil og mens man endrer dashbordet er det vanlig rutenett.
- **Faner på én linje:** avdelingsfanene (og andre fanerader) blar sidelengs i stedet for å brytes over flere linjer, også på mobil.
- **Tomme lister:** «Ingen … ennå» står i et hvitt kort (`.card.empty`), likt på alle sider.
- **Felt:** alle tekstfelt, også de uten `type`, har samme ramme (`:where(input…)` i `css/app.css`, null spesifisitet så sidens egne klasser vinner). Dato og tid har samme stil som tekstfelt.
- **Vinduer:** kalenderens skjema har samme tittel (20 px) og runde lukkeknapp som `popup()`.
- **Sidetitler** er norske og like menyen: «Rapportoversikt» (ikke «Dashboard»), «Prosjekter» (ikke «Aktive prosjekter»).
- **Knapper som ikke er i bruk vises ikke** på oversiktskort (f.eks. «Lenke til Propely» vises bare under Avvik til den er lagt inn).
- **Søkefelt (runde 2):** alle søk på sidene er `label.tk-search` eller `label.arch-search` med forstørrelsesglass, 44 px høye, avrundet 12 px, fokusring i sekundærfargen; nedtrekk ved siden av har samme høyde.
- **Faner med ett kort** (Beskjeder, Prosjekter, Oppgaver … på avdelingene) bruker hele bredden.
- **Avkrysningsbokser** får aldri tekstfelt-stil (regler for `label > input` utelater `[type=checkbox]`).
