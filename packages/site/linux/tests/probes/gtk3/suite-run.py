#!/usr/bin/env python3
"""suite-run.py <out> [names]: the programs of suite.sh in the tab, one browser a batch. Env: PROGRAMS (their folder),
FILES (a folder with share/ and tests/, GTK's testsuite/gtk). Writes <out>/results.tsv: test, ok, not ok, how it ended."""
import json, os, re, subprocess, sys
out, *names = sys.argv[1:]
env = os.environ
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.abspath(out)
os.makedirs(out, exist_ok=True)
progs = env['PROGRAMS']
names = names or sorted(n[:-5] for n in os.listdir(progs) if n.endswith('.wasm'))
tests = '/orivon/app/tests'
for i in range(0, len(names), 10):
    many = [{'name': n, 'program': os.path.join(progs, n + '.wasm'), 'files': env['FILES'], 'args': ['--tap', '-k'],
             'env': {'G_TEST_SRCDIR': tests, 'G_TEST_BUILDDIR': tests, 'GSETTINGS_BACKEND': 'memory', 'GTK_CSD': '1', 'G_ENABLE_DIAGNOSTIC': '0'},
             'steps': [{'type': 'ended', 'limit': 100000}], 'timeout': 150, 'out': os.path.join(out, n)} for n in names[i:i + 10]]
    path = out + '/many.json'
    json.dump(many, open(path, 'w'))
    subprocess.run(['bash', here + '/../run-one.sh'] + ['--many', path], env=dict(env, OTIME=str(len(many) * 160)))
    with open(out + '/results.tsv', 'a') as r:
        for n in names[i:i + 10]:
            try:
                text = open(os.path.join(out, n, 'output.txt')).read()
                res = json.load(open(os.path.join(out, n, 'result.json')))
            except OSError:
                r.write('%s\t0\t0\tno output\n' % n)
                continue
            ok = len(re.findall(r'^ok ', text, re.M))
            bad = re.findall(r'^not ok .*', text, re.M)
            r.write('%s\t%d\t%d\texit=%s %s %s\n' % (n, ok, len(bad), res.get('exit'), res.get('error') or '', ' | '.join(bad[:3])))
