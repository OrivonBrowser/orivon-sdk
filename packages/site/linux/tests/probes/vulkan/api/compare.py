#!/usr/bin/env python3
# compare.py <linux output> <tab output>: each value formats.c read in a tab against what Linux read for the same
# format and use. A byte may differ by 1 (unorm rounding), a number by 0.01. Prints one line a format claimed.
import sys
def read(path):
    values, claims = {}, []
    for line in open(path, errors='replace'):
        p = line.split()
        if len(p) >= 3 and p[0] == 'val': values[p[1]] = p[2]
        elif len(p) == 5 and p[0] == 'claim' and p[2:] != ['0', '0', '0']: claims.append(p[1])
    return values, claims
linux, _ = read(sys.argv[1])
tab, claimed = read(sys.argv[2])
def near(name, a, b):
    x, y = bytes.fromhex(a), bytes.fromhex(b)
    if 'A2B10G10R10' in name:  # a field may differ by 1: unorm rounding
        words = lambda v: [int.from_bytes(v[i:i + 4], 'little') for i in range(0, len(v), 4)]
        return all(abs((p >> s & m) - (q >> s & m)) <= 1 for p, q in zip(words(x), words(y)) for s, m in ((0, 1023), (10, 1023), (20, 1023), (30, 3)))
    if '16' in name and 'SFLOAT' in name:  # half floats: two last places
        return all(abs(int.from_bytes(x[i:i + 2], 'little') - int.from_bytes(y[i:i + 2], 'little')) <= 2 for i in range(0, len(x), 2))
    return all(abs(p - q) <= 1 for p, q in zip(x, y))
def differs(name, a, b):
    """The first place two values differ, or None."""
    if a == b: return None
    if ',' in a:
        for i, (x, y) in enumerate(zip(a.split(','), b.split(','))):
            if not abs(float(x) - float(y)) <= max(0.01, abs(float(x)) * 1e-6): return 'number %d: tab %s Linux %s' % (i, y, x)
        return None
    if a == 'LOST' or b == 'LOST' or len(a) != len(b): return 'tab %s Linux %s' % (b[:32], a[:32])
    if near(name, a, b): return None
    i = next(i for i in range(0, len(a), 2) if a[i:i + 2] != b[i:i + 2])
    return 'from byte %d: tab %s Linux %s' % (i // 2, b[i:i + 24], a[i:i + 24])
bad = 0
for name in claimed:
    wrong = []
    for key, got in tab.items():
        if key.split('.')[0] != name: continue
        how = 'LOST' if got == 'LOST' else 'no shader' if got == 'NOSHADER' else differs(name, linux[key], got) if key in linux else None
        if how: wrong.append('%s: %s' % (key.split('.', 1)[1], how))
    print('ok format.%s' % name if not wrong else 'not ok format.%s %s' % (name, '; '.join(wrong)))
    bad += bool(wrong)
print('end %d failures' % bad)
