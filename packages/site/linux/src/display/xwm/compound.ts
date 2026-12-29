// ICCCM's COMPOUND_TEXT, what Xlib writes a title in (XmbSetWMName) when Latin-1 cannot hold it: ISO 2022 escapes that
// put a character set in the lower or upper half, and stretches of UTF-8. A set this does not know reads as U+FFFD.

/** The final byte of `ESC - F`: the part of ISO 8859 that takes the upper half. */
const PARTS: Record<string, string> = {
  A: '1', B: '2', C: '3', D: '4', F: '7', G: '6', H: '8', L: '5', M: '9', V: '10', Y: '13', _: '14', b: '15', f: '16'
}
/** The final byte of `ESC $ ( F` and `ESC $ ) F`: a set of two bytes a character. */
const PAIRS: Record<string, string> = { A: 'gbk', B: 'euc-jp', C: 'euc-kr' }

const decode = (label: string, bytes: Uint8Array): string => new TextDecoder(label).decode(bytes)

/** One character a byte, without spreading them into a call: a long run would overflow the stack. */
const single = (bytes: Uint8Array): string => {
  let out = ''
  for (let at = 0; at < bytes.length; at += 4096) out += String.fromCharCode(...bytes.subarray(at, at + 4096))
  return out
}

export function compoundText (data: Uint8Array): string {
  let low: string | undefined // a two-byte set in the lower half; ASCII when undefined
  let high = 'iso-8859-1'
  let highWide = false
  let out = ''
  let at = 0
  while (at < data.length) {
    const byte = data[at] ?? 0
    if (byte === 0x1b) {
      let end = at + 1
      while (end < data.length && (data[end] ?? 0) >= 0x20 && (data[end] ?? 0) <= 0x2f) end++
      const middle = single(data.subarray(at + 1, end))
      const last = String.fromCharCode(data[end] ?? 0)
      at = end + 1
      if (middle === '%' && last === 'G') {
        const from = at
        while (at < data.length && !(data[at] === 0x1b && data[at + 1] === 0x25 && data[at + 2] === 0x40)) at++
        out += decode('utf-8', data.subarray(from, at))
        at += 3
      } else if (middle === '%/') {
        // An extended segment names its own encoding: its length is told, what it holds is not read.
        // A length byte has its high bit set; one that has not must never take the reader backwards.
        const length = (((data[at] ?? 128) - 128) * 128) + ((data[at + 1] ?? 128) - 128)
        at = Math.min(data.length, at + 2 + Math.max(0, length))
        out += '\ufffd'
      } else if (middle === '-') { high = `iso-8859-${PARTS[last] ?? '1'}`; highWide = false }
      else if (middle === '$)') { high = PAIRS[last] ?? 'utf-8'; highWide = true }
      else if (middle === '$(' || middle === '$') low = PAIRS[last] ?? 'utf-8'
      else if (middle === '(') low = undefined
      continue
    }
    const upper = byte >= 0xa0
    const wide = upper ? highWide : low !== undefined && byte > 0x20
    let end = at
    // A run of one half: a two-byte set is decoded as its EUC form, which has both bytes high.
    while (end < data.length && data[end] !== 0x1b && ((data[end] ?? 0) >= 0xa0) === upper && (upper || (low !== undefined && (data[end] ?? 0) > 0x20) === wide)) end++
    const run = data.subarray(at, end)
    if (upper) out += decode(high, run)
    else if (wide) out += decode(low as string, run.map(b => b | 0x80))
    else out += single(run)
    at = end
  }
  return out
}

/** ICCCM's STRING from UTF-8 bytes: a letter Latin-1 has no place for reads as "?". */
export const latin1Of = (utf8: Uint8Array): Uint8Array => {
  const text = new TextDecoder().decode(utf8)
  const out = new Uint8Array(text.length)
  let length = 0
  for (let at = 0; at < text.length; at++) {
    const code = text.codePointAt(at) ?? 63
    if (code > 0xffff) at++
    out[length++] = code < 256 ? code : 63
  }
  return out.subarray(0, length)
}
