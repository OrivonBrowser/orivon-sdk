#!/usr/bin/env python3
"""compare.py <built folder> <released folder or cache> [out.tsv]: each archive of the build beside the released one:
files gone, files new, and files whose size moved by more than a tenth and 4 KiB. A released archive in a cache is
found by the sum downloads.json names."""
import json, os, sys, tarfile

def listing(path):
    with tarfile.open(path) as tar:
        return {m.name.removeprefix('./'): (m.linkname if m.issym() else m.size) for m in tar if not m.isdir()}

built, released = sys.argv[1], sys.argv[2]
out = open(sys.argv[3], 'w') if len(sys.argv) > 3 else sys.stdout
here = os.path.dirname(os.path.abspath(__file__))
pinned = json.load(open(os.path.join(here, '../../../../downloads.json')))['files']
for name in sorted(n for n in os.listdir(built) if n.endswith('.tar.xz')):
    old = os.path.join(released, name)
    if not os.path.exists(old) and name in pinned:
        old = os.path.join(released, pinned[name]['sha256'] + '-' + name)
    if not os.path.exists(old):
        print(f'{name}\tNO-RELEASED-ARCHIVE', file=out); continue
    a, b = listing(old), listing(os.path.join(built, name))
    print(f'{name}\tSIZE\t{os.path.getsize(old)}\t{os.path.getsize(os.path.join(built, name))}\tfiles {len(a)} -> {len(b)}', file=out)
    for f in sorted(set(a) - set(b)): print(f'{name}\tGONE\t{f}', file=out)
    for f in sorted(set(b) - set(a)): print(f'{name}\tNEW\t{f}\t{b[f]}', file=out)
    for f in sorted(set(a) & set(b)):
        x, y = a[f], b[f]
        if isinstance(x, int) and isinstance(y, int) and abs(y - x) > max(4096, x // 10): print(f'{name}\tCHANGED\t{f}\t{x}\t{y}', file=out)
        elif isinstance(x, str) and x != y: print(f'{name}\tLINK\t{f}\t{x}\t{y}', file=out)
