// gen-glsl.mjs > gl/glsl-cases.h: one fragment shader for every overload of section 8 of the GLSL 1.20 specification
// (textures apart) and for its built-in constants and state. A shader writes its result scaled into a colour; glsl.c
// prints the pixel, and Mesa says what it must be.
const sizes = { float: 1, vec2: 2, vec3: 3, vec4: 4, int: 1, ivec2: 2, ivec3: 3, ivec4: 4, bool: 1, bvec2: 2, bvec3: 3, bvec4: 4, mat2: 4, mat3: 9, mat4: 16 }
const literal = [0.3, 0.7, -0.45, 0.9, 0.15, -0.8, 0.55, 0.25]
const value = (type, n) => {
  const count = sizes[type] ?? columns(type) * rows(type)
  const at = (i) => literal[(n * 3 + i) % literal.length]
  const parts = Array.from({ length: count }, (_, i) => {
    if (type.startsWith('i')) return String(Math.round(at(i) * 5))
    if (type.startsWith('b')) return at(i) > 0.2 ? 'true' : 'false'
    return at(i).toFixed(2)
  })
  return count === 1 ? parts[0] : `${type}(${parts.join(', ')})`
}
const columns = (t) => Number(t.match(/^mat(\d)/)?.[1] ?? 1)
const rows = (t) => Number(t.match(/^mat\dx(\d)/)?.[1] ?? columns(t))

const cases = []
/** `body` leaves its answer in r, of type `out`. */
function add (id, decls, body, out) {
  let show
  if (out.startsWith('mat')) {
    const parts = []
    for (let c = 0; c < columns(out); c++) for (let r = 0; r < rows(out); r++) parts.push(`r[${c}][${r}]`)
    show = `vec4(${[0, 1, 2, 3].map((i) => parts.filter((_, k) => k % 4 === i).map((p, k) => k ? `${p}*${(0.37 ** k).toFixed(3)}` : p).join(' + ') || '0.0').join(', ')})`
  } else if (out.startsWith('b')) show = sizes[out] === 1 ? 'vec4(float(r))' : `vec4(vec${sizes[out]}(r)${', 0.0'.repeat(4 - sizes[out])})`
  else if (out.startsWith('i')) show = sizes[out] === 1 ? 'vec4(float(r) / 8.0)' : `vec4(vec${sizes[out]}(r) / 8.0${', 0.0'.repeat(4 - sizes[out])})`
  else show = sizes[out] === 1 ? 'vec4(r)' : sizes[out] === 4 ? 'r' : `vec4(r${', 0.0'.repeat(4 - sizes[out])})`
  cases.push({ id, source: `#version 120\n${decls}void main() {\n  ${out} r;\n  ${body}\n  gl_FragColor = ${show} * 0.25 + 0.5;\n}\n` })
}

const gen = ['float', 'vec2', 'vec3', 'vec4']
function call (name, params, out, only) {
  const generic = params.concat(out).some((p) => p === 'genType')
  const types = only ?? (generic ? gen : [null])
  for (const t of types) {
    const real = params.map((p) => p === 'genType' ? t : p)
    const result = out === 'genType' ? t : out
    const decls = real.map((p, i) => `uniform ${p} a${i};\n`).join('')
    // Constant inputs through variables, so that no compiler folds them away differently.
    const lines = real.map((p, i) => `${p} v${i} = ${value(p, i)};`)
    add(`${name}(${real.join(',')})`, '', `${lines.join(' ')} r = ${name}(${real.map((_, i) => `v${i}`).join(', ')});`, result)
  }
}
for (const n of ['radians', 'degrees', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'exp', 'log', 'exp2', 'log2', 'sqrt', 'inversesqrt', 'abs', 'sign', 'floor', 'ceil', 'fract', 'normalize']) call(n, ['genType'], 'genType')
call('atan', ['genType', 'genType'], 'genType')
call('pow', ['genType', 'genType'], 'genType')
for (const n of ['mod', 'min', 'max']) { call(n, ['genType', 'genType'], 'genType'); call(n, ['genType', 'float'], 'genType') }
call('clamp', ['genType', 'genType', 'genType'], 'genType'); call('clamp', ['genType', 'float', 'float'], 'genType')
call('mix', ['genType', 'genType', 'genType'], 'genType'); call('mix', ['genType', 'genType', 'float'], 'genType')
call('step', ['genType', 'genType'], 'genType'); call('step', ['float', 'genType'], 'genType')
call('smoothstep', ['genType', 'genType', 'genType'], 'genType'); call('smoothstep', ['float', 'float', 'genType'], 'genType')
call('length', ['genType'], 'float'); call('distance', ['genType', 'genType'], 'float'); call('dot', ['genType', 'genType'], 'float')
call('cross', ['vec3', 'vec3'], 'vec3')
call('faceforward', ['genType', 'genType', 'genType'], 'genType'); call('reflect', ['genType', 'genType'], 'genType'); call('refract', ['genType', 'genType', 'float'], 'genType')
for (const m of ['mat2', 'mat3', 'mat4', 'mat2x3', 'mat3x2', 'mat2x4', 'mat4x2', 'mat3x4', 'mat4x3']) {
  call('matrixCompMult', [m, m], m)
  call('outerProduct', [`vec${rows(m)}`, `vec${columns(m)}`], m)
  call('transpose', [`mat${rows(m)}x${columns(m)}`.replace(/mat(\d)x\1/, 'mat$1')], m)
}
for (const n of ['lessThan', 'lessThanEqual', 'greaterThan', 'greaterThanEqual', 'equal', 'notEqual']) for (const v of ['vec2', 'vec3', 'vec4', 'ivec2', 'ivec3', 'ivec4']) call(n, [v, v], `bvec${sizes[v]}`)
for (const n of ['equal', 'notEqual']) for (const v of ['bvec2', 'bvec3', 'bvec4']) call(n, [v, v], v)
for (const v of ['bvec2', 'bvec3', 'bvec4']) { call('any', [v], 'bool'); call('all', [v], 'bool'); call('not', [v], v) }
for (const n of ['dFdx', 'dFdy', 'fwidth']) add(`${n}(float)`, '', `r = ${n}(gl_FragCoord.x * 0.5 + gl_FragCoord.y * 0.25);`, 'float')
for (const t of gen) add(`noise1(${t})`, '', `${t} v = ${value(t, 0)}; r = noise1(v) * 0.0;`, 'float')

// Constants and uniform state.
for (const c of ['gl_MaxLights', 'gl_MaxClipPlanes', 'gl_MaxTextureUnits', 'gl_MaxTextureCoords', 'gl_MaxVertexAttribs', 'gl_MaxVertexUniformComponents', 'gl_MaxVaryingFloats', 'gl_MaxVertexTextureImageUnits', 'gl_MaxCombinedTextureImageUnits', 'gl_MaxTextureImageUnits', 'gl_MaxFragmentUniformComponents', 'gl_MaxDrawBuffers']) add(c, '', `r = float(${c} >= 1) ;`, 'float')
for (const [name, expr, type] of [
  ['gl_ModelViewMatrix', 'gl_ModelViewMatrix', 'mat4'], ['gl_ProjectionMatrix', 'gl_ProjectionMatrix', 'mat4'], ['gl_ModelViewProjectionMatrix', 'gl_ModelViewProjectionMatrix', 'mat4'],
  ['gl_TextureMatrix', 'gl_TextureMatrix[0]', 'mat4'], ['gl_NormalMatrix', 'gl_NormalMatrix', 'mat3'], ['gl_ModelViewMatrixInverse', 'gl_ModelViewMatrixInverse', 'mat4'],
  ['gl_ProjectionMatrixInverse', 'gl_ProjectionMatrixInverse', 'mat4'], ['gl_ModelViewProjectionMatrixInverse', 'gl_ModelViewProjectionMatrixInverse', 'mat4'], ['gl_TextureMatrixInverse', 'gl_TextureMatrixInverse[0]', 'mat4'],
  ['gl_ModelViewMatrixTranspose', 'gl_ModelViewMatrixTranspose', 'mat4'], ['gl_ProjectionMatrixTranspose', 'gl_ProjectionMatrixTranspose', 'mat4'], ['gl_ModelViewProjectionMatrixTranspose', 'gl_ModelViewProjectionMatrixTranspose', 'mat4'], ['gl_TextureMatrixTranspose', 'gl_TextureMatrixTranspose[0]', 'mat4'],
  ['gl_ModelViewMatrixInverseTranspose', 'gl_ModelViewMatrixInverseTranspose', 'mat4'], ['gl_ProjectionMatrixInverseTranspose', 'gl_ProjectionMatrixInverseTranspose', 'mat4'], ['gl_ModelViewProjectionMatrixInverseTranspose', 'gl_ModelViewProjectionMatrixInverseTranspose', 'mat4'], ['gl_TextureMatrixInverseTranspose', 'gl_TextureMatrixInverseTranspose[0]', 'mat4'],
  ['gl_NormalScale', 'gl_NormalScale', 'float'], ['gl_DepthRange.near', 'gl_DepthRange.near', 'float'], ['gl_DepthRange.far', 'gl_DepthRange.far', 'float'], ['gl_DepthRange.diff', 'gl_DepthRange.diff', 'float'],
  ['gl_ClipPlane', 'gl_ClipPlane[0]', 'vec4'], ['gl_Point.size', 'gl_Point.size / 8.0', 'float'], ['gl_Point.sizeMin', 'gl_Point.sizeMin', 'float'], ['gl_Point.distanceConstantAttenuation', 'gl_Point.distanceConstantAttenuation', 'float'], ['gl_Point.fadeThresholdSize', 'gl_Point.fadeThresholdSize', 'float'],
  ['gl_FrontMaterial.diffuse', 'gl_FrontMaterial.diffuse', 'vec4'], ['gl_BackMaterial.ambient', 'gl_BackMaterial.ambient', 'vec4'], ['gl_FrontMaterial.shininess', 'gl_FrontMaterial.shininess / 64.0', 'float'],
  ['gl_LightSource.diffuse', 'gl_LightSource[0].diffuse', 'vec4'], ['gl_LightSource.position', 'gl_LightSource[0].position', 'vec4'], ['gl_LightSource.halfVector', 'gl_LightSource[0].halfVector', 'vec4'], ['gl_LightSource.spotCosCutoff', 'gl_LightSource[0].spotCosCutoff', 'float'], ['gl_LightSource.spotDirection', 'gl_LightSource[0].spotDirection', 'vec3'],
  ['gl_LightModel.ambient', 'gl_LightModel.ambient', 'vec4'], ['gl_FrontLightModelProduct.sceneColor', 'gl_FrontLightModelProduct.sceneColor', 'vec4'], ['gl_BackLightModelProduct.sceneColor', 'gl_BackLightModelProduct.sceneColor', 'vec4'], ['gl_FrontLightProduct.diffuse', 'gl_FrontLightProduct[0].diffuse', 'vec4'], ['gl_BackLightProduct.ambient', 'gl_BackLightProduct[0].ambient', 'vec4'],
  ['gl_TextureEnvColor', 'gl_TextureEnvColor[0]', 'vec4'], ['gl_EyePlaneS', 'gl_EyePlaneS[0]', 'vec4'], ['gl_EyePlaneT', 'gl_EyePlaneT[0]', 'vec4'], ['gl_EyePlaneR', 'gl_EyePlaneR[0]', 'vec4'], ['gl_EyePlaneQ', 'gl_EyePlaneQ[0]', 'vec4'],
  ['gl_ObjectPlaneS', 'gl_ObjectPlaneS[0]', 'vec4'], ['gl_ObjectPlaneT', 'gl_ObjectPlaneT[0]', 'vec4'], ['gl_ObjectPlaneR', 'gl_ObjectPlaneR[0]', 'vec4'], ['gl_ObjectPlaneQ', 'gl_ObjectPlaneQ[0]', 'vec4'],
  ['gl_Fog.color', 'gl_Fog.color', 'vec4'], ['gl_Fog.density', 'gl_Fog.density', 'float'], ['gl_Fog.start', 'gl_Fog.start', 'float'], ['gl_Fog.end', 'gl_Fog.end / 4.0', 'float'], ['gl_Fog.scale', 'gl_Fog.scale', 'float'],
  ['gl_FragCoord', 'vec2(gl_FragCoord.xy / 32.0)', 'vec2'], ['gl_FrontFacing', 'float(gl_FrontFacing)', 'float']
]) add(name, '', `r = ${expr};`, type)

const text = (s) => s.split('\n').filter(Boolean).map((l) => `"${l}\\n"`).join(' ')
console.log('/* Generated by gen-glsl.mjs. */')
console.log('static const struct { const char *id, *source; } glsl_cases[] = {')
for (const c of cases) console.log(`  { "${c.id}", ${text(c.source)} },`)
console.log('};')
