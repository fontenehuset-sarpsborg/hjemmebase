#!/usr/bin/env python3
"""Ny versjon av Kontor: oppdaterer ?v= på CSS og JS i index.html, og lager import-kartet
slik at ALLE js-moduler hentes på nytt etter en endring (ikke bare app.js).
Kjør: python3 tools/bump.py"""
import json, os, re, time
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
v = time.strftime('%Y%m%d%H%M%S')
p = os.path.join(root, 'index.html')
s = open(p, encoding='utf-8').read()
s = re.sub(r'\?v=\d+', '?v=' + v, s)
mods = sorted(f for f in os.listdir(os.path.join(root, 'js')) if f.endswith('.js'))
imports = {'supabase': 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'}
for f in mods:
    imports[f'./js/{f}'] = f'./js/{f}?v={v}'
block = '<script type="importmap">\n    ' + json.dumps({'imports': imports}, ensure_ascii=False, indent=2).replace('\n', '\n    ') + '\n  </script>'
s = re.sub(r'<script type="importmap">.*?</script>', block, s, flags=re.S)
open(p, 'w', encoding='utf-8').write(s)
print('versjon', v, '-', len(mods), 'moduler')

# Outlook-panelet (outlook/taskpane.html) bruker de samme modulene
p = os.path.join(root, 'outlook', 'taskpane.html')
if os.path.exists(p):
    s = open(p, encoding='utf-8').read()
    imp = {'supabase': imports['supabase'], **{f'../js/{f}': f'../js/{f}?v={v}' for f in mods}}
    block = '<script type="importmap">\n    ' + json.dumps({'imports': imp}, ensure_ascii=False, indent=2).replace('\n', '\n    ') + '\n  </script>'
    s = re.sub(r'<script type="importmap">.*?</script>', block, s, flags=re.S)
    s = re.sub(r'taskpane\.js\?v=\d+', 'taskpane.js?v=' + v, s)
    open(p, 'w', encoding='utf-8').write(s)
