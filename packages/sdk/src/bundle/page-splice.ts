// Every change to a page is a splice at positions the parser reported, so each byte outside one stays as the build wrote it.

export interface Splice {
  from: number
  to: number
  text: string
  /** Splices that begin at the same place go in this order, the lowest first. */
  rank: number
}

/** `text` with each splice applied; the splices never overlap, and an overlap is a bug in the caller, never in the page. */
export function applySplices (text: string, splices: readonly Splice[]): string {
  const ordered = [...splices].sort((left, right) => left.from - right.from || left.to - right.to || left.rank - right.rank)
  let out = ''
  let cursor = 0
  for (const splice of ordered) {
    if (splice.from < cursor || splice.to < splice.from) throw new Error(`splices overlap at ${String(splice.from)}`)
    out += text.slice(cursor, splice.from) + splice.text
    cursor = splice.to
  }
  return out + text.slice(cursor)
}
