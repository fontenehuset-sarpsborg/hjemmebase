#!/usr/bin/env python3
"""RLS-test for Kontor (lokal database kontor_rls, laget av setup.sh).

For hver rolle × data × operasjon (les, skriv, endre, slett) prøver testen operasjonen som den rollen
(set role authenticated/anon + request.jwt.claims, slik PostgREST gjør), ruller alltid tilbake,
og sammenligner med det CLAUDE.md og migrasjonene sier skal gjelde.

Bruk:  python3 tools/rls/test.py [--md fil.md]
Avslutter med kode 1 hvis det finnes AVVIK eller uventede feil.
"""
import json, os, subprocess, sys

DB = os.environ.get('KONTOR_RLS_DB', 'kontor_rls')
H1 = 'a0000000-0000-4000-8000-000000000001'   # Testhuset (alle testene peker hit)
D1 = 'd0000000-0000-4000-8000-000000000001'
DTOM = 'd0000000-0000-4000-8000-000000000003'
P2 = 'c0000000-0000-4000-8000-000000000002'   # personkort uten private felt
U = {
    'admin':    ('b0000000-0000-4000-8000-000000000001', 'admin@eksempel.no'),
    'ansatt':   ('b0000000-0000-4000-8000-000000000002', 'ansatt@eksempel.no'),
    'medlem':   ('b0000000-0000-4000-8000-000000000003', 'medlem@eksempel.no'),
    'utløpt':   ('b0000000-0000-4000-8000-000000000004', 'utlopt@eksempel.no'),
    'felles':   ('b0000000-0000-4000-8000-000000000005', 'kontor@eksempel.no'),
    'annet hus': ('b0000000-0000-4000-8000-000000000006', 'annethus@eksempel.no'),
    'anon':     (None, None),
}
ROLES = list(U)
ROLE_INFO = {
    'admin': 'admin i Testhuset',
    'ansatt': 'ansatt (rolle member)',
    'medlem': 'midlertidig medlem (rolle medlem, utløper om 30 dager)',
    'utløpt': 'midlertidig medlem med utløpt tilgang',
    'felles': 'fellesbrukeren kontor@ (rolle member)',
    'annet hus': 'admin i et ANNET hus',
    'anon': 'ikke innlogget',
}
ADMIN = {'admin'}
STAFF = {'admin', 'ansatt', 'felles'}
MEMBER = STAFF | {'medlem'}
NONE = set()
ALL_ROLES = set(ROLES) | {"anon"}  # offentlige skjema

def mi(kind, ins=None, upd=None, dele=None, read=None, note=''):
    """Én type i møtelageret (meet_items)."""
    w = f"from public.meet_items where house_id = '{H1}' and kind = '{kind}'"
    return (f"meet_items: {kind}", note, {
        'les':   (f"select * {w}", read),
        'skriv': (f"insert into public.meet_items (house_id, kind, id, data) values ('{H1}', '{kind}', 'rls-ny', '{{}}')", ins),
        'endre': (f"update public.meet_items set data = data || '{{\"rls\":1}}' where house_id = '{H1}' and kind = '{kind}'", upd),
        'slett': (f"delete {w}", dele),
    })

def tbl(name, read, ins_sql, ins, upd_sql, upd, del_sql, dele, where=None, note=''):
    w = where or f"house_id = '{H1}'"
    return (name, note, {
        'les':   (f"select * from {name} where {w}", read),
        'skriv': (ins_sql, ins),
        'endre': (upd_sql or f"update {name} set house_id = house_id where {w}", upd),
        'slett': (del_sql or f"delete from {name} where {w}", dele),
    })

CASES = [
    mi('task', MEMBER, MEMBER, STAFF, MEMBER, 'vanlig type: alle i huset; midlertidige medlemmer sletter ikke'),
    mi('contact', MEMBER, MEMBER, STAFF, MEMBER, 'kontaktkort (navn/bedrift): alle i huset'),
    mi('contact_p', STAFF, STAFF, STAFF, STAFF, '«contact_p bare ansatte» (skjermet telefon, e-post, notat)'),
    mi('convo', STAFF, STAFF, STAFF, STAFF, '«convo og avtale kan bare leses av ansatte»'),
    mi('avtale', STAFF, STAFF, STAFF, STAFF, '«convo og avtale kan bare leses av ansatte»'),
    mi('arr_p', STAFF, STAFF, STAFF, STAFF, '«arr_p bare ansatte» (hvem deltok)'),
    mi('beskjed', MEMBER, MEMBER, STAFF, MEMBER, 'beskjeder: alle i huset (fellesbruker skal ikke slette – se rapporten)'),
    mi('trash', MEMBER, ADMIN, ADMIN, ADMIN, 'papirkurven: bare admin ser, endrer og tømmer'),
    tbl('public.meet_settings', MEMBER,
        f"insert into public.meet_settings (house_id, data) values ('{H1}', '{{}}') on conflict (house_id) do update set data = excluded.data", STAFF,
        None, STAFF, None, NONE, note='innstillinger: alle leser, ansatte endrer (031); ingen kan slette raden'),
    tbl('public.people', MEMBER,
        f"insert into public.people (house_id, full_name) values ('{H1}', 'Ny Testperson')", STAFF,
        None, STAFF, None, ADMIN, note='personkort for ansatte: alle ser, ansatte endrer, admin sletter'),
    tbl('public.people_private', STAFF,
        f"insert into public.people_private (person_id, house_id, phone_private) values ('{P2}', '{H1}', '90000000')", STAFF,
        None, STAFF, None, STAFF, note='private felt på personkort: bare ansatte'),
    tbl('public.audit_log', ADMIN,
        f"insert into public.audit_log (house_id, action, entity) values ('{H1}', 'så', 'test')", NONE,
        None, NONE, None, NONE, note='loggen: bare se_logg (admin) leser; ingen skriver/endrer/sletter fra appen'),
    tbl('public.board_pins', MEMBER,
        f"insert into public.board_pins (house_id, ref_kind, title, day) values ('{H1}', 'free', 'Ny lapp', current_date)", MEMBER,
        None, STAFF, None, STAFF, note='«alle kan sette på tavla, flytte/ta av bare ansatte» (030)'),
    tbl('public.canva_tokens', NONE,
        f"insert into public.canva_tokens (user_id, house_id) values (coalesce(auth.uid(), '{U['admin'][0]}'), '{H1}')", NONE,
        None, NONE, None, NONE, note='ingen tilgang fra nettleseren (bare serverfunksjonen)'),
    tbl('public.push_subs', NONE,
        f"insert into public.push_subs (user_id, house_id, endpoint, p256dh, auth) values (coalesce(auth.uid(), '{U['admin'][0]}'), '{H1}', 'https://push.eksempel.no/rls', 'x', 'x')", NONE,
        None, NONE, None, NONE, note='ingen tilgang fra nettleseren'),
    tbl('public.push_keys', NONE,
        "insert into public.push_keys (id, public_key, private_jwk) values (1, 'x', '{}')", NONE,
        "update public.push_keys set public_key = public_key", NONE, "delete from public.push_keys", NONE,
        where='true', note='ingen tilgang fra nettleseren (privat VAPID-nøkkel)'),
    tbl('public.some_tokens', NONE,
        f"insert into public.some_tokens (house_id, platform, data) values ('{H1}', 'linkedin', '{{}}')", NONE,
        None, NONE, None, NONE, note='ingen tilgang fra nettleseren'),
    tbl('public.some_stats', MEMBER,
        f"insert into public.some_stats (house_id, channel_id, platform) values ('{H1}', 'rls', 'youtube')", NONE,
        None, NONE, None, NONE, note='tallene: alle i huset leser, bare serverfunksjonen skriver'),
    tbl('public.cal_sources', ADMIN,
        f"insert into public.cal_sources (house_id, mailbox) values ('{H1}', 'ny@eksempel.no')", ADMIN,
        None, ADMIN, None, ADMIN, note='kalenderkilder: bare admin'),
    tbl('public.cal_events', MEMBER,
        f"insert into public.cal_events (house_id, title, starts_at) values ('{H1}', 'Ny avtale', now())", MEMBER,
        None, MEMBER, None, STAFF, where=f"house_id = '{H1}' and origin = 'kontor'", note='kalender, avtaler lagt inn i Kontor: alle i huset; midlertidige medlemmer sletter ikke'),
    ('public.cal_events (Outlook)', 'avtaler fra de ansattes Outlook: bare ansatte leser tabellen (032); slettes bare av serverfunksjonen', {
        'les':   (f"select * from public.cal_events where house_id = '{H1}' and origin = 'outlook'", STAFF),
        'endre': (f"update public.cal_events set hidden = hidden where house_id = '{H1}' and origin = 'outlook'", STAFF),
        'slett': (f"delete from public.cal_events where house_id = '{H1}' and origin = 'outlook'", NONE),
    }),
    ('public.cal_events_pub', 'utdrag uten tekst, deltakere og e-post for midlertidige medlemmer (032)', {
        'les':   (f"select * from public.cal_events_pub where house_id = '{H1}' and origin = 'outlook' and body = '' and organizer_email = ''", MEMBER),
    }),
    tbl('public.cal_visitors', STAFF,
        f"insert into public.cal_visitors (house_id, name, phone) values ('{H1}', 'Ny B.', '90000001')", STAFF,
        None, STAFF, None, STAFF, note='besøkskort (navn + telefon): bare ansatte (031)'),
    tbl('public.cal_journeys', MEMBER,
        f"insert into public.cal_journeys (house_id, outcome) values ('{H1}', 'avsluttet')", MEMBER,
        None, NONE, None, NONE, note='anonym statistikk: les og legg til'),
    tbl('public.memberships', MEMBER,
        f"insert into public.memberships (user_id, house_id, role, email) values ('{U['annet hus'][0]}', '{H1}', 'admin', 'x@eksempel.no')", NONE,
        f"update public.memberships set permissions = permissions || '{{\"se_logg\":true}}' where house_id = '{H1}' and user_id = '{U['ansatt'][0]}'", ADMIN,
        f"delete from public.memberships where house_id = '{H1}' and user_id = '{U['ansatt'][0]}'", ADMIN,
        note='brukere: alle i huset ser kolleger; bare admin endrer tilganger og fjerner'),
    tbl('public.invitations', ADMIN,
        f"insert into public.invitations (house_id, email) values ('{H1}', 'rls@eksempel.no')", ADMIN,
        None, ADMIN, None, ADMIN, note='invitasjoner: bare admin'),
    tbl('public.feedback', NONE,
        f"insert into public.feedback (house_id, text) values ('{H1}', 'Test')", MEMBER,
        None, NONE, None, NONE, note='tilbakemeldinger: alle i huset sender, bare superadmin leser'),
    tbl('public.user_prefs', {'ansatt'},
        f"insert into public.user_prefs (user_id, house_id, key, data) values ('{U['ansatt'][0]}', '{H1}', 'rls', '{{}}')", {'ansatt'},
        None, {'ansatt'}, None, {'ansatt'}, where=f"user_id = '{U['ansatt'][0]}'",
        note='personlige innstillinger (her: ansatt sine): bare eieren'),
    tbl('public.notice_log', MEMBER,
        f"insert into public.notice_log (house_id, kind) values ('{H1}', 'tasks')", NONE,
        None, NONE, None, NONE, note='varsellogg: alle i huset leser, bare serverfunksjonen skriver'),
    tbl('public.faults', MEMBER,
        f"insert into public.faults (house_id, title) values ('{H1}', 'Ny feil')", MEMBER,
        None, MEMBER, None, STAFF, note='feil og mangler'),
    tbl('public.purchase_items', MEMBER,
        f"insert into public.purchase_items (house_id, name) values ('{H1}', 'Ny vare')", MEMBER,
        None, MEMBER, None, STAFF, note='innkjøp'),
    tbl('public.purchase_contacts', STAFF,
        f"insert into public.purchase_contacts (house_id, name, contact) values ('{H1}', 'Ny', 'ny@eksempel.no')", STAFF,
        None, STAFF, None, STAFF, note='henvendelser fra ønskelista (navn + e-post/telefon): bare ansatte (032)'),
    tbl('public.report_sections', MEMBER,
        f"insert into public.report_sections (department_id, month) values ('{D1}', '2026-12')", MEMBER,
        None, MEMBER, None, ADMIN, note='månedsrapport'),
    tbl('public.departments', MEMBER,
        f"insert into public.departments (house_id, name) values ('{H1}', 'Ny avdeling')", ADMIN,
        f"update public.departments set subtitle = 'ny' where id = '{D1}'", MEMBER,
        f"delete from public.departments where id = '{DTOM}'", ADMIN,
        note='avdelinger: ny/arkiv krever «avdelinger» (admin); undertittel er åpen; bare tomme kan slettes'),
    tbl('public.houses', MEMBER,
        "insert into public.houses (name) values ('Nytt hus')", NONE,
        f"update public.houses set name = name where id = '{H1}'", NONE,
        f"delete from public.houses where id = '{H1}'", NONE, where=f"id = '{H1}'",
        note='hus: alle i huset leser; bare superadmin endrer'),
    ('storage: prosjekt (privat bøtte)', 'prosjektbilder: «medlem kan ikke slette noe» gjelder også filer?', {
        'les':   (f"select * from storage.objects where bucket_id = 'prosjekt' and name like '{H1}/%'", MEMBER),
        'skriv': (f"insert into storage.objects (bucket_id, name) values ('prosjekt', '{H1}/p1/ny.webp')", MEMBER),
        'endre': (f"update storage.objects set metadata = '{{}}' where bucket_id = 'prosjekt' and name like '{H1}/%'", NONE),
        'slett': (f"delete from storage.objects where bucket_id = 'prosjekt' and name like '{H1}/%'", STAFF),
    }),
    ('storage: feilbilde fra QR-skjema', 'offentlig skjema kan laste opp (ikke lese) til prosjekt/<hus>/feil/', {
        'skriv': (f"insert into storage.objects (bucket_id, name) values ('prosjekt', '{H1}/feil/ny.webp')", ALL_ROLES),  # offentlig skjema: alle, også uten innlogging
    }),
]

def claims(role):
    uid, email = U[role]
    if uid is None:
        return 'anon', json.dumps({'role': 'anon'})
    return 'authenticated', json.dumps({'sub': uid, 'role': 'authenticated', 'email': email, 'aud': 'authenticated'})

def q(s):
    return "'" + s.replace("'", "''") + "'"

def build_sql():
    out = ['\\set ON_ERROR_STOP 1', '\\pset format unaligned', '\\pset tuples_only on', '\\pset fieldsep \'\\t\'']
    for role in ROLES:
        dbrole, c = claims(role)
        out.append('reset role;')
        out.append(f"select set_config('request.jwt.claims', {q(c)}, false);")
        out.append(f'set role {dbrole};')
        for ci, (name, note, ops) in enumerate(CASES):
            for op, (sql, _exp) in ops.items():
                out.append(f"select {q(role)}, {ci}, {q(op)}, rls_test.try({q(op)}, {q(sql)});")
    out.append('reset role;')
    return '\n'.join(out) + '\n'

def run_psql(sql):
    cmd = ['psql', '-X', '-q', '-d', DB, '-f', '-']
    if os.geteuid() == 0:
        cmd = ['su', 'postgres', '-c', 'psql -X -q -d ' + DB + ' -f -']
    r = subprocess.run(cmd, input=sql, capture_output=True, text=True)
    if r.returncode != 0:
        sys.stderr.write(r.stderr); sys.exit(2)
    return r.stdout

def classify(res):
    if res.startswith('ok:'):
        return ('tillatt' if int(res[3:]) > 0 else 'nektet'), res
    code = res.split(':')[1]
    if code in ('42501', 'P0001'):   # mangler rettighet / RLS / stoppet av trigger
        return 'nektet', res
    return 'feil', res

def main():
    md_path = None
    if '--md' in sys.argv:
        md_path = sys.argv[sys.argv.index('--md') + 1]
    raw = run_psql(build_sql())
    results = {}
    for line in raw.splitlines():
        if not line.strip() or line.count('\t') < 3:
            continue
        role, ci, op, res = line.split('\t', 3)
        results[(role, int(ci), op)] = res
    rows, avvik, feil = [], [], []
    for ci, (name, note, ops) in enumerate(CASES):
        for op, (_sql, exp) in ops.items():
            for role in ROLES:
                got, res = classify(results[(role, ci, op)])
                want = 'tillatt' if role in exp else 'nektet'
                status = 'FORVENTET' if got == want else ('FEIL' if got == 'feil' else 'AVVIK')
                rows.append((name, op, role, got, want, status, res))
                if status == 'AVVIK': avvik.append(rows[-1])
                if status == 'FEIL': feil.append(rows[-1])

    # Kompakt tabell: én linje per data × operasjon, én kolonne per rolle
    sym = {'tillatt': 'ja', 'nektet': '–', 'feil': 'FEIL'}
    head = '| Data | Op | ' + ' | '.join(ROLES) + ' |'
    sep = '|' + '---|' * (len(ROLES) + 2)
    lines = [head, sep]
    for ci, (name, note, ops) in enumerate(CASES):
        for op in ops:
            cells = []
            for role in ROLES:
                r = next(x for x in rows if x[0] == name and x[1] == op and x[2] == role)
                c = sym[r[3]]
                if r[5] != 'FORVENTET': c = f'**{c} ⚠ {r[5]}**'
                cells.append(c)
            lines.append(f'| {name} | {op} | ' + ' | '.join(cells) + ' |')
    table = '\n'.join(lines)
    total = len(rows)
    summary = f'{total} kombinasjoner testet: {total - len(avvik) - len(feil)} FORVENTET, {len(avvik)} AVVIK, {len(feil)} FEIL.'
    print(table)
    print()
    print(summary)
    for r in avvik + feil:
        print(f'  {r[5]}: {r[2]} {r[1]} {r[0]} → {r[3]} (forventet {r[4]})  [{r[6]}]')
    if md_path:
        with open(md_path, 'w') as f:
            f.write('Rollene: ' + '; '.join(f'**{k}** = {v}' for k, v in ROLE_INFO.items()) + '.\n\n')
            f.write('«ja» = tillatt, «–» = nektet. ⚠ = ikke som forventet.\n\n')
            f.write(table + '\n\n' + summary + '\n\n')
            for name, note, _ in CASES:
                f.write(f'- **{name}**: {note}\n')
            if avvik or feil:
                f.write('\nAvvik og feil:\n\n')
                for r in avvik + feil:
                    f.write(f'- {r[5]}: **{r[2]}** {r[1]} på `{r[0]}` → {r[3]} (forventet {r[4]}). Svar fra databasen: `{r[6]}`\n')
    sys.exit(1 if (avvik or feil) else 0)

if __name__ == '__main__':
    main()
