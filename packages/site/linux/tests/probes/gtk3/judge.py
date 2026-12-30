#!/usr/bin/env python3
"""judge.py <out folder> <steps.json> <program> [args]: the same steps as the tab's, on Linux: Weston (kiosk shell, pixman)
inside an Xvfb of its own, input by xdotool, pictures by ImageMagick. Env: SIZE=800x600, FILES=<folder> (its share/ is
XDG_DATA_DIRS). Steps: sleep, shot, click, move, down, up, wheel, key, type. Prints what the program said to output.txt."""
import json, os, subprocess, sys, tempfile, time

out, steps, *cmd = sys.argv[1:]
w, h = os.environ.get('SIZE', '800x600').split('x')
files = os.environ.get('FILES', '')
os.makedirs(out, exist_ok=True)
run = tempfile.mkdtemp(prefix='judge-')
os.chmod(run, 0o700)
open(run + '/weston.ini', 'w').write('[shell]\npanel-position=none\nlocking=false\nbackground-color=0xff808080\nanimation=none\nstartup-animation=none\n')
r, wfd = os.pipe()
x = subprocess.Popen(['Xvfb', '-displayfd', str(wfd), '-screen', '0', '%sx%sx24' % (w, h), '-nolisten', 'tcp'], pass_fds=[wfd], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
os.close(wfd)
display = ':' + os.read(r, 16).decode().strip()
env = dict(os.environ, XDG_RUNTIME_DIR=run, DISPLAY=display)
weston = subprocess.Popen(['weston', '--backend=x11', '--renderer=pixman', '--config=' + run + '/weston.ini', '--width=' + w, '--height=' + h, '--socket=judge', '--idle-time=0'], env=env, stdout=open(run + '/weston.log', 'w'), stderr=subprocess.STDOUT)
for _ in range(200):
    if os.path.exists(run + '/judge'):
        break
    time.sleep(0.05)
client_env = {'PATH': env['PATH'], 'HOME': run, 'LANG': 'C.UTF-8', 'XDG_RUNTIME_DIR': run, 'WAYLAND_DISPLAY': 'judge', 'GDK_BACKEND': 'wayland',
              'GSETTINGS_BACKEND': 'memory', 'NO_AT_BRIDGE': '1'}
if files:
    client_env['GSETTINGS_SCHEMA_DIR'] = files + '/share/glib-2.0/schemas'
for pair in os.environ.get('CLIENT_ENV', '').split():
    k, v = pair.split('=', 1)
    client_env[k] = v
time.sleep(0.5)
cmd[0] = os.path.abspath(cmd[0])
client = subprocess.Popen(cmd, env=client_env, stdout=open(out + '/output.txt', 'w'), stderr=subprocess.STDOUT, cwd=run)

def xdo(*a):
    subprocess.run(['xdotool'] + [str(v) for v in a], env=env, check=False)

NAMES = {'Control': 'ctrl', 'Shift': 'shift', 'Alt': 'alt', 'Enter': 'Return', 'Escape': 'Escape', 'ArrowDown': 'Down', 'ArrowUp': 'Up',
         'ArrowLeft': 'Left', 'ArrowRight': 'Right', 'Backspace': 'BackSpace', ' ': 'space', 'PageDown': 'Next', 'PageUp': 'Prior'}
for s in json.load(open(steps)):
    t = s['type']
    if t == 'sleep':
        time.sleep(s['ms'] / 1000)
    elif t == 'shot':
        subprocess.run(['import', '-window', 'root', '%s/%s.png' % (out, s['name'])], env=env)
    elif t in ('click', 'move'):
        xdo('mousemove', s['x'], s['y'])
        if t == 'click':
            time.sleep(0.05)
            xdo('click', s.get('button', 1))
    elif t == 'down':
        xdo('mousedown', s.get('button', 1))
    elif t == 'up':
        xdo('mouseup', s.get('button', 1))
    elif t == 'wheel':
        xdo('mousemove', s['x'], s['y'])
        xdo('click', '--repeat', abs(s['dy']), 5 if s['dy'] > 0 else 4)
    elif t == 'key':
        xdo('key', '+'.join(NAMES.get(k, k) for k in s['key'].split('+')))
    elif t == 'type':
        xdo('type', '--delay', '30', s['text'])
    else:
        print('judge: step left out:', t)
    time.sleep(0.15)
alive = client.poll() is None
open(out + '/exit.txt', 'w').write('running' if alive else str(client.returncode))
client.kill()
weston.kill()
x.kill()
