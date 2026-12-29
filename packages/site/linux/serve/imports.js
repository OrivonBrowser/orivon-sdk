// @ts-check
// What a module imports, read from its bytes: compiling it to ask would need the Node that runs the build to know every
// proposal the program was built with.
const KINDS = ['function', 'table', 'memory', 'global', 'tag']

/** @returns {{ module: string, name: string, kind: string }[]} Throws on bytes that are no module. */
export function imports (/** @type {Uint8Array} */ bytes) {
  const text = new TextDecoder()
  let at = 8
  const byte = () => {
    const value = bytes[at++]
    if (value === undefined) throw new Error('not a WebAssembly module: it ends too soon')
    return value
  }
  const number = () => {
    for (let value = 0, shift = 0; shift < 70; shift += 7) {
      const next = byte()
      value += (next & 127) * 2 ** shift
      if (next < 128) return value
    }
    throw new Error('not a WebAssembly module: a number that does not end')
  }
  const name = () => {
    const length = number()
    if (at + length > bytes.length) throw new Error('not a WebAssembly module: a name past the end')
    return text.decode(bytes.subarray(at, at += length))
  }
  // A reference type written in full names its heap type after it.
  const type = () => { const lead = byte(); if (lead === 0x63 || lead === 0x64) number() }
  const limits = () => { const flags = number(); number(); if (flags & 1) number(); if (flags & 8) number() }
  if (bytes.length < 8 || text.decode(bytes.subarray(0, 4)) !== '\0asm') throw new Error('not a WebAssembly module')
  while (at < bytes.length) {
    const id = byte()
    const size = number()
    if (at + size > bytes.length) throw new Error('not a WebAssembly module: a section runs past the end')
    if (id !== 2) { at += size; continue }
    const found = []
    for (let count = number(); count > 0; count--) {
      const module = name()
      const field = name()
      const kind = byte()
      if (kind === 0) number()
      else if (kind === 1) { type(); limits() } else if (kind === 2) limits()
      else if (kind === 3) { type(); byte() } else if (kind === 4) { byte(); number() } else throw new Error(`not a WebAssembly module: an import of kind ${kind}`)
      found.push({ module, name: field, kind: /** @type {string} */ (KINDS[kind]) })
    }
    return found
  }
  return []
}
