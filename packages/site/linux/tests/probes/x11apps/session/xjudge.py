#!/usr/bin/env python3
"""xjudge.py <steps.json> <out> <program> [args...]: the run of tests/run/linux.mjs for an X program, under Xvfb with
xdotool: what it prints goes to <out>/output.txt, the pictures to <out>/<name>.png. SIZE is the screen (800x600)."""
import json, os, subprocess, sys, time
steps, out, argv = json.load(open(sys.argv[1])), sys.argv[2], sys.argv[3:]
os.makedirs(out, exist_ok=True)
size = os.environ.get('SIZE', '800x600')
r, w = os.pipe()
server = subprocess.Popen(['Xvfb', '-displayfd', str(w), '-screen', '0', size + 'x24', '-nolisten', 'tcp'], pass_fds=[w], stderr=subprocess.DEVNULL)
os.close(w)
env = dict(os.environ, DISPLAY=':' + os.read(r, 20).decode().strip(), LANG='C.UTF-8')
log = open(out + '/output.txt', 'w')
program = subprocess.Popen(argv, env=env, stdout=log, stderr=subprocess.STDOUT)
KEYS = {'Control': 'ctrl', 'Shift': 'shift', 'Alt': 'alt', 'Enter': 'Return', 'ArrowDown': 'Down', 'ArrowUp': 'Up', 'ArrowLeft': 'Left',
        'ArrowRight': 'Right', 'Backspace': 'BackSpace', 'PageDown': 'Next', 'PageUp': 'Prior', ' ': 'space'}
def x(*a):
    subprocess.run(['xdotool', *map(str, a)], env=env)
    time.sleep(0.05)
time.sleep(1.5)
for s in steps:
    t = s['type']
    if t == 'click': x('mousemove', s['x'], s['y']); x('click', s.get('button', 1))
    elif t == 'move': x('mousemove', s['x'], s['y'])
    elif t in ('down', 'up'): x('mouse' + t, s.get('button', 1))
    elif t == 'wheel':
        x('mousemove', s['x'], s['y'])
        for _ in range(abs(s['dy'])): x('click', 5 if s['dy'] > 0 else 4)
        for _ in range(abs(s.get('dx', 0))): x('click', 7 if s['dx'] > 0 else 6)
    elif t == 'key': x('key', '+'.join(KEYS.get(k, k) for k in s['key'].split('+')))
    elif t == 'type': x('type', '--delay', '30', s['text'])
    elif t == 'shot': subprocess.run(['import', '-window', 'root', f"{out}/{s['name']}.png"], env=env)
    elif t == 'sleep': time.sleep(s['ms'] / 1000)
    elif t == 'still': time.sleep(1)
    time.sleep(0.15)
time.sleep(0.5)
print('ended', program.poll())
program.kill(); server.kill()
