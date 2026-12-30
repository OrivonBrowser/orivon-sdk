#!/usr/bin/env python3
# shaders.py <out>: the SPIR-V formats.c uses, in <out>/shaders.h (glslangValidator).
import os, subprocess, sys, tempfile
out = sys.argv[1]
T = {'f': ('', 'vec4'), 'u': ('u', 'uvec4'), 'i': ('i', 'ivec4')}
STORE = {'R8G8B8A8_UNORM': ('rgba8', 'f'), 'R8G8B8A8_SNORM': ('rgba8_snorm', 'f'), 'R8G8B8A8_UINT': ('rgba8ui', 'u'), 'R8G8B8A8_SINT': ('rgba8i', 'i'),
  'R16G16B16A16_UINT': ('rgba16ui', 'u'), 'R16G16B16A16_SINT': ('rgba16i', 'i'), 'R16G16B16A16_SFLOAT': ('rgba16f', 'f'),
  'R32_UINT': ('r32ui', 'u'), 'R32_SINT': ('r32i', 'i'), 'R32_SFLOAT': ('r32f', 'f'), 'R32G32_UINT': ('rg32ui', 'u'), 'R32G32_SINT': ('rg32i', 'i'),
  'R32G32_SFLOAT': ('rg32f', 'f'), 'R32G32B32A32_UINT': ('rgba32ui', 'u'), 'R32G32B32A32_SINT': ('rgba32i', 'i'), 'R32G32B32A32_SFLOAT': ('rgba32f', 'f')}
S = {}
head = '#version 450\n'
for k, (p, v) in T.items():
    S['sample_%s' % k] = ('comp', head + 'layout(local_size_x=1) in; layout(set=0,binding=0) uniform %ssampler2D t; layout(std430,set=0,binding=1) buffer B { vec4 o[]; };\nvoid main() { for (int i = 0; i < 8; i++) o[i] = vec4(texelFetch(t, ivec2(i, i / 3), 0)); }' % p)
    S['texels_%s' % k] = ('comp', head + 'layout(local_size_x=1) in; layout(set=0,binding=0) uniform %ssamplerBuffer t; layout(std430,set=0,binding=1) buffer B { vec4 o[]; };\nvoid main() { for (int i = 0; i < 8; i++) o[i] = vec4(texelFetch(t, i)); }' % p)
    S['color_%s' % k] = ('frag', head + 'layout(push_constant) uniform P { vec4 c; }; layout(location=0) out %s o;\nvoid main() { o = %s(c); }' % (v, v))
    flat = '' if k == 'f' else 'flat '
    S['attr_%s' % k] = ('vert', head + 'layout(location=0) in %s a; layout(location=0) %sout %s v;\nvoid main() { v = a; gl_Position = vec4(vec2((gl_VertexIndex << 1) & 2, gl_VertexIndex & 2) * 2.0 - 1.0, 0.0, 1.0); }' % (v, flat, v))
    S['pass_%s' % k] = ('frag', head + 'layout(location=0) %sin %s v; layout(location=0) out %s o;\nvoid main() { o = v; }' % (flat, v, v))
S['filter'] = ('comp', head + 'layout(local_size_x=1) in; layout(set=0,binding=0) uniform sampler2D t; layout(std430,set=0,binding=1) buffer B { vec4 o[]; };\nvoid main() { vec2 s = vec2(textureSize(t, 0)); for (int i = 0; i < 8; i++) o[i] = textureLod(t, vec2(float(i) + 1.0, 1.0) / s, 0.0); }')
S['tri'] = ('vert', head + 'void main() { gl_Position = vec4(vec2((gl_VertexIndex << 1) & 2, gl_VertexIndex & 2) * 2.0 - 1.0, 0.0, 1.0); }')
for name, (q, k) in STORE.items():
    p, v = T[k]
    value = 'vec4(float(i) / 8.0, float(i) / 16.0, 0.5, 1)' if k == 'f' else '%s(i + 1, i + 2, 1, 1)' % v
    S['store_' + name] = ('comp', head + 'layout(local_size_x=1) in; layout(%s,set=0,binding=0) writeonly uniform %simage2D t; layout(std430,set=0,binding=1) buffer B { vec4 o[]; };\nvoid main() { for (int i = 0; i < 8; i++) imageStore(t, ivec2(i, 0), %s); o[0] = vec4(1); }' % (q, p, value))
    S['load_' + name] = ('comp', head + 'layout(local_size_x=1) in; layout(%s,set=0,binding=0) readonly uniform %simage2D t; layout(std430,set=0,binding=1) buffer B { vec4 o[]; };\nvoid main() { for (int i = 0; i < 8; i++) o[i] = vec4(imageLoad(t, ivec2(i, 0))); }' % (q, p))
with tempfile.TemporaryDirectory() as d, open(os.path.join(out, 'shaders.h'), 'w') as h:
    for name, (stage, src) in S.items():
        f = os.path.join(d, name + '.' + stage)
        open(f, 'w').write(src)
        r = subprocess.run(['glslangValidator', '-V', '--vn', 'spv_' + name, '-o', f + '.h', f], capture_output=True, text=True)
        if r.returncode: sys.exit(name + ': ' + r.stdout + src)
        h.write(open(f + '.h').read().replace('#pragma once', '').replace('const uint32_t', 'static const uint32_t'))
    h.write('static const struct { const char *name; VkFormat format; char kind; const uint32_t *code; size_t size; const uint32_t *load; size_t lsize; } stores[] = {\n')
    for name, (q, k) in STORE.items():
        h.write("  { \"%s\", VK_FORMAT_%s, '%s', spv_store_%s, sizeof spv_store_%s, spv_load_%s, sizeof spv_load_%s },\n" % (name, name, k, name, name, name, name))
    h.write('};\n')
