-- =====================================================================
-- Frø for RLS-testen: BARE OPPDIKTEDE DATA (eksempel.no). Kjøres som postgres (går forbi RLS).
-- Faste id-er, så test.py kan peke på dem.
-- =====================================================================

-- Hus
insert into public.houses (id, name, domains) values
  ('a0000000-0000-4000-8000-000000000001', 'Testhuset', '{}'),
  ('a0000000-0000-4000-8000-000000000002', 'Annet testhus', '{}');

-- Avdelinger (Testhuset: to i bruk + én tom som kan slettes; Annet testhus: én)
insert into public.departments (id, house_id, name, sort, packs) values
  ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Kjøkken', 1, '{kjokken}'),
  ('d0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Kontor og kommunikasjon', 2, '{nord}'),
  ('d0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'Tom avdeling', 3, '{}'),
  ('d0000000-0000-4000-8000-000000000009', 'a0000000-0000-4000-8000-000000000002', 'Kjøkken', 1, '{kjokken}');

-- Brukere (oppdiktede)
insert into auth.users (id, email) values
  ('b0000000-0000-4000-8000-000000000001', 'admin@eksempel.no'),
  ('b0000000-0000-4000-8000-000000000002', 'ansatt@eksempel.no'),
  ('b0000000-0000-4000-8000-000000000003', 'medlem@eksempel.no'),
  ('b0000000-0000-4000-8000-000000000004', 'utlopt@eksempel.no'),
  ('b0000000-0000-4000-8000-000000000005', 'kontor@eksempel.no'),
  ('b0000000-0000-4000-8000-000000000006', 'annethus@eksempel.no');

insert into public.memberships (user_id, house_id, role, email, display_name, department_ids, expires_at) values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'admin',  'admin@eksempel.no',   'Ola Testesen',   '{d0000000-0000-4000-8000-000000000002}', null),
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'member', 'ansatt@eksempel.no',  'Kari Nordmann',  '{d0000000-0000-4000-8000-000000000001}', null),
  ('b0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'medlem', 'medlem@eksempel.no',  'Per Prøvesen',   '{}', now() + interval '30 days'),
  ('b0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'medlem', 'utlopt@eksempel.no',  'Liv Utløpt',     '{}', now() - interval '1 day'),
  ('b0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'member', 'kontor@eksempel.no',  null,             '{}', null),
  ('b0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000002', 'admin',  'annethus@eksempel.no','Siri Annenby',   '{}', null);

insert into public.invitations (house_id, email, role) values
  ('a0000000-0000-4000-8000-000000000001', 'ny.ansatt@eksempel.no', 'member');

-- Møtelageret: én rad per type som testes (Testhuset), og litt i Annet testhus
insert into public.meet_items (house_id, kind, id, data) values
  ('a0000000-0000-4000-8000-000000000001', 'task',      't1',  '{"title":"Bestille kaffe"}'),
  ('a0000000-0000-4000-8000-000000000001', 'meeting',   'm1',  '{"title":"Husmøte"}'),
  ('a0000000-0000-4000-8000-000000000001', 'note',      'n1',  '{"title":"Notat"}'),
  ('a0000000-0000-4000-8000-000000000001', 'contact',   'c1',  '{"name":"Ola Testesen","org":"Eksempel AS","shielded":true}'),
  ('a0000000-0000-4000-8000-000000000001', 'contact_p', 'c1',  '{"phone":"99999999","email":"ola@eksempel.no","note":"Skjermet notat"}'),
  ('a0000000-0000-4000-8000-000000000001', 'org',       'o1',  '{"name":"Eksempel AS"}'),
  ('a0000000-0000-4000-8000-000000000001', 'convo',     'v1',  '{"subject":"Praksisplass","messages":[{"from":"ola@eksempel.no","text":"Hei"}]}'),
  ('a0000000-0000-4000-8000-000000000001', 'avtale',    'a1',  '{"type":"Praksisplass","org":"o1"}'),
  ('a0000000-0000-4000-8000-000000000001', 'arr',       'e1',  '{"title":"Sommerfest"}'),
  ('a0000000-0000-4000-8000-000000000001', 'arr_p',     'e1',  '{"names":["Kari N.","Per P."]}'),
  ('a0000000-0000-4000-8000-000000000001', 'beskjed',   'b1',  '{"text":"Husk møtet","sig":"– Kari"}'),
  ('a0000000-0000-4000-8000-000000000001', 'grant',     'g1',  '{"title":"Søknad til stiftelse"}'),
  ('a0000000-0000-4000-8000-000000000001', 'handel',    'h1',  '{"name":"Handleliste"}'),
  ('a0000000-0000-4000-8000-000000000001', 'trash',     'x1',  '{"title":"Slettet møte","deletedAt":"2026-12-01"}'),
  ('a0000000-0000-4000-8000-000000000002', 'task',      't9',  '{"title":"Annet hus sin oppgave"}');

insert into public.meet_settings (house_id, data) values
  ('a0000000-0000-4000-8000-000000000001', '{"sharedAccounts":[]}');

-- Personkort (ansatte) – det ene med private felt
insert into public.people (id, house_id, full_name, email) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Kari Nordmann', 'ansatt@eksempel.no'),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Ola Testesen',  'admin@eksempel.no');
insert into public.people_private (person_id, house_id, phone_private, email_private) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', '91111111', 'kari@eksempel.no');
-- (audit_log får rader automatisk fra triggerne over)

-- Tavla
insert into public.board_pins (house_id, ref_kind, title, day, category, by_name) values
  ('a0000000-0000-4000-8000-000000000001', 'free', 'Vaffeldag', current_date, 'beskjed', 'Kari');

-- Personlige innstillinger (eies av ansatt)
insert into public.user_prefs (user_id, house_id, key, data) values
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'dash', '{"a":1}');

-- Kalender
insert into public.cal_sources (house_id, mailbox, label) values
  ('a0000000-0000-4000-8000-000000000001', 'kalender@eksempel.no', 'Felles');
insert into public.cal_visitors (id, house_id, name, phone, consent) values
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Ola T.', '97777777', true);
insert into public.cal_events (house_id, origin, title, starts_at, visitor_id) values
  ('a0000000-0000-4000-8000-000000000001', 'kontor', 'Omvisning', now() + interval '1 day', 'e0000000-0000-4000-8000-000000000001');
insert into public.cal_events (house_id, origin, uid, title, body, organizer_email, starts_at) values
  ('a0000000-0000-4000-8000-000000000001', 'outlook', 'rls-outlook-1', 'Avtale fra Outlook', 'Tekst bare ansatte skal se', 'ansatt@eksempel.no', now() + interval '2 days');
insert into public.cal_journeys (house_id, tour_on, outcome) values
  ('a0000000-0000-4000-8000-000000000001', current_date - 10, 'medlem');

-- Innkjøp
insert into public.purchase_items (house_id, name) values ('a0000000-0000-4000-8000-000000000001', 'Kaffetrakter');
insert into public.purchase_contacts (house_id, name, contact, message) values
  ('a0000000-0000-4000-8000-000000000001', 'Kari Nordmann', 'kari@eksempel.no', 'Vi kan gi en kaffetrakter');

-- Rapport og tall
insert into public.report_sections (house_id, department_id, month, blocks) values
  ('a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', '2026-11', '[]');
insert into public.report_numbers (house_id, month, data) values
  ('a0000000-0000-4000-8000-000000000001', '2026-11', '{"besok":120}');
insert into public.notice_log (house_id, kind, recipients) values ('a0000000-0000-4000-8000-000000000001', 'tasks', 3);

-- Feil og mangler
insert into public.faults (house_id, title) values ('a0000000-0000-4000-8000-000000000001', 'Lekk kran');

-- Tilbakemeldinger
insert into public.feedback (user_id, house_id, text) values
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Testtilbakemelding');

-- SoMe
insert into public.some_stats (house_id, channel_id, platform, followers) values
  ('a0000000-0000-4000-8000-000000000001', 'yt1', 'youtube', 100);
insert into public.some_tokens (house_id, platform, data) values
  ('a0000000-0000-4000-8000-000000000001', 'tiktok', '{"access_token":"falsk-test-token"}');

-- Canva og push (bare serverfunksjonene skal se disse)
insert into public.canva_tokens (user_id, house_id, access_token) values
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'falsk-canva-token');
insert into public.push_subs (user_id, house_id, endpoint, p256dh, auth) values
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'https://push.eksempel.no/1', 'falsk', 'falsk');
insert into public.push_keys (public_key, private_jwk) values ('falsk-offentlig', '{"d":"falsk-privat"}');

-- Fillagring
insert into storage.objects (bucket_id, name) values
  ('prosjekt', 'a0000000-0000-4000-8000-000000000001/p1/bilde.webp'),
  ('logos',    'a0000000-0000-4000-8000-000000000001/logo.svg');
