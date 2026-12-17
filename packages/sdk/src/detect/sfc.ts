// A component of Vue (`.vue`) or Svelte (`.svelte`) read as the code of its own script blocks and of its template, in place:
// every other character is blanked and its line breaks kept, so a use keeps the line and column of the file the developer
// wrote. Its blocks are its top-level `<script>` elements (`<script setup>` beside `<script>`, Svelte's module script beside
// the instance one), never a script inside an element whose end tag is written after it, such as `<svelte:head>`, or inside
// a comment; an element left open, which HTML closes by itself, holds no script. A `;` stands where a block ends, so one
// block never runs on into the next. The text is parsed in the language its scripts say (`lang="ts"`). The template is
// walked as markup: an expression the framework fills in (Svelte's `{...}`, Vue's `{{...}}`) is skipped whole, so a `<` in
// one opens no tag, and the `<webview>` tags are uses of their own at their `<`, read by `webviewTags` with each such
// expression standing as `HOLE`. The code of the template is its expressions and the values of Vue's directives, each read
// where it stands (`sfc-code.ts`); a Vue template reads only its component's names, Svelte's the instance script's and the
// page's globals. Vue's other top-level blocks, a template of another language and an element with `v-pre` are text.
import { placeIn } from './entries.ts'
import { HOLE, webviewTags } from './markup.ts'
import type { ScannedUse, TemplateNames } from './scan.ts'
import { codeInPlace, setupNames } from './sfc-code.ts'
import type { TemplateCode } from './sfc-code.ts'

export interface ComponentCode {
  /** The text of the file with only its script blocks and the code of its template kept, each where it stands. */
  text: string
  /** The name `text` is parsed under: the file's own with the extension of its scripts' language, `App.vue.ts`. */
  parseAs: string
  /** The `<webview>` tags of its template, as uses. */
  markup: ScannedUse[]
  /** Where the code of a Vue template stands in `text`, and the names it reads. */
  template?: TemplateNames
}

export interface Span { start: number, end: number }

/** An element of the markup that is open: its end tag, once one closes it, makes it hold what was written inside. `pre`: Vue's `v-pre`, whose content is text. */
interface Open { name: string, closed: boolean, pre: boolean }

interface Layout {
  /** The content of each script block, with the attributes of its tag and the elements open around it: the component's own when none of them is closed. */
  scripts: { content: Span, attrs: ReadonlyMap<string, string>, inside: readonly Open[] }[]
  /** What is not markup: comments, and the content of a script, a style or a block of another language. */
  text: Span[]
  /** The expressions the framework fills in. */
  holes: Span[]
  /** The code of the template. */
  code: TemplateCode[]
}

/** The value of an attribute, where it is written: inside its quotes. */
export interface AttributeValue extends Span { name: string }

export interface StartTag { name: string, attrs: Map<string, string>, values: AttributeValue[], end: number, selfClosing: boolean }

const COMPONENT = /\.(?:vue|svelte)$/i
const RAW = new Set(['script', 'style'])
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])
const SPACE = /\s/
/** The Svelte tags whose expression is the rest of the tag. */
const SVELTE_VALUE = new Set(['#if', ':else if', '#key', '@html', '@render', '@attach'])

/** Whether `file` is a component whose code detection reads in place. */
export const isComponent = (file: string): boolean => COMPONENT.test(file)

/** Past the string or template literal that opens at `at`, a template's `${...}` skipped whole. */
function quoteEnd (text: string, at: number): number {
  const quote = text[at]
  for (let index = at + 1; index < text.length; index += 1) {
    const char = text[index]
    if (char === '\\') index += 1
    else if (char === quote) return index + 1
    else if (quote === '`' && char === '$' && text[index + 1] === '{') index = braceEnd(text, index + 1) - 1
  }
  return text.length
}

/** Past the `}` that closes the `{` at `at`, the strings and braces inside skipped. */
export function braceEnd (text: string, at: number): number {
  let depth = 0
  for (let index = at; index < text.length; index += 1) {
    const char = text[index]
    if (char === '"' || char === '\'' || char === '`') {
      index = quoteEnd(text, index) - 1
    } else if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1
      if (depth === 0) return index + 1
    }
  }
  return text.length
}

/** The start tag at `at`, a `<` and a letter: its name, its attributes by lower-case name, and where it ends. A Svelte `{...}` in it, quoted or not, is a hole. */
export function startTag (text: string, at: number, svelte: boolean, holes: Span[]): StartTag {
  const name = /^[^\s/>]+/.exec(text.slice(at + 1, at + 256))?.[0] ?? ''
  const attrs = new Map<string, string>()
  const values: AttributeValue[] = []
  const hole = (start: number): number => {
    const end = braceEnd(text, start)
    holes.push({ start, end })
    return end
  }
  let index = at + 1 + name.length
  while (index < text.length) {
    const char = text[index] as string
    if (char === '>') return { name, attrs, values, end: index + 1, selfClosing: false }
    if (char === '/' && text[index + 1] === '>') return { name, attrs, values, end: index + 2, selfClosing: true }
    if (SPACE.test(char) || char === '/') {
      index += 1
      continue
    }
    if (svelte && char === '{') {
      index = hole(index)
      continue
    }
    const key = /^[^\s=>/]+/.exec(text.slice(index, index + 256))?.[0] ?? char
    index += key.length
    while (SPACE.test(text[index] ?? '')) index += 1
    let value = ''
    if (text[index] === '=') {
      index += 1
      while (SPACE.test(text[index] ?? '')) index += 1
      const start = index
      const quote = text[index]
      if (quote === '"' || quote === '\'') {
        index += 1
        while (index < text.length && text[index] !== quote) index = svelte && text[index] === '{' ? hole(index) : index + 1
        value = text.slice(start + 1, index)
        values.push({ name: key, start: start + 1, end: index })
        index += 1
      } else if (svelte && quote === '{') {
        index = hole(index)
        value = text.slice(start, index)
      } else {
        while (index < text.length && !SPACE.test(text[index] as string) && text[index] !== '>') index += 1
        value = text.slice(start, index)
        values.push({ name: key, start, end: index })
      }
    }
    if (!attrs.has(key.toLowerCase())) attrs.set(key.toLowerCase(), value)
  }
  return { name, attrs, values, end: text.length, selfClosing: false }
}

/** Where the end tag of `name` starts, from `from`; the end of the text when there is none. */
export function closeOf (text: string, from: number, name: string): number {
  const pattern = new RegExp(`</${name.replace(/[^a-z0-9-]/gi, '\\$&')}(?=[\\s/>]|$)`, 'gi')
  pattern.lastIndex = from
  return pattern.exec(text)?.index ?? text.length
}

/** Where `pattern`, sticky, first matches in `text` from `from` to `to`, outside brackets and strings. */
function topLevel (text: string, from: number, to: number, pattern: RegExp): number | undefined {
  let depth = 0
  for (let index = from; index < to; index += 1) {
    const char = text[index] as string
    if (char === '"' || char === '\'' || char === '`') {
      index = quoteEnd(text, index) - 1
    } else if ('([{'.includes(char)) {
      depth += 1
    } else if (')]}'.includes(char)) {
      depth -= 1
    } else if (depth === 0) {
      pattern.lastIndex = index
      if (pattern.test(text) && pattern.lastIndex <= to) return index
    }
  }
  return undefined
}

/** The code a Vue directive's value is: a handler's statements for `v-on` and `@`, of `v-for` the list after `in` or `of`, and a value for `v-bind`, `:`, `.` and every other `v-` whose value is code. */
function vueCode (text: string, value: AttributeValue): TemplateCode | undefined {
  const name = value.name.toLowerCase()
  if (/^(?:v-on(?:$|[:.])|@)/.test(name)) return { start: value.start, end: value.end, kind: 'statements' }
  if (name === 'v-for') {
    const alias = /^[\s\S]*?\s+(?:in|of)\s+/.exec(text.slice(value.start, value.end))
    return alias === null ? undefined : { start: value.start + alias[0].length, end: value.end, kind: 'value' }
  }
  if (/^(?:v-slot|v-else$|v-pre$|v-once$|v-cloak$)/.test(name)) return undefined
  return /^(?:v-|:|\.)/.test(name) ? { start: value.start, end: value.end, kind: 'value' } : undefined
}

/** The code of the Svelte tag `{...}` at `hole`: its expression, of `{#each}` up to `as` and of `{#await}` up to `then` or `catch`, `{@const}` a declaration, and none in a tag that closes or goes on a block. */
function svelteCode (text: string, hole: Span): TemplateCode | undefined {
  const from = hole.start + 1
  const to = hole.end - 1
  if (to <= from || text[to] !== '}') return undefined
  const tag = /^\s*([#:@/])(else\s+if\b|[a-z]*)/i.exec(text.slice(from, to))
  if (tag === null) return { start: from + (/^\s*\.\.\./.exec(text.slice(from, to))?.[0].length ?? 0), end: to, kind: 'value' }
  const after = from + tag[0].length
  const keyword = `${tag[1] ?? ''}${(tag[2] ?? '').replace(/\s+/g, ' ')}`
  if (SVELTE_VALUE.has(keyword)) return { start: after, end: to, kind: 'value' }
  if (keyword === '#each') return { start: after, end: topLevel(text, after, to, /\s+as\s/y) ?? to, kind: 'value' }
  if (keyword === '#await') return { start: after, end: topLevel(text, after, to, /\s+(?:then|catch)\b/y) ?? to, kind: 'value' }
  return keyword === '@const' ? { start: after - 'const'.length, end: to, kind: 'declaration' } : undefined
}

/** The component's own script blocks, the text that is not markup, the expressions its markup holds and the code of its template. */
function layoutOf (text: string, svelte: boolean): Layout {
  const layout: Layout = { scripts: [], text: [], holes: [], code: [] }
  const open: Open[] = []
  /** Whether a Vue template holds what is read now as markup, and not an element with `v-pre`. */
  const inVueTemplate = (): boolean => !svelte && open.length > 0 && open.every((element) => !element.pre)
  let index = 0
  while (index < text.length) {
    if (text.startsWith('<!--', index)) {
      const close = text.indexOf('-->', index + 4)
      const end = close === -1 ? text.length : close + 3
      layout.text.push({ start: index, end })
      index = end
    } else if (svelte ? text[index] === '{' : text.startsWith('{{', index)) {
      const close = svelte ? braceEnd(text, index) : text.indexOf('}}', index + 2)
      const end = svelte ? close : close === -1 ? text.length : close + 2
      layout.holes.push({ start: index, end })
      if (close !== -1 && inVueTemplate()) layout.code.push({ start: index + 2, end: close, kind: 'value' })
      index = end
    } else if (text[index] === '<' && text[index + 1] === '/') {
      const close = text.indexOf('>', index)
      const name = text.slice(index + 2, close === -1 ? text.length : close).trim().toLowerCase()
      const at = open.findLastIndex((element) => element.name === name)
      if (at !== -1) {
        (open[at] as Open).closed = true
        open.length = at
      }
      index = close === -1 ? text.length : close + 1
    } else if (text[index] === '<' && /[a-z]/i.test(text[index + 1] ?? '')) {
      const tag = startTag(text, index, svelte, layout.holes)
      const name = tag.name.toLowerCase()
      const pre = !svelte && tag.attrs.has('v-pre')
      if (!pre && inVueTemplate()) layout.code.push(...tag.values.flatMap((value) => vueCode(text, value) ?? []))
      const markup = name === 'template' && /^(?:html)?$/i.test(tag.attrs.get('lang')?.trim() ?? '')
      if (!tag.selfClosing && (RAW.has(name) || (!svelte && open.length === 0 && !markup))) {
        const close = closeOf(text, tag.end, tag.name)
        const content = { start: tag.end, end: close }
        if (name === 'script') layout.scripts.push({ content, attrs: tag.attrs, inside: [...open] })
        layout.text.push(content)
        const after = text.indexOf('>', close)
        index = after === -1 ? text.length : after + 1
      } else {
        if (!tag.selfClosing && !VOID.has(name)) open.push({ name, closed: false, pre })
        index = tag.end
      }
    } else {
      index += 1
    }
  }
  const code = svelte ? layout.holes.flatMap((hole) => svelteCode(text, hole) ?? []) : layout.code
  return { ...layout, code, scripts: layout.scripts.filter((script) => script.inside.every((element) => !element.closed)) }
}

/** The language a script block's tag says it is written in, if it says one. */
function languageOf (attrs: ReadonlyMap<string, string>): string | undefined {
  const lang = attrs.get('lang')?.trim().toLowerCase()
  if (lang === 'ts' || lang === 'typescript') return 'ts'
  if (lang === 'tsx' || lang === 'jsx') return lang
  if (lang === 'js' || lang === 'javascript') return 'js'
  return /typescript/i.test(attrs.get('type') ?? '') ? 'ts' : undefined
}

/** `text` with each span filled with `fill`, character for character. */
function filled (text: string, spans: readonly (Span & { fill: string })[]): string {
  let out = ''
  let at = 0
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const start = Math.max(span.start, at)
    out += text.slice(at, start) + span.fill.repeat(Math.max(0, span.end - start))
    at = Math.max(at, span.end)
  }
  return out + text.slice(at)
}

/** The code of the component `text`, the source of `file`: its scripts and its template's code in place, the name to parse them under, its template's `<webview>` tags, and how a Vue template reads its names. */
export function componentCode (text: string, file: string): ComponentCode {
  const svelte = /\.svelte$/i.test(file)
  const layout = layoutOf(text, svelte)
  const spans = layout.scripts.map((script) => script.content)
  const language = layout.scripts.map((script) => languageOf(script.attrs)).find((found) => found !== undefined) ?? 'js'
  const parseAs = `${file}.${language}`
  const code = codeInPlace(text, spans, layout.code, parseAs)
  const names = (): TemplateNames['names'] => (layout.scripts.some((script) => script.attrs.has('setup')) ? 'file' : setupNames(codeInPlace(text, spans, [], parseAs).text, parseAs))
  const view = filled(text, [...layout.text.map((span) => ({ ...span, fill: ' ' })), ...layout.holes.map((span) => ({ ...span, fill: HOLE }))])
  const markup = webviewTags(view).map((tag): ScannedUse => ({
    module: 'web',
    member: 'webview',
    args: [tag.src],
    ...placeIn(text, tag.at),
    ...(tag.head === undefined || tag.head === '' ? {} : { notes: [{ head: tag.head, built: true as const }] })
  }))
  return { text: code.text, parseAs, markup, ...(svelte || code.kept.length === 0 ? {} : { template: { spans: code.kept, names: names() } }) }
}
