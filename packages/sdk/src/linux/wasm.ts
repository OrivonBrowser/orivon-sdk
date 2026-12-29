// What a module asks of its host, read from its bytes (compiling it would need a Node that knows every feature it uses): a
// program built with Orivon's C library imports `wasix` calls or its memory, one built for plain WASI neither.

export type WasmKind = 'wasix' | 'wasi' | 'other'

const MEMORY = 2

/** The kind of the module `bytes`; `other` for what is no module, or one that cannot be read. */
export function wasmKind (bytes: Uint8Array): WasmKind {
  if (bytes.length < 8 || [0, 97, 115, 109].some((byte, at) => bytes[at] !== byte)) return 'other'
  let at = 8
  const byte = (): number => {
    const value = bytes[at++]
    if (value === undefined) throw new Error('ends too soon')
    return value
  }
  const number = (): number => {
    for (let value = 0, shift = 0; shift < 70; shift += 7) {
      const next = byte()
      value += (next & 127) * 2 ** shift
      if (next < 128) return value
    }
    throw new Error('a number that does not end')
  }
  const name = (): string => {
    const length = number()
    if (at + length > bytes.length) throw new Error('a name past the end')
    return new TextDecoder().decode(bytes.subarray(at, at += length))
  }
  // A reference type written in full names its heap type after it.
  const type = (): void => { const lead = byte(); if (lead === 0x63 || lead === 0x64) number() }
  const limits = (): void => { const flags = number(); number(); if (flags & 1) number(); if (flags & 8) number() }
  try {
    while (at < bytes.length) {
      const id = byte()
      const size = number()
      if (at + size > bytes.length) return 'other'
      if (id !== 2) { at += size; continue }
      let wasix = false
      for (let count = number(); count > 0; count -= 1) {
        const module = name()
        name()
        const kind = byte()
        if (module.startsWith('wasix') || kind === MEMORY) wasix = true
        if (kind === 0) number()
        else if (kind === 1) { type(); limits() } else if (kind === 2) limits()
        else if (kind === 3) { type(); byte() } else if (kind === 4) { byte(); number() } else return 'other'
      }
      return wasix ? 'wasix' : 'wasi'
    }
  } catch {
    return 'other'
  }
  return 'wasi'
}
