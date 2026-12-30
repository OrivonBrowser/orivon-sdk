#!/usr/bin/env python3
"""pictures.py <output of a probe> <folder>: writes the pictures a probe printed, as <folder>/<name>.png."""
import base64, pathlib, sys

name, parts, out = None, [], pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
for line in pathlib.Path(sys.argv[1]).read_text(errors="replace").splitlines():
    if line.startswith("picture-begin "):
        name, parts = line.split()[1], []
    elif line.startswith("picture-end ") and name:
        (out / f"{name}.png").write_bytes(base64.b64decode("".join(parts)))
        print(name)
        name = None
    elif name and line.startswith("P "):
        parts.append(line[2:].strip())
