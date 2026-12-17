// A page with tens of thousands of inline scripts: fitting it costs time in proportion to its size, as the proxy fits every page
// the dev server answers on its one event loop and `build` fits every page it writes. The line of an offset is found by bisection.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { readPage } from '../src/bundle/page-read.ts'
import { hint } from '../src/findings.ts'
import * as words from '../src/words.ts'

const SCRIPTS = 32_000
const ENDINGS = ['\n', '\r\n', '\r']

/** One script on each line, the line ends of the three kinds in turn; every second script reads `import.meta`, which is said with its line. A classic script declares a name, so that none is one of a run. */
function largePage (count: number): string {
  const lines = Array.from({ length: count }, (_, at) => (at % 2 === 0 ? `<script>var n${String(at)} = ${String(at)}</script>` : `<script type="module">console.log(import.meta.url, ${String(at)})</script>`) + (ENDINGS[at % 3] as string))
  return `<!doctype html><html><head></head><body>\n${lines.join('')}</body></html>`
}

/** The line of `offset` counted from the start of the text: CR LF, LF and a lone CR each end one line. */
function lineByCounting (text: string, offset: number): number {
  let line = 1
  for (let at = 0; at < Math.min(offset, text.length); at += 1) {
    if (text[at] === '\r' && text[at + 1] === '\n') continue
    if (text[at] === '\n' || text[at] === '\r') line += 1
  }
  return line
}

/** The digest of everything `fitPage` gives for the page of `SCRIPTS` scripts: its text, the files beside it and what it says. It changes only when a fitted page does. */
const FITTED_DIGEST = '959e7cf5b40c420e142d82609d48b41a8e148e8d87cae7c62fb27c2360a291ab'
/** How many times the cost of reading the page fitting it may cost: about twice when a line is found by bisection, and some thirty times with a search through the lines for each script. */
const MOST_TIMES = 8
/** What twenty thousand lookups of a line may take, in milliseconds: a few are enough, and a search from the first line takes seconds. */
const LOOKUPS_MS = 250

describe('the line of an offset', () => {
  it('is the number of line starts at or before it, on every offset of a text with all three line ends', () => {
    const text = 'a\nb\r\nc\rd\r\r\ne\n\nf'
    const { lineAt } = readPage(text)
    for (let offset = 0; offset <= text.length; offset += 1) expect(lineAt(offset), `offset ${String(offset)}`).toBe(lineByCounting(text, offset))
    expect(lineAt(text.length + 50)).toBe(lineByCounting(text, text.length))
    expect(lineAt(-1)).toBe(0)
  })

  it('is found in time that does not grow with the number of lines: 20000 lookups in a text of 40000 lines', () => {
    const text = 'x\n'.repeat(40_000)
    const { lineAt } = readPage(text)
    let sum = 0
    let expected = 0
    const started = performance.now()
    for (let offset = 0; offset < text.length; offset += 4) sum += lineAt(offset)
    const taken = performance.now() - started
    for (let offset = 0; offset < text.length; offset += 4) expected += Math.floor(offset / 2) + 1
    expect(sum).toBe(expected)
    expect(taken).toBeLessThan(LOOKUPS_MS)
  })
})

describe('fitting a page of 32000 inline scripts', () => {
  it('writes the same bytes, files and findings as ever, with the line of each hint', () => {
    const fitted = fitPage(largePage(SCRIPTS), 'index.html')
    expect(fitted.files).toHaveLength(SCRIPTS)
    expect(fitted.findings).toHaveLength(SCRIPTS / 2)
    expect(fitted.findings[0]).toEqual(hint('index.html', words.pageImportMeta(3)))
    expect(fitted.findings.at(-1)).toEqual(hint('index.html', words.pageImportMeta(SCRIPTS + 1)))
    expect(createHash('sha256').update(JSON.stringify(fitted)).digest('hex')).toBe(FITTED_DIGEST)
  }, 60_000)

  it('costs a few times what reading the page costs, so the proxy that fits it on its one event loop is not stalled for seconds', () => {
    const page = largePage(SCRIPTS)
    const fastest = (work: () => unknown, runs: number[]): number => {
      const started = performance.now()
      work()
      runs.push(performance.now() - started)
      return Math.min(...runs)
    }
    const fitting: number[] = []
    const reading: number[] = []
    let times = Infinity
    // A loaded computer slows both alike, and may stall one run: the page is fitted and read in turn, and the fastest run of each is compared.
    for (let run = 0; run < 3 && times >= MOST_TIMES; run += 1) times = fastest(() => fitPage(page, 'index.html'), fitting) / fastest(() => readPage(page), reading)
    expect(times).toBeLessThan(MOST_TIMES)
  }, 120_000)
})
