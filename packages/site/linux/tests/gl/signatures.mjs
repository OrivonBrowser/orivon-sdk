// The type of each function in a module's table, for the two calls the C library makes through reflection
// (reflect_signature and call_dynamic), which a JavaScript Table cannot say by itself.
const KINDS = { 0x7f: 0, 0x7e: 1, 0x7d: 2, 0x7c: 3 }

export function signatures (bytes) {
  let at = 8
  const u = () => { let v = 0, shift = 0, b; do { b = bytes[at++]; v |= (b & 0x7f) << shift; shift += 7 } while (b & 0x80); return v >>> 0 }
  const skipName = () => { const n = u(); at += n }
  const types = [], functions = [], table = new Map()
  const limits = () => { const flags = u(); u(); if (flags & 1) u() }
  while (at < bytes.length) {
    const id = bytes[at++], size = u(), end = at + size
    if (id === 1) for (let n = u(); n > 0; n--) { at++; const params = Array.from({ length: u() }, () => KINDS[bytes[at++]]); const results = Array.from({ length: u() }, () => KINDS[bytes[at++]]); types.push({ params, results }) }
    else if (id === 2) for (let n = u(); n > 0; n--) { skipName(); skipName(); const kind = bytes[at++]; if (kind === 0) functions.push(u()); else if (kind === 1) { at++; limits() } else if (kind === 2) limits(); else if (kind === 3) at += 2; else { at++; u() } }
    else if (id === 3) for (let n = u(); n > 0; n--) functions.push(u())
    else if (id === 9) {
      // Segments of the plain kind: an offset and function indices.
      for (let n = u(); n > 0; n--) {
        if (u() !== 0 || bytes[at++] !== 0x41) break
        let offset = u(); at++
        for (let k = u(); k > 0; k--) table.set(offset++, types[functions[u()]])
      }
    }
    at = end
  }
  return table
}
