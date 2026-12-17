// An Astro file (`.astro`) read as the code that runs in the page, in place: every other character is blanked and its line breaks
// kept, so a use keeps the line and column of the file the developer wrote. The frontmatter, between the two `---` lines, runs
// only while the site is built, on the computer that builds it, and declares nothing a site needs: a Node import there adds
// nothing. Its imports of the components the template hydrates with a `client:` directive are the one part of it that is kept
// (the declaration, as written), so the crawl follows them to the component's own file, which runs in the page; a component
// rendered without a directive is HTML by the time the page loads, and its import is blanked. The template is walked as markup:
// each `<script>` is a block (Astro bundles it for the page, or, with `is:inline`, leaves it in the page as written), a script of
// a type that is not JavaScript or inside a comment is not code, and a `<style>` is text. An expression of the template (`{...}`)
// is skipped whole, but for the components it hydrates. A `;` stands where a script ends, so one never runs on into the next.
import ts from 'typescript'
import { blankedOutside } from './entries.ts'
import { braceEnd, closeOf, startTag } from './sfc.ts'
import type { ComponentCode, Span } from './sfc.ts'
import { parseSource } from './source.ts'

const ASTRO = /\.astro$/i
const SCRIPT_TYPE = /^(?:module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i
const FRONTMATTER_OPEN = /^\uFEFF?\s*---[ \t]*(?:\r?\n|$)/
const FRONTMATTER_CLOSE = /^[ \t]*---[ \t]*\r?$/gm
/** A component hydrated inside an expression (`{items.map(() => <Card client:visible />)}`): its name, then a `client:` attribute of the same tag. */
const HYDRATED_IN_EXPRESSION = /<([A-Za-z_$][\w$]*)(?:\.[\w$.]+)?\s[^<>]*?\bclient:[a-z]+/g

/** Whether `file` is an Astro file, read here. */
export const isAstro = (file: string): boolean => ASTRO.test(file)

/** The frontmatter's code, and where the template starts; none for a file with no frontmatter. */
function frontmatterOf (text: string): { code: Span, templateAt: number } | undefined {
  const open = FRONTMATTER_OPEN.exec(text)
  if (open === null) return undefined
  FRONTMATTER_CLOSE.lastIndex = open[0].length
  const close = FRONTMATTER_CLOSE.exec(text)
  return close === null ? { code: { start: open[0].length, end: text.length }, templateAt: text.length } : { code: { start: open[0].length, end: close.index }, templateAt: close.index + close[0].length }
}

/** What the template holds that runs in the page: its script blocks, and the names of the components it hydrates. */
function templateOf (text: string, from: number): { scripts: Span[], hydrated: Set<string> } {
  const scripts: Span[] = []
  const hydrated = new Set<string>()
  let index = from
  while (index < text.length) {
    if (text.startsWith('<!--', index)) {
      const close = text.indexOf('-->', index + 4)
      index = close === -1 ? text.length : close + 3
    } else if (text[index] === '{') {
      const end = braceEnd(text, index)
      for (const match of text.slice(index, end).matchAll(HYDRATED_IN_EXPRESSION)) hydrated.add(match[1] as string)
      index = end
    } else if (text[index] === '<' && /[a-z]/i.test(text[index + 1] ?? '')) {
      const tag = startTag(text, index, true, [])
      const name = tag.name.toLowerCase()
      if ([...tag.attrs.keys()].some((key) => key.startsWith('client:'))) hydrated.add(tag.name.split('.')[0] as string)
      if ((name === 'script' || name === 'style') && !tag.selfClosing) {
        const close = closeOf(text, tag.end, tag.name)
        const type = tag.attrs.get('type')?.trim() ?? ''
        if (name === 'script' && (type === '' || SCRIPT_TYPE.test(type))) scripts.push({ start: tag.end, end: close })
        const after = text.indexOf('>', close)
        index = after === -1 ? text.length : after + 1
      } else {
        index = tag.end
      }
    } else {
      index += 1
    }
  }
  return { scripts, hydrated }
}

/** The import declarations of the frontmatter's code that bring in a name of `names`, as written, where they stand in `text`. */
function importsOf (text: string, code: Span, names: ReadonlySet<string>): Span[] {
  if (names.size === 0) return []
  const tree = parseSource(blankedOutside(text, [code]), 'frontmatter.ts')
  const kept: Span[] = []
  for (const statement of tree.statements) {
    const clause = ts.isImportDeclaration(statement) ? statement.importClause : undefined
    if (clause === undefined || clause.isTypeOnly) continue
    const bound = [clause.name?.text, ...(clause.namedBindings === undefined ? [] : ts.isNamespaceImport(clause.namedBindings) ? [clause.namedBindings.name.text] : clause.namedBindings.elements.filter((element) => !element.isTypeOnly).map((element) => element.name.text))]
    if (bound.some((name) => name !== undefined && names.has(name))) kept.push({ start: statement.getStart(tree), end: statement.end })
  }
  return kept
}

/** The code of the Astro file `text`, the source of `file`: its scripts and its hydrated components' imports, each where it stands, parsed as TypeScript. */
export function astroCode (text: string, file: string): ComponentCode {
  const frontmatter = frontmatterOf(text)
  const { scripts, hydrated } = templateOf(text, frontmatter?.templateAt ?? 0)
  const imports = frontmatter === undefined ? [] : importsOf(text, frontmatter.code, hydrated)
  const kept = blankedOutside(text, [...imports, ...scripts].sort((a, b) => a.start - b.start))
  let code = kept
  for (const script of scripts) if (script.end < code.length) code = `${code.slice(0, script.end)};${code.slice(script.end + 1)}`
  return { text: code, parseAs: `${file}.ts`, markup: [] }
}
