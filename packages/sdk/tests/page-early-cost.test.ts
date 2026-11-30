// What the early file costs a page that is read, and changed, in many steps. Its observer stays for the document's life and is told what was added since the last script; it
// looks only at what the records name and at what the named elements hold, so the file's own reads for one call are at most twice the nodes that call added, however deep the
// tree added, and a page read in many steps costs its elements and not its elements once for each step. A file that searched the whole document at each call would visit every
// element once for each script, which this holds the file against: 20 scripts add 100 elements each, one of them marked, while the page is read and 20 more after it was.
// The document is searched whole at its three moments of reading (`readystatechange` twice and `DOMContentLoaded`), however many calls the page took.
import { describe, expect, it } from 'vitest'
import { resetWork, work } from './page-stand.ts'
import { StandPage, written } from './page-stand-page.ts'

const SCRIPTS = 20
const PER_STEP = 100
const ELEMENTS = 2 * SCRIPTS * PER_STEP

const files = written('<body><button onclick="go()">x</button></body>')
const marker = files.markers[0] as string
const early = files.early as string
/** The file with the observer told to search the whole document at each call, which is what the bound is not satisfied by. */
const sweeping = early.replace('new MutationObserver(look)', 'new MutationObserver(sweep)')

type Shape = 'siblings' | 'trees' | 'chain'

interface Cost {
  /** The most the file's own reads came to for one call: the elements it looked at and the attributes it read. */
  worst: number
  total: number
  /** What the readings at `readystatechange` and `DOMContentLoaded` looked at. */
  readings: number
  /** How many marked elements have their handler. */
  handlers: number
}

/**
 * A page read in `SCRIPTS` steps and changed in `SCRIPTS` more after it was read, each adding `PER_STEP` elements before a script of the page runs, one of them marked: as separate
 * elements, as a parser makes them (`siblings`), as one tree added at once, as `innerHTML` makes them (`trees`), or as one chain of elements each holding the next (`chain`).
 */
function read (text: string, shape: Shape): Cost {
  const page = new StandPage()
  page.globals.go = () => undefined
  page.runScript(text)
  let worst = 0
  let total = 0
  const steps = (): void => {
    for (let step = 0; step < SCRIPTS; step += 1) {
      resetWork()
      if (shape === 'siblings') {
        for (let at = 0; at < PER_STEP; at += 1) page.element(at === 0 ? marker : undefined)
      } else {
        const root = page.element(undefined, { detached: true })
        let parent = root
        for (let at = 0; at < PER_STEP - 1; at += 1) {
          const child = page.element(at === 0 ? marker : undefined, { detached: true })
          if (shape === 'trees') root.append(child)
          else parent = parent.append(child)
        }
        page.document.connect(root)
      }
      page.script(() => undefined)
      const used = work.scanned + work.read
      worst = Math.max(worst, used)
      total += used
    }
  }
  steps()
  resetWork()
  page.readParsed()
  page.loaded()
  const readings = work.scanned
  steps()
  const marked = page.document.querySelectorAll(`[onorivon="${marker}"]`)
  return { worst, total, readings, handlers: marked.filter((element) => typeof (element as unknown as { onclick: unknown }).onclick === 'function').length }
}

describe('the early file, for a page read and changed in many steps', () => {
  it.each<Shape>(['siblings', 'trees', 'chain'])('reads at most twice the nodes a call added, for each call, before the page was read and after it, whether they were added as %s', (shape) => {
    const cost = read(early, shape)
    expect(cost.handlers).toBe(2 * SCRIPTS)
    expect(cost.worst).toBeLessThanOrEqual(2 * PER_STEP)
  })

  it.each<Shape>(['siblings', 'trees', 'chain'])('searches the document whole at its three moments of reading and at no other, however many calls the page took (%s)', (shape) => {
    const cost = read(early, shape)
    expect(cost.readings).toBeLessThanOrEqual(3 * ELEMENTS / 2)
    expect(cost.total).toBeLessThanOrEqual(2 * ELEMENTS)
  })

  it.each<Shape>(['siblings', 'trees', 'chain'])('is what a file that searches the whole document at each call is not: that file visits every element once for each script (%s)', (shape) => {
    const swept = read(sweeping, shape)
    expect(swept.handlers).toBe(2 * SCRIPTS)
    expect(swept.worst).toBeGreaterThan(10 * PER_STEP)
    expect(swept.total).toBeGreaterThan(ELEMENTS * (SCRIPTS / 4))
    expect(swept.total).toBeGreaterThan(4 * read(early, shape).total)
  })

  it('sets the rows of a tree added at once, as a copy of a template\'s content or markup written by a script is, and of each element of it', () => {
    const page = new StandPage()
    page.globals.go = () => undefined
    page.runScript(early)
    const root = page.element(undefined, { detached: true })
    const deep = page.element(marker, { detached: true })
    const middle = page.element(undefined, { detached: true })
    middle.append(deep)
    root.append(middle)
    root.append(page.element(marker, { detached: true }))
    page.document.connect(root)
    page.script(() => undefined)
    const marked = page.document.querySelectorAll(`[onorivon="${marker}"]`)
    expect(marked).toHaveLength(2)
    for (const element of marked) expect(typeof (element as unknown as { onclick: unknown }).onclick).toBe('function')
  })
})
