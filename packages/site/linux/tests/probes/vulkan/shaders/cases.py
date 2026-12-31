# The probe shaders. A check is a GLSL expression (or (statements, expression)) that becomes one word of the
# output. Inputs come from a buffer, so that no compiler works the answer out before the card does.
# in_[k] = k for k < 8; above that a scrambled word of k.
HEAD = '#version 450\n'
IO = '''layout(set=0, binding=0, std430) readonly buffer In { uint in_[]; };
layout(set=0, binding=1, std430) buffer Out { uint o[]; };
#define F(x) uint(int(round(float(x) * 1000.0)))
#define B(x) floatBitsToUint(float(x))
#define ONE int(in_[1])
#define N(k) int(in_[k])
#define FN(k) float(in_[k])
'''
COMPUTE = []
DRAW = []
def comp(name, checks, decl='', **more):
    COMPUTE.append(dict(name=name, checks=checks, decl=IO + decl, **more))

comp('arith_int', ['uint(N(7) / -N(2))', 'uint(-N(7) / N(2))', 'uint(-N(7) % N(3))', 'uint(N(7) % -N(3))', 'uint(mod(float(-N(7)), 3.0))',
  'in_[20] / in_[3]', 'in_[20] % in_[3]', 'uint(int(in_[20]) / 7)', 'uint(int(in_[21]) % 7)', 'uint(-int(in_[22]))', 'uint(abs(-N(5)))', 'uint(sign(-N(5)))',
  'uint(min(-N(3), N(2)))', 'uint(max(-N(3), N(2)))', 'min(in_[20], in_[21])', 'uint(clamp(N(7), -N(3), N(3)))', 'in_[20] * in_[21]', 'in_[20] + in_[21]',
  'in_[20] - in_[21]', 'in_[20] << N(3)', 'in_[20] >> N(3)', 'uint(int(in_[20]) >> N(3))', 'in_[20] & in_[21]', 'in_[20] | in_[21]', 'in_[20] ^ in_[21]', '~in_[20]',
  'uint(-2147483647 - ONE) / uint(3)', 'uint((-2147483647 - ONE) / -ONE)', 'uint(N(7) / N(0) * 0 + 1)', 'in_[7] / in_[0] * 0u + 1u'])
comp('bits', ['uint(bitCount(in_[20]))', 'uint(bitCount(int(in_[21])))', 'uint(findLSB(in_[20]))', 'uint(findMSB(in_[20]))', 'uint(findMSB(int(in_[21])))', 'uint(findMSB(-N(5)))',
  'uint(findMSB(0))', 'uint(findMSB(-ONE))', 'uint(findLSB(in_[0]))', 'uint(findMSB(in_[0]))', 'bitfieldReverse(in_[20])', 'uint(bitfieldReverse(int(in_[21])))',
  'bitfieldExtract(in_[20], N(3), N(7))', 'uint(bitfieldExtract(int(in_[20]), N(3), N(7)))', 'bitfieldExtract(in_[20], N(0), N(0))', 'bitfieldExtract(in_[20], 0, N(7)*4+4)',
  'bitfieldInsert(in_[20], in_[21], N(5), N(7))', 'uint(bitfieldInsert(int(in_[20]), -1, N(5), N(0)))', 'bitfieldInsert(in_[20], in_[21], N(0), N(7)*4+4)',
  ('uint c; uint s = uaddCarry(in_[20], 4294967295u, c);', 's + c * 7u'), ('uint c; uint s = usubBorrow(in_[1], in_[2], c);', 's + c * 7u'),
  ('uint h, l; umulExtended(in_[20], in_[21], h, l);', 'h'), ('int h, l; imulExtended(int(in_[20]), -N(7), h, l);', 'uint(h)')])
comp('int_vector_mod', ['uint((-ivec3(N(7),N(5),N(6)) % ivec3(N(3),-N(3),N(3))).x)', 'uint((-ivec3(N(7),N(5),N(6)) % ivec3(N(3),-N(3),N(3))).y)', 'uint((ivec3(N(7),N(5),N(6)) % -ivec3(N(3))).z)', 'uint((uvec2(in_[7], in_[5]) % uvec2(in_[3])).y)',
  'uint(lessThanEqual(vec2(FN(0)/FN(0), FN(1)), vec2(1.0)).x)', 'uint(notEqual(vec3(FN(1),FN(2),FN(3)), vec3(1,0,3)).y)', ('bvec3 b = isnan(vec3(FN(0)/FN(0), FN(1), 0.0));', 'uint(b.x)*4u + uint(b.y)*2u + uint(b.z)')])
comp('float_ops', ['B(FN(7) / FN(2))', 'B(-FN(7))', 'F(mod(-FN(7), FN(3)))', 'F(mod(FN(7), -FN(3)))', 'F(fract(-FN(7)/FN(4)))', 'F(floor(-FN(7)/FN(2)))', 'F(ceil(-FN(7)/FN(2)))',
  'F(trunc(-FN(7)/FN(2)))', 'F(round(FN(7)/FN(3)))', 'F(roundEven(FN(5)/FN(2)))', 'F(roundEven(FN(7)/FN(2)))', 'F(abs(-FN(3)))', 'F(sign(-FN(3)))', 'F(sign(FN(0)))',
  'F(min(FN(3), -FN(2)))', 'F(max(FN(3), -FN(2)))', 'F(clamp(FN(7), FN(1), FN(3)))', 'F(mix(FN(2), FN(6), 0.25))', 'F(mix(FN(2), FN(6), bool(in_[1])))',
  'F(step(FN(3), FN(2)))', 'F(step(FN(3), FN(3)))', 'F(smoothstep(FN(1), FN(5), FN(2)))', 'F(sqrt(FN(7)))', 'F(inversesqrt(FN(7)))', 'F(pow(FN(2), FN(5)))', 'F(exp(FN(1)))', 'F(log(FN(7)))',
  'F(exp2(FN(3)))', 'F(log2(FN(7)))', 'F(sin(FN(2)))', 'F(cos(FN(2)))', 'F(tan(FN(1)))', 'F(asin(FN(1)/FN(3)))', 'F(acos(FN(1)/FN(3)))', 'F(atan(FN(3)))', 'F(atan(FN(3), -FN(4)))', 'F(atan(-FN(3), -FN(4)))',
  'F(sinh(FN(1)))', 'F(cosh(FN(1)))', 'F(tanh(FN(1)))', 'F(asinh(FN(2)))', 'F(acosh(FN(2)))', 'F(atanh(FN(1)/FN(3)))', 'F(radians(FN(7)*30.0))', 'F(degrees(FN(1)))', 'F(fma(FN(2), FN(3), FN(4)))',
  ('float ip; float f = modf(-FN(7)/FN(2), ip);', 'F(f) + 7u * F(ip)'), ('int e; float m = frexp(FN(7), e);', 'F(m) + 7u * uint(e)'), ('int e; float m = frexp(-FN(0), e);', 'F(m) + 7u * uint(e)'),
  ('int e; float m = frexp(FN(4)/FN(64), e);', 'F(m) + 7u * uint(e)'), 'F(ldexp(FN(3), N(4)))', 'F(ldexp(FN(3), -N(4)))'])
comp('float_special', ['uint(isnan(FN(0)/FN(0)))', 'uint(isinf(FN(1)/FN(0)))', 'uint(isinf(-FN(1)/FN(0)))', 'uint(isnan(FN(1)))', 'uint(isinf(FN(1)))',
  'uint(FN(0)/FN(0) == FN(0)/FN(0))', 'uint(FN(0)/FN(0) != FN(0)/FN(0))', 'uint(FN(0)/FN(0) < FN(1))', 'uint(!(FN(0)/FN(0) >= FN(1)))',
  'B(FN(1)/FN(0))', 'B(-FN(1)/FN(0))', 'B(-FN(0))', 'uint(uintBitsToFloat(in_[0] + 0x7fc00000u) == 0.0)', 'uint(isnan(uintBitsToFloat(in_[0] + 0x7fc00000u)))',
  'uint(isinf(uintBitsToFloat(in_[0] + 0x7f800000u)))', 'B(uintBitsToFloat(in_[0] + 0x3f800001u))', 'uint(isnan(sqrt(-FN(1))))'])
comp('convert', ['uint(int(-FN(7)/FN(2)))', 'uint(FN(7)/FN(2))', 'B(float(int(in_[21])))', 'B(float(in_[21]))', 'uint(bool(in_[2]))', 'uint(bool(FN(0)))', 'B(float(bool(in_[2])))',
  'uint(int(bool(in_[2])))', 'uint(int(1e20 * FN(1)) > 0)', 'uint(uint(-FN(3)) + 1u)', 'packUnorm2x16(vec2(FN(1)/FN(3), FN(2)/FN(3)))', 'packSnorm2x16(vec2(-FN(1)/FN(3), FN(2)/FN(3)))',
  'packUnorm4x8(vec4(FN(1)/FN(3), FN(2)/FN(3), FN(1), FN(7)))', 'packSnorm4x8(vec4(-FN(1)/FN(3), FN(2)/FN(3), FN(1), -FN(7)))', 'packHalf2x16(vec2(FN(3), -FN(1)/FN(4)))',
  'F(unpackUnorm2x16(in_[20]).y)', 'F(unpackSnorm2x16(in_[20]).x)', 'F(unpackUnorm4x8(in_[20]).z)', 'F(unpackSnorm4x8(in_[20]).w)', 'F(unpackHalf2x16(0xc0003c00u).y)'])
comp('vectors', ['F(dot(vec3(FN(1),FN(2),FN(3)), vec3(FN(4),FN(5),FN(6))))', 'F(cross(vec3(FN(1),FN(2),FN(3)), vec3(FN(4),FN(5),FN(7))).y)', 'F(length(vec3(FN(2),FN(3),FN(6))))',
  'F(length(FN(3)))', 'F(distance(vec2(FN(1),FN(2)), vec2(FN(4),FN(6))))', 'F(distance(FN(1), FN(4)))', 'F(normalize(vec2(FN(3),FN(4))).y)', 'F(normalize(-FN(3)))',
  'F(reflect(vec2(FN(1),-FN(2)), vec2(FN(0),FN(1))).y)', 'F(reflect(FN(2), FN(1)))', 'F(refract(vec2(0.6, -0.8), vec2(FN(0),FN(1)), FN(1)/FN(2)).y)', 'F(refract(FN(1), -FN(1), FN(1)/FN(2)))',
  'F(faceforward(vec2(FN(1),FN(2)), vec2(FN(1),FN(0)), vec2(FN(1),FN(0))).x)', 'F(faceforward(FN(1), FN(1), -FN(1)))',
  'uint(any(bvec3(bool(in_[0]), bool(in_[1]), false)))', 'uint(all(bvec2(bool(in_[1]), bool(in_[2]))))', 'uint(not(bvec2(bool(in_[0]), false)).x)',
  'uint(lessThan(ivec3(N(1),N(2),N(3)), ivec3(2)).y)', 'uint(equal(vec2(FN(1),FN(2)), vec2(1,2)).y)', 'uint(ivec3(N(1),N(2),N(3)).zyx.x)', 'uint(uvec4(in_[1],in_[2],in_[3],in_[4])[N(2)])',
  ('ivec4 v = ivec4(N(1),N(2),N(3),N(4)); v[N(2)] = 99; v.wx = ivec2(7, 8);', 'uint(v.x*1000000+v.y*10000+v.z*100+v.w)'), ('ivec3 a = ivec3(N(1),N(2),N(3)); ivec3 b = -a * a.zxy + a / 1 - 5;', 'uint(b.x + 100*b.y + 10000*b.z)')])

mats = []
for c in (2, 3, 4):
    for r in (2, 3, 4):
        t = f'mat{c}x{r}'
        mats.append((f'{t} m; for (int c=0;c<{c};c++) for (int r=0;r<{r};r++) m[c][r] = float(c*5+r+ONE);', f'F(m[{c-1}][{r-1}] + 10.0*m[1][0] + 100.0*m[N(1)][N(1)])'))
        mats.append((f'{t} m; for (int c=0;c<{c};c++) for (int r=0;r<{r};r++) m[c][r] = float(c*5+r+ONE); mat{r}x{c} t = transpose(m);', f'F(t[{r-1}][{c-1}] + 10.0*t[0][1])'))
        mats.append((f'{t} m; for (int c=0;c<{c};c++) for (int r=0;r<{r};r++) m[c][r] = float(c*5+r+ONE); vec{r} v = m * vec{c}(FN(2)); vec{c} w = vec{r}(FN(3)) * m;', f'F(v[{r-1}] + 1000.0*w[{c-1}])'))
        mats.append((f'{t} a = {t}(FN(2)), b = matrixCompMult(a + {t}(1.0), a) - a / 2.0; {t} d = b; d *= FN(3);', f'F(d[0][0] + 10.0*d[1][{r-1}])'))
        mats.append((f'{t} o_ = outerProduct(vec{r}(FN(1), FN(2){", FN(3)" if r>2 else ""}{", FN(4)" if r>3 else ""}), vec{c}(FN(5), FN(6){", FN(7)" if c>2 else ""}{", FN(2)" if c>3 else ""}));', f'F(o_[{c-1}][{r-1}] + 100.0*o_[0][1])'))
comp('matrix_shapes', mats)
comp('std140_arrays', ['B(u.a[N(2)])', 'B(u.b[N(1)].y)', 'B(u.c[2].z)', 'B(u.d[N(1)][2])', 'B(u.e[1].x)', 'B(u.e[N(2)].y)', 'uint(u.f[N(3)])', 'u.tail', ('float a[3] = u.a; vec2 b[2] = u.b; S e[3] = u.e; int f[4] = u.f;', 'B(a[1] + b[1].x + e[2].y + float(f[2]))'), 'B(u.m[1][2][1])'],
  decl='struct S { float x; float y; }; layout(std140, set=0, binding=2) uniform U { float a[3]; vec2 b[2]; vec3 c[3]; float d[2][3]; S e[3]; int f[4]; uint tail; mat3 m[2]; } u;\n')
comp('matrix_more', ['F(determinant(mat2(FN(1),FN(2),FN(3),FN(5))))', 'F(determinant(mat3(FN(2),FN(0),FN(1), FN(1),FN(3),FN(2), FN(1),FN(1),FN(4))))',
  'F(determinant(mat4(FN(2),FN(0),FN(1),FN(1), FN(1),FN(3),FN(2),FN(0), FN(1),FN(1),FN(4),FN(2), FN(0),FN(2),FN(1),FN(5))))',
  'F(inverse(mat2(FN(1),FN(2),FN(3),FN(5)))[0][1])', 'F(inverse(mat3(FN(2),FN(0),FN(1), FN(1),FN(3),FN(2), FN(1),FN(1),FN(4)))[2][1])',
  'F(inverse(mat4(FN(2),FN(0),FN(1),FN(1), FN(1),FN(3),FN(2),FN(0), FN(1),FN(1),FN(4),FN(2), FN(0),FN(2),FN(1),FN(5)))[3][1])',
  'F((mat2x3(FN(1),FN(2),FN(3),FN(4),FN(5),FN(6)) * mat3x2(FN(6),FN(5),FN(4),FN(3),FN(2),FN(1)))[2][1])', 'F((-mat3(FN(3)))[1][1])',
  'uint(mat3(FN(1)) == mat3(1.0))', 'uint(mat2x4(FN(1)) != mat2x4(1.0))', 'F(mat4(mat2(FN(5)))[2][2])', 'F(mat2(mat4(FN(5)))[1][1])', 'F(mat3(vec3(FN(1)), vec2(FN(2)), FN(3), vec3(FN(4)))[1][2])'])

comp('loops', [
  ('int s=0; for (int i=0;i<N(7)*3;i++) { if (i==3) continue; if (i==17) break; s+=i; }', 'uint(s)'),
  ('int s=0, i=0; do { s = s*3+i; i++; } while (i < N(5));', 'uint(s)'),
  ('int s=0, i=0; do { i++; if (i==2) continue; s = s*3+i; } while (i < N(5));', 'uint(s)'),
  ('int s=0, i=0; do { i++; if (i==4) break; s = s*3+i; } while (false);', 'uint(s)'),
  ('int s=0; for (int i=0;i<N(4);i++) for (int j=0;j<N(5);j++) { if (j==i) continue; if (j==3) break; s = s*7 + i*10+j; }', 'uint(s)'),
  ('int s=0, i=0; while (true) { if (++i > N(6)) break; switch (i % 3) { case 0: continue; case 1: s += 100; break; default: s += 1; } s += 10000; }', 'uint(s)'),
  ('int s=0; for (int i=0;i<N(6);i++) { switch (i) { case 0: s+=1; case 1: s+=10; break; case 2: s+=100; case 3: case 4: s+=1000; break; default: s+=100000; } }', 'uint(s)'),
  ('int s=0; switch (N(1)) { case 0: s=5; case 1: s+=7; case 2: s+=11; default: s+=13; }', 'uint(s)'),
  ('int s=0; switch (-N(2)) { case -2: if (N(1)>0) { s=3; break; } s=9; case 5: s+=100; break; }', 'uint(s)'),
  ('int s=0; for (int i=0;i<N(7);i++) { if (i>2) { if (i>4) { break; } else { continue; } } s=s*2+1; }', 'uint(s)'),
  ('int s=0; uint k=in_[0]; for (;;) { s++; if (s>N(7)*100) break; k += uint(s); if (k > 1000u) break; }', 'uint(s)'),
  ('int i; int s=0; for (i=N(7); i>0; i-=2) s += i;', 'uint(s*100+i)'),
  ('int s=0; for (int i=0;i<N(0);i++) s=99;', 'uint(s+1)'),
])
comp('switch_default_falls', [('int s=0; switch (N(3)) { case 1: s=1; break; default: s=2; case 7: s+=30; break; case 3: s+=4; }', 'uint(s)'), ('int s=0; switch (N(5)) { default: s+=2; case 7: s+=30; break; case 3: s+=4; }', 'uint(s)'), ('int s=0; switch (N(0)) { case 1: s+=1; default: s+=2; case 7: s+=30; break; case 0: case 3: s+=400; }', 'uint(s)'), ('int s=0; switch (N(1)) { case 1: s+=1; default: s+=2; case 7: s+=30; break; case 0: case 3: s+=400; }', 'uint(s)'), ('int s=0; switch (N(3)) { case 1: s+=1; default: s+=2; case 7: s+=30; break; case 0: case 3: s+=400; }', 'uint(s)'), ('int s=0; switch (N(7)) { case 1: s+=1; default: s+=2; case 7: s+=30; break; case 0: case 3: s+=400; }', 'uint(s)'), ('int s=0; switch (N(9)) { case 1: s+=1; default: s+=2; case 7: s+=30; break; case 0: case 3: s+=400; }', 'uint(s)')])
comp('functions', ['uint(sum3(N(1),N(2),N(3)))', ('int x=N(5); bump(x); bump(x);', 'uint(x)'), ('S s = S(N(1), vec3(FN(2)), int[3](N(3),N(4),N(5))); change(s);', 'uint(s.a*10000 + int(s.v.y)*100 + s.c[N(2)])'),
  ('int a[4] = int[4](N(1),N(2),N(3),N(4)); int b[4] = twice(a); a[0]=50;', 'uint(a[0]*1000 + b[0]*100 + b[3])'), ('S t[2]; t[N(1)] = S(1, vec3(2), int[3](3,4,5)); change(t[N(1)]);', 'uint(t[1].a*100+t[1].c[2])'),
  ('ivec4 v = ivec4(N(1)); bump(v.z); bump(v[N(3)]);', 'uint(v.x*1000+v.y*100+v.z*10+v.w)'), ('mat3 m = mat3(FN(1)); bumpf(m[N(2)][N(1)]);', 'F(m[2][1])'),
  ('int a[3] = int[3](7,8,9); bump(a[N(1)]);', 'uint(a[0]*100+a[1]*10+a[2])'), ('int x=N(2), y=N(3); swap(x,y);', 'uint(x*10+y)'), ('int x=N(2); alias(x, x);', 'uint(x)'),
  'uint(early(N(0)) * 100 + early(N(3)))', 'uint(nest(N(2)))', ('counter(); counter();', 'uint(g)')],
  decl='''struct S { int a; vec3 v; int c[3]; };
int g;
int sum3(int a, int b, int c) { return a*100 + b*10 + c; }
void bump(inout int x) { x++; }
void bumpf(inout float x) { x += 5.0; }
void change(inout S s) { s.a += 6; s.v.y *= 4.0; s.c[2] += 1; }
int[4] twice(int a[4]) { for (int i=0;i<4;i++) a[i]*=2; return a; }
void swap(inout int a, inout int b) { int t=a; a=b; b=t; }
void alias(inout int a, inout int b) { a += 1; b += 10; }
int early(int x) { for (int i=0;i<10;i++) { switch (x) { case 3: if (i==2) return i*7; break; default: return 42; } } return 1; }
int leaf(int x) { return x+1; } int mid(int x) { return leaf(leaf(x))*2; } int nest(int x) { return mid(mid(x)); }
void counter() { g += N(1)*3; }
''')
comp('globals', [('g += 1;', 'uint(g)'), 'uint(tab[N(2)])', 'uint(ktab[N(2)][N(1)])', ('arr[N(2)] = 5;', 'uint(arr[0]+arr[2]*10+arr[3]*100)'), 'uint(ks.b[N(1)].y)', ('ms = ks; ms.a = N(4);', 'uint(ms.a + ms.b[2].x)'), 'F(km[N(1)][N(2)])'],
  decl='int g = 41; int arr[4]; const int tab[5] = int[5](9,8,7,6,5); const ivec2 ktab[3][2] = ivec2[3][2](ivec2[2](ivec2(1),ivec2(2)), ivec2[2](ivec2(3),ivec2(4)), ivec2[2](ivec2(5),ivec2(6)));\n'
       'struct T { int a; ivec2 b[3]; }; const T ks = T(3, ivec2[3](ivec2(1,2), ivec2(3,4), ivec2(5,6))); T ms; const mat3 km = mat3(1,2,3,4,5,6,7,8,9);\n')

LAYOUT = '''struct In1 { float a; vec3 b; float c; vec2 d[2]; mat3x2 m; };
layout(std140, set=0, binding=2) uniform U { float f; vec2 v2; vec3 v3; float after3; float arr[3]; vec3 av[2]; mat3 m3; layout(row_major) mat4x3 rm; mat2 m2; layout(row_major) mat2 rm2; In1 s[2]; ivec4 tail; } u;
'''
comp('std140', ['B(u.f)', 'B(u.v2.y)', 'B(u.v3.z)', 'B(u.after3)', 'B(u.arr[N(2)])', 'B(u.av[N(1)].y)', 'B(u.m3[2][1])', 'B(u.m3[N(1)][N(2)])', 'B(u.rm[3][2])', 'B(u.rm[N(1)][N(2)])', 'B(u.rm[2].y)',
  'B(u.m2[1][0])', 'B(u.rm2[1][0])', 'B(u.s[1].a)', 'B(u.s[N(1)].b.z)', 'B(u.s[1].c)', 'B(u.s[1].d[N(1)].y)', 'B(u.s[1].m[2][1])', 'uint(u.tail.w)', ('mat4x3 c = u.rm;', 'B(c[1].y)'), ('In1 copy = u.s[N(1)];', 'B(copy.m[1][1] + copy.d[0].x)'), ('vec3 v = u.rm * vec4(1,2,3,4);', 'F(v.x + v.y*7.0 + v.z*13.0)')], decl=LAYOUT)
LAYOUT2 = '''struct In1 { float a; vec3 b; float c; vec2 d[2]; mat3x2 m; };
layout(std430, set=0, binding=5) buffer U { float f; vec2 v2; vec3 v3; float after3; float arr[3]; vec3 av[2]; mat3 m3; layout(row_major) mat4x3 rm; mat2 m2; layout(row_major) mat2 rm2; In1 s[2]; ivec4 tail; float rt[]; } u;
'''
comp('std430', ['B(u.f)', 'B(u.v2.y)', 'B(u.v3.z)', 'B(u.after3)', 'B(u.arr[N(2)])', 'B(u.av[N(1)].y)', 'B(u.m3[N(1)][N(2)])', 'B(u.rm[N(3)][N(2)])', 'B(u.rm[N(1)].y)', 'B(u.m2[1][0])', 'B(u.rm2[1][0])', 'B(u.s[N(1)].b.z)', 'B(u.s[1].d[N(1)].y)', 'B(u.s[1].m[2][1])', 'uint(u.tail.w)', 'uint(u.rt.length())', 'B(u.rt[N(3)])',
  ('u.rm[1] = vec3(FN(1),FN(2),FN(3)); u.rm[N(2)][N(1)] = FN(7); mat4x3 c = u.rm;', 'F(c[1].x + 10.0*c[1].z + 100.0*c[2][1])'), ('u.s[1].m = mat3x2(FN(2)); u.s[N(1)].m[2] = vec2(FN(5), FN(6));', 'F(u.s[1].m[1][1]*10.0 + u.s[1].m[2].y)'), ('In1 t = u.s[0]; u.s[1] = t;', 'B(u.s[1].b.y)'), ('u.av[N(1)].z = FN(6);', 'F(u.av[1].z)')], decl=LAYOUT2)
comp('runtime_array', ['uint(o.length() > 100)', 'uint(in_.length())', 'uint(a.items.length())', 'uint(a.items[N(3)].x)', 'B(a.items[1].y.z)', ('a.items[N(2)].x = 77; a.items[2].y.x += 1.0;', 'uint(a.items[2].x) + F(a.items[2].y.x)'), 'uint(a.items.length() - 1)'],
  decl='struct It { int x; vec3 y; }; layout(std430, set=0, binding=5) buffer A { uint head; It items[]; } a;\n')
comp('nested', [('P p[3]; for (int i=0;i<3;i++) for (int j=0;j<2;j++) { p[i].q[j].k[1] = i*10+j; p[i].q[j].m[1][0] = float(i+j*100); }', 'uint(p[N(2)].q[N(1)].k[N(1)]) + F(p[N(2)].q[N(1)].m[N(1)][0])'),
  ('P a; a.q[1].k[0]=N(5); P b = a; b.q[1].k[0]++;', 'uint(a.q[1].k[0]*100 + b.q[1].k[0])'), ('int c[2][3][4]; for (int i=0;i<24;i++) c[i/12][(i/4)%3][i%4] = i*i;', 'uint(c[N(1)][N(2)][N(3)] + c[0][N(1)][0]*1000)'),
  ('int big[256]; for (int i=0;i<256;i++) big[i] = i*N(3); int s=0; for (int i=0;i<256;i++) s += big[(i*N(7))&255];', 'uint(s)')],
  decl='struct Q { int k[2]; mat2 m; }; struct P { Q q[2]; };\n')
comp('push', ['pc.a', 'uint(pc.v.z)', 'B(pc.f)', 'uint(pc.arr[N(2)])', 'uint(pc.arr[3])', 'B(pc.m[1][1])'],
  decl='layout(push_constant) uniform PC { uint a; layout(offset=16) ivec4 v; layout(offset=32) float f; layout(offset=36) int arr[4]; layout(offset=56) mat2x2 m; } pc;\n'.replace('layout(offset=56) mat2x2 m;', 'layout(offset=52) float m1; layout(offset=56) vec2 m2;') , )
COMPUTE[-1]['checks'][-1] = 'B(pc.m2.y)'
comp('spec', ['uint(SA)', 'uint(SB)', 'F(SF)', 'uint(SF_)', 'uint(arr.length())', 'uint(SPROD)', 'uint(SA > 3 ? SB : SA)', 'uint(gl_WorkGroupSize.x * 100u + gl_WorkGroupSize.y)', ('for (int i=0;i<SA;i++) arr[i]=i+1; int s=0; for (int i=0;i<SPROD;i++) s+=arr[i];', 'uint(s)'), 'uint(shared_.length())', 'uint(-SB / 2)', 'uint((SA << 2) % 7)', 'uint(min(SA, SB))', 'F(SF * 2.0 + 1.0)', 'F(float(SA) / 4.0)', 'uint(int(SF * 2.0))', 'uint(ivec2(SA, SB).y)'],
  decl='layout(constant_id=1) const int SA = 3; layout(constant_id=2) const int SB = 5; layout(constant_id=3) const float SF = 1.5; layout(constant_id=4) const bool SF_ = true;\n'
       'const int SPROD = SA * SB; int arr[SPROD]; shared uint shared_[SA + 2];\n',
  size='layout(local_size_x_id = 5, local_size_y_id = 6) in;', spec=['1=6', '2=4', '3=1075838976', '4=0', '5=8', '6=2'], all='')
comp('spec_default', ['uint(SA*100 + SB)', 'uint(arr.length())', 'uint(gl_WorkGroupSize.x * 100u + gl_WorkGroupSize.y)', 'F(SV)'],
  decl='layout(constant_id=1) const int SA = 3; layout(constant_id=2) const int SB = 5; layout(constant_id=3) const float SF = 2.5; const float SV = SF; int arr[SA*SB];\n', all='')
comp('atomics_buffer', [('uint a = atomicAdd(at.u[0], 5u);', 'a*1000u + at.u[0]'), ('int a = atomicAdd(at.i[1], -500);', 'uint(a*1000 + at.i[1])'), ('atomicMin(at.i[2], -3);', 'uint(at.i[2])'), ('atomicMax(at.i[3], -3);', 'uint(at.i[3])'), ('atomicMin(at.u[4], 3u);', 'at.u[4]'), ('atomicMax(at.u[5], 3000u);', 'at.u[5]'), ('atomicAnd(at.u[6], 0x0fu);', 'at.u[6]'), ('atomicOr(at.u[7], 0x0fu);', 'at.u[7]'), ('atomicXor(at.u[8], 0x0fu);', 'at.u[8]'), ('uint a = atomicExchange(at.u[9], 55u);', 'a*1000u+at.u[9]'), ('uint a = atomicCompSwap(at.u[10], 100u, 7u); uint b = atomicCompSwap(at.u[10], 100u, 9u);', 'a*10000u+b*100u+at.u[10]'), ('int a = atomicCompSwap(at.i[11], 99, 7);', 'uint(a*100+at.i[11])'),
  ('atomicAdd(at.u[N(12)*0+12], 1u); atomicAdd(at.u[N(7)+6], 1u);', 'at.u[12]*1000u+at.u[13]')],
  decl='layout(std430, set=0, binding=5) buffer A { uint u[16]; } atu; \n#define at atx\nlayout(std430, set=0, binding=5) buffer AT { uint u[16]; } atz;\n' if False else
       'layout(std430, set=0, binding=5) buffer A { uint u[16]; int i[16]; } raw;\n#define at raw\n')
COMPUTE[-1]['decl'] = IO + 'layout(std430, set=0, binding=5) buffer A { uint u[16]; int i[16]; } at;\n'
SIZE8 = 'layout(local_size_x = 8, local_size_y = 4) in;'
def shared(name, decl, body, checks):
    comp(name, checks, decl=decl, size=SIZE8, all=body + '\n  barrier(); memoryBarrierShared();\n  if (gl_LocalInvocationIndex != 0u) return;\n')
shared('workgroup', 'shared uint s[32]; shared ivec4 v[4]; shared mat3 m; shared struct W { int a; float b[3]; } w; shared bool flag;',
  '  s[gl_LocalInvocationIndex] = gl_LocalInvocationIndex * 3u + 1u;\n  v[gl_LocalInvocationIndex % 4u][gl_LocalInvocationIndex / 8u] = int(gl_LocalInvocationIndex);\n'
  '  if (gl_LocalInvocationIndex == 3u) { m = mat3(float(in_[2])); w.a = 9; w.b[1] = 4.0; flag = true; }',
  ['s[0]+s[31]*1000u', 'uint(v[3][3])', 'uint(v[N(1)].y)', 'F(m[N(2)][2])', 'uint(w.a) + F(w.b[N(1)])', 'uint(flag)'])
shared('atomics_shared', 'shared uint a[4]; shared int lo, hi; shared uint x;',
  '  if (gl_LocalInvocationIndex == 0u) { for (int i=0;i<4;i++) a[i]=0u; lo=0; hi=0; x=0u; }\n  barrier();\n  atomicAdd(a[gl_LocalInvocationIndex % 4u], gl_LocalInvocationIndex); atomicMin(lo, -int(gl_LocalInvocationIndex)); atomicMax(hi, int(gl_LocalInvocationIndex)); atomicOr(x, 1u << gl_LocalInvocationIndex);',
  ['a[0]', 'a[3]', 'a[N(1)]', 'uint(lo)', 'uint(hi)', 'x'])
comp('barrier_places', ['s[0]', 's[1]', 's[2]', 's[3]', 's[4]'], size=SIZE8, decl='shared uint s[8]; shared uint ph;\n', all='''  uint me = gl_LocalInvocationIndex;
  for (int i = 0; i < N(3); i++) { if (me == uint(i)) s[i] = uint(i) + 1u; barrier(); }
  if (N(1) == 1) { if (me == 5u) ph = 20u; barrier(); if (me == 0u) s[3] = ph + 1u; }
  switch (N(2)) { case 2: memoryBarrierShared(); barrier(); break; default: break; }
  bar(me);
  if (me != 0u) return;''')
COMPUTE[-1]['decl'] += 'void bar(uint me) { if (me == 7u) s[4] = 70u; barrier(); }\n'
comp('builtins_comp', ['sum[0]', 'sum[1]', 'sum[2]', 'sum[3]', 'sum[4]', 'sum[5]', 'sum[6]'], size=SIZE8, decl='shared uint sum[8];\n', all='''  if (gl_LocalInvocationIndex == 0u && gl_WorkGroupID.x == 0u) for (int i=0;i<8;i++) sum[i]=0u;
  barrier(); atomicAdd(sum[0], gl_LocalInvocationIndex); atomicAdd(sum[1], gl_LocalInvocationID.x * 10u + gl_LocalInvocationID.y);
  atomicAdd(sum[2], gl_GlobalInvocationID.x + gl_GlobalInvocationID.y * 100u); atomicAdd(sum[3], gl_WorkGroupID.x + 7u);
  atomicAdd(sum[4], gl_NumWorkGroups.x * 100u + gl_NumWorkGroups.y * 10u + gl_NumWorkGroups.z); atomicAdd(sum[5], gl_WorkGroupSize.x); atomicMax(sum[6], gl_LocalInvocationID.z + 5u);
  barrier(); if (gl_LocalInvocationIndex != 0u) return;''')
comp('image_storage', ['imageLoad(img, ivec2(1,2)).x', 'uint(imageSize(img).x*100+imageSize(img).y)', ('imageStore(img, ivec2(N(3),1), uvec4(9));', 'imageLoad(img, ivec2(3,1)).x'), ('uint a = imageAtomicAdd(img, ivec2(2,2), 3u);', 'a*100u+imageLoad(img, ivec2(2,2)).x'),
  ('uint a = imageAtomicMin(img, ivec2(N(4),2), 1u);', 'a*100u+imageLoad(img, ivec2(4,2)).x'), ('uint a = imageAtomicMax(img, ivec2(5,2), 100u);', 'a*1000u+imageLoad(img, ivec2(5,2)).x'), ('uint a = imageAtomicExchange(img, ivec2(6,2), 8u);', 'a*100u+imageLoad(img, ivec2(6,2)).x'),
  ('uint a = imageAtomicCompSwap(img, ivec2(7,2), 5u, 80u);', 'a*100u+imageLoad(img, ivec2(7,2)).x'), ('imageAtomicAnd(img, ivec2(0,3), 4u); imageAtomicOr(img, ivec2(1,3), 8u); imageAtomicXor(img, ivec2(2,3), 7u);', 'imageLoad(img, ivec2(0,3)).x + 100u*imageLoad(img, ivec2(1,3)).x + 10000u*imageLoad(img, ivec2(2,3)).x')],
  decl='layout(set=0, binding=4, r32ui) uniform uimage2D img;\n')
comp('image_storage_plain', ['imageLoad(img, ivec2(1,2)).x', 'uint(imageSize(img).x*100+imageSize(img).y)', ('imageStore(img, ivec2(N(3),1), uvec4(9));', 'imageLoad(img, ivec2(3,1)).x'), 'imageLoad(img, ivec2(N(7)*5, 0)).x * 0u + 1u', ('imageStore(img, ivec2(N(7)*5, -ONE), uvec4(1234));', 'imageLoad(img, ivec2(7,0)).x')], decl='layout(set=0, binding=4, r32ui) uniform uimage2D img;\n')
TEX = 'layout(set=0, binding=3) uniform sampler2D t; layout(set=0, binding=6) uniform sampler2DArray ta; layout(set=0, binding=7) uniform samplerCube tc;\n#define P(v) packUnorm4x8(v)\n'
comp('textures', ['P(texture(t, vec2(0.3,0.6)))', 'P(textureLod(t, vec2(0.3,0.6), 1.0))', 'P(textureLod(t, vec2(0.3,0.6), FN(2)))', 'P(texelFetch(t, ivec2(3,5), 0))', 'P(texelFetch(t, ivec2(1,N(2)), N(1)))', 'P(textureGrad(t, vec2(0.3,0.6), vec2(0.5,0), vec2(0,0.5)))',
  'P(textureGather(t, vec2(0.5,0.5)))', 'P(textureGather(t, vec2(0.5,0.5), 1))', 'P(textureGather(t, vec2(0.5,0.5), 3))', 'P(textureGatherOffset(t, vec2(0.5,0.5), ivec2(1,-2), 0))', 'P(textureLodOffset(t, vec2(0.3,0.6), 0.0, ivec2(2,1)))', 'P(texelFetchOffset(t, ivec2(3,3), 0, ivec2(-1,2)))',
  'P(textureProjLod(t, vec3(0.6,1.2,2.0), 0.0))', 'P(textureProjLod(t, vec4(0.9,1.8,7.0,3.0), 0.0))', 'P(textureProj(t, vec3(0.6,1.2,2.0)))', 'P(textureProjGrad(t, vec3(0.6,1.2,2.0), vec2(0), vec2(0)))', 'uint(textureSize(t, 0).x*100 + textureSize(t, N(2)).y)', 'uint(textureQueryLevels(t))',
  'P(textureLod(ta, vec3(0.3,0.6,FN(2)), 0.0))', 'P(textureLod(ta, vec3(0.3,0.6,1.4), 0.0))', 'P(textureLod(ta, vec3(0.3,0.6,0.9999), 0.0))', 'P(textureLod(ta, vec3(0.3,0.6,9.0), 0.0))', 'P(texelFetch(ta, ivec3(2,2,N(1)), 0))', 'uint(textureSize(ta, 0).z)', 'P(textureGather(ta, vec3(0.5,0.5,1.0), 2))',
  'P(textureLod(tc, vec3(1.0,0.1,0.2), 0.0))', 'P(textureLod(tc, vec3(-0.1,-1.0,0.3), 0.0))', 'P(textureLod(tc, vec3(FN(0),0.0,FN(1)), 0.0))', 'uint(textureSize(tc, 0).y)',
  ('', 'P(pick(t, vec2(0.8, 0.2)))')], decl=TEX + 'vec4 pick(sampler2D s, vec2 at) { return textureLod(s, at, 0.0) + texelFetch(s, ivec2(0), 1) * 0.5; }\n')

comp('integer_textures', ['texture(u, vec2(0.3,0.6)).x + texture(u, vec2(0.3,0.6)).y * 1000u', 'texture(u, vec2(0.999, 0.001)).x', 'texture(u, vec2(1.3, -0.4)).x + texture(u, vec2(1.3, -0.4)).y * 1000u',
  'texture(u, vec2(FN(1)/8.0, FN(3)/8.0)).x', 'textureLod(u, vec2(0.45,0.55), 0.0).z', 'textureLodOffset(u, vec2(0.3,0.6), 0.0, ivec2(2,-1)).y', 'textureGrad(u, vec2(0.7,0.2), vec2(0), vec2(0)).w',
  'texture(sampler2D(tx, sm), vec2(0.3,0.6)).x > 0.0 ? packUnorm4x8(texture(sampler2D(tx, sm), vec2(0.3,0.6))) : 0u', 'texelFetch(u, ivec2(2,5), 0).y'],
  decl='layout(set=0, binding=8) uniform usampler2D u; layout(set=0, binding=3) uniform texture2D tx; layout(set=0, binding=3) uniform sampler sm;\n')

comp('std140_stores', ['B(b.s[N(2)].a)', 'B(b.s[1].t.x)', 'B(b.f[N(3)])', 'B(b.s[0].t.x + b.s[2].a)'], pre='  b.s[0] = S(FN(1), T(FN(2))); b.s[N(1)] = S(FN(3), T(FN(4))); b.s[2] = b.s[1]; float a[4] = float[4](FN(1), FN(2), FN(3), FN(5)); b.f = a; S all[3] = b.s; all[2].t.x += 1.0; b.s = all;',
  decl='struct T { float x; }; struct S { float a; T t; }; layout(std140, set=0, binding=5) buffer K { S s[3]; float f[4]; } b;\n')

comp('padded_stores', ['B(b.one.t.x + b.one.a)', 'B(b.two[N(1)].t.x)', 'B(b.one.t.x)'], pre='  b.one = S(FN(1), T(FN(2))); b.two[1] = b.one; S s = b.one; s.t.x += FN(3); b.one = s;',
  decl='struct T { float x; }; struct S { float a; T t; }; layout(std140, set=0, binding=5) buffer K { S one; S two[2]; } b;\n')

comp('std140_twice', ['B(u.one.m[1][1][0])', 'B(u.two[1].m[N(1)][1])', 'B(u.one.a[1])', 'B(u.two[0].a[N(1)])', 'uint(u.tail)'],
  decl='struct S { mat2 m[2]; float a[2]; }; layout(std140, set=0, binding=2) uniform U { S one; S two[2]; uint tail; } u;\n')

# SPIR-V 1.0, which glslang writes unless told otherwise, marks a storage block on its struct: here a uniform
# block and a storage block have the same members.
comp('alike_blocks', ['uint(u.v.x)', 'a.v.x'], env='vulkan1.0', decl='layout(std140, set=0, binding=2) uniform U { uvec4 v; } u; layout(std140, set=0, binding=5) buffer A { uvec4 v; } a;\n')

comp('large_conversions', ['uint(FN(3) * 1e9)', 'uint(FN(1) * 4294967040.0)', 'uint(int(-FN(1) * 2147483648.0))', 'uint(int(FN(1) * 2147483520.0))', 'uvec3(vec3(FN(3) * 1e9, FN(1) * 2147483904.0, FN(7))).x', 'uvec3(vec3(FN(3) * 1e9, FN(1) * 2147483904.0, FN(7))).y',
  'ivec2(vec2(-FN(3) * 5e8, FN(7))).x', 'B(float(in_[1] * 4294967295u))', 'B(float(int(in_[1]) * -2147483647))'])

VS = IO.replace('layout(set=0, binding=1, std430) buffer Out { uint o[]; };', '')
FULL = VS + '''layout(location=0) out vec2 uv; layout(location=1) flat out int inst; layout(location=2) flat out int vert;
void main() { int k = gl_VertexIndex - 3; vec2 p = vec2((k << 1) & 2, k & 2); uv = p; inst = gl_InstanceIndex; vert = gl_VertexIndex; gl_Position = vec4(p * 2.0 - 1.0, 0.5, 1.0); }
'''
def draw(name, frag, vert=FULL, **more):
    DRAW.append(dict(name=name, vert=vert, frag=VS + 'layout(set=0, binding=1, std430) buffer Out { uint o[]; };\n' + frag, **more))
IN = 'layout(location=0) in vec2 uv; layout(location=1) flat in int inst; layout(location=2) flat in int vert; layout(location=0) out vec4 color;\n'
# A block not declared readonly that the vertex shader only reads, as vertex pulling is often written.
draw('unwritten', IN + 'void main() { color = vec4(uv, 0, 1); if (ivec2(gl_FragCoord.xy) == ivec2(5,7)) { o[0] = uint(vert); o[1] = uint(uv.x*1000.0+0.5); } }',
  vert=VS.replace('readonly buffer In', 'buffer In') + 'layout(location=0) out vec2 uv; layout(location=1) flat out int inst; layout(location=2) flat out int vert;\nvoid main() { int k = gl_VertexIndex - 3; vec2 p = vec2((k << 1) & 2, k & 2); uv = p; inst = gl_InstanceIndex; vert = int(in_[21]); gl_Position = vec4(p * 2.0 - 1.0, 0.5, 1.0); }')
# A fragment shader may read fewer components than the vertex shader writes.
draw('narrowed', 'layout(location=0) in vec2 uv; layout(location=1) in float a; layout(location=2) flat in int k; layout(location=0) out vec4 color;\nvoid main() { float b = a; color = vec4(uv, b, 1); if (ivec2(gl_FragCoord.xy) == ivec2(5,7)) { o[0] = uint(uv.x*1000.0+0.5); o[1] = uint(uv[1]*1000.0+0.5); o[2] = uint(b*100.0+0.5); o[3] = uint(k); } }',
  vert=VS + 'layout(location=0) out vec4 uv; layout(location=1) out vec3 a; layout(location=2) flat out ivec2 k;\nvoid main() { int i = gl_VertexIndex - 3; vec2 p = vec2((i << 1) & 2, i & 2); uv = vec4(p, 7, 8); a = vec3(0.25, 9, 9); k = ivec2(41, 5); gl_Position = vec4(p * 2.0 - 1.0, 0.5, 1.0); }')
# What Direct3D shaders do for SV_VertexID and SV_InstanceID, which count from the draw's start.
draw('based', IN + 'void main() { color = vec4(uv, float(inst), 1); if (ivec2(gl_FragCoord.xy) == ivec2(5,7)) { o[0] = uint(inst); o[1] = uint(vert); o[2] = uint(uv.x*1000.0+0.5); } }', kind='draw0',
  vert='#extension GL_ARB_shader_draw_parameters : require\n' + VS + 'layout(location=0) out vec2 uv; layout(location=1) flat out int inst; layout(location=2) flat out int vert;\nvoid main() { int k = gl_VertexIndex - gl_BaseVertexARB; vec2 p = vec2((k << 1) & 2, k & 2); uv = p; inst = gl_InstanceIndex - gl_BaseInstanceARB; vert = gl_BaseVertexARB * 10 + gl_BaseInstanceARB + k; gl_Position = vec4(p * 2.0 - 1.0, 0.5, 1.0); }')
draw('fs_builtins', IN + '''void main() { ivec2 at = ivec2(gl_FragCoord.xy); color = vec4(float(at.x)/64.0, float(inst)/4.0, gl_FrontFacing ? 1.0 : 0.0, gl_FragCoord.z);
 if (at == ivec2(5,7)) { o[0] = uint(gl_FragCoord.x*1000.0); o[1] = uint(gl_FragCoord.y*1000.0); o[2] = uint(gl_FragCoord.w*1000.0); o[3] = uint(inst); o[4] = uint(vert); o[5] = uint(gl_FrontFacing); o[6] = uint(uv.x*1000.0+0.5); } }''')
draw('discard_deriv', IN + '''layout(set=0, binding=3) uniform sampler2D t;
void main() { if ((int(gl_FragCoord.x) + int(gl_FragCoord.y)*2) % 3 == N(0)) discard; float dx = dFdx(uv.x*64.0), dy = dFdy(uv.y*128.0), w = fwidth(uv.x*64.0 + uv.y*64.0);
 color = vec4(dx/4.0, dy/8.0, w/8.0, 1.0) + texture(t, uv*3.0)*0.001; }''')
draw('discard_loop', IN + '''void kill(int x) { for (int i = 0; i < 10; i++) { if (i == x) discard; } }
void main() { color = vec4(uv, 0, 1); switch (int(gl_FragCoord.x) / 16) { case 1: kill(3); break; case 2: if (uv.y > 0.5) discard; break; default: kill(100); } color.b = 1.0; }''')
draw('deriv_variants', IN + '''void main() { vec2 p = uv*uv*32.0; color = vec4(dFdxFine(p.x)/4.0, dFdyCoarse(p.y)/4.0, fwidthFine(p.x+p.y)/8.0, fwidthCoarse(p.x)/4.0 ) + vec4(dFdyFine(p.y), dFdxCoarse(p.x), 0, 0)*0.01; }''')
draw('helper_store', IN + '''layout(set=0, binding=5, std430) buffer A { uint a[]; };
void main() { if (ivec2(gl_FragCoord.xy) == ivec2(9)) discard; atomicAdd(a[0], 1u); if (ivec2(gl_FragCoord.xy) == ivec2(3)) o[0] = 33u; color = vec4(1); }''')
draw('frag_depth', IN + 'void main() { gl_FragDepth = uv.x; color = vec4(uv, gl_FragCoord.z, 1); }')
draw('early_return', IN + '''void main() { color = vec4(0); for (int i = 0; i < N(7); i++) { color.r += 0.1; if (float(i) > uv.x*7.0) return; color.g += 0.1; if (uv.y < 0.3) { color.b = 1.0; return; } } color.a = 1.0; }''')
draw('tex_implicit', IN + '''layout(set=0, binding=3) uniform sampler2D t; layout(set=0, binding=6) uniform sampler2DArray ta;
void main() { vec2 p = uv * (1.0 + float(int(gl_FragCoord.x)/32)*3.0); color = texture(t, p) * 0.5 + texture(t, uv, 2.0) * 0.25 + textureOffset(t, uv, ivec2(1,1))*0.125 + texture(ta, vec3(uv, uv.y*2.0))*0.125; }''')
draw('tex_nolod', IN + '''layout(set=0, binding=3) uniform sampler2D t;
void main() { vec2 p = uv * 4.0; if (gl_FragCoord.y > float(N(3)*10)) color = texture(t, p); else color = textureGrad(t, p, dFdx(p), dFdy(p)); if (N(1) == 1) for (int i = 0; i < N(2); i++) color += texture(t, p + float(i)*0.1)*0.01; }''')
draw('varyings', '''layout(location=0) in struct_ { vec2 a; flat int k; } v; layout(location=2) noperspective in vec3 n; layout(location=3) centroid in float c; layout(location=4) flat in mat3 m; layout(location=7) in float arr[3]; layout(location=10) flat in uvec2 u2;
layout(location=0) out vec4 color; void main() { color = vec4(v.a, n.x + c*0.1 + m[2][1]*0.01, arr[2] + float(v.k + int(u2.y))*0.01); }'''.replace('in struct_ { vec2 a; flat int k; } v', 'in V { vec2 a; flat int k; } v'),
  vert=VS + '''layout(location=0) out V { vec2 a; flat int k; } v; layout(location=2) noperspective out vec3 n; layout(location=3) centroid out float c; layout(location=4) flat out mat3 m; layout(location=7) out float arr[3]; layout(location=10) flat out uvec2 u2;
void main() { int k = gl_VertexIndex - 3; vec2 p = vec2((k << 1) & 2, k & 2); float w = 1.0 + p.x; v.a = p; v.k = N(3); n = vec3(p.y, 0, 0); c = p.x; m = mat3(float(gl_InstanceIndex)); for (int i=0;i<3;i++) arr[i] = p.x*0.1*float(i); u2 = uvec2(1, 2); gl_Position = vec4((p * 2.0 - 1.0)*w, 0.5*w, w); }''')
draw('clip_distance', 'layout(location=0) out vec4 color; void main() { color = vec4(1,0,0,1); }',
  vert=VS + 'out gl_PerVertex { vec4 gl_Position; float gl_PointSize; float gl_ClipDistance[2]; };\nvoid main() { int k = gl_VertexIndex - 3; vec2 p = vec2((k << 1) & 2, k & 2) * 2.0 - 1.0; gl_Position = vec4(p, 0.5, 1); gl_PointSize = 1.0; gl_ClipDistance[0] = p.x + 0.25; gl_ClipDistance[1] = 0.5 - p.y; }')
draw('vs_texture', 'layout(location=0) in vec4 c; layout(location=0) out vec4 color; void main() { color = c; }',
  vert=VS + 'layout(set=0, binding=3) uniform sampler2D t; layout(set=0, binding=2) uniform U { vec4 v[4]; } u; layout(location=0) out vec4 c;\nvoid main() { int k = gl_VertexIndex - 3; vec2 p = vec2((k << 1) & 2, k & 2) * 2.0 - 1.0; gl_Position = vec4(p, 0.5, 1); c = texture(t, vec2(0.4, 0.7)) + textureLod(t, vec2(0.4,0.7), 1.0) + u.v[gl_InstanceIndex & 3]*0.001; }')
draw('image_in_frag', IN + 'layout(set=0, binding=4, r32ui) uniform uimage2D img;\nvoid main() { ivec2 at = ivec2(gl_FragCoord.xy); imageAtomicAdd(img, at / 8, 1u); color = vec4(1); if (at == ivec2(0)) { o[0] = 1u; } }')
draw('point_coord', 'layout(location=0) out vec4 color; void main() { color = vec4(gl_PointCoord, gl_PointCoord.x, 1); }', kind='points',
  vert=VS + 'void main() { int k = gl_VertexIndex - 3; gl_PointSize = 1.0; gl_Position = vec4((vec2(k % 8, k / 8) + 0.5) / 4.0 - 1.0, 0.5, 1); }')
