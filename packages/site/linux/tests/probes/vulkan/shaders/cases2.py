# More probe shaders: exits before a barrier, atomics, built-ins and layouts.
from cases import comp, draw, VS, IN

SIZE4 = 'layout(local_size_x = 4) in;'
# o[30] is in a buffer that is written, so no checker takes it for the same in every invocation; it is 0.
def exits(name, body):
    comp(name, ['s[0]', 's[1]', 's[2]', 's[3]'], size=SIZE4, decl='shared uint s[4];\n',
         all='  uint me = gl_LocalInvocationIndex; s[me] = 0u;\n' + body + '\n  barrier();\n  if (me != 0u) return;')

exits('exit_return', '  if (o[30] == 99u) return;\n  s[me] = 1u;\n  barrier();\n  s[me] += s[(me + 1u) % 4u];')
exits('exit_loop_return', '  for (int i = 0; i < 3; i++) { if (o[30] == 99u) return; s[me] += uint(i) + me; barrier(); }')
exits('exit_loop_break', '  for (int i = 0; i < 8; i++) { if (o[30] == 99u) break; s[me] += 1u; barrier(); if (i == 3 + int(o[30] == 99u)) break; }')
exits('exit_loop_continue', '  for (int i = 0; i < 4; i++) { if (o[30] == 99u) continue; s[me] += uint(i); barrier(); }')
exits('exit_nested', '  if (o[30] != 7u) { if (o[30] == 99u) return; s[me] = 2u; }\n  barrier();\n  s[me] += 1u;')
exits('exit_cond_loop', '  for (uint i = 0u; i < 3u + uint(o[30] == 99u); i++) { s[me] += 1u; barrier(); }')
exits('exit_while', '  uint i = 0u; while (true) { if (i >= 3u + uint(o[30] == 99u)) break; s[me] += i; i++; barrier(); }')

comp('atomic_neg', ['s', 'uint(t)', 'o[40]', 'o[41]', 'x', 'y'], decl='shared uint s; shared int t;\n', size=SIZE4,
     pre='', all='''  if (gl_LocalInvocationIndex == 0u) { s = 10u; t = 0; o[40] = 100u; o[41] = 5u; }
  barrier();
  atomicAdd(s, uint(-1)); atomicAdd(t, -ONE); atomicAdd(o[40], uint(-N(2))); atomicMax(o[41], 9u);
  barrier();
  if (gl_LocalInvocationIndex != 0u) return;
  uint x = atomicExchange(o[42], 3u), y = atomicCompSwap(o[42], 3u, 4u);''')
comp('struct_copy', ['b.s.a.x', 'uint(b.s.m[1][0])', 'b.s.k[2]', 'c.k[1]'], size=SIZE4,
     decl='struct S { uvec3 a; mat2 m; uint k[3]; }; struct B { S s; }; shared S sh;\n',
     all='''  S c; c.a = uvec3(N(1), N(2), N(3)); c.m = mat2(FN(1), FN(2), FN(3), FN(4)); c.k = uint[3](N(5), N(6), N(7));
  if (gl_LocalInvocationIndex == 0u) sh = c;
  barrier();
  if (gl_LocalInvocationIndex != 0u) return;
  B b; b.s = sh;''')
comp('local_arrays', ['a[N(2)][N(1)]', 'a[N(1)][N(3)]', 'p.v[N(2)]', 'big[N(7) * 30]'],
     decl='struct P { uint v[4]; }; void put(inout P p, int i, uint x) { p.v[i] = x; } void fill(out uint big[256]) { for (int i = 0; i < 256; i++) big[i] = uint(i * 3); }\n',
     all='''  uint a[3][4]; for (int i = 0; i < 3; i++) for (int j = 0; j < 4; j++) a[i][j] = uint(i * 10 + j);
  P p; for (int i = 0; i < 4; i++) p.v[i] = 0u; put(p, N(2), in_[5]); uint big[256]; fill(big);
  if (gl_GlobalInvocationID != uvec3(0)) return;''')

draw('depth_layout', IN + 'layout(depth_greater) out float gl_FragDepth;\nvoid main() { gl_FragDepth = gl_FragCoord.z + 0.25; color = vec4(uv, gl_FragDepth, 1); }')
draw('sample_mask', IN + 'void main() { int m = gl_SampleMaskIn[0]; gl_SampleMask[0] = m; color = vec4(float(m), float(gl_SampleID), 0, 1); }')
draw('interpolate_at', '''layout(location=0) in vec2 uv; layout(location=0) out vec4 color;
void main() { color = vec4(interpolateAtCentroid(uv), interpolateAtOffset(uv, vec2(0.25)).x, 1); }''')

# The words of one buffer as numbers and as vectors, several blocks at its binding; o[40] and on is written through them.
VIEWS = 'layout(set=0, binding=0, std430) readonly buffer In2 { uvec2 two[]; };\nlayout(set=0, binding=0, std430) readonly buffer In3 { layout(offset=0) vec4 four[]; };\nlayout(set=0, binding=0, std430) readonly buffer InI { int whole[]; };\nlayout(set=0, binding=1, std430) buffer Out2 { uvec2 o2[]; };\nlayout(set=0, binding=1, std430) buffer OutF { float of[]; };\n'
comp('views_of_one_binding', ['two[in_[3]].x', 'two[4].y', 'floatBitsToUint(four[2].z)', 'floatBitsToUint(four[in_[5]][in_[3]])', 'uint(whole[9])', 'uint(two.length() * 1000 + four.length())', 'uint(in_.length())',
  'o[40]', 'o[41]', 'o[42]', 'o[43]', 'uint(of[42])'], decl=VIEWS, all='  if (gl_LocalInvocationIndex != 0u) return;\n  o2[20] = two[5]; o2[21].y = in_[9]; of[42] = float(N(7)) * 0.5;')
comp('infinite_constants', ['uint(isinf(1.0 / 0.0 * FN(1)))', 'B(min(FN(3), 1.0 / 0.0))', 'B(max(-FN(3), -1.0 / 0.0))', 'uint(FN(7) < 1.0 / 0.0)', 'uint(isnan(FN(1) * intBitsToFloat(0x7fc00000)))',
  'B(vec4(1.0 / 0.0, 2.0, -1.0 / 0.0, FN(1))[in_[2]])', ('const float BIG = 1.0 / 0.0; float t = BIG; for (int i = 0; i < 4; i++) t = min(t, FN(i + 2));', 'B(t)')])
