# Kalender – plan (desember 2026)

Kalenderen blir hjertet i Kontor. Resepsjonen er første og viktigste bruker. Senere får hver rolle og avdeling sitt eget kalender-dashbord, bygget på det samme systemet.

**Prinsipper**
- **Funksjon før design.** Utseendet tas samlet i designpiloten for dashbordet.
- **Innstillinger, ikke kode:** typer, farger, ikoner, standardtider og grenser styres av admin i Kontor.
- **Sletting skjuler bare.** Historikk og rapporter beholdes.
- **Personvern:**
  - minst mulig om besøkende, og telefonnummer går aldri til Outlook
  - samtykke registreres med dato og hvem
  - sletting skjer automatisk

## Fase 1 – visninger og typer (ferdig 11.12.2026)
- **Visninger:** 3 dager, 5 dager (man–fre), hele uken og måned. Måned er maks.
  - Mobil starter på 3 dager, PC på 5 dager.
- **Tidsrutenett 08–17 i halvtimer,** som i Outlook. Ligger noe utenfor, krymper rutene så alt får plass, og høyden er den samme. Utvide i stedet kan bli en innstilling senere.
- **To stiler:** tidsrutenett, eller enkle bokser med tydelige klokkeslett (hopper over tomme timer).
- **Filter:** velg nøyaktig hvilke typer som vises (omvisning, prøvedager, møter, oppgaver, beskjeder …).
  - Lagres per person.
  - Standard per rolle kommer med rollene.
- **Dobbeltklikk på en ledig rute** lager en ny hendelse på det tidspunktet. Dobbelttrykk virker på mobil.
- **Typer som innstilling** (Kalender › Oppsett): navn, farge, skjul (myk sletting) og nye typer.
  - Omvisning, 1. prøvedag og 2. prøvedag er egne typer.
- **Regler per type:**
  - Omvisning: standardtider 09:30 og 13:30. Annet tidspunkt krever et bevisst klikk på «Annet tidspunkt».
  - Maks 2 per dag. Den tredje gir advarselen «Det er allerede 2 omvisninger denne dagen» med valgene «Avbryt» og «Overbook likevel».
  - Tidene og grensen kan endres i Oppsett.

## Ferdig 12.12.2026 (del av fase 2 og 3)
- Menyen «Mer»: Tavlevisning, Ikke møtt, Endre tavla, Oppsett.
- **Tavla som lapper** (slås på med «Lapper» på tavla): faste punkter svakt i grått, og dagens hendelser i typefarge mellom dem. Besøk, beskjeder og bursdager står til høyre.
- **Endre tavla:** en tabell med tid, punkt og ukedager (standard fra Canva-tavla).
- **Besøkende** (omvisning, 1. og 2. prøvedag, og egne typer med «Besøkende» krysset av):
  - Navn formateres til fornavn og initialer, og det er felt for telefon og «Kan kontaktes dersom no-show».
  - Kort som finnes fra før foreslås ut fra telefonnummeret.
  - Telefonnummeret går aldri til Outlook, og kortene slettes etter 90 dager uten aktivitet.
- **Oppmøte** ✓ / ✗ i Dagsplan og på avtalen, med varsel om besøk som mangler oppmøte.
- **«Ikke møtt»:** siste 30 dager per type, telefon bare ved samtykke, logg (Ringt / Ikke svar / Ny tid booket / Ferdig) og «Book ny tid».
- **Møter fra Kontor havner i kalenderen og i Outlook,** med sted (standard: huset) og inviterte («Legg til person» med navn, e-post og telefon). De inviterte er attendees i Outlook og får e-post. Telefonnummeret blir i Kontor.

## Ferdig 12.12.2026, runde 2 – resten av planen
- **Bookingmodus:**
  - Høyreklikk (PC) eller langt trykk (mobil) på et besøk gir «Book 1./2. prøvedag / omvisning». Det samme finnes som knapp på avtalen.
  - Et banner viser hvem du booker, og det følger med når du blar mellom uker. Esc eller «Avbryt booking» avslutter.
  - Går du ut av kalenderen, kommer spørsmålet «Tilbake til booking / Gå ut likevel».
  - Klikk på en rute eller dag gir «Vil du booke … for X … kl …?», med standardtider, vert og maks per dag.
- **Besøkende og statistikk:**
  - Veien til medlem (antall per steg, andel videre, snitt dager), som er anonym.
  - «Etter 2. prøvedag» med «Ble medlem» og «Slett». Begge sletter kortet og lagrer bare datoene i `cal_journeys`.
  - Aktive kort med «Book neste».
- **Vert** per besøk (i skjemaet og ved booking), vist på avtalen.
- **Hurtigmøte:** typen «Møte» i kalenderen lager et fritt møte i Kontor med sted, inviterte og beskrivelse. Det legges i Outlook og planlegges under Møter.
- **Overlevering:** en kort beskjed til neste vakt øverst i Dagsplan, som også vises på tavla.
- **Telefonbok:** avdelinger og numre (admin endrer), søk, og brukere i Kontor.
- **Innsjekkliste:** «Mer › Skriv ut innsjekkliste» ber Chrome-utvidelsen (2.3.0) åpne Medlemmer i WinOrg og lage lista. Navnene blir i WinOrg-fanen.
- **SMS-plassholder:** i Oppsett og i skjemaet, merket «kommer».

- **Live fra Outlook** (015): Graph-varsler om endringer og Supabase Realtime. Endringer vises på sekunder, og den faste hentingen hvert 15. minutt er reserve.

**Gjenstår:**
- **SMS:** når leverandør er avklart, med Phonero først.
- **Varsel til verten når besøket kommer:** «Kom» vises nå på avtalen. E-post eller SMS kommer sammen med SMS-løsningen.
- **Roller og dashbord per rolle,** og designpiloten.

## Fase 2 – opprinnelig beskrivelse
- **Midlertidig besøkskort:**
  - Fornavn, initialer i etternavn (maks én bokstav per del, så fulle etternavn er umulig), telefonnummer og samtykke (muntlig, med dato og hvem som registrerte).
  - Ligger bare i Kontor, aldri i Outlook.
  - Ved ny booking foreslås et kort som finnes fra før, ut fra telefonnummeret.
- **Høyreklikk på en avtale** (på mobil: langt trykk) gir valgene «Book 1. prøvedag» eller «Book neste avtale».
  - **Bookingmodus:** et banner viser «Du booker 1. prøvedag for X». Du kan bla mellom uker, og Esc eller «Avbryt booking» avslutter.
  - **Forlater du siden,** kommer «Du holder på å booke … for X» med valgene «Gå ut likevel» og «Tilbake til booking».
  - **Klikk på en dag:** «Vil du booke 1. prøvedag for X den … kl …?» Standardtidene foreslås.
- **«Kommet»-knapp i resepsjonen:** ett trykk når personen kommer. Verten (ansvarlig) får varsel.
- **Dagens ankomster:** et panel som viser hvem som er ventet og når, og som krysses av.
- **Sjekk ved dagens slutt:** dagens avtaler gås gjennom, og de som ikke kom, blir merket.
- **Ikke møtt-lister:** én for omvisning, én for 1. prøvedag og én for 2. prøvedag.
  - Bare navn (fornavn og initialer) og telefon, slettes automatisk etter 30 dager.
  - **Oppfølgingslogg:** «Ringt», «Ikke svar» eller «Ny tid booket», så ingen ringer samme person to ganger.
- **Arkiv etter 2. prøvedag** med to knapper:
  - «Ble medlem»: kortet slettes, men tiden fra omvisning til medlem lagres anonymt.
  - «Slett»: kortet slettes.
- **Automatisk opprydding:** kort uten aktivitet i 3 måneder slettes. Tiden står i Oppsett og bør avklares med daglig leder.
- **Statistikk:** andel som går fra omvisning til prøvedag og videre til medlem, og gjennomsnittlig antall dager mellom stegene. Den hører hjemme på dashbordet og i månedsrapporten.

## Fase 3 – møter, telefonbok, utskrift, SMS
- **Hurtigmøte fra kalenderen:** tittel, deltakere (med e-post), kort beskrivelse og sted (standard: huset).
  - Lagring legger møtet i Kontor og i Outlook, og sender invitasjon med tid og sted.
  - Det lages også et tomt «Fritt møte» som er koblet til, og som den som leder møtet planlegger.
- **Telefonbok:** avdelinger og ansatte, lett tilgjengelig fra kalenderen.
- **Skriv ut innsjekkingsliste:** knapp i resepsjonsvisningen. Lista lages via Chrome-utvidelsen.
- **SMS-påminnelse dagen før** omvisning og prøvedag, med mulighet for å avbestille eller flytte.
  - Plassholder nå: innstillingen og knappen står der, merket «kommer».
  - Leverandør: Phonero (sjekk at API-et kan sende SMS), ellers Sveve eller Link Mobility.
  - Samtykket ved booking må nevne SMS.
- **Overleveringsnotat:** en kort beskjed fra én vakt i resepsjonen til den neste, vist øverst på dagen.

## Senere – roller og dashbord
- Kalender-dashbord per rolle og avdeling: resepsjon, kjøkken, ansatte, admin.
- Filter, visning og standarder per rolle.
- Ikoner per type.
- Designpiloten: dashbordet med kalenderen i, laget for mobil først.
