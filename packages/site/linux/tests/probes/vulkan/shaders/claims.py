#!/usr/bin/env python3
# claims.py <cases folder> <compare output> <claims.tsv>: the list of claims with the verdict of each.
import json, sys
folder, verdicts, out = sys.argv[1:4]
names = json.load(open(f'{folder}/names.json'))
seen = {}
for line in open(verdicts):
    w = line.split(None, 3 if line.startswith('not') else 2)
    if w[0] == 'ok': seen[w[1]] = ('PASS', '')
    else: seen[w[2]] = ('FAIL', line.split(None, 3)[3].strip() if len(line.split(None, 3)) > 3 else '')
with open(out, 'w') as f:
    f.write('id\tpart\twhat it must do\tprobe\tverdict\tevidence\twhere\n')
    for case in [l.split()[1] for l in open(f'{folder}/cases.txt')]:
        for i, what in enumerate(names.get(case) or ['draws as Linux does']):
            key = f'{case}.{i}' if names.get(case) else case
            v, e = seen.get(key, ('NOTRUN', ''))
            f.write(f'{key}\ttranslator\t{what[:120]}\trunner.c + cases.py {case}\t{v}\t{e[:100]}\tOrivon\n')
