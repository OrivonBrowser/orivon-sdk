// Signatures of D-Bus values: parsing and the limits the specification sets.

export interface Type { code: string, items: Type[] }   // a: [element], r: fields, e: [key, value]

export class WireError extends Error {}

const BASIC = 'ybnqiuxtdhsog'
const MAX_DEPTH = 32

function one (text: string, at: number, arrays: number, structs: number): [Type, number] {
  const code = text[at]
  if (code === undefined) throw new WireError('signature ends inside a type')
  if (BASIC.includes(code) || code === 'v') return [{ code, items: [] }, at + 1]
  if (code === 'a') {
    if (arrays >= MAX_DEPTH) throw new WireError('arrays nested too deep')
    if (text[at + 1] === '{') {
      const [key, after] = one(text, at + 2, arrays + 1, structs)
      if (!BASIC.includes(key.code)) throw new WireError('dictionary key is not a basic type')
      const [value, end] = one(text, after, arrays + 1, structs)
      if (text[end] !== '}') throw new WireError('dictionary entry has not two types')
      return [{ code: 'a', items: [{ code: 'e', items: [key, value] }] }, end + 1]
    }
    const [item, end] = one(text, at + 1, arrays + 1, structs)
    return [{ code: 'a', items: [item] }, end]
  }
  if (code === '(') {
    if (structs >= MAX_DEPTH) throw new WireError('structures nested too deep')
    const items: Type[] = []
    let next = at + 1
    while (text[next] !== ')') {
      const [item, end] = one(text, next, arrays, structs + 1)
      items.push(item)
      next = end
    }
    if (items.length === 0) throw new WireError('empty structure')
    return [{ code: 'r', items }, next + 1]
  }
  throw new WireError(`unknown type code ${JSON.stringify(code)}`)
}

const cache = new Map<string, readonly Type[]>()

/** The complete types a signature lists. */
export function parseSignature (text: string): readonly Type[] {
  const kept = cache.get(text)
  if (kept !== undefined) return kept
  if (text.length > 255) throw new WireError('signature longer than 255')
  const types: Type[] = []
  for (let at = 0; at < text.length;) {
    const [type, end] = one(text, at, 0, 0)
    types.push(type)
    at = end
  }
  if (cache.size < 512) cache.set(text, types)
  return types
}

export function alignment (code: string): number {
  switch (code) {
    case 'y': case 'g': case 'v': return 1
    case 'n': case 'q': return 2
    case 'b': case 'i': case 'u': case 'h': case 's': case 'o': case 'a': return 4
    default: return 8   // x t d r e
  }
}

export const isObjectPath = (path: string): boolean => path === '/' || /^(\/[A-Za-z0-9_]+)+$/.test(path)
const ELEMENT = '[A-Za-z_][A-Za-z0-9_]*'
export const isInterfaceName = (name: string): boolean => name.length <= 255 && new RegExp(`^${ELEMENT}(\\.${ELEMENT})+$`).test(name)
export const isMemberName = (name: string): boolean => name.length <= 255 && new RegExp(`^${ELEMENT}$`).test(name)
export const isUniqueName = (name: string): boolean => name.length <= 255 && /^:[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/.test(name)
export const isWellKnownName = (name: string): boolean => name.length <= 255 && /^[A-Za-z_-][A-Za-z0-9_-]*(\.[A-Za-z_-][A-Za-z0-9_-]*)+$/.test(name)
export const isBusName = (name: string): boolean => isUniqueName(name) || isWellKnownName(name)
