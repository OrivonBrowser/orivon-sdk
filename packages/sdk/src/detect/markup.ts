// The `<webview>` tags a string of HTML holds, with the address each shows: the value of its `src` when the text writes it
// whole, else the text it starts with before a part the code fills in. A string made from parts is read with each part
// that does not fold as `HOLE`, which no address holds.

/** Stands in the text for a part of a string that does not fold. */
export const HOLE = '\u0000'

export interface WebviewTag {
  /** Where `<webview` starts in the text. */
  at: number
  /** The address `src` gives, or null when there is no `src` or a part of it does not fold. */
  src: string | null
  /** The literal text of a `src` with a part that does not fold, up to that part. */
  head?: string
}

const TAG = /<webview(?=[\s/>]|$)/gi
const SRC = /[\s"'/]src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i

/** The text of a start tag from its `<` up to its `>`, quoted values included whole. */
function startTag (text: string, at: number): string {
  let quote: string | undefined
  for (let index = at + 1; index < text.length; index += 1) {
    const char = text[index] as string
    if (quote !== undefined) {
      if (char === quote) quote = undefined
    } else if (char === '"' || char === '\'') {
      quote = char
    } else if (char === '>') {
      return text.slice(at, index + 1)
    }
  }
  return text.slice(at)
}

/** Every `<webview>` start tag of `text`, in order. */
export function webviewTags (text: string): WebviewTag[] {
  return [...text.matchAll(TAG)].map((match) => {
    const found = SRC.exec(startTag(text, match.index))
    const value = found === null ? undefined : found[1] ?? found[2] ?? found[3] ?? ''
    if (value === undefined) return { at: match.index, src: null }
    const hole = value.indexOf(HOLE)
    return hole === -1 ? { at: match.index, src: value } : { at: match.index, src: null, head: value.slice(0, hole) }
  })
}
