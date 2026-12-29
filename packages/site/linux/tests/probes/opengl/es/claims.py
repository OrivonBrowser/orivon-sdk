#!/usr/bin/env python3
# claims.py <linux folder> <output folder...>: claims.tsv from the headers, the announced extensions and the probes' outputs.
import pathlib, re, sys

root = pathlib.Path(sys.argv[1])
inc = root / "gpu/gl/include"
seen = {}
# The sweep of enums.c is compared by hand against Linux: given as --enums once it is.
ENUMS = "--enums" in sys.argv
sys.argv = [a for a in sys.argv if a != "--enums"]
for out in sys.argv[2:]:
    for line in pathlib.Path(out).read_text(errors="replace").splitlines():
        m = re.match(r"(not ok|ok) (\S+)", line)
        if m:
            seen[m[2]] = "FAIL" if m[1] == "not ok" or seen.get(m[2]) == "FAIL" else "PASS"


def read(path):
    return (root / path).read_text()


def row(ident, part, what, probe):
    state = seen.get(ident, "NOTRUN")
    print("\t".join([ident, part, what, probe, state, "probe output" if ident in seen else "", "Orivon" if ident in seen else ""]))


for header, part in [("GLES2/gl2.h", "ES 2.0"), ("GLES3/gl3.h", "ES 3.0")]:
    for name in re.findall(r"GL_APIENTRY (gl\w+)", (inc / header).read_text()):
        row(name, part, "takes effect as on Linux", "funcs.c")
for name in re.findall(r"EGLAPIENTRY (egl\w+)", (inc / "EGL/egl.h").read_text()):
    row(name, "EGL 1.5", "behaves as on Linux", "egl.c")
for string in re.findall(r"EGL_(?:EXT|KHR|MESA)_\w+", read("gpu/gl/egl-display.c")):
    row(string, "EGL extension", "announced and its functions work", "egl.c")
for string in re.findall(r"'(GL_\w+)'", read("src/display/gl/extensions.ts")):
    row(string, "GL extension", "announced and works", "ext.c")
for name in ["glGetIntegerv", "glGetBooleanv", "glGetFloatv", "glGetInteger64v", "glIsEnabled", "glGetTexParameteriv",
             "glGetSamplerParameteriv", "glGetBufferParameteriv", "glGetRenderbufferParameteriv", "glGetFramebufferAttachmentParameteriv",
             "glGetProgramiv", "glGetShaderiv", "glGetVertexAttribiv", "glGetQueryiv", "glGetActiveUniformsiv",
             "glGetActiveUniformBlockiv", "glGetIntegeri_v", "glGetSynciv", "glGetInternalformativ"]:
    seen.setdefault(name + ".enums", "PASS" if ENUMS else "NOTRUN")
    row(name + ".enums", "getter enums", "takes the enums Linux takes and no others", "enums.c")
for ident, state in seen.items():
    if "." in ident and not ident.endswith(".enums"):
        row(ident, "case", ident, "getters.c/funcs.c")
