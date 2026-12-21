#!/usr/bin/env python3
"""UX-gjennomgang av Kontor: går gjennom vanlige oppgaver som en ny bruker, tar skjermbilder og måler.

Bruk (fra repo-roten):
    python3 tools/ux/run.py                 # alle oppgaver, mobil og PC, alle roller
    python3 tools/ux/run.py --only oppgave  # bare oppgaver med «oppgave» i navnet
    python3 tools/ux/run.py --out /tmp/ux   # annen mappe for resultatet
    python3 tools/ux/run.py --smoke         # RØYKTEST før push: alle roller (også fellesbrukeren), ingen bilder,
                                            # stopper med feilkode hvis et steg feiler eller det kommer feil i konsollen

Kjører appen lokalt mot en falsk Supabase (tools/ux/fake-supabase.js) med oppdiktede data (seed.js).
Resultat: <out>/report.json, <out>/index.html (bildegalleri) og skjermbildene.
Vurderingen gjøres etterpå av UX-agentene (se docs/UX-AGENTER.md og .claude/agents/ux-tester.md).

Krever: python3 + playwright, og Chrome/Chromium (CHROME=/sti/til/chrome hvis den ikke finnes).
"""
import argparse, html, http.server, json, os, re, shutil, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))

# ---------- oppgavene ----------
# Hver oppgave er det en ny bruker skal få til. Stegene er skrevet slik en nybegynner ville lett:
# klikk på det som står på skjermen. Finner vi ikke det vi leter etter, noteres det (det er også et funn).
#   ('go', '#/side')            gå rett til en side (brukes bare der en ny bruker ville fått lenke)
#   ('click', 'Tekst' | ['A','B'])  trykk på knapp/lenke med den teksten (første som finnes)
#   ('fill', 'Felt', 'tekst')   skriv i felt med den etiketten/plassholderen (eller første tomme felt i vinduet)
#   ('key', 'Enter')            tast
#   ('shot', 'hva')             skjermbilde + målinger
#   ('wait', ms)
TASKS = [
    {'id': 'forste-inntrykk', 'goal': 'Åpne Kontor for første gang og forstå hva man kan gjøre her',
     'roles': ['admin', 'member', 'medlem'], 'steps': [('go', '#/'), ('shot', 'Hjem')]},
    {'id': 'meny', 'goal': 'Finne fram i menyen',
     'roles': ['member'], 'steps': [('go', '#/'), ('click?', ['Meny', 'Åpne menyen']), ('shot', 'Menyen')]},
    {'id': 'oppgave', 'goal': 'Lage en oppgave til en kollega med frist',
     'roles': ['member'], 'steps': [('go', '#/'), ('click', ['Oppgaver']), ('shot', 'Oppgaver'),
        ('click', ['Ny oppgave', '+ Ny oppgave', 'Ny']), ('shot', 'Ny oppgave åpen'),
        ('fill', 'Hva skal gjøres?', 'Vanne blomstene'), ('shot', 'Skrevet tittel'),
        ('click', ['Lagre', 'Opprett', 'Legg til']), ('shot', 'Etter lagring')]},
    {'id': 'mine-oppgaver', 'goal': 'Se hva jeg selv skal gjøre i dag, og krysse av en oppgave',
     'roles': ['member', 'medlem'], 'steps': [('go', '#/oppgaver'), ('shot', 'Oppgavelista')]},
    {'id': 'beskjed', 'goal': 'Legge igjen en beskjed til kjøkkenet',
     'roles': ['member', 'medlem'], 'steps': [('go', '#/'), ('click', ['Beskjeder']), ('shot', 'Beskjeder'),
        ('click', ['Ny beskjed', 'Legg igjen en beskjed', '+ Ny beskjed']), ('shot', 'Ny beskjed åpen'),
        ('click', ['Kjøkken og drift']), ('fill', 'Beskjed', 'Vi går tom for kaffe.'), ('shot', 'Skrevet beskjed'),
        ('click', ['Legg igjen', 'Send']), ('shot', 'Etter sending')]},
    {'id': 'kalender', 'goal': 'Se hva som skjer denne uka og legge inn en avtale',
     'roles': ['member', 'medlem'], 'steps': [('go', '#/'), ('click', ['Kalender']), ('wait', 600), ('shot', 'Kalenderen'),
        ('click', ['Ny avtale', '+ Ny', 'Ny']), ('shot', 'Ny avtale åpen')]},
    {'id': 'arrangement', 'goal': 'Lage et arrangement og skrive ut påmeldingslista',
     'roles': ['member'], 'steps': [('go', '#/'), ('click', ['Arrangementer']), ('shot', 'Arrangementer'),
        ('click', ['Nytt arrangement', '+ Nytt arrangement', 'Ny']), ('shot', 'Nytt arrangement åpent'),
        ('fill', 'Tittel', 'Bowling'), ('shot', 'Skrevet tittel')]},
    {'id': 'handleliste', 'goal': 'Lage en handleliste til butikken',
     'roles': ['member', 'medlem'], 'steps': [('go', '#/'), ('click', ['Innkjøp']), ('shot', 'Innkjøp'),
        ('click', ['Ny handleliste', '+ Ny handleliste', 'Ny liste']), ('shot', 'Ny handleliste')]},
    {'id': 'tavla', 'goal': 'Se dagens tavle og sette noe på den',
     'roles': ['member', 'medlem'], 'steps': [('go', '#/'), ('click', ['Tavla', 'Tavle']), ('wait', 500), ('shot', 'Tavla'),
        ('click', ['Sett på tavla', 'Sett på tavla …', '+']), ('shot', 'Sett på tavla åpen')]},
    {'id': 'kontakt', 'goal': 'Finne telefonnummeret til en kontakt, og legge inn en ny',
     'roles': ['member'], 'steps': [('go', '#/'), ('click', ['Kontakter']), ('shot', 'Kontakter'),
        ('click', ['Ny kontakt', '+ Ny kontakt', 'Ny']), ('shot', 'Ny kontakt åpen')]},
    {'id': 'rapport', 'goal': 'Skrive avdelingens tekst til månedsrapporten',
     'roles': ['member'], 'steps': [('go', '#/'), ('click', ['Månedsrapport', 'Rapport']), ('wait', 600), ('shot', 'Månedsrapporten')]},
    {'id': 'mote', 'goal': 'Melde inn en sak til husmøtet',
     'roles': ['member', 'medlem'], 'steps': [('go', '#/'), ('click', ['Møter']), ('shot', 'Møter'),
        ('click', ['Meld inn sak', 'Ny sak']), ('shot', 'Meld inn sak')]},
    {'id': 'avdeling', 'goal': 'Gå til min avdeling og se hva som skjer der i dag',
     'roles': ['member'], 'steps': [('go', '#/avd/d2'), ('wait', 600), ('shot', 'Avdelingen, I dag')]},
    {'id': 'sok', 'goal': 'Søke etter noe (en oppgave om kaffe)',
     'roles': ['member'], 'steps': [('go', '#/'), ('search', 'kaffe'), ('wait', 500), ('shot', 'Søketreff')]},
    {'id': 'varsler', 'goal': 'Slå på varsler på telefonen',
     'roles': ['member'], 'steps': [('go', '#/'), ('clicksel', '#hd-me'), ('shot', 'Profilmenyen'),
        ('click', ['Varsler på denne enheten']), ('shot', 'Varsler')]},
    # --- runde 3: meny, forside, orientering, besøksreisen og e-post (falsk postkasse – ingenting sendes) ---
    {'id': 'sidemeny', 'goal': 'Bruke sidemenyen: se hva som finnes, åpne undermenyer og komme tilbake',
     'roles': ['member', 'medlem'], 'steps': [('go', '#/'), ('hover', 'Kalender'), ('shot', 'Peker på Kalender'),
        ('hover', 'Oppgaver'), ('shot', 'Peker på Oppgaver'), ('click', ['Innkjøp']), ('shot', 'Etter klikk på Innkjøp'),
        ('click?', ['Flere sider']), ('shot', 'Etter «Flere sider» (bare midlertidig medlem har den)')]},
    {'id': 'dashbord', 'goal': 'Forstå forsiden og endre hva som vises der',
     'roles': ['member', 'admin'], 'steps': [('go', '#/'), ('shot', 'Forsiden'), ('scroll', 900), ('shot', 'Lenger ned på forsiden'),
        ('click', ['Endre forsiden']), ('shot', 'Endre forsiden'), ('click?', ['+ Legg til', 'Legg til']), ('shot', 'Legg til kort')]},
    {'id': 'orientering', 'goal': 'Vite hvor jeg er og finne veien tilbake fra en side langt inne',
     'roles': ['member'], 'steps': [('go', '#/avd/d2/oppgaver'), ('shot', 'Avdeling › Oppgaver'), ('clicksel', '#hd-page'), ('shot', 'Snarveier / Mer'),
        ('key', 'Escape'), ('click', ['Hjem']), ('shot', 'Tilbake til Hjem')]},
    {'id': 'omvisning', 'goal': 'Booke en omvisning for en som har ringt (navn og telefon)',
     'roles': ['member', 'felles'], 'steps': [('go', '#/'), ('click', ['Kalender']), ('wait', 600), ('click', ['+ Ny avtale', 'Ny avtale']), ('shot', 'Ny avtale'),
        ('click', ['Omvisning']), ('shot', 'Omvisning valgt'), ('fill', 'Navn', 'Lise Eksempel'), ('fill', 'Telefon', '90000002'), ('shot', 'Fylt ut'),
        ('click', ['Legg inn', 'Lagre', 'Book']), ('fill?', 'Ditt navn', 'Kari'), ('wait', 300), ('shot', 'Etter lagring (melding)'), ('wait', 900), ('shot', 'Kalenderen etterpå')]},
    {'id': 'besoksdag', 'goal': 'Merke at den besøkende kom på omvisning, og booke 1. besøksdag',
     'roles': ['member'], 'steps': [('go', '#/kalender/dag/__VISIT__'), ('wait', 800), ('shot', 'Dagen omvisningen var'),
        ('clicktext', 'Omvisning – Per Prøve'), ('shot', 'Omvisningen åpnet'), ('click', ['Kom']), ('fill?', 'Ditt navn', 'Kari'), ('wait', 300), ('shot', 'Etter «Kom»'),
        ('click', ['Book 1. besøksdag']), ('wait', 900), ('shot', 'Booke 1. besøksdag (skjemaet)'),
        ('click', ['Legg inn']), ('wait', 600), ('shot', 'Besøksdagen er booket')]},
    {'id': 'epost', 'goal': 'Lese fellespostkassen, booke omvisning fra skjemaet på nettsiden og skrive et svar (sendes ikke)',
     'roles': ['member', 'felles'], 'steps': [('go', '#/'), ('click', ['E-post']), ('wait', 700), ('shot', 'Innboksen'),
        ('clicktext', 'Skjema fra nettsiden: Bestill omvisning'), ('wait', 500), ('shot', 'Skjema fra nettsiden'),
        ('click', ['Book omvisning']), ('wait', 600), ('shot', 'Book omvisning fra e-posten'), ('click', ['Legg inn']), ('fill?', 'Ditt navn', 'Kari'), ('wait', 300), ('shot', 'Omvisning lagt inn fra e-posten'), ('clicksel?', '#ml-back'),
        ('clicktext', 'Praksisplass i januar?'), ('wait', 500), ('shot', 'Vanlig e-post'), ('click', ['Svar']), ('wait', 400), ('shot', 'Svar (skrives, sendes ikke)'),
        ('click', ['Gjør om til ▾', 'Gjør om til']), ('click', ['Lag oppgave']), ('wait', 400), ('shot', 'Lag oppgave fra e-posten')]},
    {'id': 'hjelp', 'goal': 'Finne hjelp når jeg står fast',
     'roles': ['member', 'medlem'], 'steps': [('go', '#/hjelp'), ('shot', 'Hjelp')]},
]
DEVICES = {'mobil': {'width': 390, 'height': 844, 'mobile': True}, 'pc': {'width': 1366, 'height': 820, 'mobile': False}}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass


def chrome():
    for p in [os.environ.get('CHROME'), '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']:
        if p and os.path.exists(p): return p
    return None  # playwright sin egen


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(ROOT, 'tools', 'ux', 'out'))
    ap.add_argument('--only', default='')
    ap.add_argument('--port', type=int, default=8931)
    ap.add_argument('--smoke', action='store_true')
    a = ap.parse_args()
    global SMOKE
    SMOKE = a.smoke
    if a.smoke and a.out == ap.get_default('out'): a.out = os.path.join('/tmp', 'kontor-smoke')
    out = os.path.abspath(a.out)
    shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
    fake = open(os.path.join(HERE, 'fake-supabase.js'), encoding='utf-8').read()
    cfg = open(os.path.join(HERE, 'config.js'), encoding='utf-8').read()
    seed = open(os.path.join(HERE, 'seed.js'), encoding='utf-8').read()
    audit = open(os.path.join(HERE, 'audit.js'), encoding='utf-8').read()
    jargon = [l.strip() for l in open(os.path.join(HERE, 'jargon.txt'), encoding='utf-8') if l.strip() and not l.startswith('#')]

    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(('127.0.0.1', a.port), Quiet)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{a.port}/'
    results = []

    with sync_playwright() as pw:
        exe = chrome()
        b = pw.chromium.launch(executable_path=exe, args=['--no-sandbox', '--lang=nb-NO']) if exe else pw.chromium.launch(args=['--lang=nb-NO'])
        for task in TASKS:
            if a.only and task['id'] not in a.only.split(','): continue
            roles = task['roles'] + (['felles'] if a.smoke and 'member' in task['roles'] and 'felles' not in task['roles'] else [])
            for role in roles:
                for dev, D in DEVICES.items():
                    rec = {'task': task['id'], 'goal': task['goal'], 'role': role, 'device': dev, 'steps': [], 'errors': []}
                    ctx = b.new_context(viewport={'width': D['width'], 'height': D['height']}, locale='nb-NO', timezone_id='Europe/Oslo', has_touch=D['mobile'], is_mobile=D['mobile'],
                                        user_agent=('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' if D['mobile'] else None))
                    pg = ctx.new_page()
                    if SMOKE:  # røyktest: kortere ventetider
                        _w = pg.wait_for_timeout; pg.wait_for_timeout = lambda ms, _w=_w: _w(max(120, ms * 0.4))
                    pg.on('pageerror', lambda e, r=rec: r['errors'].append(str(e)[:200]))
                    pg.on('console', lambda m, r=rec: r['errors'].append(m.text[:200]) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
                    pg.on('dialog', lambda d: d.dismiss())
                    email = 'kontor@eksempel.no' if role == 'felles' else 'ola@eksempel.no'
                    pg.add_init_script(f"globalThis.__uxRole = {json.dumps('member' if role == 'felles' else role)}; globalThis.__uxEmail = {json.dumps(email if role == 'felles' else '')} || undefined; localStorage.setItem('hb_install_later', 'never');\n" + seed)
                    pg.route('https://cdn.jsdelivr.net/npm/@supabase/**', lambda r: r.fulfill(body=fake, content_type='application/javascript'))
                    pg.route('**/js/config.js*', lambda r: r.fulfill(body=cfg, content_type='application/javascript'))
                    pg.route(re.compile(r'https://(fonts\.|www\.google\.com/s2)'), lambda r: r.fulfill(body='', content_type='text/css'))
                    try:
                        pg.goto(base); pg.wait_for_timeout(1200)
                        login_shot = task['id'] == 'forste-inntrykk' and role == 'member'
                        if login_shot: snap(pg, rec, out, 'Innlogging', audit, D, jargon)
                        pg.fill('#email', email); pg.click('#send'); pg.fill('#code', '123456'); pg.click('#verify'); pg.wait_for_timeout(1500)
                        pg.evaluate("() => { const b = document.getElementById('fb-badge'); if (b) b.remove(); }")
                        for st in task['steps']:
                            run_step(pg, st, rec, out, audit, D, jargon)
                    except Exception as e:
                        rec['errors'].append('Stoppet: ' + str(e)[:200])
                    try:
                        sent = pg.evaluate("() => (window.__mailSent || []).filter((b) => b.action === 'reply' || b.action === 'send').length")
                        if sent: rec['errors'].append(f'ADVARSEL: testen trykket «Send» {sent} gang(er) (falsk postkasse – ingenting gikk ut)')
                    except Exception: pass
                    ctx.close()
                    results.append(rec)
                    ok = sum(1 for s in rec['steps'] if s.get('ok', True))
                    print(f"{task['id']:16} {role:7} {dev:5}  {ok}/{len(rec['steps'])} steg  {len(rec['errors'])} feil", flush=True)
        b.close()
    srv.shutdown()
    json.dump({'made': time.strftime('%Y-%m-%d %H:%M'), 'results': results}, open(os.path.join(out, 'report.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    if a.smoke:
        bad = [(r['task'], r['role'], r['device'], s['step'], s.get('note', '')) for r in results for s in r['steps'] if not s.get('ok', True)]
        errs = [(r['task'], r['role'], r['device'], e) for r in results for e in r['errors'] if 'ERR_TUNNEL' not in e and 'net::' not in e]
        for b_ in bad: print('FEIL STEG:', ' | '.join(b_))
        for e in errs: print('FEIL I KONSOLLEN:', ' | '.join(e))
        print(f"Røyktest: {len(results)} kjøringer, {len(bad)} feilede steg, {len(errs)} feil i konsollen –", 'GRØNN' if not bad and not errs else 'RØD')
        sys.exit(1 if bad or errs else 0)
    gallery(out, results)
    print('Ferdig:', os.path.join(out, 'index.html'))


def run_step(pg, st, rec, out, audit, D, jargon):
    kind = st[0]
    if kind == 'go':
        h = st[1]
        if '__VISIT__' in h: h = h.replace('__VISIT__', pg.evaluate("globalThis.__uxVisitDay || ''"))
        pg.evaluate(f"location.hash = {json.dumps(h)}"); pg.wait_for_timeout(900)
    elif kind == 'wait':
        pg.wait_for_timeout(st[1])
    elif kind == 'hover':
        if D['mobile']: return  # ingen peking på berøringsskjerm
        el = find(pg, [st[1]])
        if el is None: rec['steps'].append({'step': f"Pek på «{st[1]}»", 'ok': False, 'note': 'Fant ikke menypunktet'}); return
        try: el.hover(timeout=2000); pg.wait_for_timeout(500); rec['steps'].append({'step': f"Pek på «{st[1]}»", 'ok': True})
        except Exception as e: rec['steps'].append({'step': f"Pek på «{st[1]}»", 'ok': False, 'note': str(e).split('\n')[0][:120]})
    elif kind == 'scroll':
        pg.mouse.wheel(0, st[1]); pg.wait_for_timeout(400)
    elif kind == 'clicktext':  # trykk på en rad/hendelse med denne teksten (ikke nødvendigvis en knapp)
        try:
            l = pg.get_by_text(st[1], exact=False).locator('visible=true').first
            l.click(timeout=3000); pg.wait_for_timeout(500); rec['steps'].append({'step': f"Trykk på «{st[1]}»", 'ok': True})
        except Exception as e: rec['steps'].append({'step': f"Trykk på «{st[1]}»", 'ok': False, 'note': 'Fant ikke / kunne ikke trykke: ' + str(e).split('\n')[0][:100]})
    elif kind == 'clicksel?':  # valgfritt: bare hvis elementet er synlig (f.eks. «Tilbake» som bare finnes på mobil)
        l = pg.locator(st[1]).locator('visible=true')
        if l.count(): l.first.click(timeout=3000); pg.wait_for_timeout(400)
    elif kind == 'clicksel':  # profilknappen o.l. som ikke har fast tekst (initialene varierer)
        try: pg.locator(st[1]).first.click(timeout=3000); pg.wait_for_timeout(500); rec['steps'].append({'step': f"Trykk {st[1]}", 'ok': True})
        except Exception as e: rec['steps'].append({'step': f"Trykk {st[1]}", 'ok': False, 'note': str(e).split('\n')[0][:120]})
    elif kind == 'search':
        try:
            if D['mobile']:
                pg.locator('#bbar').get_by_text('Søk', exact=True).first.click(timeout=3000); pg.wait_for_timeout(400)
                pg.locator('#pal-q').fill(st[1], timeout=3000)
            else:
                pg.locator('#hd-q').fill(st[1], timeout=3000)
            pg.wait_for_timeout(600); rec['steps'].append({'step': f"Søk etter «{st[1]}»", 'ok': True})
        except Exception as e:
            rec['steps'].append({'step': f"Søk etter «{st[1]}»", 'ok': False, 'note': str(e).split('\n')[0][:120]})
    elif kind == 'key':
        pg.keyboard.press(st[1]); pg.wait_for_timeout(400)
    elif kind == 'shot':
        snap(pg, rec, out, st[1], audit, D, jargon)
    elif kind in ('click', 'click?'):
        names = st[1] if isinstance(st[1], list) else [st[1]]
        el = find(pg, names)
        if el is None:
            # på mobil kan ting ligge i menyen: prøv å åpne den først
            m = find(pg, ['Meny']) if D['mobile'] else None
            if m is not None:
                m.click(); pg.wait_for_timeout(500); el = find(pg, names)
        if el is None and kind == 'click?':
            return
        if el is None:
            rec['steps'].append({'step': f"Trykk «{names[0]}»", 'ok': False, 'note': f"Fant ingen knapp eller lenke som heter {' / '.join('«%s»' % n for n in names)}"})
            return
        try:
            el.scroll_into_view_if_needed(timeout=2000); el.click(timeout=3000); pg.wait_for_timeout(700)
            toast = pg.evaluate("() => { const t = document.getElementById('toast'); return t && getComputedStyle(t).opacity > 0.3 ? t.innerText : '' }")
            rec['steps'].append({'step': f"Trykk «{names[0]}»", 'ok': True, 'note': f'Melding nederst: «{toast}»' if toast else ''})
        except Exception as e:
            rec['steps'].append({'step': f"Trykk «{names[0]}»", 'ok': False, 'note': 'Kunne ikke trykke: ' + str(e).split('\n')[0][:120]})
    elif kind == 'fill?':  # valgfritt felt (f.eks. «Ditt navn» som bare fellesbrukeren blir spurt om)
        pg.wait_for_timeout(300)
        l = pg.get_by_label(st[1], exact=False).locator('visible=true')
        if l.count(): l.first.fill(st[2]); l.first.press('Enter'); pg.wait_for_timeout(500); rec['steps'].append({'step': f"Skriv «{st[2]}» i «{st[1]}»", 'ok': True})
    elif kind == 'fill':
        label, val = st[1], st[2]
        loc = None
        # er et vindu åpent, letes det bare i vinduet (ellers kan f.eks. knappen «Snarveier: Beskjeder» i headeren treffe)
        dlg = pg.locator('.kp-bg:not(.out), .cal-modal-bg').last if pg.locator('.kp-bg:not(.out), .cal-modal-bg').count() else pg
        for get in (lambda: dlg.get_by_label(label, exact=False), lambda: dlg.get_by_placeholder(label, exact=False)):
            try:
                l = get().locator('visible=true').locator('xpath=self::input|self::textarea|self::select|self::*[@contenteditable="true"]')
                if l.count(): loc = l.first; break
            except Exception: pass
        if loc is None:
            scope = '.kp-bg ' if pg.locator('.kp-bg').count() else ''
            l = pg.locator(f'{scope}input[type=text]:visible, {scope}input:not([type]):visible, {scope}textarea:visible, {scope}[contenteditable=true]:visible')
            if l.count(): loc = l.first
        if loc is None:
            rec['steps'].append({'step': f"Skriv i «{label}»", 'ok': False, 'note': 'Fant ikke noe felt å skrive i'})
            return
        try:
            loc.click(timeout=2000); tag = loc.evaluate('e => e.tagName', timeout=2000)
            loc.fill(val, timeout=3000) if tag != 'DIV' else pg.keyboard.type(val)
            rec['steps'].append({'step': f"Skriv i «{label}»", 'ok': True, 'note': '' if pg.get_by_label(label, exact=False).count() else f'Ingen synlig etikett «{label}»; skrev i første felt'})
        except Exception as e:
            rec['steps'].append({'step': f"Skriv i «{label}»", 'ok': False, 'note': str(e).split('\n')[0][:120]})


def find(pg, names):
    """Første knapp/lenke med en av tekstene som faktisk kan trykkes på (ikke dekket av meny eller vindu)."""
    cands = []
    for n in names:
        rx = re.compile(r'^\s*\+?\s*' + re.escape(n) + r'\s*$', re.I)
        for role in ('button', 'link', 'menuitem', 'tab'):
            cands.append(pg.get_by_role(role, name=rx))
    for n in names:
        cands.append(pg.get_by_text(n, exact=True))
    for loc in cands:
        try:
            v = loc.locator('visible=true')
            for i in range(min(v.count(), 8)):
                el = v.nth(i)
                try:
                    el.click(trial=True, timeout=400)
                    return el
                except Exception:
                    continue
        except Exception:
            pass
    return None


SMOKE = False
def snap(pg, rec, out, what, audit, D, jargon):
    if SMOKE:  # røyktest: ingen bilder, bare at siden har innhold
        pg.wait_for_timeout(150)
        ok = pg.evaluate("() => !!document.querySelector('#main, main') && document.body.innerText.trim().length > 20")
        rec['steps'].append({'step': what, 'ok': bool(ok), 'note': '' if ok else 'Tom side'})
        return
    if not D['mobile'] and not (rec['steps'] and rec['steps'][-1]['step'].startswith('Pek på')): pg.mouse.move(700, 5)  # musa vekk fra menyen, så utrekk lukkes
    pg.wait_for_timeout(450)
    i = len([s for s in rec['steps'] if s.get('shot')]) + 1
    name = f"{rec['task']}__{rec['role']}__{rec['device']}__{i:02d}.png"
    pg.screenshot(path=os.path.join(out, name), full_page=False)
    try: m = pg.evaluate(audit, {'mobile': D['mobile'], 'jargon': jargon})
    except Exception as e: m = {'error': str(e)[:200]}
    rec['steps'].append({'step': what, 'shot': name, 'metrics': m})


def gallery(out, results):
    e = html.escape
    rows = []
    for r in results:
        cells = []
        for s in r['steps']:
            if s.get('shot'):
                m = s.get('metrics') or {}
                flags = []
                if m.get('overflowX'): flags.append('går ut på siden')
                if m.get('smallTargetCount'): flags.append(f"{m['smallTargetCount']} små trykkflater")
                if m.get('tinyTextCount'): flags.append(f"{m['tinyTextCount']} liten tekst")
                if m.get('lowContrastCount'): flags.append(f"{m['lowContrastCount']} svak kontrast")
                if m.get('noNameCount'): flags.append(f"{m['noNameCount']} knapper uten navn")
                cells.append(f"<figure><a href='{e(s['shot'])}'><img src='{e(s['shot'])}' loading='lazy'></a><figcaption><b>{e(s['step'])}</b><br>{e(', '.join(flags) or 'ingen merknader')}</figcaption></figure>")
            elif not s.get('ok', True):
                cells.append(f"<div class='miss'>⚠ {e(s['step'])}<br><small>{e(s.get('note', ''))}</small></div>")
        errs = f"<p class='err'>Feil i konsollen: {e('; '.join(r['errors'][:3]))}</p>" if r['errors'] else ''
        rows.append(f"<section><h2>{e(r['goal'])} <small>{e(r['role'])} · {e(r['device'])}</small></h2>{errs}<div class='row'>{''.join(cells)}</div></section>")
    open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(f"""<!doctype html><meta charset=utf-8><title>UX-gjennomgang av Kontor</title>
<style>body{{font:15px system-ui;margin:24px;background:#f4f4f4}}section{{background:#fff;border-radius:12px;padding:14px 18px;margin:0 0 18px}}h2{{font-size:17px;margin:0 0 10px}}h2 small{{font-weight:400;color:#777}}
.row{{display:flex;gap:14px;overflow-x:auto;align-items:flex-start}}figure{{margin:0;flex:none;width:240px}}img{{width:100%;border:1px solid #ddd;border-radius:8px}}figcaption{{font-size:12px;color:#555;margin-top:4px}}
.miss{{flex:none;width:200px;background:#fff4d6;border-radius:8px;padding:10px;font-size:13px}}.err{{color:#a33;font-size:13px}}</style>
<h1>UX-gjennomgang av Kontor</h1>{''.join(rows)}""")


if __name__ == '__main__':
    main()
