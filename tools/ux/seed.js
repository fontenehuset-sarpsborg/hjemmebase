// Oppdiktede eksempeldata for UX-testene, så sidene ikke er tomme. Ingen ekte navn.
(() => {
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const now = new Date().toISOString();
  globalThis.__uxSettings = { calendar: { on: true } };
  globalThis.__uxDepts = [
    { id: 'd3', name: 'NØRDS', subtitle: 'Data og kommunikasjon', sort: 3, packs: ['some'] },
    { id: 'd4', name: 'JOBB OG STUDIE', subtitle: 'Arbeid, skole og praksis', sort: 4 },
  ];
  const T = (id, title, who, due, extra = {}) => ({ kind: 'task', id, data: { id, title, who, due, done: false, created: now, updated: now, by: 'kari@eksempel.no', html: '', ...extra } });
  globalThis.__uxSeed = [
    T('ux1', 'Bestille kaffe og melk', ['Ola Testesen'], d(1)),
    T('ux2', 'Oppdatere oppslagstavla i gangen', ['Kari Nordmann'], d(3)),
    T('ux3', 'Ringe bedrift om praksisplass', ['Ola Testesen'], d(-2)),
    T('ux4', 'Lage innlegg om julemiddagen', [], d(2), { dept: 'd3' }),
    T('ux5', 'Sende søknad til stiftelsen', ['Ola Testesen', 'Kari Nordmann'], d(10), { dept: 'd1' }),
    { kind: 'beskjed', id: 'uxb1', data: { id: 'uxb1', depts: ['d2'], text: 'Husk at oppvaskmaskinen må tømmes før lunsj.', sign: '– Kari', by: 'kari@eksempel.no', at: now, done: false } },
    { kind: 'beskjed', id: 'uxb2', data: { id: 'uxb2', depts: ['d3'], text: 'Bildene fra turen ligger i fellesmappa.', sign: '– Per', by: 'kari@eksempel.no', at: now, done: false } },
    { kind: 'arr', id: 'uxa1', data: { id: 'uxa1', title: 'Julemiddag', date: d(5), start: '16:00', end: '19:00', deadline: d(3), places: 20, reserve: 4, place: 'Spisesalen', template: 'jul', info: 'Ta med godt humør!', created: now, updated: now } },
  ];
})();
