#!/usr/bin/env python3
"""list.py <folder with the unpacked wayland and wayland-protocols archives>: every request, event and enum value of the
input protocols, one claim a line: id, interface, what it is, since which version."""
import sys, xml.etree.ElementTree as ET

WANT = ['wl_seat', 'wl_pointer', 'wl_keyboard', 'wl_touch']
FILES = {
    'wayland-1.24.0/protocol/wayland.xml': WANT,
    'wayland-protocols-1.45/staging/cursor-shape/cursor-shape-v1.xml': None,
    'wayland-protocols-1.45/unstable/text-input/text-input-unstable-v3.xml': None,
    'wayland-protocols-1.45/unstable/pointer-constraints/pointer-constraints-unstable-v1.xml': None,
    'wayland-protocols-1.45/unstable/relative-pointer/relative-pointer-unstable-v1.xml': None,
    'wayland-protocols-1.45/unstable/pointer-gestures/pointer-gestures-unstable-v1.xml': None,
}

for path, only in FILES.items():
    for interface in ET.parse(f'{sys.argv[1]}/{path}').getroot().findall('interface'):
        name = interface.get('name')
        if only and name not in only:
            continue
        for tag in ('request', 'event'):
            for it in interface.findall(tag):
                print(f"{name}.{it.get('name')}\t{name}\t{tag} since {it.get('since', 1)}")
        for enum in interface.findall('enum'):
            for entry in enum.findall('entry'):
                print(f"{name}.{enum.get('name')}.{entry.get('name')}\t{name}\tenum value {entry.get('value')} since {entry.get('since', 1)}")
