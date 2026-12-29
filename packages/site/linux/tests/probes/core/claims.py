#!/usr/bin/env python3
"""claims.py <claims.tsv> <output.txt>...: every request, event and enum value of the surface protocols, from the XML,
judged by the ok / not ok lines of the probes' outputs, and by a results.tsv beside this file where there is one (what a
probe showed in a picture)."""
import re, sys, pathlib, xml.etree.ElementTree as ET

here = pathlib.Path(__file__).resolve().parent
src = here.parents[2] / 'build/protocols'
files = ['wayland-1.24.0/protocol/wayland.xml'] + ['wayland-protocols-1.45/' + p for p in [
    'stable/viewporter/viewporter.xml', 'stable/presentation-time/presentation-time.xml',
    'staging/fractional-scale/fractional-scale-v1.xml', 'staging/single-pixel-buffer/single-pixel-buffer-v1.xml',
    'unstable/idle-inhibit/idle-inhibit-unstable-v1.xml', 'unstable/xdg-output/xdg-output-unstable-v1.xml']]
mine = re.compile(r'^(wl_display|wl_registry|wl_callback|wl_compositor|wl_surface|wl_region|wl_subcompositor|wl_subsurface|'
                  r'wl_shm|wl_shm_pool|wl_buffer|wl_output|wp_\w+|zwp_idle_\w+|zxdg_output\w*)$')
claims = []
for f in files:
    for i in ET.parse(src / f).getroot().findall('interface'):
        name = i.get('name')
        if not mine.match(name):
            continue
        for kind in ('request', 'event'):
            for m in i.findall(kind):
                text = (m.find('description').get('summary') if m.find('description') is not None else m.get('name')) or ''
                claims.append((f'{name}.{kind}.{m.get("name")}', name, text))
        for e in i.findall('enum'):
            for v in e.findall('entry'):
                if name == 'wl_shm' and e.get('name') == 'format' and v.get('name') not in ('argb8888', 'xrgb8888', 'abgr8888', 'xbgr8888', 'rgb565'):
                    continue
                claims.append((f'{name}.enum.{e.get("name")}.{v.get("name")}', name, v.get('summary') or v.get('name')))
for t in range(8):
    claims.append((f'render.transform.{t}', 'renderer', f'buffer transform {t} drawn and damaged as Weston draws it'))
for s in ('1', '1.25', '1.5', '2', '3'):
    claims.append((f'render.scale.{s}', 'renderer', f'device scale {s}'))

said = {}
for f in sys.argv[2:]:
    for line in open(f, errors='replace'):
        m = re.match(r'(not ok|ok) (\S+)\s*(.*)', line.strip())
        if m:
            said[m[2]] = ('FAIL' if m[1] == 'not ok' else 'PASS', m[3][:80], pathlib.Path(f).parent.name)
# results.tsv: claim id (a regular expression), state, probe, evidence, where.
seen = here / 'results.tsv'
table = [l.rstrip('\n').split('\t') for l in open(seen) if l.strip() and not l.startswith('#')] if seen.exists() else []

out = []
for cid, part, text in claims:
    iface, kind, rest = (cid.split('.', 2) + ['', ''])[:3]
    row = None
    for pattern, state, probe, evidence, where in table:
        if re.fullmatch(pattern, cid):
            row = (probe, state, evidence, where)
            break
    if row is None:
        hits = [v for k, v in said.items() if k == cid or k.startswith(cid + '.') or (k.startswith(iface + '.') and rest and rest in k.split('.'))]
        if hits:
            bad = [v for v in hits if v[0] == 'FAIL']
            state, evidence, _ = (bad or hits)[0]
            row = (f'{len(hits)} checks', state, evidence, 'Orivon')
        else:
            row = ('-', 'NOTRUN', '', '-')
    out.append('\t'.join((cid, part, text.replace('\t', ' '), *row)))
open(sys.argv[1], 'w').write('\n'.join(out) + '\n')
states = [r.split('\t')[4] for r in out]
print(len(out), {s: states.count(s) for s in sorted(set(states))})
