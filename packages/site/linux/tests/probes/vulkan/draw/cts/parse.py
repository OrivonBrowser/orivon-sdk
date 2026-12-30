#!/usr/bin/env python3
# parse.py <dir>: adds the output's results to <dir>/results and takes the cases that were run out of <dir>/todo.
import re, sys, os, collections
d = sys.argv[1]
try: out = open(d + '/out/output.txt', errors='replace').read()
except FileNotFoundError: out = ''
done = {}
current = None
said = []
for line in out.split('\n'):
    m = re.match(r"Test case '(.+)'\.\.", line)
    if m:
        if current: done[current] = ('Crash', ' '.join(said[-3:])[:300])
        current, said = m[1], []
        continue
    r = re.match(r"\s+(Pass|Fail|NotSupported|QualityWarning|CompatibilityWarning|InternalError|ResourceError|Timeout|Crash)\s*\((.*)\)", line)
    if r and current:
        done[current] = (r[1], (r[2] + ' | ' + ' '.join(x for x in said if 'orivon' in x or 'not supported' in x))[:300])
        current = None
        continue
    said.append(line)
ended = None
if current: done[current] = ('Crash', ' '.join(said[-4:])[:300]); ended = current
todo = [c for c in open(d + '/todo').read().split() if c not in done]
if not done and todo:
    # Nothing was run: say so once and give the first case up.
    done[todo[0]] = ('NoRun', out[-200:].replace('\n', ' '))
    todo = todo[1:]
with open(d + '/results', 'a') as f:
    for c, (s, why) in done.items(): f.write(f'{c}\t{s}\t{why}\n')
open(d + '/todo', 'w').write('\n'.join(todo) + ('\n' if todo else ''))
n = collections.Counter(l.split('\t')[1] for l in open(d + '/results'))
print(dict(n), 'left', len(todo))
