#!/usr/bin/env python3
"""Runs qtdeclarative's tests beside each other: on Linux under Weston, and in a tab of Orivon.

run.py linux <build> <out> <quick> [name...]   runs the built tests (a Weston on socket wl-qq under $TMPDIR/xrt)
run.py tab <build> <out> <quick> [name...]     runs the .wasm files in Orivon, one browser for them all
run.py compare <linux out> <tab out>           one line a test: ok, or what failed in the tab and not on Linux
<quick> is qtdeclarative's tests/auto/quick.
"""
import json, os, re, shutil, subprocess, sys, time

RUN_ONE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'run-one.sh')
LIMIT = int(os.environ.get('LIMIT', '300'))


def names(build, suffix, wanted):
    found = sorted(f[4:len(f) - len(suffix)] for f in os.listdir(build)
                   if f.startswith('tst_') and f.endswith(suffix) and os.path.isfile(os.path.join(build, f))
                   and (suffix or os.access(os.path.join(build, f), os.X_OK)) and '.' not in f[4:len(f) - len(suffix)])
    return [n for n in found if not wanted or n in wanted]


def linux(build, out, quick, wanted):
    env = dict(os.environ, LANG='C.UTF-8', LIBGL_ALWAYS_SOFTWARE='1', WAYLAND_DISPLAY='wl-qq',
               XDG_RUNTIME_DIR=os.path.join(os.environ.get('TMPDIR', '/tmp'), 'xrt'), QT_QPA_PLATFORM='wayland',
               QT_WAYLAND_DISABLE_WINDOWDECORATION='1')
    for n in names(build, '', wanted):
        with open(os.path.join(out, n + '.txt'), 'wb') as log:
            code = subprocess.call(['timeout', '-k', '5', str(LIMIT), os.path.abspath(os.path.join(build, 'tst_' + n))],
                                   env=env, stdout=log, stderr=subprocess.STDOUT, cwd=build)
        print(n, code, totals(os.path.join(out, n + '.txt')), flush=True)


def tab(build, out, quick, wanted):
    runs = []
    for n in names(build, '.wasm', wanted):
        here = os.path.join(out, n)
        files = os.path.join(here, 'files')
        shutil.rmtree(here, ignore_errors=True)
        os.makedirs(files)
        data = os.path.join(quick, n, 'data')
        if os.path.isdir(data):
            shutil.copytree(data, os.path.join(files, 'data'))
        with open(os.path.join(here, 'steps.json'), 'w') as f:
            json.dump([{'type': 'expect', 'text': '* Finished testing', 'limit': LIMIT * 1000}], f)
        runs.append({'program': os.path.abspath(os.path.join(build, 'tst_' + n + '.wasm')), 'files': os.path.abspath(files),
                     'script': os.path.abspath(os.path.join(here, 'steps.json')), 'size': '800x600', 'timeout': str(LIMIT + 60), 'out': os.path.abspath(here)})
    # A browser each: one that dies, or does not start on a busy machine, takes only its own test with it.
    for run in runs:
        n = os.path.basename(run['out'])
        one = os.path.join(run['out'], 'one.json')
        with open(one, 'w') as f:
            json.dump([run], f)
        for attempt in (1, 2):
            began = time.monotonic()
            subprocess.call(['bash', RUN_ONE, '--many', one], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            env=dict(os.environ, OTIME=str(LIMIT + 90)))
            # Tried again only where it ended at once: a browser that did not start.
            if os.path.exists(os.path.join(run['out'], 'output.txt')) or time.monotonic() - began > 60:
                break
        log = os.path.join(run['out'], 'output.txt')
        if os.path.exists(log):
            shutil.copy(log, os.path.join(out, n + '.txt'))
        print(n, totals(os.path.join(out, n + '.txt')), flush=True)


def totals(path):
    if not os.path.exists(path):
        return 'no output'
    found = re.findall(r'Totals: (\d+) passed, (\d+) failed, (\d+) skipped', open(path, errors='replace').read())
    return 'passed %s failed %s skipped %s' % found[-1] if found else 'no totals'


def failed(path):
    if not os.path.exists(path):
        return set()
    return set(re.findall(r'^FAIL!\s*:\s*(\S+?\(.*?\))', open(path, errors='replace').read(), re.M))


def compare(a, b):
    for f in sorted(os.listdir(a)):
        if not f.endswith('.txt'):
            continue
        linux_log, tab_log = os.path.join(a, f), os.path.join(b, f)
        if not os.path.exists(tab_log):
            continue
        only = sorted(failed(tab_log) - failed(linux_log))
        good = not only and 'passed' in totals(tab_log)
        print('%s autotest:%s Linux %s; tab %s%s' % ('ok' if good else 'not ok', f[:-4], totals(linux_log), totals(tab_log),
                                                     ''.join('\n    ' + x for x in only)))


if __name__ == '__main__':
    what = sys.argv[1]
    if what == 'compare':
        compare(sys.argv[2], sys.argv[3])
    else:
        build, out, quick = sys.argv[2:5]
        os.makedirs(out, exist_ok=True)
        {'linux': linux, 'tab': tab}[what](build, out, quick, set(sys.argv[5:]))
