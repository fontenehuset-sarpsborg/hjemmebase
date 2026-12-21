// Falsk Supabase-klient for UX-testene (tools/ux). Alt innhold er oppdiktet; ingen ekte navn eller nøkler.
const U = { id: 'u1', email: globalThis.__uxEmail || 'ola@eksempel.no' };  // røyktest: fellesbruker = kontor@eksempel.no
let session = null;
const db = {
  houses: [{ id: '6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f', name: 'Fontenehuset Sarpsborg', domains: ['eksempel.no'] }],
  memberships: [{ user_id: 'u1', house_id: '6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f', role: (globalThis.__uxRole || 'admin'), email: U.email, display_name: globalThis.__uxEmail ? 'Kontor' : 'Ola Testesen' },
                { user_id: 'u2', house_id: '6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f', role: 'member', email: 'kari@eksempel.no', display_name: 'Kari Nordmann' }],
  invitations: [],
  departments: [
    { id: 'd1', house_id: '6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f', name: 'SØKOLOGENE', subtitle: 'Presentasjon, søknader og representasjon', sort: 1, archived: false,
      fixed_blocks: [{ title: 'Hovedfokus denne måneden', type: 'tekst', col: 1 }, { title: 'Søknader sendt', type: 'nummerert', col: 1 }, { title: 'Annet', type: 'liste', col: 2 }] },
    { id: 'd2', house_id: '6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f', name: 'KJØKKEN OG DRIFT', subtitle: 'Kjøkken, renhold og drift', sort: 2, archived: false, fixed_blocks: [{ title: 'Hovedaktivitet denne måneden', type: 'liste', col: 1 }] }],
  report_sections: [],
  report_numbers: [{ house_id: '6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f', month: '2026-10', updated_at: '2026-11-05T10:00:00Z', data: { done: true, values: { medlemmer: 98, snitt_medlem: 19.14, snitt_besok: 7.13, timesnitt: 3.96, omvisninger: 28, lunsj: 222, aktive90: 76, jobb: 13, rehab: 5, syk_dager: 0, syk_pst: 0, vikar: 3 }, prev: { medlemmer: 85 }, final: { medlemmer: 98, snitt_medlem: 19.14, snitt_besok: 7.13, snitt_total: 26.27, timesnitt: 3.96, omvisninger: 28, omv_rate: 46.4, lunsj: 222, aktive90: 76, jobb: 13, rehab: 5, syk_dager: 0, syk_pst: 0, vikar: 3 } } }],
};
const EXTRA={"heat": {"hours": [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18], "days": ["Man", "Tir", "Ons", "Tor", "Fre"], "grid": [[0.2, 7.0, 9.8, 12.6, 13.8, 14.8, 14.6, 11.6, 8.6, 0.2, 0.0, 0.0], [0.3, 6.0, 8.5, 10.0, 10.5, 11.5, 11.0, 10.0, 7.5, 0.0, 0.0, 0.0], [0.3, 6.5, 8.5, 10.3, 12.5, 13.3, 14.5, 14.0, 13.0, 7.8, 7.5, 5.3], [0.0, 3.5, 7.0, 8.8, 11.5, 11.0, 10.8, 9.0, 7.3, 0.0, 0.0, 0.0], [0.3, 8.0, 11.5, 12.8, 15.5, 17.8, 17.3, 16.0, 11.8, 0.0, 0.0, 0.0]], "alle": [0.2, 6.2, 9.1, 11.0, 12.8, 13.7, 13.7, 12.1, 9.6, 1.5, 1.4, 1.0], "nDays": [4, 4, 4, 4, 4], "peak": {"v": 17.8, "dag": "Fre", "time": 12}}, "demografi": {"alder": [{"label": "16-19", "antall": 2}, {"label": "20-25", "antall": 8}, {"label": "26-30", "antall": 19}, {"label": "31-40", "antall": 26}, {"label": "41-50", "antall": 22}, {"label": "51-60", "antall": 22}, {"label": "61-70", "antall": 4}, {"label": "Over 70", "antall": 2}, {"label": "Avvik*", "antall": 8}], "kjonn": [{"label": "Mann", "antall": 56}, {"label": "Kvinne", "antall": 53}, {"label": "Transperson", "antall": 2}, {"label": "Ikke oppgitt", "antall": 2}], "kommune": [{"label": "Sarpsborg", "antall": 111}, {"label": "Rakkestad", "antall": 1}, {"label": "Fredrikstad", "antall": 1}]}, "demo_note": "To medlemmer har fått unntak fra bosteds-regler grunnet særskilte forhold."};
const SEED={"nov": {"done": true, "hoyest": "6. Nov = 46", "lavest": "3. Nov = 14", "chart": [{"date": "2026-11-02", "medlemmer": 18, "besok": 4, "total": 22, "open": true}, {"date": "2026-11-03", "medlemmer": 10, "besok": 4, "total": 14, "open": true}, {"date": "2026-11-04", "medlemmer": 22, "besok": 3, "total": 25, "open": true}, {"date": "2026-11-05", "medlemmer": 12, "besok": 10, "total": 22, "open": true}, {"date": "2026-11-06", "medlemmer": 30, "besok": 16, "total": 46, "open": true}, {"date": "2026-11-09", "medlemmer": 19, "besok": 6, "total": 25, "open": true}, {"date": "2026-11-10", "medlemmer": 18, "besok": 10, "total": 28, "open": true}, {"date": "2026-11-11", "medlemmer": 23, "besok": 7, "total": 30, "open": true}, {"date": "2026-11-12", "medlemmer": 18, "besok": 3, "total": 21, "open": true}, {"date": "2026-11-13", "medlemmer": 23, "besok": 7, "total": 30, "open": true}, {"date": "2026-11-16", "medlemmer": 15, "besok": 5, "total": 20, "open": true}, {"date": "2026-11-17", "medlemmer": 20, "besok": 9, "total": 29, "open": true}, {"date": "2026-11-18", "medlemmer": 27, "besok": 3, "total": 30, "open": true}, {"date": "2026-11-19", "medlemmer": 13, "besok": 9, "total": 22, "open": true}, {"date": "2026-11-20", "medlemmer": 17, "besok": 10, "total": 27, "open": true}, {"date": "2026-11-23", "medlemmer": 16, "besok": 10, "total": 26, "open": true}, {"date": "2026-11-24", "medlemmer": 16, "besok": 3, "total": 19, "open": true}, {"date": "2026-11-25", "medlemmer": 15, "besok": 4, "total": 19, "open": true}, {"date": "2026-11-26", "medlemmer": 17, "besok": 0, "total": 17, "open": true}, {"date": "2026-11-27", "medlemmer": 20, "besok": 6, "total": 26, "open": true}, {"date": "2026-11-30", "medlemmer": 21, "besok": 3, "total": 24, "open": true}], "values": {"medlemmer": 113, "snitt_medlem": 18.62, "snitt_besok": 6.24, "snitt_total": 24.86, "timesnitt": 3.96, "omvisninger": 14, "omv_rate": 107.1, "lunsj": 268, "aktive90": 76, "jobb": 13, "rehab": 5, "syk_dager": 2, "syk_pst": 2, "vikar": 7}, "prev": {}}, "okt": {"done": true, "values": {"medlemmer": 100, "snitt_total": 26.27, "snitt_medlem": 19.14, "snitt_besok": 7.13, "timesnitt": 3.84, "omvisninger": 28, "omv_rate": 26.3, "lunsj": 222, "aktive90": 60, "jobb": 9, "rehab": 4, "syk_dager": 0, "syk_pst": 0, "vikar": 3}, "final": {"medlemmer": 100, "snitt_total": 26.27, "snitt_medlem": 19.14, "snitt_besok": 7.13, "timesnitt": 3.84, "omvisninger": 28, "omv_rate": 26.3, "lunsj": 222, "aktive90": 60, "jobb": 9, "rehab": 4, "syk_dager": 0, "syk_pst": 0, "vikar": 3}}, "kj": [{"title": "Hovedaktivitet denne måneden", "type": "liste", "col": 1, "text": "Lage mat hver dag\nUtvikle rutiner for matsikkerhet og hygiene\nSørge for at det tekniske på bygget er i orden\nInnkjøpsavtaler\nInnkjøp og budsjettering for mat og forbruksmatriell\nBakegruppe\nServere mat/ frukt/ snacks på møter\nVedlikehold og utvikling av verkstedet\nFerdigstilt trappegang til 2. etg\nSide ved side arbeid med medlemmer med mindre språkkunnskap."}, {"title": "Hovedaktiviteter neste måned", "type": "liste", "col": 1, "text": "Lage mat hver dag\nFortsette å inngå innkjøpsavtaler\nTeknisk\nDrift av barista.\nBistå med å utvikle lokaler for studieenhet og Nørds.\nJuleaktiviteter (Pynt, mat, bake, julebord, etc)\nBistå oppussing og vedlikehold\nHandle nødvendig utstyr basert på gitt budsjett"}, {"title": "Innkjøp", "type": "tekst", "col": 1, "text": "Mat, vaskeutstyr og artikler til barista.\nDet samme neste måned,\npluss utstyr for ca 10 000kr\n\n**Antall på kjøkken**: Mellom 2-6 deltakere\n**Antall på bakegruppa**: Mellom 0-4 deltakere"}, {"title": "Oppgaver og aktive prosjekter", "type": "liste", "col": 2, "text": "Matlaging (Sunt variert kosthold, oftest varmmat)\nRenhold (Mathelse og hygiene)\nRegnskap (Daglig og månedlig)\nBaking (Medlemsstyrt bakegruppe)\nDrift og vedlikehold (bygg og inventar)"}], "nd": [{"title": "Fokusområder juni-juli", "type": "liste", "col": 1, "text": "Inkludering\n- Opplæring av resepsjonsrutiner til nye medlemmer\n- Opprettelse av nye oppgaver som passer enkelt-medlemmer og som er viktig for huset\n-- Dokumentør (Ta daglige bilder)\nVideoprosjekt\n- Vi har intervjuet 5 personer med nytt oppsett\n- Organisert filer og er klare for å sluttføre video ila november\nOppussing\n- Oppussing ble satt på pause, men materiale er kjøpt inn og klart til å starte jobb når jobb & studie har fått lokaler som kan brukes.\nMagasin og Podcast\n- Magasin har nå 36 sider, vi sikter på å ha ca. 44 sider ila desember, ferdig designet å klart får å sendes til trykk\n- Podcast er satt på is grunnet mange prosjekter som nærmer seg sluttfasen samtidig, men det er planlagt episoder som skal spilles inn når vi får opp nytt studio\nKontor og resepsjon\n- Laget nye verktøy for rapportering, møter, workshop\n- Planer om å forenkle noen kontor-oppgaver for at fler skal ha mulighet til å få opplæring\nOppgaver\n- Design\n-- Vi har produsert mye informasjonsinnhold til husets ulike aktiviteter og påmeldingsmuligheter\n- Skoleturne\n-- Vi har jobbet aktivt med Jobb&Studie og planlagt en skoleturne hvor vi skal rekruttere VGS-elever til huset."}, {"title": "Oppgaver og aktive prosjekter", "type": "liste", "col": 2, "text": "Resepsjonsarbeid\nMarkedsføring (SoMe, nettside og print)\nMagasin (Artikler, layout, foto og kunst)\nPodcast (Inspilling, redigering og musikk)\nMultimedia (Video, foto, redigering og design)"}, {"title": "Fokus for neste måned", "type": "liste", "col": 2, "text": "Ferdiggjøring av prosjekter\n- Medlemsvideo skal ferdigstilles\n- Magasin skal ferdigstilles\n- Plan for TV-produksjonsmulighet (Teddy TV)\n- Rapporterings- og møte verktøy skal ferdigstilles\n- Markedsføringsmatriell skal ferdigstilles\n-- Brosjyrer til *Skoleturne*\n-- Rollup til *Skoleturne*\n-- Standutstyr til *Skoleturne*\n-- Generelle brosjyrer revideres\n-- Booklet til næringslivet\n- Kjøpe inn resten som trengs til oppussing\nJobbe med ROSA analyser\n- Utsatt fra november grunnet tidspress\n- Vi skal jobbe med HMS arbeid på huset\n- Skrive ROSA analyser\n- Gjøre tiltak underveis når vi finner svake punkt"}]};
db.departments=[{id:'d5',house_id:'6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',name:'Søkologene',subtitle:'Søknader og samarbeid',sort:5,archived:false,fixed_blocks:[]},{id:'d6',house_id:'6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',name:'Drift',subtitle:'',sort:6,archived:false,fixed_blocks:[]},{id:'d2',house_id:'6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',name:'KJØKKEN OG DRIFT',subtitle:'Kjøkken, renhold og drift',sort:2,archived:false,fixed_blocks:[]},{id:'d3',house_id:'6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',name:'NØRDS',subtitle:'Markedsføring, Kontor og resepsjon',sort:3,archived:false,fixed_blocks:[]}];
db.report_sections=[{id:'s1',house_id:'6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',department_id:'d2',month:'2026-11',blocks:SEED.kj,done:true},{id:'s2',house_id:'6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',department_id:'d3',month:'2026-11',blocks:SEED.nd,done:true}];
db.report_numbers=[{house_id:'6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',month:'2026-11',data:Object.assign(SEED.nov,EXTRA),updated_at:'2026-12-02T10:00:00Z'},{house_id:'6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',month:'2026-10',data:SEED.okt,updated_at:'2026-11-02T10:00:00Z'}];
db.feedback = []; db.board_pins = []; db.user_prefs = []; db.meet_items = []; db.meet_settings = []; db.purchase_items = []; db.purchase_budget = []; db.purchase_contacts = []; db.notice_log = []; db.memberships.forEach((m) => { m.department_ids = []; m.permissions = {}; }); db.memberships.push({ user_id: 'u9', house_id: '6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f', role: 'member', email: 'resepsjon@eksempel.no', display_name: 'Resepsjon', department_ids: [], permissions: {} });
// UX-testene legger inn oppdiktede eksempeldata (tools/ux/seed.js)
if (globalThis.__uxSeed) db.memberships.forEach((m, i) => { m.department_ids = [['d2'], ['d5'], ['d3']][i] || []; });
if (globalThis.__uxSeed) { globalThis.__uxSeed.forEach((r) => db.meet_items.push({ house_id: db.houses[0].id, ...r })); if (globalThis.__uxSettings) db.meet_settings.push({ house_id: db.houses[0].id, data: globalThis.__uxSettings }); }
const HID='6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f';
const T0=(d,h,m=0)=>{const x=new Date();x.setDate(x.getDate()+d);x.setHours(h,m,0,0);return x.toISOString();};
const AD=(d)=>{const x=new Date();x.setDate(x.getDate()+d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')+'T00:00:00Z';};
const E=(o)=>Object.assign({id:crypto.randomUUID(),house_id:HID,origin:'outlook',uid:null,refs:{},title:'',body:'',location:'',ends_at:null,all_day:false,repeat:'',organizer:'',organizer_email:'',attendees:[],online_url:'',private:false,cancelled:false,removed:false,auto_kind:'mote',kind:null,hidden:false,created_by:''},o);
db.cal_events=[
 E({uid:'a1',refs:{'dl@x.no':'1'},title:'Husk: Mattilsynet kommer kl 11',starts_at:T0(0,8),ends_at:T0(0,8,30),auto_kind:'beskjed',organizer:'Daglig Leder',online_url:'https://teams.microsoft.com/x'}),
 E({uid:'a2',refs:{'dl@x.no':'2','ola@x.no':'2b'},title:'Møte med NAV',starts_at:T0(0,12),ends_at:T0(0,13),auto_kind:'teams',online_url:'https://teams.microsoft.com/y',attendees:[{name:'Ola',email:'ola@x.no'}],organizer:'Daglig Leder'}),
 E({uid:'a3',refs:{'ola@x.no':'3'},title:'RE: Møte med NAV',starts_at:T0(0,12),ends_at:T0(0,13),auto_kind:'teams'}),
 E({uid:'a4',refs:{'dl@x.no':'4'},title:'Opptatt',private:true,starts_at:T0(1,9),ends_at:T0(1,10),auto_kind:'privat'}),
 E({uid:'a5',refs:{'dl@x.no':'5'},title:'Omvisning – Sarpsborg kommune',starts_at:T0(0,10),ends_at:T0(0,11),auto_kind:'omvisning'}),
 E({uid:'a6',refs:{'dl@x.no':'6'},title:'Julebord',all_day:true,starts_at:AD(2),ends_at:AD(3),auto_kind:'beskjed'}),
 E({origin:'kontor',uid:null,title:'Kari fyller 40',all_day:true,starts_at:AD(0).replace(/^\d{4}/,'2020'),ends_at:null,repeat:'yearly',kind:'bursdag',auto_kind:'bursdag',created_by:'Ola'}),
 E({uid:'a7',refs:{'dl@x.no':'7'},title:'Gammelt slettet',starts_at:T0(0,14),removed:true}),
];
db.cal_events.forEach((e,i)=>{ if(!e.uid) e.uid=null; });
db.cal_visitors=[]; db.cal_journeys=[];
// UX-testene: en omvisning i går med besøkende (oppdiktet), så «Kom» og «Book 1. besøksdag» kan prøves
if (globalThis.__uxSeed) { db.cal_visitors.push({ id: 'v1', house_id: HID, name: 'Per Prøve', phone: '90000001', consent: true, consent_at: new Date().toISOString(), consent_by: 'Ola', created_at: new Date().toISOString() });
  let vk = 1; while (new Date(Date.now() - vk * 864e5).getDay() % 6 === 0) vk++;  // siste hverdag før i dag
  { const d = new Date(Date.now() - vk * 864e5); globalThis.__uxVisitDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  db.cal_events.push(E({ origin: 'kontor', uid: null, title: 'Omvisning – Per Prøve', starts_at: T0(-vk, 10), ends_at: T0(-vk, 10, 30), kind: 'omvisning', auto_kind: 'omvisning', visitor_id: 'v1', attendance: '', created_by: 'Ola' })); }
db.cal_visitors=db.cal_visitors; db.people=[]; db.people_private=[]; db.audit_log=[]; db.faults=[]; db.fault_rooms=[{id:'fr1',house_id:'6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',name:'Kjøkken',sort:0},{id:'fr2',house_id:'6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',name:'Toalett 1. etg',sort:1}];
db.cal_sources=[{id:'cs1',house_id:HID,mailbox:'dl@x.no',label:'Daglig leder',active:true,last_sync:new Date(Date.now()-5*60e3).toISOString(),last_count:42,last_error:null,created_at:'2026-12-01'}];
db.some_stats=[]; db.some_daily=[];
window.__db = db;
const anonSession = () => localStorage.getItem('__anon');
let n = 0; const id = () => 'x' + (++n);
function builder(table) {
  // utdraget for midlertidige medlemmer (032): samme rader, uten tekst og deltakere fra Outlook
  if (table === 'cal_events_pub') { db.cal_events_pub = db.cal_events.map((e) => (e.origin === 'kontor' ? e : { ...e, body: '', attendees: [], organizer_email: '', invite: [] })); }
  const q = { op: 'select', filters: [], single: false, data: null, conflict: null };
  const b = {
    select() { if (q.op === 'select' || !q.ret) q.ret = true; return b; },
    eq(k, v) { q.filters.push((r) => r[k] === v); return b; },
    gte(k, v) { q.filters.push((r) => r[k] >= v); return b; },
    lte(k, v) { q.filters.push((r) => r[k] <= v); return b; },
    lt(k, v) { q.filters.push((r) => r[k] < v); return b; },
    gt(k, v) { q.filters.push((r) => r[k] > v); return b; },
    neq(k, v) { q.filters.push((r) => r[k] !== v); return b; },
    in(k, v) { q.filters.push((r) => v.includes(r[k])); return b; },
    not(k, op, v) { q.filters.push((r) => r[k] !== null && r[k] !== undefined); return b; },
    limit() { return b; },
    is(k, v) { q.filters.push((r) => (r[k] ?? null) === v); return b; },
    order() { return b; },
    range(a, z) { q.range = [a, z]; return b; },
    maybeSingle() { q.single = true; return b; },
    single() { q.single = true; return b; },
    insert(d) { q.op = 'insert'; q.data = d; return b; },
    update(d) { q.op = 'update'; q.data = d; return b; },
    delete() { q.op = 'delete'; return b; },
    upsert(d, o) { q.op = 'upsert'; q.data = d; q.conflict = (o && o.onConflict ? o.onConflict : ((Array.isArray(d) ? d[0] : d).person_id ? 'person_id' : 'id')).split(','); return b; },
    then(res, rej) { return Promise.resolve(run()).then(res, rej); },
  };
  function run() {
    if (window.__noMeet && table.startsWith('meet_')) return { data: null, error: { message: 'relation "public.'+table+'" does not exist' } };
    const T = db[table]; const match = (r) => q.filters.every((f) => f(r));
    let out;
    if (!T) return { data: null, error: { message: 'relation "public.'+table+'" does not exist' } };
    if (q.op === 'select') { out = T.filter(match).map((r) => ({ ...r })); if (q.range) out = out.slice(q.range[0], q.range[1] + 1); }
    if (q.op === 'insert' && Array.isArray(q.data)) { out = q.data.map((d) => { const r = { id: crypto.randomUUID(), created_at: new Date().toISOString(), status: 'aktiv', selected: false, public_show: false, public_name: '', public_note: '', ...d }; T.push(r); return r; }); return { data: out, error: null }; }
    if (q.op === 'insert') { const r = { id: table.startsWith('purchase') ? crypto.randomUUID() : id(), created_at: new Date().toISOString(), ...(table === 'cal_events' ? { removed: false } : {}), ...(table === 'purchase_items' ? { selected: false, public_show: false, public_name: '', public_note: '', quantity: 1, priority: 5 } : {}), ...q.data };
      if (table === 'invitations' && T.some((x) => x.email === r.email && x.house_id === r.house_id)) return { data: null, error: { message: 'duplicate key value violates unique constraint "invitations_house_id_email_key"' } };
      T.push(r); out = [r]; }
    if (q.op === 'update') { out = T.filter(match); out.forEach((r) => Object.assign(r, q.data)); }
    if (q.op === 'delete') { const keep = T.filter((r) => !match(r)); out = T.filter(match); db[table] = keep; }
    if (q.op === 'upsert') { let r = T.find((x) => q.conflict.every((k) => x[k] === q.data[k]));
      if (r) Object.assign(r, q.data); else { r = { id: id(), ...q.data }; T.push(r); }
      r.updated_at = new Date().toISOString(); out = [r]; window.__saves = (window.__saves || 0) + 1; }
    return { data: q.single ? out[0] : out, error: null };
  }
  return b;
}
export function createClient() {
  return {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      onAuthStateChange: () => {},
      signInWithOtp: async ({ email }) => ({ data: {}, error: null }),
      verifyOtp: async ({ token }) => token === '123456' ? (session = { user: U }, { data: { session }, error: null }) : { data: null, error: { message: 'Token has expired or is invalid' } },
      signOut: async () => { session = null; return { error: null }; },
    },
    from: builder,
    storage: { from: (b) => ({
      upload: async (path, blob) => { window.__files = window.__files || {}; window.__files[path] = URL.createObjectURL(blob); window.__sizes = window.__sizes || {}; window.__sizes[path] = blob.size; return { data: { path }, error: null }; },
      getPublicUrl: (path) => ({ data: { publicUrl: (window.__files || {})[path] || '' } }),
      createSignedUrls: async (paths) => ({ data: paths.map((p) => ({ path: p, signedUrl: (window.__files || {})[p] || null })), error: null }),
      remove: async (paths) => { paths.forEach((p) => delete (window.__files || {})[p]); return { data: [], error: null }; } }) },
    channel: (n) => { const ch = { on: (t, f, cb) => { window.__rt = cb; return ch; }, subscribe: () => ch }; return ch; },
    removeChannel: () => {},
    functions: { invoke: async (name, { body }) => {
      window.__invoked = (window.__invoked || []).concat([body]);
      if (name === 'Some' && body.action === 'status') return { data: { platforms: { youtube: { ready: true, connected: true }, facebook: { ready: true, connected: true }, instagram: { ready: true, connected: true }, tiktok: { ready: true, login: true, connected: !!window.__ttc }, linkedin: { ready: true, login: true, connected: false } } }, error: null };
      if (name === 'Some' && body.action === 'connect') return { data: { url: '#/avd/d3/some' }, error: null };
      if (name === 'Some') { const st = (db.meet_settings[0] || {}).data || {}; const chans = Object.values(st.depts || {}).flatMap((d) => d.some || []).filter((c) => /youtube|facebook|tiktok/.test(c.url || ''));
        chans.forEach((c) => { if (/tiktok/.test(c.url) && !window.__ttc) { db.some_stats = db.some_stats.filter((r) => r.channel_id !== c.id); db.some_stats.push({ house_id: body.house_id, channel_id: c.id, platform: 'tiktok', error: 'Ikke koblet til TikTok ennå – admin trykker «Koble til» på kortet', fetched_at: new Date().toISOString(), latest: [] }); return; } db.some_stats = db.some_stats.filter((r) => r.channel_id !== c.id); db.some_stats.push({ house_id: body.house_id, channel_id: c.id, platform: 'x', title: 'Fontenehuset', followers: /facebook/.test(c.url) ? 1204 : 312, views: 45012, posts: 27, last_post: new Date(Date.now() - 2 * 864e5).toISOString(), latest: [{ title: 'Omvisning på huset', at: new Date(Date.now() - 2 * 864e5).toISOString(), views: 120, likes: 9, url: 'https://www.youtube.com/watch?v=1' }, { title: 'Julebord 2025', at: '2025-12-15T10:00:00Z', views: 840, likes: 31, url: 'https://www.youtube.com/watch?v=2' }], error: null, fetched_at: new Date().toISOString() });
          db.some_daily.push({ house_id: body.house_id, channel_id: c.id, day: new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10), followers: 298, views: 43000 }); });
        return { data: { ok: true, channels: chans.length }, error: null }; }
      // E-post (UX-test): falsk postkasse med oppdiktede e-poster. «Svar» og «Send» registreres bare her – ingenting sendes.
      if (name === 'Epost') {
        const P = (n, e) => ({ name: n, email: e });
        const now = Date.now(), at = (h) => new Date(now - h * 36e5).toISOString();
        window.__mail = window.__mail || [
          { id: 'm1', subject: 'Form submission from: Bestill omvisning', from: P('Nettsiden', 'skjema@eksempel.no'), to: [P('Post', 'post@eksempel.no')], cc: [], replyTo: [], at: at(2), read: false, att: false, atts: [],
            text: 'Ditt fulle navn: Per Prøve\nTelefonnummer: 900 00 001\nAlder: 34\nInteresser: Kjøkken og data\nKommentar: Jeg vil gjerne komme på omvisning en formiddag.\nJeg kan kontaktes på telefon.' },
          { id: 'm2', subject: 'Praksisplass i januar?', from: P('Kari Bedrift', 'kari@bedrift.eksempel.no'), to: [P('Post', 'post@eksempel.no')], cc: [P('Leder', 'leder@bedrift.eksempel.no')], replyTo: [], at: at(20), read: false, att: true, atts: [{ id: 'a1', name: 'beskrivelse.pdf', size: 20480 }],
            html: '<p>Hei!</p><p>Vi har mulighet for en praksisplass i januar. Kan vi ta en prat neste uke?</p><p>Hilsen Kari</p>' },
          { id: 'm3', subject: 'Gratis konsertbilletter til medlemmer 15. januar', from: P('Kulturhuset', 'billetter@kultur.eksempel.no'), to: [P('Post', 'post@eksempel.no')], cc: [], replyTo: [], at: at(48), read: true, att: false, atts: [],
            html: '<p>Vi har 10 gratis billetter til konserten 15. januar kl. 19:00. Gi beskjed innen 10. januar.</p>' },
        ];
        const L = window.__mail;
        if (body.action === 'folders') return { data: { box: 'post@eksempel.no', folders: [{ id: 'inbox', wk: 'inbox', name: 'Innboks', unread: L.filter((m) => !m.read).length }, { id: 'sentitems', wk: 'sentitems', name: 'Sendte elementer' }, { id: 'archive', wk: 'archive', name: 'Arkiv' }, { id: 'f1', name: 'Omvisninger' }] }, error: null };
        if (body.action === 'list') return { data: { items: body.folder === 'inbox' || !body.folder ? L.filter((m) => !body.q || (m.subject + m.from.name).toLowerCase().includes(String(body.q).toLowerCase())) : [], more: false }, error: null };
        if (body.action === 'get') return { data: L.find((m) => m.id === body.id) || L[0], error: null };
        if (['reply', 'send', 'move', 'read', 'att'].includes(body.action)) { window.__mailSent = (window.__mailSent || []).concat([body]); return { data: { ok: true, b64: '', type: 'application/pdf' }, error: null }; }
        return { data: { ok: true, note: 'Test (falsk postkasse)' }, error: null };
      }
      if (name === 'Kalender') return body.action === 'test' ? { data: { ok: true, note: body.mailbox ? 'Fant 12 avtaler de neste 14 dagene' : 'Koblingen til Microsoft virker' }, error: null } : { data: { sources: 1, ok: 1, failed: {}, events: 40, removed: 1 }, error: null };
      const prev = [{ name: 'Kari Nordmann', email: 'kari@x.no', items: ['KJØKKEN OG DRIFT'] }];
      if (body.dryRun) return { data: { preview: prev, note: 'Ingen er koblet til: NØRDS' }, error: null };
      db.notice_log.unshift({ id: 'l1', house_id: body.house_id, kind: body.kind, auto: false, sent_at: new Date().toISOString(), sent_by: 'Ola', recipients: 1 });
      return { data: { sent: 1, failed: [], preview: prev }, error: null }; } },
    rpc: async (name, args) => {
      if (name === 'log_view') { db.audit_log.push({ id: db.audit_log.length + 1, house_id: args.h, at: new Date().toISOString(), user_name: 'Test', action: 'så', entity: args.ent, entity_id: args.eid, label: args.lbl, fields: [] }); return { data: null, error: null }; }
      if (name === 'public_fault_info') return { data: { name: 'Fontenehuset Sarpsborg', rooms: db.fault_rooms.map((r) => r.name) }, error: null };
      if (name === 'submit_fault') { const p = args.p; if (!(p.title || '').trim()) return { data: null, error: { message: 'Skriv hva feilen eller mangelen er' } }; const r = { id: crypto.randomUUID(), house_id: args.h, title: p.title, room: p.room || '', description: p.description || '', priority: +p.priority || 3, reported_by: p.reported_by || '', image_path: p.image_path || null, status: 'ny', note: '', created_at: new Date().toISOString() }; db.faults.push(r); return { data: r.id, error: null }; }

      if (name === 'dept_usage') { const d = args.d; const out = [];
        db.meet_items.filter((m) => m.kind !== 'trash' && JSON.stringify(m.data).includes(d)).forEach((m) => out.push({ tbl: 'meet_items', id: m.id, kind: m.kind, title: m.data.title || m.data.name || (m.data.html || '').replace(/<[^>]+>/g, ' ').slice(0, 80) }));
        db.purchase_items.filter((p) => p.department_id === d).forEach((p) => out.push({ tbl: 'purchase_items', id: p.id, kind: p.status, title: p.name }));
        (db.people || []).filter((p) => (p.department_ids || []).includes(d)).forEach((p) => out.push({ tbl: 'people', id: p.id, kind: 'ansatt', title: p.full_name }));
        db.memberships.filter((m) => (m.department_ids || []).includes(d)).forEach((m) => out.push({ tbl: 'memberships', id: m.user_id, kind: m.role, title: m.display_name || m.email }));
        return { data: out, error: null }; }
      if (name === 'dept_split') { const s = db.departments.find((x) => x.id === args.src); if (args.src_name) s.name = args.src_name; if (args.src_packs) s.packs = args.src_packs;
        const nid = 'dn' + Math.random().toString(36).slice(2, 7); db.departments.push({ id: nid, house_id: s.house_id, name: args.new_name, subtitle: args.new_subtitle, sort: s.sort + 1, archived: false, fixed_blocks: [], packs: args.new_packs, split_from: s.id, valid_from: new Date().toISOString().slice(0, 10) });
        (args.items.meet || []).forEach((e) => { const m = db.meet_items.find((x) => x.kind === e.kind && x.id === e.id); if (m) m.data = JSON.parse(JSON.stringify(m.data).split(s.id).join(nid)); });
        window.__split = args; return { data: nid, error: null }; }
      if (name === 'dept_merge') { const s = db.departments.find((x) => x.id === args.src); db.meet_items.forEach((m) => { m.data = JSON.parse(JSON.stringify(m.data).split(s.id).join(args.dst)); }); s.archived = true; s.merged_into = args.dst; s.valid_to = new Date().toISOString().slice(0, 10); return { data: 1, error: null }; }
      if (name === 'claim_access') { const m = db.memberships.find((x) => x.user_id === 'u1');
        return { data: { superadmin: (localStorage.getItem('__member') || (globalThis.__uxRole && globalThis.__uxRole !== 'admin')) ? false : true, house_id: '6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f', house_name: 'Fontenehuset Sarpsborg', role: localStorage.getItem('__member') ? 'member' : m.role, display_name: m.display_name, permissions: JSON.parse(localStorage.getItem('__perms') || '{}') }, error: null }; }
      if (name === 'storage_usage') return { data: { db_bytes: 14.2*1048576, measured_at: new Date().toISOString(), buckets: [{bucket:'innkjop',files:33,bytes:9.1*1048576},{bucket:'prosjekt',files:12,bytes:3.2*1048576},{bucket:'logos',files:4,bytes:180000}], tables: [{table:'meet_items',bytes:2.1*1048576,rows:812},{table:'report_sections',bytes:900000,rows:240},{table:'purchase_items',bytes:300000,rows:33},{table:'feedback',bytes:120000,rows:96}] }, error: null };
      if (name === 'public_house_info') { const h = db.houses.find((x) => x.id === args.h); if (!h) return { data: null, error: null };
        const st = db.meet_settings.find((x) => x.house_id === h.id);
        return { data: { name: h.name, logo: null, departments: db.departments.filter((d) => d.house_id === h.id).map((d) => ({ id: d.id, name: d.name })), standards: (st && st.data.std) || {} }, error: null }; }
      if (name === 'submit_case') { const p = args.p; const t = p.type || 'hus';
        if (t !== 'standard' && !(p.title || '').trim()) return { data: null, error: { message: 'Skriv en tittel (maks 200 tegn)' } };
        const nid = 'q' + Math.random().toString(36).slice(2, 10);
        db.meet_items.push({ house_id: args.h, kind: 'inbox', id: nid, data: { id: nid, title: t === 'standard' ? 'Ønske: standard ' + p.std : p.title.trim(), desc: (t === 'standard' ? p.reason : p.desc) || '', from: p.from || '', created: new Date().toISOString(), snoozedFor: null, target: { type: t, deptId: p.deptId || null, std: p.std || null } } });
        return { data: nid, error: null }; }
      if (name === 'submit_wish') { const p = args.p; if (!(p.name || '').trim()) return { data: null, error: { message: 'Skriv hva du ønsker (maks 300 tegn)' } };
        const r = { id: crypto.randomUUID(), house_id: args.h, status: 'ny', name: p.name, description: p.description || '', price_ex: p.price_ex, original_price_ex: null, quantity: p.quantity || 1, priority: 5, department: p.department || '', proposed_by: p.proposed_by || '', product_url: p.product_url || '', image_url: '', selected: false, public_show: false, public_name: '', public_note: '', created_at: new Date().toISOString() };
        db.purchase_items.push(r); return { data: r.id, error: null }; }
      if (name === 'public_wishlist') { const h = db.houses.find((x) => x.id === args.h); const b = db.purchase_budget.find((x) => x.house_id === args.h);
        return { data: { name: h.name, logo: null, intro: (b && b.settings && b.settings.wishIntro) || '', items: db.purchase_items.filter((i) => i.house_id === args.h && i.status === 'aktiv' && i.public_show).sort((a, b2) => b2.priority - a.priority).map((i) => ({ id: i.id, name: i.public_name || i.name, note: i.public_note, image: i.image_url, priority: i.priority })) }, error: null }; }
      if (name === 'submit_wish_contact') { const p = args.p; if (!(p.name || '').trim()) return { data: null, error: { message: 'Skriv navnet ditt' } };
        db.purchase_contacts.push({ id: crypto.randomUUID(), house_id: args.h, name: p.name, contact: p.contact, message: p.message, item_ids: p.items, handled: false, created_at: new Date().toISOString() }); return { data: null, error: null }; }
      if (name === 'set_my_name') { db.memberships[0].display_name = args.n; return { data: null, error: null }; }
      if (name === 'create_house') { if ((args.p_domains || []).includes('gmail.com')) return { data: null, error: { message: 'Domenet gmail.com er en vanlig e-posttjeneste og kan ikke knyttes til et hus. Bruk invitasjoner.' } };
        const h = { id: id(), name: args.p_name, domains: args.p_domains }; db.houses.push(h);
        if (args.p_admin_email) db.invitations.push({ id: id(), house_id: h.id, email: args.p_admin_email, role: 'admin', accepted_at: null });
        return { data: h.id, error: null }; }
    },
  };
}
