#!/usr/bin/env python3
"""live.py <live.wasm> <out> [run]: live.c in Orivon, what changes while it runs, one "ok|not ok <claim>" line a check.
The tab is opened by ../run-one.sh. `run` picks one of: main, dark."""
import json, os, subprocess, sys

wasm, out = sys.argv[1:3]
only = sys.argv[3] if len(sys.argv) > 3 else ''
here = os.path.dirname(os.path.abspath(__file__))
orun = ['bash', here + '/../run-one.sh']


def key(k):
    return [{'type': 'key', 'key': k}, {'type': 'sleep', 'ms': 800}]


def scheme(v):
    return [{'type': 'scheme', 'value': v}, {'type': 'sleep', 'ms': 1500}]


ready = [{'type': 'expect', 'text': 'state theme', 'limit': 60000}, {'type': 'sleep', 'ms': 1500}]
RUNS = {
    'main': (ready + key('F1') + key('F2') + key('F3') + key('F3') + key('F4') + key('F4')
             + [{'type': 'paste', 'text': 'from outside'}, {'type': 'sleep', 'ms': 800}] + key('F8') + [{'type': 'copy'}]
             + [{'type': 'zoom', 'to': 'in'}, {'type': 'sleep', 'ms': 1000}, {'type': 'zoom', 'to': 'reset'}]
             + [{'type': 'resize', 'width': 600, 'height': 450}, {'type': 'sleep', 'ms': 1000}, {'type': 'resize', 'width': 800, 'height': 600}]
             + key('F6') + [{'type': 'sleep', 'ms': 1500}, {'type': 'hide'}, {'type': 'sleep', 'ms': 4000}, {'type': 'show'}] + key('F6')
             + key('F10') + key('Escape') + key('F9') + key('Escape') + key('F5') + [{'type': 'sleep', 'ms': 4000}], []),
    'dark': (ready + scheme('dark') + [{'type': 'shot', 'name': 'dark'}] + scheme('light'), []),
}


def run(name):
    steps, extra = RUNS[name]
    folder = os.path.join(out, name)
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(out, name + '.json')
    json.dump(steps, open(path, 'w'))
    subprocess.run(orun + [wasm, '--script', path, '--size', '800x600', '--out', folder] + extra, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    result = json.load(open(folder + '/result.json'))
    lines = [c.split(': ', 1)[1] if c.startswith('log: ') else c for c in map(str, result['console'])]
    return result, lines


def check(claim, good, seen):
    print('%s %s %s' % ('ok' if good else 'not ok', claim, seen))


for name in [only] if only else RUNS:
    result, lines = run(name)
    states = [dict(p.split('=', 1) for p in l.split()[1:]) for l in lines if l.startswith('state ')]

    def saw(word, value):
        return any(s.get(word) == value for s in states)

    if name == 'main':
        check('css-live', lines.count('css loaded') == 2, '%d loads' % lines.count('css loaded'))
        check('dark-prefer-switch', saw('bg', '53') and states[-1]['bg'] == '246', [s['bg'] for s in states])
        check('rtl-ui', saw('dir', '2') and states[-1]['dir'] == '1', 'direction switched and back')
        check('clipboard-from-computer', 'entry from outside' in lines, [l for l in lines if l.startswith('entry')])
        check('clipboard-to-computer', result.get('copied') == ['from the program \u00e9'], result.get('copied'))
        check('hidpi-zoom', saw('scale', '2') and states[-1]['scale'] == '1', [s['scale'] for s in states])
        check('resize', saw('size', '600x450') and states[-1]['size'] == '800x600', [s['size'] for s in states][-4:])
        frames = [int(l.split()[1]) for l in lines if l.startswith('frames ')]
        check('animations-run', max(frames, default=0) > 5, frames)
        check('animations-rest-hidden', frames.count(0) >= 2, '%d seconds with no frame' % frames.count(0))
        check('popover', 'popover shown' in lines, '')
        check('dialog', 'dialog shown' in lines, '')
        asked = [q['question'] for q in result.get('questions', [])]
        check('notifications', 'notification sent' in lines and any('notifications' in q for q in asked), 'the browser asked for notifications')
    else:
        check('dark-switch', saw('theme', 'Adwaita-dark') and saw('bg', '53') and states[-1]['bg'] == '246', [(s['theme'], s['bg']) for s in states])
