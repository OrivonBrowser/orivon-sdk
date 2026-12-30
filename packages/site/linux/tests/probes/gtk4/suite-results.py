#!/usr/bin/env python3
"""suite-results.py <native gtk build> <suite> <suites dir> [--claims]: each test of the suite in the tab beside the same
test on Linux (meson's testlog.json), by TAP line. Prints what differs; --claims prints rows for claims.tsv."""
import json, os, re, sys

native, suite, work = sys.argv[1:4]
claims = '--claims' in sys.argv


def tap(text):
    got = {}
    text = re.sub(r'(?<= )/\S*?(?:testsuite|/ts)/', 'testsuite/', text)
    for m in re.finditer(r'^(not ok|ok) \d+ (\S+)(.*)$', text, re.M):
        got[m[2]] = 'skip' if '# SKIP' in m[3] else 'todo' if '# TODO' in m[3] else m[1]
    return got


linux = {}
for line in open(os.path.join(native, 'meson-logs/testlog.json')):
    t = json.loads(line)
    name = t['name'].split(' / ', 1)[1]
    kind = t['name'].split(' / ')[0]
    if re.match(r'gtk:(gdk|gtk|gsk|css)\b', kind):
        linux[(kind.split(':')[1].split('+')[0], name)] = (t['result'], tap(t.get('stdout', '')))

for case in json.load(open(f'{work}/{suite}/cases.json')):
    at = f'{work}/{suite}/out/{case}'
    if not os.path.exists(at + '/result.json'):
        if not claims:
            print(f'{case}: not run')
        continue
    result, out = json.load(open(at + '/result.json')), open(at + '/output.txt', errors='replace').read()
    name = case.replace('_', '/', 1) if suite == 'css' and '_' in case else case
    want = linux.get((suite, name)) or linux.get((suite, name.split('/')[0]))
    if name == 'parser':
        each = [v for (s, n), v in linux.items() if s == suite and n.startswith('parser ')]
        want = ('OK' if all(v[0] == 'OK' for v in each) else 'FAIL', {k: x for v in each for k, x in v[1].items()})
    tab, exit_ = tap(out), (result.get('exit') or {})
    code = exit_.get('code') if exit_.get('signal') is None else 'signal ' + str(exit_.get('signal'))
    wanted = want[1] if want else {}
    ours = [k for k in tab if tab[k] == 'not ok' and wanted.get(k) != 'not ok']
    lost = [k for k in wanted if k not in tab]
    good = sum(1 for v in tab.values() if v == 'ok')
    lgood = sum(1 for v in wanted.values() if v == 'ok')
    bad = bool(ours or lost or want is None or (code != 0 and want[0] == 'OK'))
    seen = f'tab {good} ok of {len(tab)}, Linux {lgood} ok of {len(wanted)}, exit {code}' + (f'; not ok here only: {" ".join(ours[:6])}' if ours else '') + (f'; never reached {len(lost)}: {" ".join(lost[:3])}' if lost else '') + ('' if want else '; no Linux result')
    if claims:
        print('\t'.join([f'test:{suite}/{case}', f'testsuite/{suite}', 'every subtest ends as on Linux', f'build-suites.py {suite}', 'FAIL' if bad else 'PASS', seen, 'Orivon']))
    elif bad:
        print(f'{case}: {seen}')
