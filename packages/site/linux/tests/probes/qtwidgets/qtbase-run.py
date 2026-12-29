#!/usr/bin/env python3
# qtbase-run.py <part> <work> <qtbase source>: runs built qtbase tests in Orivon, six to a browser; parts may run
# side by side. <work>/built.lst names what qtbase-tests.sh has built in <work>/wasm (a last line END ends the run);
# <work>/tab.txt gets "name passed failed" a test.
import json, os, pathlib, re, subprocess, sys, time
part = int(sys.argv[1]); T = pathlib.Path(sys.argv[2]).resolve(); src = pathlib.Path(sys.argv[3]).resolve()
steps = T/'steps.json'
steps.write_text(json.dumps([{"type": "expect", "text": "ended with exit code", "limit": 150000}]))
cmk = [(p.parent, p.read_text()) for p in (src/'tests/auto').rglob('CMakeLists.txt')]
claims = T/'claimed'; claims.mkdir(exist_ok=True)
while True:
    built = (T/'built.lst').read_text().split() if (T/'built.lst').exists() else []
    done = 'END' in built
    batch = []
    for t in built:
        if t == 'END' or not (T/'wasm'/f'{t}.wasm').exists() or len(batch) >= 6: continue
        try: (claims/t).touch(exist_ok=False)
        except FileExistsError: continue
        batch.append(t)
    if not batch:
        if done: break
        time.sleep(30); continue
    runs = []
    for t in batch:
        d = next((d for d, x in cmk if re.search(r'qt_internal_add_test\(%s( |$)' % t, x, re.M)), None)
        e = {"program": str(T/'wasm'/f'{t}.wasm'), "script": str(steps), "size": "800x600", "out": str(T/'tab'/t), "timeout": 150}
        if d and any(x.is_dir() or x.suffix not in ('.cpp', '.h', '.txt', '.pro') and x.name != 'BLACKLIST' for x in d.iterdir()):
            e["files"] = str(d)
        runs.append(e)
    (T/f'tlist{part}.json').write_text(json.dumps(runs))
    with open(T/f'trun{part}.log', 'a') as log:
        subprocess.run(['timeout', '1500', 'bash', str(pathlib.Path(__file__).resolve().parent.parent / 'run-one.sh'), '--many', str(T/f'tlist{part}.json')], env={**os.environ, 'OTIME': '1400'}, stdout=log, stderr=log)
    for r in runs:
        o = pathlib.Path(r['out'])
        text = (o/'output.txt').read_text(errors='replace') if (o/'output.txt').exists() else ''
        m = re.search(r'Totals: (\d+) passed, (\d+) failed', text)
        with open(T/'tab.txt', 'a') as s:
            s.write(f"{o.name} {m.group(1) + ' ' + m.group(2) if m else 'nototals'}\n")
