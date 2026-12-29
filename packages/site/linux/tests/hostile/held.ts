// What a server still holds: the size of every list, map and set that can be reached from it, by the path to it.
export function held (root: object, skip: RegExp = /^$/): Map<string, number> {
  const sizes = new Map<string, number>()
  const seen = new Set<unknown>()
  const walk = (value: unknown, path: string, depth: number): void => {
    if (value === null || typeof value !== 'object' || seen.has(value) || depth > 8 || skip.test(path)) return
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || value instanceof SharedArrayBuffer || value instanceof WebAssembly.Memory) return
    seen.add(value)
    const entries: [string, unknown][] = value instanceof Map ? [...value.values()].map(v => ['*', v]) : value instanceof Set ? [...value].map(v => ['*', v])
      : Array.isArray(value) ? value.map(v => ['*', v]) : Object.entries(value)
    if (value instanceof Map || value instanceof Set) sizes.set(path, (sizes.get(path) ?? 0) + value.size)
    else if (Array.isArray(value)) sizes.set(path, (sizes.get(path) ?? 0) + value.length)
    for (const [key, child] of entries) walk(child, `${path}.${key}`, depth + 1)
  }
  walk(root, '', 0)
  return sizes
}

/** The lists that are longer now than they were. */
export function grown (before: Map<string, number>, after: Map<string, number>): string[] {
  return [...after].filter(([path, size]) => size > (before.get(path) ?? 0)).map(([path, size]) => `${path} ${before.get(path) ?? 0} -> ${size}`)
}
