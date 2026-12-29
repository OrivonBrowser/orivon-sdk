#!/usr/bin/env python3
"""list.py [wayland-protocols folder]: one line for every request, event, enum value and error of the window protocols."""
import sys, pathlib, xml.etree.ElementTree as ET
here = pathlib.Path(__file__).resolve().parent
base = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/usr/share/wayland-protocols')
files = [base / 'stable/xdg-shell/xdg-shell.xml', base / 'unstable/xdg-decoration/xdg-decoration-unstable-v1.xml',
         base / 'staging/xdg-activation/xdg-activation-v1.xml', base / 'unstable/xdg-foreign/xdg-foreign-unstable-v2.xml',
         here.parents[2] / 'protocols/kde-server-decoration.xml']
for f in files:
    for i in ET.parse(f).getroot().findall('interface'):
        n = i.get('name')
        for kind in ('request', 'event'):
            for m in i.findall(kind):
                print(f"{n}.{m.get('name')}\t{kind}\tsince {m.get('since', '1')}")
        for e in i.findall('enum'):
            word = 'error' if e.get('name') == 'error' else 'enum'
            for v in e.findall('entry'):
                print(f"{n}.{e.get('name')}.{v.get('name')}\t{word}\t{v.get('value')}")
