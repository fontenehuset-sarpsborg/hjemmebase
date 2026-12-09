// De 37 internasjonale standardene for Fontenehus – grunnoppsett.
// «kort» er en enkel forklaring skrevet for Kontor (ikke den offisielle teksten).
// Den offisielle norske teksten limes inn under Møter › Innstillinger, og kan byttes når standardene revideres.
export const SECTIONS = [
  [1, 'Medlemskap'], [8, 'Relasjoner'], [12, 'Lokaler'], [15, 'Den arbeidsrettede dagen'], [21, 'Arbeid'],
  [25, 'Utdanning'], [26, 'Fontenehusets funksjoner'], [33, 'Finansiering, ledelse og administrasjon'],
];
export const sectionOf = (n) => SECTIONS.filter(([s]) => s <= n).pop()[1];

export const GENERAL_QUESTIONS = [
  'Hva betyr denne standarden med egne ord?',
  'Hvordan ser vi denne standarden i hverdagen her på huset?',
  'Hva gjør vi bra når det gjelder denne standarden?',
  'Hvor kan vi bli bedre?',
  'Har du et eksempel fra din egen tid på huset?',
  'Er det noe vi bør gjøre annerledes fra i morgen?',
];

export const STANDARDS = [
  { n: 1, kort: 'Medlemskap er frivillig og varer så lenge du vil.', q: [
    'Hva betyr det for deg at medlemskapet ikke har noen sluttdato?',
    'Hvordan kan vi vise at det er frivillig, uten at noen føler seg glemt?',
    'Hva skjer med et fellesskap når ingen må være der?'] },
  { n: 2, kort: 'Huset bestemmer selv hvem som blir medlem. Alle som har eller har hatt psykiske helseutfordringer er velkomne, med mindre de er en alvorlig fare for andre her og nå.', q: [
    'Hvorfor er det viktig at huset selv tar inn nye medlemmer, og ikke for eksempel NAV eller helsevesenet?',
    'Hva betyr «alvorlig fare her og nå» – og hvem bør vurdere det?',
    'Hvordan tar vi imot noen som er usikre på om de «er syke nok»?'] },
  { n: 3, kort: 'Medlemmene velger selv hva de vil gjøre på huset og hvem de vil jobbe med. Ingen blir tvunget.', q: [
    'Hvor går grensen mellom å invitere og å presse noen til å delta?',
    'Hvordan kan vi gjøre det lett å si ja – og like lett å si nei?',
    'Har du opplevd å bli spurt på en måte som gjorde at du fikk lyst?'] },
  { n: 4, kort: 'Huset er for alle. Alle medlemmer skal ha tilgang til alle muligheter, uansett diagnose eller funksjon.', q: [
    'Finnes det oppgaver eller steder på huset som i praksis bare noen få bruker?',
    'Hvordan sikrer vi at nye medlemmer får vite om alle mulighetene?',
    'Hva kan gjøre at noen føler seg utenfor, selv om alt er åpent?'] },
  { n: 5, kort: 'Medlemmene bestemmer selv om de vil være med på å dokumentere deltakelsen sin. Medlem og ansatt skriver under sammen.', q: [
    'Hvorfor skal medlem og ansatt skrive under sammen?',
    'Hva bør et medlem få vite før de sier ja til dokumentasjon?',
    'Hvordan kan dokumentasjon være til nytte for medlemmet selv?'] },
  { n: 6, kort: 'Du kan alltid komme tilbake etter en pause, uansett hvor lenge du har vært borte.', q: [
    'Hvordan føles det å komme tilbake etter lang tid – og hva hjelper?',
    'Hva kan vi gjøre for at «velkommen tilbake» føles ekte?',
    'Hvordan holder vi plass til noen som er borte?'] },
  { n: 7, kort: 'Huset tar kontakt med medlemmer som ikke har vært der på en stund, som isolerer seg eller er innlagt.', q: [
    'Hvordan tar vi kontakt uten at det føles som kontroll?',
    'Hvem på huset har ansvar for å ringe – og hvem burde ha det?',
    'Hva betydde det for deg om noen har tatt kontakt da du var borte?'] },
  { n: 8, kort: 'Alle møter er åpne for både medlemmer og ansatte. Det finnes ingen egne møter bare for ansatte eller bare for medlemmer.', q: [
    'Finnes det samtaler som skjer «på gangen» som egentlig burde vært i et møte?',
    'Hvordan kan vi gjøre møtene enklere å delta i for alle?',
    'Hva gjør vi med saker som er personlige eller sensitive?'] },
  { n: 9, kort: 'Det skal være nok ansatte til å involvere medlemmene, men ikke så mange at medlemmene ikke trengs.', q: [
    'Hva skjer på huset en dag det er for mange ansatte? Og for få?',
    'Hvordan merker du at det er du som trengs?',
    'Hvorfor er det et poeng at de ansatte ikke klarer alt alene?'] },
  { n: 10, kort: 'Ansatte er generalister som gjør litt av alt. De har ikke andre jobber som krasjer med rollen på huset.', q: [
    'Hva betyr det at ansatte er generalister – og hvordan merker vi det?',
    'Hvilke fordeler gir det at alle kan gjøre det meste?',
    'Er det oppgaver som i praksis bare én person kan? Hva gjør vi med det?'] },
  { n: 11, kort: 'Medlemmer og ansatte driver huset sammen. Daglig leder har det endelige ansvaret.', q: [
    'Hvor ser vi at medlemmer og ansatte driver huset sammen?',
    'Hvilke beslutninger tar daglig leder alene – og bør det være sånn?',
    'Hvordan kan medlemmer få mer ansvar i driften?'] },
  { n: 12, kort: 'Huset har sitt eget navn, egen adresse, egen e-post og eget telefonnummer.', q: [
    'Hvorfor er det viktig at huset har sin egen identitet?',
    'Hvordan presenterer vi huset når vi forteller om det til andre?',
    'Hvem svarer på telefonen og e-posten – og hvordan?'] },
  { n: 13, kort: 'Huset har egne lokaler, atskilt fra psykiatrien, som passer for en arbeidsdag og føles innbydende.', q: [
    'Hva gjør at lokalene våre føles innbydende – eller ikke?',
    'Hvorfor er det viktig at huset ligger utenfor helsevesenet?',
    'Hvis du kunne endre én ting i lokalene, hva ville det vært?'] },
  { n: 14, kort: 'Alle rom er åpne for både medlemmer og ansatte. Det finnes ingen rom bare for ansatte.', q: [
    'Finnes det rom eller steder som oppleves som «ansatt-sone»?',
    'Hva med kontorer, nøkler og skap – hvordan løser vi det?',
    'Hva sier det om et sted at alle rom er åpne?'] },
  { n: 15, kort: 'Medlemmer og ansatte jobber side om side med å drive huset. Behandling og terapi hører ikke hjemme her.', q: [
    'Hva er forskjellen på å jobbe side om side og å «hjelpe» noen?',
    'Hvorfor er det ikke behandling på huset – og hvor går grensen?',
    'Når har du kjent at du var en del av teamet?'] },
  { n: 16, kort: 'Arbeidet på huset er bare for husets egen drift, ikke for kunder utenfra. Medlemmene får ikke lønn for det.', q: [
    'Hvorfor får medlemmene ikke betalt for arbeidet på huset?',
    'Hva er forskjellen på å jobbe for huset og å jobbe for en kunde?',
    'Hva får du igjen for innsatsen, om det ikke er penger?'] },
  { n: 17, kort: 'Huset er åpent minst fem dager i uken.', q: [
    'Hva betyr det for deg at huset er åpent hver ukedag?',
    'Hvordan påvirker åpningstidene hvem som kan komme?',
    'Bør vi ha andre åpningstider? Hvorfor eller hvorfor ikke?'] },
  { n: 18, kort: 'Arbeidet er delt i avdelinger med nok ansatte, medlemmer og meningsfulle oppgaver til en hel dag.', q: [
    'Har avdelingene våre nok meningsfulle oppgaver hele dagen?',
    'Hva gjør en oppgave meningsfull for deg?',
    'Hva gjør vi en dag det er lite å gjøre i en avdeling?'] },
  { n: 19, kort: 'Målet med arbeidet er å gi tilbake selvfølelse, mening og selvtillit – ikke å lære opp til en bestemt jobb.', q: [
    'Hvordan kan en vanlig arbeidsoppgave gi selvtillit?',
    'Hvorfor er målet ikke yrkesopplæring?',
    'Har du et eksempel på en oppgave som betydde mer enn den så ut som?'] },
  { n: 20, kort: 'Medlemmene kan være med på alt arbeid på huset, også administrasjon, forskning, ansettelser og evaluering.', q: [
    'Var medlemmer med på siste ansettelse eller evaluering? Hvordan?',
    'Hvilke oppgaver gjør i praksis bare ansatte – og hvorfor?',
    'Hva trenger et medlem for å kunne bli med på administrative oppgaver?'] },
  { n: 21, kort: 'Huset hjelper medlemmer ut i lønnet arbeid gjennom overgangsarbeid, arbeid med støtte og vanlige jobber. Huset har ikke egne skjermede arbeidsplasser.', q: [
    'Hva er forskjellen på overgangsarbeid, arbeid med støtte og vanlig jobb?',
    'Hvorfor har ikke huset egne skjermede arbeidsplasser?',
    'Hva trenger du for å tenke at jobb kan være aktuelt for deg?'] },
  { n: 22, kort: 'Overgangsarbeid er lønnede deltidsjobber i vanlige bedrifter, vanligvis noen måneder, der huset stiller med reserve hvis medlemmet er borte.', q: [
    'Hvorfor er det viktig at huset alltid kan stille med en reserve?',
    'Hvordan kan en tidsbegrenset jobb være et steg videre?',
    'Hvilke bedrifter i nærheten kunne vært gode samarbeidspartnere?'] },
  { n: 23, kort: 'Huset gir støtte til å beholde og utvikle jobben, og holder kontakt med både medlem og arbeidsgiver etter avtale.', q: [
    'Hvilken støtte trenger man for å beholde en jobb?',
    'Hvordan avtaler vi hvor mye kontakt huset skal ha med arbeidsgiver?',
    'Hva kan huset gjøre når en jobb begynner å bli tung?'] },
  { n: 24, kort: 'Medlemmer i vanlig jobb er fortsatt fullverdige medlemmer, og kan delta på alt – også kvelds- og helgetilbud.', q: [
    'Hvordan holder vi kontakten med medlemmer som er i jobb?',
    'Hva kan huset tilby den som jobber på dagtid?',
    'Hvordan kan medlemmer i jobb være en ressurs for huset?'] },
  { n: 25, kort: 'Huset hjelper medlemmer å nå mål innen utdanning, og bruker medlemmenes egen kunnskap i opplæringen.', q: [
    'Hvilke utdanningsmål har medlemmer på huset nå?',
    'Hva kan medlemmer lære bort til hverandre?',
    'Hvordan kan huset støtte noen som vil ta opp igjen skole eller studier?'] },
  { n: 26, kort: 'Huset ligger nær offentlig transport, eller sørger for andre løsninger der det er vanskelig.', q: [
    'Hvordan kommer folk seg til huset i dag?',
    'Er det noen som ikke kommer fordi reisen er vanskelig?',
    'Hva kan vi gjøre for dem som bor langt unna?'] },
  { n: 27, kort: 'Medlemmer og ansatte hjelper hverandre med trygd og stønader, bolig, sunn livsstil og å få tilgang til helsetjenester.', q: [
    'Hvilken praktisk hjelp har medlemmer fått gjennom huset?',
    'Hvem på huset kan mye om NAV, bolig eller helsetjenester?',
    'Hvordan hjelper vi uten å ta over?'] },
  { n: 28, kort: 'Huset jobber med helse og trivsel sammen med lokale samarbeidspartnere, på en måte som passer inn i arbeidsdagen.', q: [
    'Hvilke helseaktiviteter har vi, og passer de inn i arbeidsdagen?',
    'Hvem kunne vi samarbeidet med lokalt om helse?',
    'Hva gir deg bedre helse på huset?'] },
  { n: 29, kort: 'Huset jobber for trygge og rimelige boliger der medlemmene selv bestemmer hvor, med hvem og hvor mye støtte.', q: [
    'Hvorfor er det viktig at medlemmet selv bestemmer hvor og med hvem de bor?',
    'Hva kan huset gjøre for noen som står uten bolig?',
    'Hvilken boligstøtte finnes i kommunen vår?'] },
  { n: 30, kort: 'Huset blir jevnlig vurdert på en objektiv måte, blant annet gjennom akkreditering fra Clubhouse International.', q: [
    'Hva er akkreditering, og hva betyr den for oss?',
    'Hvordan kan vi vite om huset gjør en god jobb?',
    'Hvordan kan medlemmer være med i evalueringen?'] },
  { n: 31, kort: 'Daglig leder, medlemmer, ansatte og andre tar en to- til tre-ukers opplæring i Fontenehus-modellen.', q: [
    'Hvem på huset har tatt opplæringen, og hva lærte de?',
    'Hvorfor er det viktig at også medlemmer tar opplæringen?',
    'Hvordan deler vi det vi lærer med resten av huset?'] },
  { n: 32, kort: 'Huset har sosiale tilbud på kvelder, i helger og på helligdager.', q: [
    'Hvilke sosiale tilbud har vi utenom arbeidsdagen?',
    'Hvilke dager er tunge å være alene – og hva kan vi gjøre da?',
    'Hvem bestemmer hva som skal skje på kveldstilbudet?'] },
  { n: 33, kort: 'Huset har et uavhengig styre med kompetanse innen økonomi, jus, tjenester og samfunn, og som lytter til medlemmene.', q: [
    'Hva gjør styret – og hvem sitter i det?',
    'Hvordan kan medlemmenes stemme komme fram for styret?',
    'Hvorfor er det viktig at styret er uavhengig?'] },
  { n: 34, kort: 'Huset har sitt eget budsjett, godkjent av styret, som følges opp gjennom året.', q: [
    'Vet vi hvor pengene til huset kommer fra?',
    'Hvordan kan medlemmer få innsyn i budsjettet?',
    'Hva ville du prioritert hvis huset fikk mer penger?'] },
  { n: 35, kort: 'Lønnen til de ansatte er på nivå med tilsvarende jobber innen psykisk helse.', q: [
    'Hvorfor er det viktig at lønnen til ansatte er konkurransedyktig?',
    'Hva skjer med et hus når ansatte slutter ofte?',
    'Hva gjør en ansatt god i en Fontenehus-rolle?'] },
  { n: 36, kort: 'Huset har offentlig støtte, alle nødvendige godkjenninger og samarbeider med andre.', q: [
    'Hvem samarbeider huset med i dag?',
    'Hvorfor er offentlig støtte viktig – og hva er risikoen?',
    'Hvem burde vi samarbeidet mer med?'] },
  { n: 37, kort: 'Medlemmer og ansatte tar beslutninger sammen i åpne fora, vanligvis ved enighet (konsensus).', q: [
    'Hva er forskjellen på konsensus og flertallsavstemning?',
    'Hvordan sikrer vi at også de stille får si sitt?',
    'Har du et eksempel på en beslutning vi tok sammen?'] },
];

// Enkle engelske forklaringer (brukes i standardheftet til den offisielle engelske teksten er limt inn)
export const EN_SHORT = {
  1: 'Membership is voluntary and has no time limit.',
  2: 'The clubhouse decides who becomes a member. Anyone who has or has had mental health challenges is welcome, unless they pose a serious and current threat to others.',
  3: 'Members choose how they use the clubhouse and who they work with. Nobody is forced to take part.',
  4: 'The clubhouse is for everyone. All members have access to every opportunity, regardless of diagnosis or ability.',
  5: 'Members decide whether to take part in recording their participation. Member and staff sign together.',
  6: 'You can always come back after a break, however long you have been away.',
  7: 'The clubhouse reaches out to members who have not been in for a while, who are isolating, or who are in hospital.',
  8: 'All meetings are open to both members and staff. There are no meetings for staff only or members only.',
  9: 'There are enough staff to engage members, but not so many that members are not needed.',
  10: 'Staff are generalists who do a bit of everything, without other jobs that conflict with their clubhouse role.',
  11: 'Members and staff run the clubhouse together. The director has the final responsibility.',
  12: 'The clubhouse has its own name, address, e-mail and phone number.',
  13: 'The clubhouse has its own premises, separate from mental health services, suited to a work day and welcoming.',
  14: 'All areas are open to both members and staff. There are no staff-only rooms.',
  15: 'Members and staff work side by side to run the clubhouse. Treatment and therapy do not belong here.',
  16: 'Work in the clubhouse is only for running the clubhouse, not for outside customers. Members are not paid for it.',
  17: 'The clubhouse is open at least five days a week.',
  18: 'Work is organised in units with enough staff, members and meaningful tasks for a full day.',
  19: 'The aim of the work is to restore self-worth, purpose and confidence – not training for a specific job.',
  20: 'Members can take part in all work in the clubhouse, including administration, research, hiring and evaluation.',
  21: 'The clubhouse helps members into paid work through transitional, supported and independent employment. It has no sheltered workplaces of its own.',
  22: 'Transitional employment means paid, part-time jobs in ordinary businesses, usually for some months, with the clubhouse providing cover when the member is absent.',
  23: 'The clubhouse supports members in keeping and developing their job, staying in touch with both member and employer as agreed.',
  24: 'Members in ordinary jobs are still full members and can take part in everything, including evening and weekend programmes.',
  25: 'The clubhouse helps members reach their education goals, and uses members’ own knowledge in training.',
  26: 'The clubhouse is close to public transport, or arranges alternatives where that is difficult.',
  27: 'Members and staff help each other with benefits, housing, healthy living and access to health services.',
  28: 'The clubhouse works on health and wellbeing with local partners, in a way that fits the work day.',
  29: 'The clubhouse works for safe, affordable housing where members decide where, with whom and how much support.',
  30: 'The clubhouse is evaluated objectively on a regular basis, including through Clubhouse International accreditation.',
  31: 'The director, members, staff and others take a two- to three-week training in the Clubhouse model.',
  32: 'The clubhouse offers social programmes in the evenings, at weekends and on holidays.',
  33: 'The clubhouse has an independent board with expertise in finance, law, services and the community, which listens to members.',
  34: 'The clubhouse has its own budget, approved by the board and followed up during the year.',
  35: 'Staff pay is in line with comparable jobs in mental health.',
  36: 'The clubhouse has public support, all necessary approvals, and works with partners.',
  37: 'Members and staff make decisions together in open forums, usually by consensus.',
};
export const SECTIONS_EN = {
  'Medlemskap': 'Membership', 'Relasjoner': 'Relationships', 'Lokaler': 'Space', 'Den arbeidsrettede dagen': 'The Work-Ordered Day',
  'Arbeid': 'Employment', 'Utdanning': 'Education', 'Fontenehusets funksjoner': 'Functions of the House',
  'Finansiering, ledelse og administrasjon': 'Funding, Governance and Administration',
};
export const INTRO = {
  no: ['Standardene beskriver hva et Fontenehus er. De er laget i fellesskap av medlemmer og ansatte i Fontenehus over hele verden, og blir revidert med jevne mellomrom.',
    'De er både en rettighetserklæring for medlemmene, en etisk rettesnor for ansatte og et grunnlag for akkreditering.',
    'Hver standard står på norsk på venstre side og på engelsk på høyre side, så dere kan lese dem sammen.'],
  en: ['The standards describe what a clubhouse is. They were developed together by members and staff in clubhouses around the world, and are reviewed regularly.',
    'They are a bill of rights for members, an ethical guide for staff, and the basis for accreditation.',
    'Each standard is in Norwegian on the left page and in English on the right, so you can read them side by side.'],
};
