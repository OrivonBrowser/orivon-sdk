// The addresses a style sheet loads, found by a small scanner that reads past comments and strings: every `url(...)` and the string of an
// `@import`. It misses what a scanner this small cannot see: a string in `image-set(...)` or in any other function, an address written
// with escapes (`\2f`), and a style sheet a script builds at run time. It never reads a string that is not an address, and a comment never.

export interface CssAddress {
  address: string
  /** Where it is written, as an offset into the text. */
  at: number
  /** Whether an `@import` names it, which loads a style sheet and not a file the sheet shows. */
  imported: boolean
}

const IMPORT = /@import(?![\w-])/iy
const URL_OPEN = /url\(/iy
const IDENTIFIER_CHARACTER = /[\w-]/
const SPACE = /\s/

/** The string that starts at `start` (a quote), its text and where it ends; a newline ends one that is not closed, as a style sheet's parser ends it. */
function readString (text: string, start: number): { value: string, end: number } {
  const quote = text[start]
  let at = start + 1
  while (at < text.length && text[at] !== quote && text[at] !== '\n') at += text[at] === '\\' ? 2 : 1
  return { value: text.slice(start + 1, Math.min(at, text.length)), end: text[at] === quote ? at + 1 : at }
}

/** The address a `url(` that ends at `from` holds, quoted or not, and the position after its `)`. */
function readUrl (text: string, from: number): { value: string, end: number } {
  let at = from
  while (at < text.length && SPACE.test(text[at] ?? '')) at += 1
  const quoted = text[at] === '"' || text[at] === '\''
  const read = quoted ? readString(text, at) : { value: '', end: at }
  if (!quoted) {
    while (at < text.length && text[at] !== ')') at += 1
    read.value = text.slice(from, at).trim()
    read.end = at
  }
  const close = text.indexOf(')', read.end)
  return { value: read.value.trim(), end: close === -1 ? text.length : close + 1 }
}

export function cssAddresses (text: string): CssAddress[] {
  const found: CssAddress[] = []
  let afterImport = false
  let at = 0
  while (at < text.length) {
    const character = text[at] ?? ''
    URL_OPEN.lastIndex = at
    IMPORT.lastIndex = at
    if (character === '/' && text[at + 1] === '*') {
      const end = text.indexOf('*/', at + 2)
      at = end === -1 ? text.length : end + 2
    } else if (character === '"' || character === '\'') {
      const read = readString(text, at)
      if (afterImport) found.push({ address: read.value.trim(), at, imported: true })
      afterImport = false
      at = read.end
    } else if (IMPORT.test(text)) {
      afterImport = true
      at += '@import'.length
    } else if ((character === 'u' || character === 'U') && !IDENTIFIER_CHARACTER.test(text[at - 1] ?? '') && URL_OPEN.test(text)) {
      const read = readUrl(text, at + 'url('.length)
      found.push({ address: read.value, at, imported: afterImport })
      afterImport = false
      at = read.end
    } else {
      if (!SPACE.test(character)) afterImport = false
      at += 1
    }
  }
  return found
}
