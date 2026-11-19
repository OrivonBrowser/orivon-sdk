// Replaces the manifest's `assets` array inside its text and touches nothing else: the developer's key order, spacing
// and line breaks stay, so a rerun of hash on a site that has not changed writes nothing.

interface Member {
  key: string
  keyStart: number
  keyEnd: number
  valueStart: number
  valueEnd: number
}

const SPACE = ' \t\n\r'

function skipSpace (text: string, from: number): number {
  let at = from
  while (at < text.length && SPACE.includes(text.charAt(at))) at += 1
  return at
}

function skipString (text: string, from: number): number {
  let at = from + 1
  while (text.charAt(at) !== '"') at += text.charAt(at) === '\\' ? 2 : 1
  return at + 1
}

function skipValue (text: string, from: number): number {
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

/** The members of the top-level object of `text`, which is valid JSON (the caller parsed it). */
function members (text: string): Member[] {
  const found: Member[] = []
  let at = skipSpace(text, 0) + 1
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

/** The blanks between the line break before `at` and `at`, when that is all there is on the line before it. */
function indentBefore (text: string, at: number): string | undefined {
  const lineStart = text.lastIndexOf('\n', at - 1) + 1
  const blanks = text.slice(lineStart, at)
  return lineStart > 0 && /^[ \t]*$/.test(blanks) ? blanks : undefined
}

/** One level of indentation in the document: the blanks of its first indented line, two spaces when it has none. */
function unitOf (text: string): string {
  return /^([ \t]+)\S/m.exec(text)?.[1] ?? '  '
}

function render (assets: readonly string[], multiline: boolean, keyIndent: string, unit: string): string {
  if (!multiline) return `[${assets.map((asset) => JSON.stringify(asset)).join(', ')}]`
  return `[\n${assets.map((asset) => `${keyIndent}${unit}${JSON.stringify(asset)}`).join(',\n')}\n${keyIndent}]`
}

/** `text` without the member at `index`, with the comma that joined it to its neighbour. */
function without (text: string, all: readonly Member[], index: number): string {
  const member = all[index] as Member
  const next = all[index + 1]
  const previous = all[index - 1]
  if (next !== undefined) return text.slice(0, member.keyStart) + text.slice(next.keyStart)
  if (previous !== undefined) return text.slice(0, previous.valueEnd) + text.slice(member.valueEnd)
  return text.slice(0, member.keyStart) + text.slice(member.valueEnd)
}

/**
 * The manifest text with `assets` set to `assets`: replaced where it stands, in the style it is written in (one line or
 * one entry a line); added right after `entry` when there is none; removed when the list is empty, because the browser
 * refuses an empty array. The text is returned as it is when the array already holds exactly these entries.
 */
export function withAssets (text: string, assets: readonly string[]): string {
  const all = members(text)
  const index = all.findLastIndex((member) => member.key === 'assets')
  const unit = unitOf(text)
  if (index !== -1) {
    const member = all[index] as Member
    const old = text.slice(member.valueStart, member.valueEnd)
    let parsed: unknown
    try {
      parsed = JSON.parse(old)
    } catch {
      parsed = undefined
    }
    if (Array.isArray(parsed) && parsed.length === assets.length && parsed.every((item, at) => item === assets[at])) return text
    if (assets.length === 0) return without(text, all, index)
    const keyIndent = indentBefore(text, member.keyStart) ?? ''
    return text.slice(0, member.valueStart) + render(assets, old.includes('\n'), keyIndent, unit) + text.slice(member.valueEnd)
  }
  if (assets.length === 0) return text
  const entry = all.find((member) => member.key === 'entry') ?? all.at(-1)
  if (entry === undefined) return text
  const blanksBefore = /[ \t\n\r]*$/.exec(text.slice(0, entry.keyStart))?.[0] ?? ''
  const colon = text.slice(entry.keyEnd, entry.valueStart)
  const keyIndent = indentBefore(text, entry.keyStart) ?? ''
  const array = render(assets, text.trimEnd().includes('\n'), keyIndent, unit)
  return `${text.slice(0, entry.valueEnd)},${blanksBefore}"assets"${colon}${array}${text.slice(entry.valueEnd)}`
}
