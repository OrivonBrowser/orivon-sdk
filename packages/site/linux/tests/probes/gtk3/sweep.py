#!/usr/bin/env python3
"""sweep.py <out> <list.json>: every run of the list in Orivon (one browser) and on Linux, and a picture of each pair.
list.json: [{"name": "builder", "args": ["--run=builder"], "steps": [...]}]. Env: WASM, NATIVE (the two programs),
FILES, SIZE, SIDE=orivon|linux|both, BATCH (runs in one browser, 12)."""
import json, os, subprocess, sys

out, listing = sys.argv[1:]
here = os.path.dirname(os.path.abspath(__file__))
env = os.environ
size = env.get('SIZE', '800x600')
runs = json.load(open(listing))
os.makedirs(out, exist_ok=True)
side = env.get('SIDE', 'both')
if side in ('both', 'linux'):
    for r in runs:
        d = os.path.join(out, 'linux', r['name'])
        os.makedirs(d, exist_ok=True)
        json.dump(r['steps'], open(d + '/steps.json', 'w'))
        subprocess.run(['timeout', '-k', '5', '90', 'python3', here + '/judge.py', d, d + '/steps.json', env['NATIVE']] + r['args'], env=dict(env, SIZE=size))
if side in ('both', 'orivon'):
    listing = os.path.abspath(out + '/list.json')
    json.dump(runs, open(listing, 'w'))
    subprocess.run(env.get('NODE', 'node').split() + [here + '/sites.mjs', env['WASM'], env['FILES'], listing, os.path.abspath(out)], env=dict(env, SIZE=size), check=True)
    many = json.load(open(out + '/many.json'))
    n = int(env.get('BATCH', '12'))
    for i in range(0, len(many), n):
        path = os.path.abspath(out + '/batch.json')
        json.dump(many[i:i + n], open(path, 'w'))
        subprocess.run(['bash', here + '/../run-one.sh'] + ['--many', path], env=dict(env, OTIME=str(len(many[i:i + n]) * 60)))
for r in runs:
    for s in r['steps']:
        if s['type'] != 'shot':
            continue
        a, b = os.path.join(out, 'linux', r['name'], s['name'] + '.png'), os.path.join(out, 'orivon', r['name'], s['name'] + '.png')
        have = [p if os.path.exists(p) else 'xc:red' for p in (a, b)]
        os.makedirs(out + '/pairs', exist_ok=True)
        subprocess.run(['montage', '-label', '%s %s: linux | orivon' % (r['name'], s['name']), have[0], '-label', '', have[1], '-tile', '2x1', '-geometry', size + '+6+2', '%s/pairs/%s-%s.png' % (out, r['name'], s['name'])])
