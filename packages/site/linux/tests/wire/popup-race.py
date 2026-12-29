#!/usr/bin/env python3
"""A program that closes a popup while input is on its way to it: `popup-race.py <mode>`. A press on the window opens a
popup with a grab at 100,100. In mode `close` a key makes the program busy for 80 ms and then close it; in mode `slow`
a press asks for the popup and maps it only 300 ms later. It prints what it was sent: `drop` marks an event for a
surface it had already destroyed, which a program throws away."""
import os, socket, struct, sys, time, array, select

mode = sys.argv[1]
sock = socket.socket(socket.AF_UNIX)
path = os.environ['WAYLAND_DISPLAY']
sock.connect(path if path.startswith('/') else os.path.join(os.environ['XDG_RUNTIME_DIR'], path))
last = [1]
globals_, gone, kinds, state = {}, set(), {}, {}
start = time.monotonic()

def say(*words):
    print(int((time.monotonic() - start) * 1000), *words, flush=True)

def new(kind):
    last[0] += 1
    kinds[last[0]] = kind
    return last[0]

def string(s):
    b = s.encode() + b'\0'
    return struct.pack('<I', len(b)) + b + b'\0' * (-len(b) % 4)

def send(obj, op, payload=b'', fds=()):
    msg = struct.pack('<II', obj, (8 + len(payload)) << 16 | op) + payload
    sock.sendmsg([msg], [(socket.SOL_SOCKET, socket.SCM_RIGHTS, array.array('i', fds))] if fds else [])

def u(*v):
    return struct.pack('<%di' % len(v), *v)

registry = new('registry'); send(1, 1, u(registry))
done = new('callback'); send(1, 0, u(done))

def surface_with(width, height):
    pool = new('pool'); fd = os.memfd_create('p'); os.ftruncate(fd, width * height * 4)
    send(globals_['wl_shm'], 0, u(pool, width * height * 4), [fd]); os.close(fd)
    buffer = new('buffer'); send(pool, 0, u(buffer, 0, width, height, width * 4, 1))
    return buffer

def surface():
    s = new('surface'); send(globals_['wl_compositor'], 0, u(s))
    x = new('xdg'); send(globals_['xdg_wm_base'], 2, u(x, s))
    return s, x

def open_popup(serial):
    positioner = new('positioner'); send(globals_['xdg_wm_base'], 1, u(positioner))
    send(positioner, 1, u(200, 150)); send(positioner, 2, u(100, 100, 1, 1)); send(positioner, 3, u(5)); send(positioner, 4, u(8))
    s, x = surface()
    popup = new('popup'); send(x, 2, u(popup, state['xdg'], positioner))
    send(popup, 1, u(globals_['wl_seat'], serial))
    send(s, 6)
    state['popup'] = (s, x, popup)

def map_popup(x, serial):
    s = state['popup'][0]
    send(x, 4, u(serial)); send(s, 1, u(surface_with(200, 150), 0, 0)); send(s, 6)
    say('popup mapped')

def close_popup():
    s, x, popup = state.pop('popup')
    send(popup, 0); send(x, 0); send(s, 0)
    gone.add(s)
    say('popup closed')

def name(obj):
    if obj == state.get('surface'):
        return 'window'
    if 'popup' in state and obj == state['popup'][0]:
        return 'popup'
    return 'gone' if obj in gone else 'other'

def bound():
    seat = globals_['wl_seat']
    pointer = new('pointer'); send(seat, 0, u(pointer))
    keyboard = new('keyboard'); send(seat, 1, u(keyboard))
    s, x = surface()
    top = new('toplevel'); send(x, 1, u(top))
    send(s, 6)
    state.update(surface=s, xdg=x, size=(1024, 640))

def event(obj, op, body):
    kind = kinds.get(obj)
    a = [struct.unpack_from('<i', body, i)[0] for i in range(0, len(body) - 3, 4)]
    if kind == 'registry' and op == 0:
        length = a[1]; iface = body[8:8 + length - 1].decode(); version = struct.unpack_from('<I', body, len(body) - 4)[0]
        if iface in ('wl_compositor', 'wl_shm', 'wl_seat', 'xdg_wm_base'):
            want = min(version, {'wl_compositor': 4, 'wl_shm': 1, 'wl_seat': 5, 'xdg_wm_base': 2}[iface])
            i = new(iface); globals_[iface] = i
            send(registry, 0, u(a[0]) + string(iface) + u(want, i))
    elif obj == done:
        bound()
    elif kind == 'xdg_wm_base' and op == 0:
        send(obj, 3, u(a[0]))
    elif kind == 'toplevel' and op == 0 and a[0] > 0:
        state['size'] = (a[0], a[1])
    elif kind == 'xdg' and op == 0:
        if obj == state['xdg']:
            send(obj, 4, u(a[0]))
            if not state.get('shown'):
                state['shown'] = True
                send(state['surface'], 1, u(surface_with(*state['size']), 0, 0))
                say('ready')
            send(state['surface'], 6)
        elif 'popup' in state and obj == state['popup'][1]:
            if mode == 'slow':
                state['later'] = (time.monotonic() + 0.3, obj, a[0])
            else:
                map_popup(obj, a[0])
    elif kind == 'popup' and op == 1:
        say('popup done')
        if 'popup' in state and obj == state['popup'][2]:
            state.pop('later', None)
            close_popup()
    elif kind == 'pointer':
        if op == 0:
            state['focus'] = a[1]; say('enter', name(a[1]))
        elif op == 1:
            say('leave', name(a[1]))
        elif op == 3:
            where = name(state.get('focus'))
            say('drop' if where == 'gone' else 'button', 'down' if a[3] else 'up', where)
            if where == 'window' and a[3] and 'popup' not in state and not state.get('opened'):
                state['opened'] = True
                state['serial'] = a[0]
                open_popup(a[0])
        elif op == 4:
            where = name(state.get('focus'))
            say('drop' if where == 'gone' else 'axis', where)
    elif kind == 'keyboard':
        if op == 1:
            state['keys'] = a[1]
        elif op == 3:
            where = name(state.get('keys'))
            say('drop' if where == 'gone' else 'key', 'down' if a[3] else 'up', where)
            if mode == 'close' and a[3] and 'popup' in state:
                time.sleep(0.08)
                close_popup()

data = b''
while time.monotonic() - start < float(os.environ.get('RACE_SECONDS', '4')):
    later = state.get('later')
    if later and time.monotonic() >= later[0]:
        state.pop('later'); map_popup(later[1], later[2])
    if not select.select([sock], [], [], 0.01)[0]:
        continue
    chunk, fds, _, _ = socket.recv_fds(sock, 65536, 8)
    for fd in fds:
        os.close(fd)
    if not chunk:
        break
    data += chunk
    while len(data) >= 8:
        obj, word = struct.unpack_from('<II', data)
        if len(data) < word >> 16:
            break
        body, data = data[8:word >> 16], data[word >> 16:]
        event(obj, word & 0xffff, body)
