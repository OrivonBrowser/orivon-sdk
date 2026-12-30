#!/usr/bin/env python3
"""positioner-check.py <output.txt> [big|offset]: the rectangles positioner.c was told, against xdg-shell's own text worked out here."""
import sys
SETS = [0, 1, 2, 4, 8, 16, 32, 5, 10, 17, 34, 63]
LO = {3: -1, 5: -1, 6: -1, 4: 1, 7: 1, 8: 1}   # left, right per anchor or gravity value
VT = {1: -1, 5: -1, 7: -1, 2: 1, 6: 1, 8: 1}   # top, bottom

def place(at_rect, rect_len, anchor, gravity, offset, size):
    edge = at_rect + (0 if anchor < 0 else rect_len if anchor > 0 else rect_len // 2)
    return edge + offset + (-size if gravity < 0 else 0 if gravity > 0 else -(size // 2))

def solve(at_rect, rect_len, anchor, gravity, offset, size, span, slide, flip, resize):
    at = place(at_rect, rect_len, anchor, gravity, offset, size)
    fits = lambda p: p >= 0 and p + size <= span
    if fits(at):
        return at, size
    if flip:  # "calculated given the original anchor rectangle and offset", kept only if it is not constrained
        other = place(at_rect, rect_len, -anchor, -gravity, offset, size)
        if fits(other):
            return other, size
    if slide:
        low = lambda p: p < 0
        high = lambda p: p + size > span
        if gravity == 0:  # no direction to slide towards: as near as fits, from the start of the output
            at = 0 if size > span else max(0, min(at, span - size))
        else:
            opposite, towards = (low, high) if gravity > 0 else (high, low)
            while opposite(at) and not towards(at + gravity):  # as far as the edge, not past it
                at += gravity
            while towards(at) and not opposite(at - gravity):
                at -= gravity
    if resize and not fits(at):
        end = min(span, at + size)
        at = max(0, at)
        size = max(1, end - at)
    return at, size

def main():
    lines = open(sys.argv[1]).read().split('\n')
    kind = sys.argv[2] if len(sys.argv) > 2 else 'plain'
    head = next(l for l in lines if l.startswith('parent '))
    W, H = map(int, head.split()[1].split('x'))
    ox, oy = (-37, 29) if kind == 'offset' else (0, 0)
    pw, ph = (W + 100, H + 60) if kind == 'big' else (101, 81)
    wrong, seen, first = {}, 0, {}
    for line in lines:
        f = line.split()
        if not f or f[0][0] != 'p' or not f[0][1:].isdigit():
            continue
        p, a, g = int(f[0][1:]), int(f[1][1:]), int(f[2][1:])
        ax = [3, W // 2 - 10, W - 23][p % 3]
        ay = [3, H // 2 - 5, H - 13][p // 3]
        for s, got in zip(SETS, f[3:]):
            x, w = solve(ax, 20, LO.get(a, 0), LO.get(g, 0), ox, pw, W, s & 1, s & 4, s & 16)
            y, h = solve(ay, 10, VT.get(a, 0), VT.get(g, 0), oy, ph, H, s & 2, s & 8, s & 32)
            seen += 1
            want = f'{x},{y},{w},{h}'
            if want != got:
                wrong[s] = wrong.get(s, 0) + 1
                first.setdefault(s, f'place {p} anchor {a} gravity {g}: wanted {want}, told {got}')
    for s in SETS:
        print(f"{'not ok' if s in wrong else 'ok'} positioner-{kind}-adjust-{s} {wrong.get(s, 0)} wrong; {first.get(s, '')}")
    print(f'# {seen} rectangles judged, {sum(wrong.values())} wrong')
    return 1 if wrong or not seen else 0

sys.exit(main())
