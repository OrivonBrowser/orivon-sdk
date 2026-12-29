// What ESSL 1.00 allows and ESSL 3.00 refuses, in a shader carried over: a name 3.00 keeps to itself, a function of
// the shader's own under a built-in's name, and a global set from what is no constant.

// Words of ESSL 3.00 that are ordinary names in 1.00. A uniform, attribute or varying keeps its name, which the
// program asks for: such a shader is refused by the compiler, which says why.
const RESERVED = 'sample smooth layout patch centroid shared readonly writeonly restrict coherent resource partition active common subroutine noperspective uint uvec2 uvec3 uvec4 flat'.split(' ')
// Built-ins that 3.00 has and 1.00 has not: a shader's own of the name is only renamed.
const NEW = 'round roundEven trunc inverse determinant transpose outerProduct sinh cosh tanh asinh acosh atanh modf isnan isinf texture textureProj textureLod textureGrad textureSize texelFetch'.split(' ')
// Built-ins of 1.00, which a shader may overload: theirs is renamed, and the built-in's forms stand beside it.
const G = ['float', 'vec2', 'vec3', 'vec4']
const OLD: Record<string, string[]> = {
  pow: ['G,G'], step: ['G,G', 'float,G'], mod: ['G,G', 'G,float'], min: ['G,G', 'G,float'], max: ['G,G', 'G,float'],
  clamp: ['G,G,G', 'G,float,float'], mix: ['G,G,G', 'G,G,float'], smoothstep: ['G,G,G', 'float,float,G'], atan: ['G', 'G,G'], reflect: ['G,G'],
  ...Object.fromEntries('radians degrees sin cos tan asin acos exp log exp2 log2 sqrt inversesqrt abs sign floor ceil fract normalize'.split(' ').map(n => [n, ['G']])),
}

const uncommented = (source: string): string => source.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))

function ownFunctions (source: string): { text: string, head: string[] } {
  const defined = new Map<string, Set<string>>()
  for (const [, type, name, params] of source.matchAll(/\b([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s*\(([^()]*)\)\s*[{;]/g)) {
    if (type === 'return' || type === 'else' || !(NEW.includes(name as string) || Object.hasOwn(OLD, name as string))) continue
    const sign = (params as string).split(',').map(p => p.replace(/\b(?:in|out|inout|const|highp|mediump|lowp|void)\b/g, ' ').trim().split(/[\s[]/)[0]).filter(Boolean).join()
    defined.set(name as string, (defined.get(name as string) ?? new Set()).add(sign))
  }
  let text = source
  const head: string[] = []
  for (const [name, own] of defined) {
    text = text.replace(new RegExp(`(?<![.\\w])${name}(?=\\s*\\()`, 'g'), `orivon_own_${name}`)
    for (const shape of OLD[name] ?? []) {
      for (const [n, type] of G.entries()) {
        const types = shape.split(',').map(t => t === 'G' ? type : t)
        if (own.has(types.join()) || (n === 0 && shape.startsWith('float,'))) continue
        own.add(types.join())
        head.push(`highp ${type} orivon_own_${name} (${types.map((t, i) => `highp ${t} p${i}`).join(', ')}) { return ${name}(${types.map((_, i) => `p${i}`).join(', ')}); }`)
      }
    }
  }
  return { text, head }
}

/** `float a = 1.0 / size.x;` outside every function: declared so, and set where main begins. */
function lateGlobals (source: string): string {
  const uniforms = new Set([...source.matchAll(/\buniform\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+([^;]+);/g)].flatMap(m => (m[1] as string).split(',').map(n => n.trim().split(/[\s[]/)[0] as string)))
  const main = /\bvoid\s+main\s*\(\s*(?:void)?\s*\)\s*\{/.exec(source)
  if (main === null) return source
  let depth = 0, start = 0, at = 0, out = ''
  const later: string[] = []
  for (let i = 0; i < main.index; i++) {
    const c = source[i]
    if (c === '{') depth++
    else if (c === '}') { if (--depth === 0) start = i + 1 }
    else if (c === '\n' && /^\s*#/.test(source.slice(start, i))) start = i + 1
    else if (c === ';' && depth === 0) {
      const made = /^(\s*(?:(?:highp|mediump|lowp)\s+)?(?:float|int|bool|[ib]?vec[234]|mat[234])\s+)([A-Za-z_]\w*\s*=[\s\S]*)$/.exec(source.slice(start, i))
      if (made !== null) {
        let moved = false
        // Each declarator by itself: commas inside brackets are an initializer's own.
        const names = (made[2] as string).split(/,(?![^(]*\))/).map(one => {
          const [name = '', ...rest] = one.split('=')
          const value = rest.join('=').trim()
          if (![...value.matchAll(/(?<![.\w])[A-Za-z_]\w*(?!\w|\s*\()/g)].some(m => uniforms.has(m[0]))) return one
          moved = true
          uniforms.add(name.trim())
          later.push(`${name.trim()} = ${value};`)
          return name.trimEnd()
        })
        if (moved) { out += source.slice(at, start) + `${made[1] as string}${names.join()}`; at = i }
      }
      start = i + 1
    }
  }
  if (later.length === 0) return source
  const body = main.index + main[0].length
  return out + source.slice(at, body) + ' ' + later.join(' ') + source.slice(body)
}

/** The source made ready for ESSL 3.00, and what to declare before it. */
export function ready (source: string): { text: string, head: string[] } {
  let text = lateGlobals(uncommented(source))
  for (const word of RESERVED) {
    const named = new RegExp(`(?<![.\\w])${word}(?!\\w)`, 'g')
    if (!named.test(text) || new RegExp(`\\b(?:uniform|attribute|varying)\\b[^;]*(?<![.\\w])${word}(?!\\w)\\s*[;,[]`).test(text)) continue
    // `centroid varying` and `invariant` stay what they are.
    text = text.replace(new RegExp(`(?<![.\\w])${word}(?!\\w)(?!\\s+(?:varying|in|out)\\b)`, 'g'), `orivon_w_${word}`)
  }
  return ownFunctions(text)
}
