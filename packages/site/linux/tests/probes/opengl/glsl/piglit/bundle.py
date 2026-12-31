"""bundle.py <piglit's folder> <out>: every test of GLSL 1.10 and 1.20 of an installed Piglit (tests/, generated_tests/) in one file."""
import os, sys
root, out = sys.argv[1:3]
n = 0
with open(out, "wb") as f:
    for folder, _, names in sorted(os.walk(root)):
        if not any(part in folder for part in ("glsl-1.10", "glsl-1.20")): continue
        for name in sorted(names):
            if not name.endswith((".shader_test", ".vert", ".frag")): continue
            # Two tests ask for so many inlined calls that Mesa's llvmpipe itself ends, and the tab's graphics process with it.
            if "inline-explosion" in name: continue
            path = os.path.join(folder, name)
            f.write(b"@@@ " + os.path.relpath(path, root).replace(" ", "_").encode() + b"\n" + open(path, "rb").read().replace(b"\r\n", b"\n") + b"\n"); n += 1
print(n, "tests")
