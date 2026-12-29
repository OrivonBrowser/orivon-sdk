#!/usr/bin/env python3
# hlsl.py <out folder> <dxc|slang> [split]: probe shaders in HLSL, as another compiler than glslang writes them.
# Same cases.txt and names.json as gen.py, so runner.c and compare.py serve. DXC and SLANGC name the compilers;
# DXFLAGS adds to the DXC command line (-fvk-use-dx-layout, -Od).
import json, os, subprocess, sys
out, which = sys.argv[1], sys.argv[2]
split = 'split' in sys.argv[3:]
os.makedirs(out, exist_ok=True)

HEAD = '''[[vk::binding(0, 0)]] RWStructuredBuffer<uint> in_;
[[vk::binding(1, 0)]] RWStructuredBuffer<uint> o;
#define F(x) asuint(int(round(float(x) * 1000.0)))
#define N(k) int(in_[k])
#define U(k) in_[k]
#define FN(k) float(in_[k])
#define ONE int(in_[1])
'''
CASES = {}
def case(name, checks, decl='', size='[numthreads(4, 2, 1)]', params='uint3 g : SV_DispatchThreadID'):
    CASES[name] = dict(checks=checks, decl=decl, size=size, params=params)

case('math', ['asuint(N(7) / -N(2))', 'asuint(-N(7) % N(3))', 'F(fmod(-FN(7), FN(3)))', 'F(fmod(FN(7), -FN(3)))', 'F(frac(-FN(7)/FN(4)))', 'F(rcp(FN(4)))',
  'F(saturate(FN(7)/FN(2)))', 'F(saturate(-FN(3)))', 'F(lerp(FN(2), FN(6), 0.25))', 'F(step(FN(3), FN(2)))', 'F(smoothstep(FN(1), FN(5), FN(2)))', 'F(rsqrt(FN(7)))',
  'F(sign(-FN(3)))', 'asuint(sign(-N(3)))', 'F(trunc(-FN(7)/FN(2)))', 'F(round(FN(5)/FN(2)))', 'F(atan2(FN(3), -FN(4)))', 'F(pow(FN(2), FN(5)))', 'F(log10(FN(7)))', 'F(exp2(FN(3)))',
  'asuint(abs(-N(5)))', 'asuint(min(-N(3), N(2)))', 'max(U(20), U(21))', 'asuint(clamp(N(7), -N(3), N(3)))', 'asuint(FN(7))', 'asuint(asfloat(U(20)))', 'countbits(U(20))', 'firstbithigh(U(20))', 'firstbitlow(U(20))', 'asuint(firstbithigh(-N(5)))', 'asuint(firstbithigh(0))', 'reversebits(U(20))',
  'uint(isnan(FN(0)/FN(0)))', 'uint(isinf(FN(1)/FN(0)))', 'uint(isfinite(FN(1)))', 'F(dot(float3(FN(1),FN(2),FN(3)), float3(FN(4),FN(5),FN(6))))',
  'F(cross(float3(FN(1),FN(2),FN(3)), float3(FN(4),FN(5),FN(7))).y)', 'F(length(float2(FN(3),FN(4))))', 'F(normalize(float2(FN(3),FN(4))).y)', 'F(mad(FN(2), FN(3), FN(4)))',
  'asuint(int(-FN(7)/FN(2)))', 'uint(FN(7)/FN(2))'])
case('intdot', ['asuint(mul(int2(N(2), N(3)), int2(N(4), N(5))))'])
# Slang writes this through 16-bit integers, which are refused.
case('half', ['f32tof16(FN(3)/FN(2))', 'F(f16tof32(0xc000u))'])
case('matrices', [
  ('float2x3 m = float2x3(FN(1),FN(2),FN(3),FN(4),FN(5),FN(6));', 'F(m[1][2] + 10.0*m[0][1] + 100.0*m._m10)'),
  ('float2x3 m = float2x3(FN(1),FN(2),FN(3),FN(4),FN(5),FN(6)); float3x2 t = transpose(m);', 'F(t[2][1] + 10.0*t[0][1])'),
  ('float2x3 m = float2x3(FN(1),FN(2),FN(3),FN(4),FN(5),FN(6)); float2 v = mul(m, float3(FN(1),FN(2),FN(3)));', 'F(v.x + 1000.0*v.y)'),
  ('float2x3 m = float2x3(FN(1),FN(2),FN(3),FN(4),FN(5),FN(6)); float3 v = mul(float2(FN(2),FN(3)), m);', 'F(v.x + 100.0*v.y + 10000.0*v.z)'),
  ('float3x3 m = float3x3(FN(2),FN(0),FN(1), FN(1),FN(3),FN(2), FN(1),FN(1),FN(4));', 'F(determinant(m))'),
  ('float4x4 a = float4x4(FN(1),FN(2),FN(3),FN(4), FN(5),FN(6),FN(7),FN(1), FN(2),FN(3),FN(4),FN(5), FN(6),FN(7),FN(1),FN(2)); float4x4 b = mul(a, a);', 'F(b[1][2] + b[3][0])'),
  ('float2x2 m = float2x2(FN(1),FN(2),FN(3),FN(4)); m[1] = float2(FN(5), FN(6)); m[0][1] = FN(7);', 'F(m[0].x + 10.0*m[0].y + 100.0*m[1].x + 1000.0*m[1].y)')])
case('layout', [
  'F(cb.a)', 'F(cb.b.x)', 'F(cb.b.z)', 'F(cb.c)', 'F(cb.d.x)', 'F(cb.d.y)', 'F(cb.e)', 'cb.n', 'F(cb.m[1][2])', 'F(cb.m[3][0])', 'F(cb.arr[1])', 'F(cb.arr[2])', 'F(cb.tail)'],
  decl='''struct C { float a; float3 b; float c; float2 d; float e; uint n; float4x4 m; float arr[3]; float tail; };
[[vk::binding(2, 0)]] ConstantBuffer<C> cb;
''')
case('layout_simple', ['F(u.a.x)', 'F(u.a.y)', 'F(u.f3.y)', 'F(u.f)', 'F(u.v2.y)', 'F(u.last.y)', 'F(u.m[2][1])', 'F(u.m2[1][0])', 'F(u.s[1].y)', 'F(u.s[1].x.z)'],
  decl='''struct S { float3 x; float y; };
struct U_ { float4 a; float3 f3; float f; float2 v2; float2 last; float3x3 m; float2x2 m2; S s[2]; };
[[vk::binding(2, 0)]] ConstantBuffer<U_> u;
''')
case('flow', [
  ('int s=0; [loop] for (int i=0;i<N(7)*3;i++) { if (i==3) continue; if (i==17) break; s+=i; }', 'asuint(s)'),
  ('int s=0; [unroll] for (int i=0;i<6;i++) { if (i==N(2)) continue; s = s*3+i; }', 'asuint(s)'),
  ('int s=0, i=0; do { s = s*3+i; i++; } while (i < N(5));', 'asuint(s)'),
  ('int s=0; for (int i=0;i<N(4);i++) { for (int j=0;j<N(5);j++) { if (j==i) continue; if (j==3) break; s = s*7 + i*10+j; } }', 'asuint(s)'),
  ('int s=0; [branch] switch (N(3)) { case 0: s=1; break; case 2: case 3: s=7; break; default: s=9; }', 'asuint(s)'),
  'asuint(find(N(5)))', 'asuint(find(N(1)*100))', 'asuint(nest(N(4)))',
  ('int s=0; for (int i=0;i<N(6);i++) { switch (i%3) { case 0: continue; case 1: s+=100; break; default: s+=1; } s+=10000; }', 'asuint(s)'),
  ('uint s = 0; uint i = 0; while (true) { if (++i > U(6)) break; if (i == U(2)) continue; s += i; }', 's'),
  ('int a[4] = {N(1),N(2),N(3),N(4)}; bump(a[N(2)]); bump(a[0]);', 'asuint(a[0]*1000+a[1]*100+a[2]*10+a[3])'),
  ('S s[2]; s[0].v = float3(FN(1),FN(2),FN(3)); s[0].k[0] = N(4); s[0].k[1] = N(5); s[1] = s[0]; change(s[N(1)]);', 'F(s[0].v.y + 10.0*s[1].v.y + 100.0*s[1].k[1])')],
  decl='''struct S { float3 v; int k[2]; };
void bump(inout int x) { x = x * 3 + 1; }
void change(inout S s) { s.v.y += 5.0; s.k[1] += 2; }
int find(int what) { for (int i = 0; i < 10; i++) { if (i == what) return i * 11; } return -1; }
int nest(int n) { int s = 0; for (int i = 0; i < n; i++) { for (int j = 0; j < n; j++) { if (i * j == 4) return s + 1000; s++; } } return s; }
''')
case('atomics', [
  ('uint p; InterlockedAdd(o[40], 5u, p);', 'p + o[40]*1000u'),
  ('uint p; InterlockedExchange(o[41], U(3), p);', 'o[41]*1000u + (p & 7u)'),
  ('o[42] = 9u; uint p; InterlockedCompareExchange(o[42], 9u, 4u, p);', 'p*100u + o[42]'),
  ('o[43] = 9u; InterlockedCompareStore(o[43], 8u, 4u);', 'o[43]'),
  ('o[44] = 9u; InterlockedMin(o[44], 3u); InterlockedMax(o[44], 5u); InterlockedOr(o[44], 16u); InterlockedXor(o[44], 1u); InterlockedAnd(o[44], 0xfeu);', 'o[44]'),
  ('int p; si[0] = -5; InterlockedMin(si[0], 3, p); InterlockedMax(si[0], -2, p);', 'asuint(si[0])*100u + asuint(p)'),
  ('InterlockedAdd(gs, U(1), dummy);', '1u')], decl='groupshared uint gs; static uint dummy; groupshared int si[2];\n')
case('byteaddress', [
  'raw.Load(0)', 'raw.Load(4)', 'raw.Load2(8).y', 'raw.Load3(12).z', 'raw.Load4(16).w',
  ('raw.Store(128, U(5)); raw.Store2(132, uint2(U(6), U(7)));', 'raw.Load(128)*100u + raw.Load(132)*10u + raw.Load(136)'),
  ('uint p; raw.InterlockedAdd(140, 3u, p);', 'p + raw.Load(140)'),
  ('uint n; raw.GetDimensions(n);', 'n > 0u ? 1u : 0u'),
  ('uint n, stride; in_.GetDimensions(n, stride);', 'n*10u + stride')], decl='[[vk::binding(5, 0)]] RWByteAddressBuffer raw;\n')
case('structured', [
  'asuint(int(sb[1].a.y))', 'sb[1].b', 'asuint(sb[2].c.x)', ('sb[2].a = float3(FN(1), FN(2), FN(3)); sb[2].b = U(4);', 'F(sb[2].a.z) + sb[2].b'),
  ('P p = sb[2]; sb[3] = p;', 'F(sb[3].a.y) + sb[3].b*7u')], decl='struct P { float3 a; uint b; float2 c; };\n[[vk::binding(5, 0)]] RWStructuredBuffer<P> sb;\n')
case('packed', [
  ('q[1].a = 1.5; q[1].b = float3(FN(1), FN(2), FN(3)); q[1].c = float2(FN(4), FN(5)); q[1].d = FN(6);', 'F(q[1].a) + F(q[1].b.z)*7u + F(q[1].c.y)*11u + F(q[1].d)*13u'),
  ('q[1].b.y = FN(7); q[1].c.x += 2.0;', 'F(q[1].b.y) + F(q[1].c.x)*3u'),
  ('Q v = q[1]; v.b.x += 1.0; q[2] = v;', 'F(q[2].b.x) + F(q[2].b.z)*7u + F(q[2].c.y)*11u'),
  ('float3 v = q[2].b; v += q[1].b; q[3].b = v;', 'F(q[3].b.x + q[3].b.y*10.0 + q[3].b.z*100.0)'),
  ('uint n, stride; q.GetDimensions(n, stride);', 'n*100u + stride'),
  ('C c = cb;', 'F(c.b.y) + F(c.d.x)*5u + F(c.arr[2])*9u')],
  decl='''struct Q { float a; float3 b; float2 c; float d; };
struct C { float a; float3 b; float c; float2 d; float e; uint n; float4x4 m; float arr[3]; float tail; };
[[vk::binding(5, 0)]] RWStructuredBuffer<Q> q;
[[vk::binding(2, 0)]] ConstantBuffer<C> cb;
''')
case('groups', ['o[50]', 'o[51]', 'o[52]'], size='[numthreads(8, 1, 1)]', params='uint3 g : SV_DispatchThreadID, uint li : SV_GroupIndex, uint3 l : SV_GroupThreadID, uint3 w : SV_GroupID',
  decl='groupshared uint sh[8];\n')
PRE = {'groups': '''  sh[li] = l.x * 3u + w.x + 1u; GroupMemoryBarrierWithGroupSync();
  if (U(5) != 5u) return;
  GroupMemoryBarrier(); AllMemoryBarrier(); DeviceMemoryBarrier();
  if (li != 0u) return;
  o[50] = sh[7] + sh[3]; o[51] = sh[li + 1u]; o[52] = 3u;
'''}

lines, names = [], {}
dxc, slang = os.environ.get('DXC', 'dxc'), os.environ.get('SLANGC', 'slangc')
for name, c in CASES.items():
    checks = c['checks']
    groups = [(name, checks)]
    if split: groups = [(f'{name}.{i}', [k]) for i, k in enumerate(checks)]
    for gname, group in groups:
        body = [f'  o[{i}] = {k};' if isinstance(k, str) else f'  {{ {k[0]} o[{i}] = {k[1]}; }}' for i, k in enumerate(group)]
        if name in PRE:
            body = [PRE[name]]
        src = HEAD + c['decl'] + f'\n{c["size"]}\nvoid main({c["params"]}) {{\n  if (any(g != uint3(0,0,0)){" && g.x >= 8u" if name in PRE else ""}) return;\n' + '\n'.join(body) + '\n}\n'
        path = f'{out}/{gname}.hlsl'
        open(path, 'w').write(src)
        if which == 'dxc':
            cmd = [dxc, '-spirv', '-T', 'cs_6_0', '-E', 'main', '-fspv-target-env=vulkan1.1', *os.environ.get('DXFLAGS', '').split(), path, '-Fo', path + '.spv']
        else:
            cmd = [slang, path, '-target', 'spirv', '-profile', 'spirv_1_3', '-entry', 'main', '-stage', 'compute', '-fvk-use-entrypoint-name', '-o', path + '.spv']
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode:
            print('HLSL error', gname, (r.stdout + r.stderr)[:400], file=sys.stderr)
            continue
        names[gname] = [k if isinstance(k, str) else k[0] + ' => ' + k[1] for k in group]
        lines.append(f'comp {gname} {os.path.basename(path)}.spv')
open(f'{out}/cases.txt', 'w').write('\n'.join(lines) + '\n')
json.dump(names, open(f'{out}/names.json', 'w'))
print(len(lines), 'cases,', sum(len(v) for v in names.values()), 'checks')
