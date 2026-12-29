#!/usr/bin/env python3
"""suite-css-run.py <out> [names]: the tests of suite-css.sh in the tab. Env: PROGRAM (suites.wasm), FILES (a folder with
tests/{gdk,css,a11y,reftests} copied from GTK's testsuite). Prints: test, ok, not ok, exit, first failures."""
import json, os, re, subprocess, sys
out, *names = sys.argv[1:]
env = os.environ
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.abspath(out)
os.makedirs(out, exist_ok=True)
top = '/orivon/app/tests'
where = {'css-api': 'css', 'css-parser': 'css/parser', 'css-nodes': 'css/nodes', 'css-style': 'css/style', 'a11y': 'a11y', 'reftest': 'reftests'}
names = names or 'cairo display encoding keysyms rectangle rgba seat visual css-api css-parser css-nodes css-style a11y reftest'.split()
many = []
for n in names:
    d = '%s/%s' % (top, where.get(n, 'gdk'))
    many.append({'name': n, 'program': env['PROGRAM'], 'files': env['FILES'], 'args': [n, '--tap', '-k'],
                 'env': {'G_TEST_SRCDIR': d, 'G_TEST_BUILDDIR': '/tmp', 'GSETTINGS_BACKEND': 'memory', 'GTK_CSD': '1', 'G_ENABLE_DIAGNOSTIC': '0'},
                 'steps': [{'type': 'ended', 'limit': 600000}], 'timeout': 620, 'out': os.path.join(out, n)})
json.dump(many, open(out + '/many.json', 'w'))
subprocess.run(['bash', here + '/../run-one.sh'] + ['--many', out + '/many.json'], env=dict(env, OTIME=str(len(many) * 200 + 600)))
for n in names:
    try:
        text = open(os.path.join(out, n, 'output.txt')).read()
        res = json.load(open(os.path.join(out, n, 'result.json')))
    except OSError:
        print(n, 'no output', sep='\t')
        continue
    bad = re.findall(r'^not ok .*', text, re.M)
    print(n, len(re.findall(r'^ok ', text, re.M)), len(bad), 'exit=%s %s' % (res.get('exit'), res.get('error') or ''), ' | '.join(bad[:4]), sep='\t')
