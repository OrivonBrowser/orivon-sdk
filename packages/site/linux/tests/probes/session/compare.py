#!/usr/bin/env python3
# compare.py <introspect.txt> <folder of org.freedesktop.portal.*.xml>: every method, signal and property of each portal
# the bus serves, held against the published interface. One line a member.
import re, sys, glob, xml.etree.ElementTree as ET
ours = {}
for doc in re.findall(r'<node>.*?</node>\n', open(sys.argv[1]).read(), re.S):
    for i in ET.fromstring(doc).findall('interface'):
        ours[i.get('name')] = i
def sig(member, way):
    return ''.join(a.get('type') for a in member.findall('arg') if member.tag == 'signal' or a.get('direction', 'in') == way)
for f in sorted(glob.glob(sys.argv[2] + '/org.freedesktop.portal.*.xml')):
    for spec in ET.parse(f).getroot().findall('interface'):
        name = spec.get('name')
        if name not in ours or name.endswith('.Request'):
            if name not in ours: print('absent', name)
            continue
        for m in spec:
            if m.tag not in ('method', 'signal', 'property'): continue
            mine = [x for x in ours[name] if x.tag == m.tag and x.get('name') == m.get('name')]
            id = '%s.%s' % (name.split('.')[-1], m.get('name'))
            if not mine: print('not ok', id, 'missing')
            elif m.tag == 'property': print('ok' if mine[0].get('type') == m.get('type') else 'not ok', id)
            else:
                a, b = (sig(m, 'in'), sig(m, 'out')), (sig(mine[0], 'in'), sig(mine[0], 'out'))
                print('ok' if a == b else 'not ok', id, '' if a == b else '%s against %s' % (b, a))
