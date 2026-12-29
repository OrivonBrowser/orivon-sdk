#!/usr/bin/env python3
"""suite-files-run.py <out> reftest|a11y <parts>: every .ui file of GTK's reftests or a11y dumps in the tab, in parts side
by side, each part one program run. A run that ends early (an abort) marks the file it stopped at and goes on with the
rest. Env: PROGRAM (suites.wasm), FILES (a folder with tests/<folder>). Writes <out>/results.tsv: file, result."""
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
out, test, parts = sys.argv[1], sys.argv[2], int(sys.argv[3])
env = os.environ
out = os.path.abspath(out)
os.makedirs(out, exist_ok=True)
folder = 'reftests' if test == 'reftest' else 'a11y'
src = os.path.join(env['FILES'], 'tests', folder)
files = sorted(f for f in os.listdir(src) if f.endswith('.ui') and not f.endswith('.ref.ui'))
top = '/orivon/app/tests/' + folder

def part(k):
    left, got, run = files[k::parts], {}, 0
    while left:
        d = os.path.join(out, '%s-%d-%d' % (test, k, run))
        run += 1
        many = [{'name': 'p', 'program': env['PROGRAM'], 'files': env['FILES'], 'args': [test, '--tap', '-k'] + [top + '/' + f for f in left],
                 'env': {'G_TEST_SRCDIR': top, 'G_TEST_BUILDDIR': '/tmp', 'GSETTINGS_BACKEND': 'memory', 'GTK_CSD': '1', 'G_ENABLE_DIAGNOSTIC': '0'},
                 'steps': [{'type': 'ended', 'limit': 300000}], 'timeout': 320, 'out': d}]
        os.makedirs(d, exist_ok=True)
        os.chmod(d, 0o777)
        with open(d + '.json', 'w') as f:
            json.dump(many, f)
        subprocess.run(['bash', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'run-one.sh')] + ['--many', d + '.json'], env=dict(env, OTIME='400'), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            text = open(d + '/output.txt', errors='replace').read()
        except OSError:
            text = ''
        for word, name in re.findall(r'^(ok|not ok) \d+ \S*/([^/\s]+\.ui)', text, re.M):
            got[name] = word
        rest = [f for f in left if f not in got]
        if rest:
            got[rest[0]] = 'ended' if len(rest) < len(left) or run > 1 else 'no result'
            rest = rest[1:]
        left = rest
        print(test, k, 'run', run, 'done', len(got), flush=True)
        if run > 25:
            break
    return got

os.chmod(out, 0o777)
with ThreadPoolExecutor(parts) as pool:
    results = {}
    for got in pool.map(part, range(parts)):
        results.update(got)
with open('%s/%s.tsv' % (out, test), 'w') as f:
    for name in files:
        f.write('%s\t%s\n' % (name, results.get(name, 'not run')))
print(test, sum(v == 'ok' for v in results.values()), 'ok of', len(files))
