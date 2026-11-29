// What the early file costs a page that is read in many steps. While the page is read, the file is told by an observer what was added since the last script and sets the
// rows of those elements; it looks only at what the records name, and once more at everything when the page has been read, so the work for a page is that of its
// elements (twice at most), however many scripts the page has. A file that searched the whole document at each call would visit every element once for each script,
// which this holds the file against: 20 scripts add 100 elements each, one of them marked.
import { describe, expect, it } from 'vitest'
import { resetWork, work } from './page-stand.ts'
import { StandPage, written } from './page-stand-page.ts'

const SCRIPTS = 20
const PER_STEP = 100
const ELEMENTS = SCRIPTS * PER_STEP

const files = written('<body><button onclick="go()">x</button></body>')
const marker = files.markers[0] as string
const early = files.early as string
/** The file with the observer told to search the whole document at each call, which is what the bound is not satisfied by. */
const sweeping = early.replace('new MutationObserver(look)', 'new MutationObserver(sweep)')

type Shape = 'siblings' | 'trees'

/**
 * A page read in `SCRIPTS` steps, each adding `PER_STEP` elements before a script of the page runs, one of them marked: as separate elements, as a parser makes them
 * (`siblings`), or as one tree added at once, as `innerHTML` makes them (`trees`). What the file visited, and how many marked elements have their handler.
 */
function read (text: string, shape: Shape): { scanned: number, attributes: number, handlers: number } {
  const page = new StandPage()
  page.globals.go = () => undefined
  page.runScript(text)
  resetWork()
  for (let step = 0; step < SCRIPTS; step += 1) {
    if (shape === 'siblings') {
      for (let at = 0; at < PER_STEP; at += 1) page.element(at === 0 ? marker : undefined)
    } else {
      const root = page.element(undefined, { detached: true })
      for (let at = 0; at < PER_STEP - 1; at += 1) root.append(page.element(at === 0 ? marker : undefined, { detached: true }))
      page.document.connect(root)
    }
    page.script(() => undefined)
  }
  page.readParsed()
  const cost = { scanned: work.scanned, attributes: work.read }
  const marked = page.document.querySelectorAll(`[data-orivon-on="${marker}"]`)
  return { ...cost, handlers: marked.filter((element) => typeof (element as unknown as { onclick: unknown }).onclick === 'function').length }
}

describe('the early file, for a page read in many steps', () => {
  it.each<Shape>(['siblings', 'trees'])('visits each element of the page twice at most, once for the script after it and once when the page has been read, whether they were added as %s', (shape) => {
    const cost = read(early, shape)
    expect(cost.handlers).toBe(SCRIPTS)
    expect(cost.scanned).toBeLessThanOrEqual(2 * ELEMENTS)
    expect(cost.attributes).toBeLessThanOrEqual(ELEMENTS + SCRIPTS * 4)
  })

  it.each<Shape>(['siblings', 'trees'])('is what a file that searches the whole document at each call is not: that file visits every element once for each script (%s)', (shape) => {
    const swept = read(sweeping, shape)
    expect(swept.handlers).toBe(SCRIPTS)
    expect(swept.scanned).toBeGreaterThan(ELEMENTS * (SCRIPTS / 4))
    expect(swept.scanned).toBeGreaterThan(4 * read(early, shape).scanned)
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
    const marked = page.document.querySelectorAll(`[data-orivon-on="${marker}"]`)
    expect(marked).toHaveLength(2)
    for (const element of marked) expect(typeof (element as unknown as { onclick: unknown }).onclick).toBe('function')
  })
})
