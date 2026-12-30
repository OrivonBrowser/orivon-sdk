#!/usr/bin/env python3
# compare.py <cases folder> <linux output> <tab output> [claims.tsv]: one line a check, `ok id` or
# `not ok id seen`. A case that the tab refuses or never reaches fails every check of it.
import json, re, sys

def cases(path):
    text = open(path).read()
    # The page may cut a line anywhere between two words.
    found = {}
    for part in re.split(r'(?m)^case ', text)[1:]:
        name, _, rest = part.partition(':')
        rest = rest.split('runner done')[0]
        rest = rest.split('orivon vulkan:')[0]
        found[name] = rest.split()
    return found

folder, linux, tab = sys.argv[1:4]
names = json.load(open(f'{folder}/names.json'))
order = [l.split()[1] for l in open(f'{folder}/cases.txt')]
a, b = cases(linux), cases(tab)
good = bad = 0
for name in order:
    checks = names.get(name, [])
    want, got = a.get(name, []), b.get(name)
    if not checks:  # a drawing: its words and pixels as one
        same = got == want
        print(f'ok {name}' if same else f'not ok {name} {"no output" if got is None else " ".join(got[:6]) if got[:1] == ["pipeline"] else next((f"word {i}: {x} want {y}" for i, (x, y) in enumerate(zip(got, want)) if x != y), "length")}')
        good += same; bad += not same
        continue
    for i, check in enumerate(checks):
        w = want[i] if i < len(want) else None
        g = got[i] if got is not None and i < len(got) else None
        ident = f'{name}.{i}'
        if w == g and w is not None:
            print(f'ok {ident}'); good += 1
        else:
            seen = 'no output' if got is None else 'refused' if got[:1] == ['pipeline'] else f'{g} want {w}'
            print(f'not ok {ident} {seen}: {check[:90]}'); bad += 1
    # words after the checks: atomics and pixels
    if got and want[len(checks):] != got[len(checks):] and got[:1] != ['pipeline']:
        print(f'not ok {name}.rest differs'); bad += 1
print(f'# {good} ok, {bad} not ok', file=sys.stderr)
