#!/usr/bin/env python3
# sascha-table.py <$O> [--tsv]: each sample's result in the tab ($O/tab/s) beside its Linux run ($O/ref/s), one line a sample.
# ok: it went on drawing; refused: it ended with a message; silent: it ended or died with none.
import json, os, re, sys
o = sys.argv[1]
for n in sorted(os.listdir(o + '/tab/s')):
    try:
        r = json.load(open(f'{o}/tab/s/{n}/result.json'))
        out = open(f'{o}/tab/s/{n}/output.txt', errors='replace').read()
    except OSError:
        print(f'not ok sascha.{n} no result')
        continue
    said = [l.strip() for l in out.splitlines() if re.search(r'(?i)error|fatal|not supported|not support|abort|unreachable|refus|not offered|could not', l)]
    code = r['exit']['code'] if r['exit'] else None
    try:
        linux = open(f'{o}/ref/s/{n}.code').read().strip()
    except OSError:
        linux = '?'
    # A tab whose display never started draws nothing while the program goes on: not a pass.
    lost = [e for e in r['errors'] + r['console'] if 'gives the display no WebGL2' in e or 'graphics card was lost' in e]
    if lost:
        state, said = 'refused', [lost[0][:200]] + said
    elif code is None and not r['error']:
        state = 'ok'
    elif code == 0:
        state = 'ok'
    elif said:
        state = 'refused'
    else:
        state = 'silent'
    words = ' | '.join(said)[:300] or (r['error'] or '')
    print(f"{'ok' if state == 'ok' else 'not ok'} sascha.{n} {state} exit={code} linux={linux} {words}")
