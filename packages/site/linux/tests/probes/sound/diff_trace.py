# diff_trace.py <linux output> <tab output>: the lines of a trace that differ, and "ok <function>" for a function whose every
# line is the same on both.
import sys, collections
def read(path):
    out = collections.defaultdict(list)
    for line in open(path, errors='replace'):
        if line.startswith('k '):
            head, _, val = line[2:].rstrip('\n').partition(' = ')
            out[head].append(val.replace('Input/output error', 'I/O error'))
    return out
a, b = read(sys.argv[1]), read(sys.argv[2])
bad = set()
for key in list(a) + [k for k in b if k not in a]:
    if a.get(key) != b.get(key):
        bad.add(key.split()[0])
        x, y = a.get(key, []), b.get(key, [])
        same = [(i, j) for i, j in zip(x, y) if i != j]
        print(f'diff {key} | linux {same[0][0] if same else x[len(y):][:1] or "-"} | tab {same[0][1] if same else y[len(x):][:1] or "-"}')
for fn in sorted({k.split()[0] for k in a}):
    print(('not ok ' if fn in bad else 'ok ') + fn)
