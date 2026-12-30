#!/usr/bin/env python3
# judge.py <linux output> <tab output>: `ok <case>` or `not ok <case> <what was seen>`, Linux's line being the expectation.
# Colour, depth and stencil bytes may differ by 3 levels; a stencil block (after " s ") by none.
import sys

def cases(path):
    found = {}
    for line in open(path, errors='replace'):
        if line.startswith('case '):
            name, _, rest = line[5:].rstrip('\n').partition(' ')
            found[name] = rest
    return found

def differ(a, b):
    ta, tb = a.split(), b.split()
    if len(ta) != len(tb):
        return f'{len(tb)} fields where Linux has {len(ta)}: {b[:60]}'
    part, exact = 'colour', False
    for x, y in zip(ta, tb):
        if x in ('z', 's') or (x.startswith('c') and len(x) == 2):
            part, exact = x, x == 's'
            continue
        if x == y:
            continue
        if len(x) != len(y) or any(c not in '0123456789abcdef' for c in x + y):
            return f'{y[:40]} where Linux says {x[:40]}'
        bad = [i for i in range(0, len(x), 2) if abs(int(x[i:i+2], 16) - int(y[i:i+2], 16)) > (0 if exact else 3)]
        if bad:
            i = bad[0]
            n = 8 if len(x) > 128 else 2
            at = i // n
            return f'{part}: {len(bad)} bytes, first at sample {at}: {y[at*n:at*n+n]} where Linux has {x[at*n:at*n+n]}'
    return None

linux, tab = cases(sys.argv[1]), cases(sys.argv[2])
for name, want in linux.items():
    if name not in tab:
        print(f'not ok {name} no line in the tab')
        continue
    why = differ(want, tab[name])
    print(f'ok {name}' if why is None else f'not ok {name} {why}')
