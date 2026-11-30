// What the early file leaves out. `build` writes one early file for each page that has `on...=` attributes and the site publishes it with the page, so the file holds one
// comment, its first line, and none of the SDK's own: those stand in `src/bundle/page-early.ts` for whoever maintains it. The rows are the site's own code, put in as `rowList`
// writes them: a `//` in a row may be inside a string, so the file is never read for comments, and the SDK's fixed text is made without them before the rows come in.
import { describe, expect, it } from 'vitest'
import { earlyFile } from '../src/bundle/page-early.ts'
import { MARKER, nameInComment, rowList } from '../src/bundle/page-handlers.ts'
import type { HandlerRow } from '../src/bundle/page-handlers.ts'

const row = (marker: string, event: string, window: boolean, code: string): HandlerRow => ({ marker, event, window, code })

const PLAIN = row('m1', 'click', false, 'go()')
const IN_STRING = row('m2', 'load', true, "location.href = 'https://example.com/a'; log('//')")
const WITH_COMMENT = row('m3', 'click', false, '// a comment line of the site\ngo()\n// and another, after the call')

const PAGE = 'index.html'
/** The file with no row in it: the SDK's fixed text, which is the same whichever rows are put in. */
const FIXED = earlyFile(PAGE, [])
const HOLE = '([\n\n]);\n'
const FIRST = `// The on... attributes of ${nameInComment(PAGE)}, set on each element marked ${MARKER} as it is read or put in the page.`

describe('the early file', () => {
  it('holds one comment of the SDK\'s, its first line, which says what the file is and for which page', () => {
    expect(FIXED.split('\n')[0]).toBe(FIRST)
    expect(FIXED.split('\n').filter((line) => line.trimStart().startsWith('//'))).toEqual([FIRST])
    expect(FIXED.split('\n').slice(1).filter((line) => line.includes('//') || line.includes('/*'))).toEqual([])
  })

  it('names the page as the first line does for a name that holds a line end, and no other line carries it', () => {
    const text = earlyFile('a\nb<!--.html', [PLAIN])
    expect(text.split('\n')[0]).toBe(`// The on... attributes of ${nameInComment('a\nb<!--.html')}, set on each element marked ${MARKER} as it is read or put in the page.`)
    expect(text.split('\n').filter((line) => line.trimStart().startsWith('//'))).toHaveLength(1)
  })

  it.each([
    ['a row of the site\'s code', [PLAIN]],
    ['a row whose code holds `//` in a string', [IN_STRING]],
    ['a row whose code holds a `//` comment line', [WITH_COMMENT]],
    ['all three, with the window\'s row between', [PLAIN, IN_STRING, WITH_COMMENT]],
  ] as const)('puts %s in as rowList wrote it, and the SDK\'s text around it is the same whichever rows are put in', (_what, rows) => {
    expect(FIXED.endsWith(HOLE)).toBe(true)
    expect(earlyFile(PAGE, rows)).toBe(`${FIXED.slice(0, -HOLE.length)}([\n${rowList(rows)}\n]);\n`)
  })

  it('keeps the comments of a row, whole, and counts none of them among the SDK\'s', () => {
    const text = earlyFile(PAGE, [WITH_COMMENT])
    expect(text).toContain('function (event) {\n// a comment line of the site\ngo()\n// and another, after the call\n    }]')
    expect(text.split('\n').filter((line) => line.startsWith('//'))).toEqual([FIRST, '// a comment line of the site', '// and another, after the call'])
  })
})
