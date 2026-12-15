// Where a JSON syntax error is, and the line each value of a JSON text starts on. The engine's message names a character
// position in one Node version and a snippet of the text in another, so the position is found by reading the text with
// the JSON grammar.
import * as words from './words.ts'

export interface JsonPosition {
  line: number
  column: number
  reason: string
}

/** Thrown inside the scan with the offset of the first character that does not fit; `undefined` is the end of the text. */
class Stop {
  readonly offset: number

  constructor (offset: number) {
    this.offset = offset
  }
}

const SPACE = /[ \t\n\r]/
const LITERALS = ['true', 'false', 'null']

/** A value's place in a JSON text: the keys and the indexes that lead to it from the top. */
export type JsonPath = readonly (string | number)[]

class Scan {
  private at = 0
  private readonly text: string
  private readonly path: (string | number)[] = []
  /** Told the path and the offset of each value as the scan reaches it. */
  private readonly starts: ((path: JsonPath, offset: number) => void) | undefined

  constructor (text: string, starts?: (path: JsonPath, offset: number) => void) {
    this.text = text
    this.starts = starts
  }

  run (): number | undefined {
    try {
      this.value()
      this.space()
      if (this.at < this.text.length) throw new Stop(this.at)
      return undefined
    } catch (stop) {
      if (stop instanceof Stop) return stop.offset
      throw stop
    }
  }

  private space (): void {
    while (this.at < this.text.length && SPACE.test(this.text.charAt(this.at))) this.at++
  }

  private peek (): string | undefined {
    return this.text[this.at]
  }

  private expect (char: string): void {
    if (this.peek() !== char) throw new Stop(this.at)
    this.at++
  }

  private value (): void {
    this.space()
    this.starts?.(this.path, this.at)
    const char = this.peek()
    if (char === '{') this.object()
    else if (char === '[') this.array()
    else if (char === '"') this.string()
    else if (char === '-' || (char !== undefined && char >= '0' && char <= '9')) this.number()
    else this.literal()
  }

  private object (): void {
    this.expect('{')
    this.space()
    if (this.peek() === '}') { this.at++; return }
    for (;;) {
      this.space()
      const key = this.at
      this.string()
      this.path.push(JSON.parse(this.text.slice(key, this.at)) as string)
      this.space()
      this.expect(':')
      this.value()
      this.path.pop()
      this.space()
      if (this.peek() === ',') { this.at++; continue }
      this.expect('}')
      return
    }
  }

  private array (): void {
    this.expect('[')
    this.space()
    if (this.peek() === ']') { this.at++; return }
    for (let index = 0; ; index++) {
      this.path.push(index)
      this.value()
      this.path.pop()
      this.space()
      if (this.peek() === ',') { this.at++; continue }
      this.expect(']')
      return
    }
  }

  private string (): void {
    this.expect('"')
    for (;;) {
      const char = this.peek()
      if (char === undefined || char < ' ') throw new Stop(this.at)
      this.at++
      if (char === '"') return
      if (char !== '\\') continue
      const escaped = this.peek()
      if (escaped === 'u') {
        for (let digit = 1; digit <= 4; digit++) if (!/[0-9a-fA-F]/.test(this.text.charAt(this.at + digit))) throw new Stop(this.at + digit)
        this.at += 5
      } else if (escaped !== undefined && '"\\/bfnrt'.includes(escaped)) this.at++
      else throw new Stop(this.at)
    }
  }

  private number (): void {
    const found = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(this.text.slice(this.at))
    if (found === null) throw new Stop(this.at + 1)
    this.at += found[0].length
  }

  private literal (): void {
    const word = LITERALS.find((candidate) => this.text.startsWith(candidate, this.at))
    if (word === undefined) throw new Stop(this.at)
    this.at += word.length
  }
}

/** The line and column (counted from 1) of the first character of `text` that is not JSON, and why it is not. */
export function locate (text: string, error: unknown): JsonPosition {
  const offset = new Scan(text).run()
  if (offset === undefined) return { line: 1, column: 1, reason: error instanceof Error ? error.message : String(error) }
  const before = text.slice(0, offset).split('\n')
  const found = text[offset]
  return { line: before.length, column: (before.at(-1) ?? '').length + 1, reason: found === undefined ? words.jsonEnd : words.jsonUnexpected(found) }
}

/** The line (counted from 1) each value of the JSON `text` starts on, by its path; none for any path where `text` is not JSON. */
export function valueLines (text: string): (path: JsonPath) => number | undefined {
  const lines = new Map<string, number>()
  let line = 1
  let counted = 0
  const stop = new Scan(text, (path, offset) => {
    for (; counted < offset; counted++) if (text.charCodeAt(counted) === 10) line++
    lines.set(JSON.stringify(path), line)
  }).run()
  if (stop !== undefined) lines.clear()
  return (path) => lines.get(JSON.stringify(path))
}

/** `file:line` of the value at `path` of the JSON text `read` gives, read once and at the first use; `file` alone where there is no such text or value. */
export function placeOf (file: string, read: () => string | undefined): (path: JsonPath) => string {
  let lineOf: ((path: JsonPath) => number | undefined) | undefined
  return (path) => {
    if (lineOf === undefined) {
      const text = read()
      lineOf = text === undefined ? () => undefined : valueLines(text)
    }
    const line = lineOf(path)
    return line === undefined ? file : `${file}:${String(line)}`
  }
}
