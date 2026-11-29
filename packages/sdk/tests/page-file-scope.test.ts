// What a bare name in the code of a moved `on...=` attribute reaches. A browser compiles an attribute in the scopes of its element, its form and the document, over the
// page's global scope, so `done()`, `read()`, `set('dark')` and `call()` are the page's own functions when the page defines them. The functions of the rows are made at the
// top level of the file and handed to the file's own function, so no name the file declares stands between a row's code and the page's globals, and the code can read or
// change nothing of the file's state.
import { describe, expect, it } from 'vitest'
import { StandErrorEvent, StandPage, written } from './page-stand.ts'
import type { Stand } from './page-stand.ts'

/** What the function of a row takes: its own parameters (the window's error handler has five), which are the row's and not the file's. */
const ROW_PARAMETERS = ['event', 'source', 'lineno', 'colno', 'error']

/**
 * Every name a file declares, read from its text: a `var`, a function's own name and the parameters of each function. The text is of a file whose rows hold no code of their
 * own, comments are left out, and the parameters of a row's function are not the file's. A name a later version of a file declares is one of these too.
 */
function declared (text: string): string[] {
  const code = text.split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n')
  const names = new Set<string>()
  for (const match of code.matchAll(/\bvar\s+([A-Za-z_$][\w$]*)/g)) names.add(match[1] as string)
  for (const match of code.matchAll(/\bfunction\s*([A-Za-z_$][\w$]*)?\s*\(([^)]*)\)/g)) {
    if (match[1] !== undefined) names.add(match[1])
    for (const parameter of (match[2] as string).split(',')) if (/^[A-Za-z_$][\w$]*$/.test(parameter.trim())) names.add(parameter.trim())
  }
  for (const own of ROW_PARAMETERS) names.delete(own)
  return [...names].sort()
}

/** A kind of file, as the page that makes it, the file's text in `written`, and the two events the page's two rows are for, in the order they are fired. */
interface Kind {
  /** A page whose first row holds `first` and whose second holds `second`. */
  page: (first: string, second: string) => string
  /** Where the file with the rows is: the early file stands ahead, the handlers file at the end. */
  file: 'ahead' | 'end'
  /** Fires the event of the first or of the second row; the elements are the marked ones of the page, in order. */
  fire: (page: StandPage, elements: Stand[], step: 0 | 1) => void
}

/** The early file (two buttons), the handlers file for `<html>` (two events of one element), and the handlers file of a page that holds the window's error handler, which has a `call` of its own. */
const KINDS: Record<'early' | 'handlers' | 'window', Kind> = {
  early: {
    page: (first, second) => `<body><button onclick="${first}">a</button><button onclick="${second}">b</button></body>`,
    file: 'ahead',
    fire: (_page, elements, step) => { elements[step]?.dispatch('click') }
  },
  handlers: {
    page: (first, second) => `<html onclick="${first}" ondblclick="${second}"><head></head><body><p>x</p></body></html>`,
    file: 'end',
    fire: (_page, elements, step) => { elements[0]?.dispatch(step === 0 ? 'click' : 'dblclick') }
  },
  window: {
    page: (first, second) => `<html><head></head><body onerror="${first}" onload="${second}"><p>x</p></body></html>`,
    file: 'end',
    fire: (page, _elements, step) => { page.window.dispatch(step === 0 ? 'error' : 'load', step === 0 ? new StandErrorEvent() : undefined) }
  }
}

const NOTHING = 'void 0'
const SAMPLES = Object.fromEntries(Object.entries(KINDS).map(([name, kind]) => {
  const files = written(kind.page(NOTHING, NOTHING))
  return [name, (kind.file === 'ahead' ? files.ahead : files.end) ?? '']
})) as Record<keyof typeof KINDS, string>

/** The page of `kind` with the two rows' code, its files run as script tags once its globals are set by `globals`, and then the events of the rows fired as far as `steps` says; the page, and its elements. */
function run (kind: keyof typeof KINDS, first: string, second: string, steps: 1 | 2, globals: (page: StandPage) => void = () => undefined): StandPage {
  const how = KINDS[kind]
  const files = written(how.page(first, second))
  const page = new StandPage()
  globals(page)
  const elements = kind === 'early' ? [page.element(1), page.element(2)] : [page.element(1)]
  page.runScript(files.ahead)
  page.runScript(files.end)
  page.readParsed()
  for (const step of [0, 1] as const) if (step < steps) how.fire(page, elements, step)
  return page
}

describe('the names the files declare, as they are read from the files', () => {
  it('are the ones the files hold, so that a list that reads none is no list', () => {
    expect(declared(SAMPLES.early)).toEqual(expect.arrayContaining(['rows', 'types', 'byId', 'call', 'set', 'done', 'once', 'rowsOf', 'hear', 'read']))
    expect(declared(SAMPLES.handlers)).toEqual(expect.arrayContaining(['rows', 'call', 'set']))
    expect(declared(SAMPLES.window)).toEqual(expect.arrayContaining(['rows', 'call', 'set', 'value']))
  })
})

describe.each(['early', 'handlers', 'window'] as const)('a bare name in the code of a row, in the %s file', (kind) => {
  const names = declared(SAMPLES[kind])

  it.each(names)('reaches the page\'s own %s, which the page defines as a global, and not the file\'s', (name) => {
    const called: string[] = []
    const page = run(kind, `${name}()`, NOTHING, 1, (made) => { made.globals[name] = () => { called.push(name) } })
    expect(called).toEqual([name])
    expect(page.errors).toEqual([])
  })

  it('reads nothing of the file: every name the file declares is undefined in the code of a row, where the page defines none', () => {
    const page = run(kind, `seen.push({ args: [${names.map((name) => `typeof ${name}`).join(', ')}] })`, NOTHING, 1)
    expect(page.seen.map((ran) => ran.args)).toEqual([names.map(() => 'undefined')])
  })

  it('changes nothing of the file: code that assigns every name leaves the next row to run as it did, and the names are the page\'s', () => {
    const page = run(kind, `${names.map((name) => `${name} = 0`).join('; ')}; seen.push({ args: ['first'] })`, "seen.push({ args: ['second'] })", 2)
    expect(page.seen.map((ran) => ran.args)).toEqual([['first'], ['second']])
    for (const name of names) expect(page.globals[name], name).toBe(0)
  })

  it('leaves no name on the page: the global scope holds the same names after the file has run as before', () => {
    const files = written(KINDS[kind].page(NOTHING, NOTHING))
    const page = new StandPage()
    const before = Object.keys(page.globals).sort()
    page.runScript(files.ahead)
    page.runScript(files.end)
    expect(Object.keys(page.globals).sort()).toEqual(before)
  })
})
