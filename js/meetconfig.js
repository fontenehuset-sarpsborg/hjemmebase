// Innstillinger for møtene. Ment å kunne endres senere (f.eks. fra en innstillingsside) uten å røre resten av koden.
export const SETTINGS = {
  tldrMax: 90,                               // maks tegn i TLDR per sak
  akEmail: 'ak@fontenehusetsarpsborg.no',    // «Send til AK»
  stdArchiveChars: 70,                       // hvor mye av standardteksten som vises i arkivet
};

// Møtetyper. weekday: 0 = søndag, 1 = mandag … auto = settes opp automatisk hver uke.
// sections: hvilke hoveddeler møtet har (prev = forrige møtes saker, intro = fritt notat før sakene).
const ELEMENTS = ['diskusjon', 'forslag', 'resultat', 'kommentar', 'ansvarlig', 'oppgave', 'tekst', 'tema'];
export const MEETING_TYPES = {
  hus: { name: 'Husmøte', weekday: 1, time: '14:00', duration: 60, auto: true, sections: ['prev', 'orient', 'saker', 'kultur'], elements: ELEMENTS },
  avd: { name: 'Avdelingsmøte', weekday: 2, time: '14:00', duration: 45, auto: false, sections: ['intro', 'saker'], elements: ELEMENTS },
  standard: { name: 'Standardmøte', weekday: 3, time: '14:00', duration: 45, auto: true, elements: ['sporsmal', 'forstaelse', 'enkelt', ...ELEMENTS] },
  // byggeklosser og maler – se freemeet.js
  fri: { name: 'Fritt møte', time: '10:00', duration: 60, auto: false, free: true, elements: ELEMENTS },
  teams: { name: 'Teams-møte', time: '10:00', duration: 60, auto: false, free: true, elements: ELEMENTS },
};

// Standardfarger til avdelinger (kan endres under Møter › Innstillinger)
export const DEPT_COLORS = ['#2F7D9E', '#5E9C3A', '#8E5BC0', '#D08A1C', '#C2185B', '#00897B', '#5C6BC0', '#8D6E63'];
