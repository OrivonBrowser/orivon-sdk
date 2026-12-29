#!/usr/bin/env python3
"""examples-list.py <folder of .wasm> <out> <steps.json> [name...]: the list open.mjs --many takes, one tab an example."""
import json, pathlib, sys

wasm, out, steps = (pathlib.Path(p).resolve() for p in sys.argv[1:4])
names = sys.argv[4:] or sorted(p.stem for p in wasm.glob("*.wasm"))
print(json.dumps([{"program": str(wasm / f"{n}.wasm"), "script": str(steps), "size": "800x600", "out": str(out / n)} for n in names]))
