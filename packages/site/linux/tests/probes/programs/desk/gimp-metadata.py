#!/usr/bin/env python3
# gimp-metadata.py <folder with programs.json and gimp/> <out folder>: GIMP in Orivon opens each damaged picture that
# odd-metadata.py writes. One line a picture; look at the shots.
import json, os, shutil, subprocess, sys

here = os.path.dirname(os.path.abspath(__file__))
src, out = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
gimp = next(p for p in json.load(open(src + '/programs.json')) if p['name'] == 'gimp')
os.makedirs(out + '/files', exist_ok=True)
shutil.copytree(src + '/' + gimp['files'], out + '/files', dirs_exist_ok=True)
subprocess.run([sys.executable, '-I', here + '/odd-metadata.py', out + '/files'], check=True)
steps = [{'type': 'sleep', 'ms': 10000}] * 5 + [{'type': 'shot', 'name': 'open'}]
json.dump(steps, open(out + '/steps.json', 'w'))
failed = False
for name in ('badxmp.png', 'badexif.png', 'badexif.jpg', 'badicc.png'):
    run = ['bash', here + '/../../run-one.sh', src + '/' + gimp['program'], '/orivon/app/' + name, '--files', out + '/files']
    for key, value in gimp['env'].items():
        run += ['--env', key + '=' + value]
    run += ['--script', out + '/steps.json', '--size', gimp['size'], '--timeout', '400', '--out', out + '/' + name]
    done = subprocess.run(run, capture_output=True, text=True, env={**os.environ, 'OTIME': '600'})
    log = done.stdout + done.stderr
    wrong = [w for w in ('Segmentation fault', 'fatal error', 'Plug-in crashed', 'gimp-wilber-eek.png', '"exit":null,"error":"') if w in log]
    failed = failed or bool(wrong) or not os.path.exists(out + '/' + name + '/open.png')
    print('not ok' if wrong else 'ok', 'F10', name, ' '.join(wrong), flush=True)
sys.exit(1 if failed else 0)
