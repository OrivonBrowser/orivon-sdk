#!/usr/bin/env python3
"""compare.py <Linux output> <tab output> [<pictures folder>]: a line a claim, "ok <id>" or "not ok <id> <seen>".

A claim's `v` lines must be the same on both sides; where both printed a sheet of widgets, each cell must be too
(the sheet of the widget probe: five cells a row, 240 by 170, in the order of the `v` lines)."""
import base64, collections, io, pathlib, sys


def read(path):
    said, order, pictures, name, parts = collections.defaultdict(list), [], {}, None, []
    for line in pathlib.Path(path).read_text(errors="replace").splitlines():
        word, _, rest = line.partition(" ")
        if word in ("v", "not") or word == "ok":
            if word == "not":
                rest = rest.partition(" ")[2]
            claim, _, value = rest.partition(" ")
            if word == "v":
                if claim not in said:
                    order.append(claim)
                said[claim].append(value)
            elif word == "not":
                said[claim].append("FAILED " + value)
        elif word == "picture-begin":
            name, parts = rest, []
        elif word == "picture-end" and name:
            pictures[name] = base64.b64decode("".join(parts))
            name = None
        elif word == "P" and name:
            parts.append(rest.strip())
    return said, order, pictures


linux, lorder, lpics = read(sys.argv[1])
tab, torder, tpics = read(sys.argv[2])
cells = {}
if "sheet" in lpics and "sheet" in tpics:
    from PIL import Image, ImageChops

    a, b = (Image.open(io.BytesIO(p["sheet"])).convert("RGB") for p in (lpics, tpics))
    for n, claim in enumerate(c for c in lorder if c.startswith("W.")):
        box = ((n % 5) * 240, (n // 5) * 170, (n % 5) * 240 + 240, (n // 5) * 170 + 170)
        diff = ImageChops.difference(a.crop(box), b.crop(box)).convert("L")
        wrong = sum(diff.histogram()[24:])
        cells[claim] = wrong
        if len(sys.argv) > 3 and wrong:
            pair = Image.new("RGB", (490, 170), "black")
            pair.paste(a.crop(box), (0, 0))
            pair.paste(b.crop(box), (250, 0))
            pathlib.Path(sys.argv[3]).mkdir(parents=True, exist_ok=True)
            pair.save(f"{sys.argv[3]}/{claim}.png")
for claim in lorder:
    problems = []
    if linux[claim] != tab.get(claim, []):
        problems.append(f"Linux {linux[claim]} tab {tab.get(claim)}")
    if cells.get(claim, 0) > 0:
        problems.append(f"{cells[claim]} pixels differ")
    print(f"not ok {claim} {'; '.join(problems)}" if problems else f"ok {claim}")
