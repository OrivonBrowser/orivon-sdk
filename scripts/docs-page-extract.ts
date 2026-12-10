// The pages of the documentation as data: every fenced block with its language, title, the heading it sits under and, for an
// example, the `<Variant>` that holds it; every table as rows of cells; every inline code span; the headings with their ids.
// The tests of `docs-pages-*` read the pages through this, so a page is never matched against with a pattern of its own.
//
// What a page hides is never read: a `{/* ... */}` comment of a page (a section kept for later), and the magic comments that
// only mark a line for the reader's eye (`highlight-next-line`), which are cut out of a block so that its line numbers are the ones a
// project made from it has.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export interface Heading {
  level: number
  /** The heading's text with the comment that gives its id removed. */
  text: string
  /** The id the heading gives itself, or null. */
  id: string | null
  file: string
  line: number
}

/** The variant tag an example block sits in. */
export interface VariantRef {
  framework: string
  /** `ts` or `js`; null where the tag names none (React and Next are TypeScript only). */
  lang: string | null
  /** The file of the project the block is written to. */
  file: string
  /** The name the page imports the example under (`FirstApp`). */
  example: string
}

export interface Fence {
  lang: string
  /** `title="..."` of the opening line, or null. */
  title: string | null
  /** The text of the nearest heading above it of the page that holds it, or '' above the first. */
  heading: string
  headingId: string | null
  /** The file the block is written in (the page, or an example file) and its line there. */
  file: string
  line: number
  /** The block's text with the highlight comments cut out. */
  body: string
  variant: VariantRef | null
}

export interface Table {
  heading: string
  headingId: string | null
  file: string
  line: number
  header: string[]
  rows: string[][]
  /** The line of each row, for a message. */
  lines: number[]
}

export interface InlineCode {
  text: string
  heading: string
  file: string
  line: number
}

/** A link to another page of the section (`./web3sites#permissions`) or to a heading of this one (`#fetch`), as written. */
export interface Link {
  target: string
  file: string
  line: number
}

export interface Page {
  name: string
  headings: Heading[]
  fences: Fence[]
  tables: Table[]
  inlineCode: InlineCode[]
  links: Link[]
}

const COMMENT_OPEN = '{/*'
const COMMENT_CLOSE = '*/}'
const HIGHLIGHT_LINE = /^\s*(?:\/\/|#|<!--|\{\/\*)\s*highlight-(?:next-line|start|end)\s*(?:-->|\*\/\})?\s*$/
const HIGHLIGHT_TRAIL = /\s*(?:\/\/|#)\s*highlight-line\s*$/
const FENCE_OPEN = /^```([\w-]*)(?:\s+title="([^"]*)")?\s*$/
const VARIANT_OPEN = /^<Variant\s+(.*)>\s*$/
const IMPORT = /^import\s+(\w+)\s+from\s+'(\.\/_examples\/[\w-]+\.mdx)';?\s*$/
const USE = /^<(\w+)\s*\/>\s*$/
const LINK = /\]\((\.\/[^)\s]+|#[^)\s]+)\)/g

/** The lines with the page's own comments cut out, and the id each heading's trailing comment gave it, by line index. */
function withoutComments (lines: readonly string[]): { lines: string[], ids: Map<number, string> } {
  const out: string[] = []
  const ids = new Map<number, string>()
  let inComment = false
  let inFence = false
  for (const [index, raw] of lines.entries()) {
    let line = raw
    if (!inComment && inFence) {
      out.push(line)
      if (/^```\s*$/.test(line)) inFence = false
      continue
    }
    if (!inComment && FENCE_OPEN.test(line)) {
      inFence = true
      out.push(line)
      continue
    }
    let kept = ''
    while (line !== '') {
      if (inComment) {
        const close = line.indexOf(COMMENT_CLOSE)
        if (close === -1) { line = ''; break }
        line = line.slice(close + COMMENT_CLOSE.length)
        inComment = false
        continue
      }
      const open = line.indexOf(COMMENT_OPEN)
      if (open === -1) { kept += line; line = ''; break }
      const close = line.indexOf(COMMENT_CLOSE, open)
      const id = close === -1 ? undefined : /^\s*#([\w-]+)\s*$/.exec(line.slice(open + COMMENT_OPEN.length, close))?.[1]
      if (id !== undefined && /^#{1,6}\s/.test(kept + line.slice(0, open))) ids.set(index, id)
      kept += line.slice(0, open)
      if (close === -1) { inComment = true; line = ''; break }
      line = line.slice(close + COMMENT_CLOSE.length)
    }
    out.push(kept)
  }
  return { lines: out, ids }
}

/** The cells of a table row: split at the bars outside backticks, the outer bars and the spaces dropped. */
export function cellsOf (line: string): string[] {
  const cells: string[] = []
  let cell = ''
  let inCode = false
  for (const character of line.trim().replace(/^\|/, '')) {
    if (character === '`') inCode = !inCode
    if (character === '|' && !inCode) {
      cells.push(cell.trim())
      cell = ''
    } else {
      cell += character
    }
  }
  if (cell.trim() !== '') cells.push(cell.trim())
  return cells
}

const isRule = (line: string): boolean => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line)

function variantOf (line: string, example: string): VariantRef | undefined {
  const tag = VARIANT_OPEN.exec(line)
  if (tag === null) return undefined
  const attribute = (name: string): string | null => new RegExp(`\\b${name}="([^"]*)"`).exec(tag[1] as string)?.[1] ?? null
  return { framework: attribute('framework') ?? '', lang: attribute('lang'), file: attribute('file') ?? '', example }
}

/** What `text`, the page `name`, holds; `examples` maps the name an example file is imported under to its text. */
export function readPage (name: string, text: string, examples: Readonly<Record<string, string>> = {}): Page {
  const page: Page = { name, headings: [], fences: [], tables: [], inlineCode: [], links: [] }
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, (front) => '\n'.repeat(front.split('\n').length - 1))
  const imports = new Map<string, string>()
  walk(`${name}.mdx`, body.split('\n'), page, examples, imports, null)
  return page
}

function walk (file: string, source: readonly string[], page: Page, examples: Readonly<Record<string, string>>, imports: Map<string, string>, example: string | null): void {
  const { lines, ids } = withoutComments(source)
  let heading: Heading | undefined = page.headings.at(-1)
  let variant: VariantRef | null = null
  let table: Table | undefined
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at] as string
    const number = at + 1
    const imported = IMPORT.exec(line)
    if (imported !== null) {
      imports.set(imported[1] as string, (imported[2] as string).replace(/^\.\/_examples\//, '').replace(/\.mdx$/, ''))
      continue
    }
    const used = USE.exec(line)?.[1]
    if (used !== undefined && examples[used] !== undefined) {
      walk(`_examples/${imports.get(used) ?? used}.mdx`, examples[used].split('\n'), page, examples, imports, used)
      continue
    }
    const opened = variantOf(line, example ?? '')
    if (opened !== undefined) { variant = opened; continue }
    if (line.trim() === '</Variant>') { variant = null; continue }
    const fence = FENCE_OPEN.exec(line)
    if (fence !== null) {
      const start = at
      const block: string[] = []
      at += 1
      while (at < lines.length && !/^```\s*$/.test(lines[at] as string)) {
        const text = lines[at] as string
        if (!HIGHLIGHT_LINE.test(text)) block.push(text.replace(HIGHLIGHT_TRAIL, ''))
        at += 1
      }
      page.fences.push({ lang: fence[1] as string, title: fence[2] ?? null, heading: heading?.text ?? '', headingId: heading?.id ?? null, file, line: start + 1, body: block.join('\n'), variant })
      continue
    }
    for (const match of line.matchAll(LINK)) page.links.push({ target: match[1] as string, file, line: number })
    const title = /^(#{1,6})\s+(.*?)\s*$/.exec(line)
    if (title !== null) {
      heading = { level: (title[1] as string).length, text: title[2] as string, id: ids.get(at) ?? null, file, line: number }
      page.headings.push(heading)
      continue
    }
    if (line.startsWith('|')) {
      if (table === undefined) {
        table = { heading: heading?.text ?? '', headingId: heading?.id ?? null, file, line: number, header: cellsOf(line), rows: [], lines: [] }
        page.tables.push(table)
      } else if (!isRule(line)) {
        table.rows.push(cellsOf(line))
        table.lines.push(number)
      }
      continue
    }
    table = undefined
    for (const match of line.matchAll(/`([^`]+)`/g)) page.inlineCode.push({ text: match[1] as string, heading: heading?.text ?? '', file, line: number })
  }
}

/** The page `name` of a folder holding `docs/build/<name>.mdx` and `docs/build/_examples/*.mdx`, as the sync copies them. */
export async function readPageFrom (root: string, name: string): Promise<Page> {
  const build = join(root, 'docs/build')
  const text = await readFile(join(build, `${name}.mdx`), 'utf8')
  const examples: Record<string, string> = {}
  for (const match of text.matchAll(/^import\s+(\w+)\s+from\s+'\.\/_examples\/([\w-]+)\.mdx';?$/gm)) {
    examples[match[1] as string] = await readFile(join(build, '_examples', `${match[2] as string}.mdx`), 'utf8')
  }
  return readPage(name, text, examples)
}
