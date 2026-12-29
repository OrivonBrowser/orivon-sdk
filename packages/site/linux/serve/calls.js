// @ts-check
// Which functions of a module are called, or have their address taken, and from where. A program built for fork() exports
// every function it was linked with, so a name in it says nothing about whether anything uses it.

/** @typedef {{ names: Map<number, string>, callers: Map<number, Set<number>> }} Calls `-1` calls from the table. */

class Cursor {
  /** @param {Uint8Array} bytes */
  constructor (bytes) { this.bytes = bytes; this.at = 8 }
  byte () {
    const value = this.bytes[this.at++]
    if (value === undefined) throw new Error('the module ends too soon')
    return value
  }

  number () {
    let value = 0
    for (let shift = 0; shift < 70; shift += 7) {
      const next = this.byte()
      value += (next & 127) * 2 ** shift
      if (next < 128) return value
    }
    throw new Error('a number that does not end')
  }

  name () {
    const length = this.number()
    return new TextDecoder().decode(this.bytes.subarray(this.at, this.at += length))
  }

  skip (/** @type {number} */ numbers) { while (numbers-- > 0) this.number() }
  memarg () { const align = this.number(); if (align & 64) this.number(); this.number() }
  // A reference type written in full names its heap type after it. A block type may be a type's number, of any length.
  type () {
    let lead = this.byte()
    if (lead === 0x63 || lead === 0x64) this.number()
    else while (lead >= 128) lead = this.byte()
  }
}

/** Reads past one instruction; answers the function it names, if it names one. */
function instruction (/** @type {Cursor} */ c) {
  const op = c.byte()
  if (op === 0x10 || op === 0x12 || op === 0xd2) return c.number()
  if (op >= 0x28 && op <= 0x3e) c.memarg()
  else if (op === 0xfe) { if (c.number() === 3) c.byte(); else c.memarg() } else if (op === 0xfc) {
    const code = c.number()
    if (code === 8 || code === 10 || code === 12 || code === 14) c.skip(2)
    else if (code > 7) c.skip(1)
  } else if (op === 0xfd) {
    const code = c.number()
    if (code <= 11 || code === 92 || code === 93) c.memarg()
    else if (code === 12 || code === 13) c.at += 16
    else if (code >= 21 && code <= 34) c.at += 1
    else if (code >= 84 && code <= 91) { c.memarg(); c.at += 1 }
  } else if (op === 0xfb) throw new Error('an instruction this does not read')
  else if (op === 0x02 || op === 0x03 || op === 0x04 || op === 0x06) c.type()
  else if (op === 0x0e) c.skip(c.number() + 1)
  else if (op === 0x11 || op === 0x13) c.skip(2)
  else if (op === 0x1c) { for (let n = c.number(); n > 0; n--) c.type() } else if (op === 0x1f) {
    c.type()
    for (let n = c.number(); n > 0; n--) c.skip(c.byte() < 2 ? 2 : 1)
  } else if (op === 0x43) c.at += 4
  else if (op === 0x44) c.at += 8
  else if ([0x07, 0x08, 0x09, 0x0c, 0x0d, 0x14, 0x15, 0x18, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x3f, 0x40, 0x41, 0x42, 0xd0, 0xd5, 0xd6].includes(op)) c.skip(1)
  return undefined
}

/**
 * The references to each function of `wanted`, by the names the module exports or names them by. Throws on a module it
 * cannot read.
 * @param {Uint8Array} bytes @param {(name: string) => boolean} wanted @returns {Calls}
 */
export function calls (bytes, wanted) {
  const c = new Cursor(bytes)
  /** @type {Map<number, string>} */
  const names = new Map()
  /** @type {Map<number, Set<number>>} */
  const callers = new Map()
  let imported = 0
  /** @type {number[]} */
  const table = []
  /** @type {{ at: number, end: number } | undefined} */
  let code
  while (c.at < bytes.length) {
    const id = c.byte()
    const end = c.number() + c.at
    if (end > bytes.length) throw new Error('a section past the end')
    if (id === 2) {
      for (let n = c.number(); n > 0; n--) {
        c.name(); c.name()
        const kind = c.byte()
        if (kind === 0) { c.number(); imported++ } else if (kind === 1) { c.type(); const flags = c.number(); c.skip(flags & 1 ? 2 : 1) } else if (kind === 2) { const flags = c.number(); c.skip(flags & 1 ? 2 : 1) } else if (kind === 3) { c.type(); c.byte() } else { c.byte(); c.number() }
      }
    } else if (id === 7) {
      for (let n = c.number(); n > 0; n--) {
        const name = c.name()
        const kind = c.byte()
        const index = c.number()
        if (kind === 0) names.set(index, name)
      }
    } else if (id === 9) {
      for (let n = c.number(); n > 0; n--) {
        const flags = c.number()
        if (flags === 2 || flags === 6) c.number()
        if ((flags & 1) === 0) { while (bytes[c.at] !== 0x0b) instruction(c); c.at++ }
        if (flags & 3) c.byte()
        for (let entries = c.number(); entries > 0; entries--) {
          if (flags & 4) { while (bytes[c.at] !== 0x0b) { const named = instruction(c); if (named !== undefined) table.push(named) } c.at++ } else table.push(c.number())
        }
      }
    } else if (id === 10) code = { at: c.at, end }
    else if (id === 0 && c.name() === 'name') {
      while (c.at < end) {
        const sub = c.byte()
        const next = c.number() + c.at
        if (sub === 1) for (let n = c.number(); n > 0; n--) { const index = c.number(); names.set(index, c.name()) }
        c.at = next
      }
    }
    c.at = end
  }
  const targets = new Set([...names].filter(([, name]) => wanted(name)).map(([index]) => index))
  const note = (/** @type {number} */ target, /** @type {number} */ from) => {
    if (!targets.has(target)) return
    callers.set(target, (callers.get(target) ?? new Set()).add(from))
  }
  for (const index of table) note(index, -1)
  if (targets.size > 0 && code !== undefined) {
    c.at = code.at
    const count = c.number()
    for (let n = 0; n < count; n++) {
      const end = c.number() + c.at
      for (let locals = c.number(); locals > 0; locals--) { c.number(); c.type() }
      while (c.at < end) {
        const named = instruction(c)
        if (named !== undefined) note(named, imported + n)
      }
      // What was read wrong in one body is not carried into the next.
      c.at = end
    }
  }
  return { names, callers }
}
