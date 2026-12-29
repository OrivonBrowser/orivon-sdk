#!/usr/bin/env python3
# random-steps.py <seed> [minutes] > steps.json: a recorded random session of keys, clicks, drags, wheel and resizes; the same
# seed gives the same steps. It ends with a shot, so a program that stopped answering is seen.
import json, random, sys
r = random.Random(int(sys.argv[1]))
words = ['alpha', 'beta', 'gamma', 'é€', '{}', '\n', '  ', '0123456789']
keys = ['Enter', 'Tab', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp',
        'PageDown', 'Escape', 'Control+a', 'Control+c', 'Control+v', 'Control+x', 'Control+z', 'Control+y', 'Shift+ArrowRight',
        'Shift+ArrowDown', 'Control+f', 'Control+l', 'F10', 'Alt+f', 'Alt+e', 'Alt+v', 'Control+t', 'Control+PageDown']
s = [{'type': 'sleep', 'ms': 10000}, {'type': 'sleep', 'ms': 6000}, {'type': 'resize', 'width': 800, 'height': 600}]
for i in range(440):
    k = r.random()
    if k < 0.3: s.append({'type': 'type', 'text': ' '.join(r.choice(words) for _ in range(r.randint(1, 8)))})
    elif k < 0.6: s.append({'type': 'key', 'key': r.choice(keys)})
    elif k < 0.78: s.append({'type': 'click', 'x': r.randint(0, 799), 'y': r.randint(30, 599), 'button': r.choice([1, 1, 1, 3, 2])})
    elif k < 0.84: s += [{'type': 'move', 'x': r.randint(0, 799), 'y': r.randint(0, 599)}, {'type': 'down'}, {'type': 'move', 'x': r.randint(0, 799), 'y': r.randint(0, 599)}, {'type': 'up'}]
    elif k < 0.9: s.append({'type': 'wheel', 'x': r.randint(0, 799), 'y': r.randint(0, 599), 'dy': r.choice([-1, 1])})
    elif k < 0.93: s.append({'type': 'resize', 'width': r.randint(200, 1100), 'height': r.randint(150, 800)})
    else: s.append({'type': 'sleep', 'ms': r.randint(10, 400)})
    if i % 100 == 99: s += [{'type': 'sleep', 'ms': 1500}, {'type': 'shot', 'name': f'at{i + 1}'}]
s += [{'type': 'resize', 'width': 800, 'height': 600}] + [{'type': 'key', 'key': 'Escape'}] * 4 + [{'type': 'sleep', 'ms': 3000}, {'type': 'shot', 'name': 'end'}]
if len(sys.argv) > 2:
    head, acts, tail = s[:3], s[3:-6], s[-6:]
    acts = acts[:(990 - len(head) - len(tail)) // 2]
    pause = min(10000, int(sys.argv[2]) * 60000 // len(acts))
    s = head + [x for act in acts for x in (act, {'type': 'sleep', 'ms': pause})] + tail
json.dump(s[:1000], sys.stdout)
