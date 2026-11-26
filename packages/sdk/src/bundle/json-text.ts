// Reading the layout of a JSON text, so a command that changes one value leaves every other byte as the developer wrote it: the
// members of an object and the elements of an array, each with where it starts and ends, and the indentation the document uses.

export interface Member {
  key: string
  keyStart: number
  keyEnd: number
  valueStart: number
  valueEnd: number
}

const SPACE = ' \t\n\r'

export function skipSpace (text: string, from: number): number {
  let at = from
  while (at < text.length && SPACE.includes(text.charAt(at))) at += 1
  return at
}

export function skipString (text: string, from: number): number {
  let at = from + 1
  while (text.charAt(at) !== '"') at += text.charAt(at) === '\\' ? 2 : 1
  return at + 1
}

export function skipValue (text: string, from: number): number {
  const first = text.charAt(from)
  if (first === '"') return skipString(text, from)
  let at = from
  if (first === '{' || first === '[') {
    let depth = 0
    do {
      const char = text.charAt(at)
      if (char === '"') {
        at = skipString(text, at)
        continue
      }
      depth += char === '{' || char === '[' ? 1 : char === '}' || char === ']' ? -1 : 0
      at += 1
    } while (depth > 0)
    return at
  }
  while (at < text.length && !`,]}${SPACE}`.includes(text.charAt(at))) at += 1
  return at
}

/** The members of the object that starts at `from` (the top-level one by default) in `text`, which is valid JSON (the caller parsed it). */
export function members (text: string, from = 0): Member[] {
  const found: Member[] = []
  let at = skipSpace(text, from) + 1
  for (;;) {
    at = skipSpace(text, at)
    if (text.charAt(at) !== '"') return found
    const keyEnd = skipString(text, at)
    const valueStart = skipSpace(text, skipSpace(text, keyEnd) + 1)
    const valueEnd = skipValue(text, valueStart)
    found.push({ key: JSON.parse(text.slice(at, keyEnd)) as string, keyStart: at, keyEnd, valueStart, valueEnd })
    at = skipSpace(text, valueEnd)
    if (text.charAt(at) !== ',') return found
    at += 1
  }
}

/** `text` without the member at `index` of `all`, with the comma that joined it to its neighbour. */
export function withoutMember (text: string, all: readonly Member[], index: number): string {
  const member = all[index] as Member
  const next = all[index + 1]
  const previous = all[index - 1]
  if (next !== undefined) return text.slice(0, member.keyStart) + text.slice(next.keyStart)
  if (previous !== undefined) return text.slice(0, previous.valueEnd) + text.slice(member.valueEnd)
  return text.slice(0, member.keyStart) + text.slice(member.valueEnd)
}

/** `text`, the text of a JSON object, without each of its own members named `key`; every other byte stays. */
export function withoutKey (text: string, key: string): string {
  let left = text
  for (let all = members(left), at = all.findLastIndex((member) => member.key === key); at !== -1; all = members(left), at = all.findLastIndex((member) => member.key === key)) {
    left = withoutMember(left, all, at)
  }
  return left
}

/** The blanks between the line break before `at` and `at`, when that is all there is on the line before it. */
export function indentBefore (text: string, at: number): string | undefined {
  const lineStart = text.lastIndexOf('\n', at - 1) + 1
  const blanks = text.slice(lineStart, at)
  return lineStart > 0 && /^[ \t]*$/.test(blanks) ? blanks : undefined
}

/** One level of indentation in the document: the blanks of its first indented line, two spaces when it has none. */
export function unitOf (text: string): string {
  return /^([ \t]+)\S/m.exec(text)?.[1] ?? '  '
}

/** The start and end of each element of the array that starts at `from` in `text`, which is valid JSON. */
export function elements (text: string, from: number): { start: number, end: number }[] {
  const found: { start: number, end: number }[] = []
  let at = skipSpace(text, from + 1)
  while (text.charAt(at) !== ']') {
    const end = skipValue(text, at)
    found.push({ start: at, end })
    at = skipSpace(text, end)
    if (text.charAt(at) === ',') at = skipSpace(text, at + 1)
  }
  return found
}

