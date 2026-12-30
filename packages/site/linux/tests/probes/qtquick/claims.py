#!/usr/bin/env python3
# claims.py <qml folder of the set>: every type each module of the set exports, one "module<TAB>Type<TAB>how" a line, read
# from the folder's qmldir files and plugins.qmltypes, never written by hand.
import os, re, sys

root = sys.argv[1]
rows = {}
for d, _, files in os.walk(root):
    if 'qmldir' not in files:
        continue
    module = os.path.relpath(d, root).replace('/', '.')
    for line in open(os.path.join(d, 'qmldir')):
        m = re.match(r'(?:singleton\s+)?([A-Z]\w*)\s+[\d.]+\s+\S+\.(?:qml|js|mjs)', line)
        if m:
            rows[(module, m.group(1))] = 'qml'
        m = re.match(r'internal\s', line)
    for f in files:
        if not f.endswith('.qmltypes'):
            continue
        for text in open(os.path.join(d, f)).read().split('Component {')[1:]:
            exports = re.search(r'exports:\s*\[(.*?)\]', text, re.S)
            if not exports:
                continue
            creatable = 'isCreatable: false' not in text
            singleton = 'isSingleton: true' in text
            attached = 'accessSemantics: "none"' in text or 'accessSemantics: "value"' in text
            for name in re.findall(r'"([\w./]+?)/(\w+) [\d.]+"', exports.group(1)):
                mod, typ = name
                if typ[0].isupper():
                    rows[(mod.replace('/', '.'), typ)] = 'singleton' if singleton else 'value' if attached else 'object' if creatable else 'uncreatable'
for (module, typ), how in sorted(rows.items()):
    print(module, typ, how, sep='\t')
