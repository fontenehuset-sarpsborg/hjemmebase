// Innstillinger for møtene. Ment å kunne endres senere (f.eks. fra en innstillingsside) uten å røre resten av koden.
export const SETTINGS = {
  tldrMax: 90,                               // maks tegn i TLDR per sak
  akEmail: 'ak@fontenehusetsarpsborg.no',    // «Send til AK»
};

// Møtetyper. weekday: 0 = søndag, 1 = mandag … Brukes til automatisk planlegging av neste møte.
export const MEETING_TYPES = {
  hus: {
    name: 'Husmøte', weekday: 1, time: '14:00', duration: 60,
    // elementer man kan legge til med + eller /
    elements: ['diskusjon', 'forslag', 'resultat', 'kommentar', 'ansvarlig', 'oppgave', 'tekst', 'tema'],
  },
  standard: { name: 'Standardmøte', weekday: 3, time: '14:00', duration: 60, soon: true },
};
