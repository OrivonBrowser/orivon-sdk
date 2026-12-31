// gen.mjs > cases.h: the GLSL 1.10 and 1.20 language and state, one program a case. A case draws over the frame and the
// probe prints its centre pixel; Mesa says what it must be.
const cases = []
const V = (body, decls = '') => `#version 120\n${decls}void main() {\n  ${body}\n}\n`
const FS = (body, decls = '') => V(body, decls)
/** A fragment case: `body` sets gl_FragColor. */
const f = (id, body, decls = '', opt = {}) => cases.push({ id, vs: opt.vs ?? null, fs: FS(body, decls), mode: opt.mode ?? 0 })
/** A vertex and a fragment case. */
const vf = (id, vs, fs, opt = {}) => cases.push({ id, vs, fs, mode: opt.mode ?? 0 })
const out = (e) => `gl_FragColor = ${e};`
const scalar = (e) => out(`vec4(${e}) * 0.125`)

// Implicit conversions of GLSL 1.20: int where float is wanted.
f('convert/init', 'float x = 1; vec2 v = vec2(x); x = x * 3; x += 1; ' + scalar('x + v.y'))
f('convert/binary', 'float a = 0.5; float x = a + 1; x = 2 * x; x = x / 4; x = x - 1; ' + scalar('x + 2'))
f('convert/vector', 'vec3 v = vec3(0.25, 0.5, 0.75); v = v * 2; v += 1; v = 3 - v; ' + out('vec4(v / 4, 1)'))
f('convert/compare', 'float a = 2.5; bool b = a > 2; bool c = 3 >= a; bool d = a == 2.5; bool e = a != 2; ' + out('vec4(float(b), float(c), float(d), float(e))'))
f('convert/intvar', 'int i = 3; float x = i; x += i * 0.5; vec2 v = vec2(i) * i; ' + scalar('x + v.x * 0.1'))
f('convert/ivec', 'ivec3 i = ivec3(1, 2, 3); vec3 v = i; v += i; ' + out('vec4(v / 8, 1)'))
f('convert/builtin', 'float a = pow(2, 3); float b = max(0, 0.5); float c = min(1, b); float d = clamp(b, 0, 1); float e = mod(a, 3); ' + out('vec4(a / 16, b + c, d, e / 4)'))
f('convert/builtin2', 'float a = sqrt(16); float b = abs(-3); float c = mix(1, 3, 0.5); float d = step(1, 0.5) + smoothstep(0, 2, 1); ' + out('vec4(a / 8, b / 8, c / 4, d)'))
f('convert/builtinvec', 'vec2 v = max(vec2(0.25, 0.75), 0) + min(vec2(1, 2), 1) + clamp(vec2(3, 4), 0, 1); float l = length(ivec2(3, 4)); float d = dot(vec2(1, 2), ivec2(2, 1)); ' + out('vec4(v / 4, l / 8, d / 8)'))
f('convert/ternary', 'float a = true ? 1 : 0.5; float b = false ? 0.25 : 0; vec2 v = vec2(a, b) * (a > 0 ? 2 : 1); ' + out('vec4(v / 4, a, 1)'))
f('convert/return', scalar('half_(3) + one()'), 'float one() { return 1.0; }\nfloat half_(float x) { return x / 2; }\n')
f('convert/params', 'float x = 0; add(x, 2); ' + scalar('x + pick(1, 2) + pick(1.5, 0.5)'), 'void add(inout float a, const in float b) { a += b; }\nfloat pick(float a, float b) { return a * 2 + b; }\nint pick(int a) { return a; }\n')
f('convert/overload', scalar('which(1) + which(1.5) * 2'), 'float which(int a) { return 1.0; }\nfloat which(float a) { return 2.0; }\n')
f('convert/array', 'float a[3]; a[0] = 1; a[1] = 2; a[2] = a[0] + a[1]; int i = 2; vec4 v[2]; v[1] = vec4(1); v[1].x = 2; v[1][2] = 3; ' + scalar('a[i] + v[1].x + v[1].z'))
f('convert/struct', 's t = s(1, vec2(2, 3), 4); t.a += 1; t.b.x *= 2; ' + scalar('t.a + t.b.x + t.b.y + float(t.n)'), 'struct s { float a; vec2 b; int n; };\n')
f('convert/uniform', scalar('u * 2 + float(n) + ui.x + c'), 'uniform float u;\nuniform int n;\nuniform ivec2 ui;\nconst float c = 1;\n')
f('convert/global', scalar('g + k[1] + w.y'), 'float g = 1;\nconst float k[2] = float[2](1, 2);\nconst vec2 w = vec2(1, 2) * 2;\n')
f('convert/define', 'float x = TWO * 0.5 + N * 0.25; for (int i = 0; i < N; i++) x += STEP(i); ' + scalar('x'), '#define TWO 2\n#define N 3\n#define STEP(i) (float(i) * 2)\n')
f('convert/builtinstate', 'float a = gl_FragCoord.x > 0 ? 1 : 0; vec4 c = gl_Color * 2; ' + scalar('a + c.r + gl_FrontMaterial.shininess / 16 + gl_LightSource[0].spotExponent + 1'))
f('convert/boolint', 'int i = int(2.75); int j = int(true); bool b = bool(0.5); bool c = bool(0); float x = float(b) + float(c) * 2 + float(i) * 4 + float(j); ' + out('vec4(x / 16, float(ivec3(vec3(1.5, -1.5, 3.9)).z) / 8, float(bvec2(1, 0).y), float(int(-1.75)) + 1.0)'))
f('convert/intops', 'int i = 7; int j = i / 2; int k = i - j * 2; i++; ++j; i += j; i *= 2; ' + out('vec4(float(i) / 64.0, float(j) / 8.0, float(k) / 2.0, float(-7 / 2) + 4.0) / 2'))
f('convert/texture', out('texture2D(t, gl_FragCoord.xy / 32) * 1 + texture2D(t, vec2(0, 1))'), 'uniform sampler2D t;\n')
f('convert/swizzle', 'vec4 v = vec4(1, 2, 3, 4); v.xy = v.zw * 2; v.z += 1; v.wz = vec2(1, 0); ' + out('v / 8'))
f('convert/matrix', 'mat3 m = mat3(2); m[1][0] = 1; mat2 n = mat2(1, 2, 3, 4) * 2; vec3 v = m * vec3(1, 1, 1); n += 1; ' + out('vec4(v.x, v.y, n[1][0], n[0][0]) / 8'))

f('lang/join', scalar('NAME(2) + NAME( 3 ) + CAT(va, lue) + BOTH + P(x, 1) + vec_(2, 4).y'), '#define NAME(n) name##n\n#define CAT(a, b) a ## b\n#define BOTH na##me2\n#define P(a, b) a##_##b\n#define vec_(n, m) CAT(vec, n) (m)\nconst float name2 = 1.0;\nconst float name3 = 2.0;\nconst float value = 3.0;\nconst float x_1 = 1.0;\n')

// Language.
f('lang/loopuniform', 'float s = 0.0; for (int i = 0; i < n; i++) s += 1.0; ' + scalar('s'), 'uniform int n;\n')
f('lang/loopwhile', 'int i = 0; float s = 0.0; while (float(i) < gl_FragCoord.x / 4.0) { i++; if (i == 2) continue; if (i > 6) break; s += 1.0; } do { s += 0.5; i--; } while (i > 0); ' + scalar('s'))
f('lang/loopfloat', 'float s = 0.0; for (float x = 0.0; x < gl_FragCoord.x / 8.0; x += 0.5) s += 1.0; ' + scalar('s'))
f('lang/uniformindex', scalar('a[n] + v[n] + m[1][n]'), 'uniform int n;\nvarying vec2 q;\nconst float a[4] = float[4](1.0, 2.0, 3.0, 4.0);\nconst vec4 v = vec4(1.0, 2.0, 3.0, 4.0);\nconst mat4 m = mat4(2.0);\n')
f('lang/arraycons', 'float a[] = float[](1.0, 2.0, 3.0); vec2 b[2] = vec2[2](vec2(1.0), vec2(2.0)); int n = a.length() + b.length(); ' + scalar('a[2] + b[1].x + float(n)'))
f('lang/arrayparam', 'float a[3] = float[3](1.0, 2.0, 3.0); ' + scalar('sum(a)'), 'float sum(float a[3]) { return a[0] + a[1] + a[2]; }\n')
f('lang/structeq', scalar('float(s(1.0) == s(1.0)) + float(s(1.0) != s(2.0)) * 2.0'), 'struct s { float a; };\n')
f('lang/keywords', 'float sample = 0.25; float smooth = 0.5; vec2 layout = vec2(0.125); float patch = 1.0; float uint = 0.5; ' + out('vec4(sample + active, smooth, layout.x + common, patch * uint * filter_.x)'), 'uniform float active;\nuniform float common;\nuniform vec2 filter_;\n')
f('lang/texturename', out('texture2D(texture, gl_FragCoord.xy / 32.0)'), 'uniform sampler2D texture;\n')
f('lang/ownnames', scalar('transpose_(2.0) + round_(1.5) + trunc_ + fma + modf'), 'uniform float fma;\nuniform float modf;\nfloat round_(float x) { return floor(x + 0.5); }\nfloat transpose_(float x) { return x; }\nconst float trunc_ = 1.0;\n')
f('lang/redefine', scalar('round(1.5) + trunc(2.5) + sign_ + inverse(2.0) + min3(3.0, 2.0, 1.0)'), 'float round(float x) { return floor(x + 0.5); }\nfloat trunc(float x) { return floor(x); }\nfloat inverse(float x) { return 1.0 / x; }\nfloat min3(float a, float b, float c) { return min(a, min(b, c)); }\nconst float sign_ = 1.0;\n')
f('lang/samplerloop', 'vec4 c = vec4(0.0); for (int i = 0; i < 2; i++) c += texture2D(ts[i], vec2(0.1)); ' + out('c * 0.5'), 'uniform sampler2D ts[2];\n')
f('lang/preprocessor', '#ifdef GL_ES\n  float x = 0.25;\n#else\n  float x = 0.75;\n#endif\n  ' + out('vec4(x, float(__VERSION__) / 200.0, float(__LINE__) / 32.0, 1.0)'))
f('lang/fragdata', 'gl_FragData[0] = vec4(0.25, 0.5, 0.75, 1.0);')
f('lang/discard', 'if (gl_FragCoord.x > 8.0) discard; ' + out('vec4(1.0)'))
f('lang/centroid', out('vec4(q, 0.0, 1.0)'), 'centroid varying vec2 q;\n', { vs: V('q = vec2(0.25, 0.5); gl_Position = gl_Vertex;', 'centroid varying vec2 q;\n') })
f('lang/invariant', out('vec4(q, 0.0, 1.0)'), 'invariant varying vec2 q;\n', { vs: V('q = vec2(0.25, 0.5); gl_Position = gl_Vertex;', 'invariant varying vec2 q;\ninvariant gl_Position;\n') })
f('lang/version110', 'float x = 0.5; ' + out('vec4(x)'))
cases.at(-1).fs = cases.at(-1).fs.replace('#version 120\n', '#version 110\n')
f('lang/noversion', out('vec4(0.5)'))
cases.at(-1).fs = cases.at(-1).fs.replace('#version 120\n', '')
// What the preprocessor and the conversions must leave as GLSL 1.20 means it.
f('more/structarray', scalar('s[0].a + s[1].b.y + float(s[1].n)'), 'struct t { float a; vec2 b; int n; };\nuniform t s[2];\n')
f('more/uniformarray', scalar('a[0] + a[1] + v[1].x + float(k[2])'), 'uniform float a[2];\nuniform vec2 v[2];\nuniform int k[3];\n')
f('more/outparams', 'float x; vec2 v; two(x, v); ' + scalar('x + v.x + v.y'), 'void two(out float a, out vec2 b) { a = 1; b = vec2(2, 3); }\n')
f('more/nested', scalar('outer(2)'), 'float inner(float x) { if (x > 1) return x * 2; return 1.0; }\nfloat outer(float x) { return inner(inner(x)) / 2; }\n')
f('more/constructors', 'mat4 m = mat4(2); mat3 n = mat3(m); vec4 v = vec4(mat2(1, 2, 3, 4)); vec3 w = vec3(v); ' + scalar('n[2][2] + v.w + w.z'))
f('more/constexpr', 'float a[N * 2]; a[N] = 2; const int M = N + 1; float b[M]; b[M - 1] = 1; ' + scalar('a[N] + b[2]'), 'const int N = 2;\n')
f('more/nestedif', '#if defined(A) || (B > 1 && !defined C)\nfloat x = 2;\n#else\nfloat x = 1;\n#endif\n#ifndef A\nx += 1;\n#endif\n' + scalar('x'), '#define B 2\n')
f('more/redefmacro', scalar('F(2) + G'), '#define F(x) float(x)\n#define G F(3)\n#undef F\n#define F(x) (float(x) * 0.5)\n')
f('more/comments', '/* int x = 1; */ float x = 2; // float y = 1;\n' + scalar('x /* * 2 */ + 1'))
f('more/unary', 'int i = 2; float x = -i + 1.5; x = +i * -x; ' + scalar('abs(x)'))
f('more/compound', 'vec3 v = vec3(1); int i = 2; v *= i; v -= 1; v /= i; v.yz += i; ' + out('vec4(v / 4, 1)'))
f('more/fragfunctions', scalar('length(dFdx(gl_FragCoord.xy)) + fwidth(gl_FragCoord.x) + sign(-2) + 3'))
f('more/extension', out('vec4(0.5)'), '#extension GL_ARB_draw_buffers : enable\n#extension GL_ARB_shader_texture_lod : enable\n#pragma optimize(off)\n')
f('more/globalinit', scalar('g + h'), 'const vec2 c = vec2(1, 2);\nfloat g = c.x + 1;\nfloat h = max(c.y, 1);\n')
// The assembly programs of ARB_vertex_program and ARB_fragment_program go through the same conversion.
cases.push({ id: 'arb/programs', mode: 15, vs: '!!ARBvp1.0\nATTRIB p = vertex.position;\nMOV result.position, p;\nMOV result.color, program.local[0];\nEND\n', fs: '!!ARBfp1.0\nPARAM k = { 0.5, 1.0, 1.0, 1.0 };\nTEMP t;\nTEX t, fragment.position, texture[0], 2D;\nMUL t, t, {0.0, 0.0, 0.0, 0.0};\nMAD result.color, fragment.color, k, t;\nEND\n' })
// A program while the alpha test is on: its fragment stage is made again with the test.
f('alphatest/converted', 'float x = 1; ' + out('vec4(x, 0.5, 0, x * 0.5)'), '', { mode: 16 })
f('alphatest/macro', 'OUT = vec4(1, 0.5, 0, 0.75);', '#define OUT gl_FragColor\n', { mode: 16 })
f('alphatest/discarded', out('vec4(1.0, 1.0, 1.0, 0.25)'), '', { mode: 16 })
// The language of OpenGL ES 2 given to desktop GL.
vf('es100/both', '#version 100\nattribute vec4 a_p;\nvarying mediump vec4 c;\nvoid main() { gl_Position = vec4(0.0, 0.0, 0.0, 1.0); gl_PointSize = 16.0; c = a_p; }\n', '#version 100\nprecision mediump float;\nvarying mediump vec4 c;\nvoid main() { gl_FragColor = vec4(0.25, 0.5, 0.75, 1.0) + c * 0.0; }\n', { mode: 2 })
f('es100/fixed-vertex', 'gl_FragColor = vec4(0.25, 0.5, 0.75, 1.0);')
cases.at(-1).fs = '#version 100\nprecision mediump float;\nvoid main() { gl_FragColor = vec4(0.25, 0.5, 0.75, 1.0); }\n'
for (const n of [1, 2, 3, 4]) for (const t of ['float', 'vec2', 'vec3', 'vec4']) f(`noise${n}(${t})`, `${n === 1 ? 'float' : 'vec' + n} r = noise${n}(${t}(0.5)); ` + scalar(n === 1 ? 'r + 2.0' : 'r.x + r.y + 2.0'))

// Functions GLSL 1.20 has and OpenGL ES 2 has not.
for (const [c, r] of [[2, 2], [3, 3], [4, 4], [2, 3], [3, 2], [2, 4], [4, 2], [3, 4], [4, 3]]) {
  const t = c === r ? `mat${c}` : `mat${c}x${r}`; const tt = c === r ? t : `mat${r}x${c}`
  const fill = (n) => Array.from({ length: c * r }, (_, i) => ((i * n % 7) / 8).toFixed(3)).join(', ')
  const flat = (name, cc, rr) => { const p = []; for (let i = 0; i < cc; i++) for (let j = 0; j < rr; j++) p.push(`${name}[${i}][${j}]`); return `vec4(${[0, 1, 2, 3].map((k) => p.filter((_, x) => x % 4 === k).map((s, x) => x ? `${s} * ${(0.4 ** x).toFixed(4)}` : s).join(' + ') || '0.0').join(', ')})` }
  f(`${t}/construct`, `${t} a = ${t}(${fill(3)}); ${t} b = ${t}(0.5); ` + out(flat('a', c, r) + ' * 0.5 + ' + flat('b', c, r) + ' * 0.25'))
  f(`${t}/outerProduct`, `${t} m = outerProduct(a, b); ` + out(flat('m', c, r)), `uniform vec${r} a;\nuniform vec${c} b;\n`)
  f(`${t}/transpose`, `${t} a = ${t}(${fill(3)}); ${tt} m = transpose(a); ` + out(flat('m', r, c)))
  f(`${t}/matrixCompMult`, `${t} a = ${t}(${fill(3)}); ${t} b = ${t}(${fill(5)}); ${t} m = matrixCompMult(a, b); ` + out(flat('m', c, r)))
  f(`${t}/multiply`, `${t} a = ${t}(${fill(3)}); vec${r} u = a * vec${c}(0.5); vec${c} w = vec${r}(0.5) * a; mat${c} q = ${tt}(${fill(5)}) * a; ` + out(`vec4(u.x, w.y, q[0][0], q[1][1]) * 0.5`))
  f(`${t}/uniform`, out(flat('m', c, r)), `uniform ${t} m;\n`)
}
f('mat2x2/spelling', 'mat2x2 a = mat2x2(1.0); mat3x3 b = mat3x3(1.0); mat4x4 c = mat4x4(1.0); ' + out('vec4(a[0][0], b[1][1], c[2][2], c[0][1]) * 0.5'))

// Built-in uniforms and constants. State: see glsl.c.
const show = (id, expr, type = 'vec4') => f(id, type === 'float' ? out(`vec4(${expr}) * 0.25 + 0.5`) : type === 'vec3' ? out(`vec4(${expr}, 0.0) * 0.25 + 0.5`) : out(`(${expr}) * 0.25 + 0.5`))
for (const p of ['S', 'T', 'R', 'Q']) { show(`gl_EyePlane${p}`, `gl_EyePlane${p}[0]`); show(`gl_ObjectPlane${p}`, `gl_ObjectPlane${p}[0]`); show(`gl_EyePlane${p}[1]`, `gl_EyePlane${p}[1]`) }
show('gl_ClipPlane', 'gl_ClipPlane[0]'); show('gl_ClipPlane[2]', 'gl_ClipPlane[2]'); show('gl_TextureEnvColor', 'gl_TextureEnvColor[0]'); show('gl_TextureEnvColor[1]', 'gl_TextureEnvColor[1]')
show('gl_Point.size', 'gl_Point.size / 8.0', 'float'); show('gl_Point.sizeMin', 'gl_Point.sizeMin', 'float'); show('gl_Point.sizeMax', 'min(gl_Point.sizeMax, 2.0)', 'float'); show('gl_Point.fadeThresholdSize', 'gl_Point.fadeThresholdSize / 4.0', 'float')
for (const n of ['Constant', 'Linear', 'Quadratic']) show(`gl_Point.distance${n}Attenuation`, `gl_Point.distance${n}Attenuation`, 'float')
for (const n of ['emission', 'ambient', 'diffuse', 'specular']) { show(`gl_FrontMaterial.${n}`, `gl_FrontMaterial.${n}`); show(`gl_BackMaterial.${n}`, `gl_BackMaterial.${n}`) }
show('gl_BackMaterial.shininess', 'gl_BackMaterial.shininess / 64.0', 'float')
for (const n of ['ambient', 'diffuse', 'specular', 'position', 'halfVector']) show(`gl_LightSource.${n}`, `gl_LightSource[1].${n}`)
show('gl_LightSource.spotDirection', 'gl_LightSource[1].spotDirection', 'vec3')
for (const n of ['spotExponent', 'spotCutoff', 'spotCosCutoff', 'constantAttenuation', 'linearAttenuation', 'quadraticAttenuation']) show(`gl_LightSource.${n}`, `gl_LightSource[1].${n}${n === 'spotCutoff' ? ' / 90.0' : n === 'spotExponent' ? ' / 16.0' : ''}`, 'float')
for (const n of ['ambient', 'diffuse', 'specular']) { show(`gl_FrontLightProduct.${n}`, `gl_FrontLightProduct[1].${n}`); show(`gl_BackLightProduct.${n}`, `gl_BackLightProduct[1].${n}`) }
show('gl_FrontLightModelProduct.sceneColor', 'gl_FrontLightModelProduct.sceneColor'); show('gl_BackLightModelProduct.sceneColor', 'gl_BackLightModelProduct.sceneColor'); show('gl_LightModel.ambient', 'gl_LightModel.ambient')
for (const n of ['color']) show(`gl_Fog.${n}`, 'gl_Fog.color'); show('gl_Fog.density', 'gl_Fog.density', 'float'); show('gl_Fog.start', 'gl_Fog.start', 'float'); show('gl_Fog.end', 'gl_Fog.end / 4.0', 'float'); show('gl_Fog.scale', 'gl_Fog.scale', 'float')
for (const n of ['near', 'far', 'diff']) show(`gl_DepthRange.${n}`, `gl_DepthRange.${n}`, 'float')
show('gl_NormalScale', 'gl_NormalScale', 'float'); show('gl_NormalMatrix', 'vec3(gl_NormalMatrix[0][0], gl_NormalMatrix[0][1], gl_NormalMatrix[1][1])', 'vec3')
for (const m of ['ModelView', 'Projection', 'ModelViewProjection', 'Texture']) for (const s of ['', 'Inverse', 'Transpose', 'InverseTranspose']) { const n = `gl_${m}Matrix${s}`; const e = m === 'Texture' ? `${n}[1]` : n; show(n, `vec4(${e}[0][0], ${e}[1][0], ${e}[0][1], ${e}[3][0])`) }
const loopTex = 'float s = 0.0; for (int i = 0; i < gl_MaxTextureCoords; i++) s += gl_TextureEnvColor[i].b; '
f('gl_TextureEnvColor/loop', loopTex + scalar('s'))
f('gl_ClipPlane/loop', 'vec4 s = vec4(0.0); for (int i = 0; i < gl_MaxClipPlanes; i++) s += gl_ClipPlane[i]; ' + out('s * 0.25 + 0.5'))
f('gl_LightSource/loop', 'vec4 s = vec4(0.0); for (int i = 0; i < 3; i++) s += gl_LightSource[i].diffuse; ' + out('s * 0.25'))
for (const [n, min] of [['gl_MaxLights', 8], ['gl_MaxClipPlanes', 6], ['gl_MaxTextureUnits', 2], ['gl_MaxTextureCoords', 2], ['gl_MaxVertexAttribs', 16], ['gl_MaxVertexUniformComponents', 512], ['gl_MaxVaryingFloats', 32], ['gl_MaxVertexTextureImageUnits', 0], ['gl_MaxCombinedTextureImageUnits', 2], ['gl_MaxTextureImageUnits', 2], ['gl_MaxFragmentUniformComponents', 64], ['gl_MaxDrawBuffers', 1]]) f(n, `float a[${n} >= 0 ? 1 : 2]; a[0] = 1.0; ` + out(`vec4(float(${n} >= ${min}), a[0], 0.0, 1.0)`))

// Fragment inputs and outputs.
f('gl_FrontFacing/back', out('vec4(float(gl_FrontFacing), 0.5, 0.0, 1.0)'), '', { mode: 1 })
f('gl_FrontFacing/front', out('vec4(float(gl_FrontFacing), 0.5, 0.0, 1.0)'))
f('gl_PointCoord', out('vec4(gl_PointCoord, 0.0, 1.0)'), '', { mode: 2 })
f('gl_FragDepth/less', 'gl_FragDepth = 0.25; ' + out('vec4(0.0, 1.0, 0.0, 1.0)'), '', { mode: 3 })
f('gl_FragDepth/more', 'gl_FragDepth = 0.75; ' + out('vec4(0.0, 1.0, 0.0, 1.0)'), '', { mode: 3 })
f('gl_FragCoord', out('vec4(gl_FragCoord.xy / 32.0, gl_FragCoord.z, gl_FragCoord.w * 0.5)'))

// Vertex stage.
const col = 'gl_FragColor = gl_Color;'
vf('ftransform', V('gl_Position = ftransform(); gl_FrontColor = vec4(0.25, 0.5, 0.75, 1.0);'), FS(col), { mode: 4 })
vf('gl_ClipVertex/out', V('gl_Position = gl_Vertex; gl_ClipVertex = gl_ModelViewMatrix * gl_Vertex; gl_FrontColor = vec4(1.0);'), FS(col), { mode: 5 })
vf('gl_ClipPlane/fixed-vertex', null, FS('gl_FragColor = gl_Color;'), { mode: 5 })
vf('gl_FrontColor/back', V('gl_Position = gl_Vertex; gl_FrontColor = vec4(1.0, 0.0, 0.0, 1.0); gl_BackColor = vec4(0.0, 1.0, 0.0, 1.0);'), FS(col), { mode: 6 })
vf('gl_SecondaryColor', V('gl_Position = gl_Vertex; gl_FrontColor = vec4(0.25); gl_FrontSecondaryColor = vec4(0.0, 0.5, 0.0, 0.0);'), FS('gl_FragColor = gl_Color + gl_SecondaryColor;'))
vf('gl_FogFragCoord', V('gl_Position = gl_Vertex; gl_FogFragCoord = 0.75;'), FS(out('vec4(gl_FogFragCoord)')))
vf('gl_TexCoord/loop', V('gl_Position = gl_Vertex; for (int i = 0; i < 3; i++) gl_TexCoord[i] = vec4(float(i) * 0.25);', 'varying vec4 gl_TexCoord[3];\n'), FS('vec4 s = vec4(0.0); for (int i = 0; i < 3; i++) s += gl_TexCoord[i]; ' + out('s'), 'varying vec4 gl_TexCoord[3];\n'))
vf('gl_TexCoord/plain', V('gl_Position = gl_Vertex; gl_TexCoord[0] = gl_MultiTexCoord0; gl_TexCoord[1] = gl_TextureMatrix[1] * gl_MultiTexCoord1;'), FS(out('gl_TexCoord[0] * 0.5 + gl_TexCoord[1] * 0.25')))
vf('attributes/builtin', V('gl_Position = gl_ModelViewProjectionMatrix * gl_Vertex; vec3 n = gl_NormalMatrix * gl_Normal; gl_FrontColor = vec4(n * 0.5 + 0.5, gl_FogCoord + gl_SecondaryColor.r) * 0.5 + gl_Color * 0.25 + gl_MultiTexCoord0 * 0.25;'), FS(col), { mode: 4 })
vf('attributes/generic', V('gl_Position = gl_Vertex; gl_FrontColor = vec4(a, b.x, 1.0);', 'attribute vec2 a;\nattribute vec3 b;\n'), FS(col))
vf('varyings/matrix', V('gl_Position = gl_Vertex; m = mat3x2(0.25); v[0] = 0.25; v[1] = 0.5; s = 0.125;', 'varying mat3x2 m;\nvarying float v[2];\nvarying float s;\n'), FS(out('vec4(m[0][0], v[0], v[1], s + m[1][1])'), 'varying mat3x2 m;\nvarying float v[2];\nvarying float s;\n'))
vf('vertex/textureLod', V('gl_Position = gl_Vertex; gl_FrontColor = texture2DLod(t, vec2(0.6, 0.1), 0.0);', 'uniform sampler2D t;\n'), FS(col))
vf('vertex/noise', V('gl_Position = gl_Vertex; gl_FrontColor = vec4(noise1(0.5) + 0.5);'), FS(col))

// Fixed vertex stage with a program's fragment stage, and the other way round.
f('mixed/fragment-only', out('gl_Color * 0.5 + gl_TexCoord[0] * 0.25 + gl_SecondaryColor + gl_FogFragCoord * 0.1'), '', { mode: 4 })
vf('mixed/vertex-only-lit', V('gl_Position = ftransform(); gl_FrontColor = vec4(0.5, 0.25, 0.125, 1.0); gl_TexCoord[0] = vec4(0.6, 0.1, 0.0, 1.0);'), null, { mode: 7 })
vf('mixed/vertex-only-fog', V('gl_Position = ftransform(); gl_FrontColor = vec4(1.0); gl_FogFragCoord = 1.0;'), null, { mode: 8 })

// Textures of GLSL 1.20.
f('texture2D/bias', out('texture2D(t, vec2(0.6, 0.1), 1.0)'), 'uniform sampler2D t;\n')
f('texture2DProj', out('texture2DProj(t, vec3(1.2, 0.2, 2.0)) * 0.5 + texture2DProj(t, vec4(1.2, 0.2, 0.0, 2.0)) * 0.5'), 'uniform sampler2D t;\n')
f('texture1D', out('texture1D(t, 0.6)'), 'uniform sampler1D t;\n', { mode: 9 })
f('textureCube', out('textureCube(t, vec3(1.0, 0.1, 0.1))'), 'uniform samplerCube t;\n', { mode: 10 })
f('texture3D', out('texture3D(t, vec3(0.6, 0.1, 0.5))'), 'uniform sampler3D t;\n', { mode: 11 })
for (const [n, e] of [['shadow2D', 'shadow2D(t, vec3(0.5, 0.5, 0.25)) * 0.5 + shadow2D(t, vec3(0.5, 0.5, 0.75)) * 0.25'], ['shadow2DProj', 'shadow2DProj(t, vec4(1.0, 1.0, 0.5, 2.0)) * 0.5 + 0.25']]) f(n, out(e), 'uniform sampler2DShadow t;\n', { mode: 12 })
f('shadow1D', out('shadow1D(t, vec3(0.5, 0.0, 0.25)) * 0.5 + 0.25'), 'uniform sampler1DShadow t;\n', { mode: 13 })
f('texture2DRect', out('texture2DRect(t, vec2(2.5, 0.5))'), '#extension GL_ARB_texture_rectangle : enable\nuniform sampler2DRect t;\n', { mode: 14 })

const text = (s) => s === null ? 'NULL' : s.split('\n').filter(Boolean).map((l) => `"${l}\\n"`).join(' ')
console.log('/* Generated by gen.mjs. */')
console.log('static const struct { const char *id, *vs, *fs; int mode; } glsl_cases[] = {')
for (const c of cases) console.log(`  { "${c.id}", ${text(c.vs)}, ${text(c.fs)}, ${c.mode} },`)
console.log('};')
