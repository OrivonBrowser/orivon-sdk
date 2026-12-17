// Which of the files `fitPage` writes hold the rows of `on...=` attributes: what makes a file says it (`rows` on the file), and nothing reads it back from the file's text.
// The early file holds rows, and a moved script does not, whatever its text says. `build` counts the files that hold rows in its `Prepared` line.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { fitTree } from '../src/bundle/tree.ts'
import { temporary } from './bundle-support.ts'

const kindOf = (path: string): string => path.split('.').at(-3) ?? ''
/** Each file `fitPage` made, by its kind (`early`, `inline`), with whether it says it holds rows. */
const rowsOf = (html: string, path = 'index.html'): [string, true | undefined][] => fitPage(html, path).files.map((file) => [kindOf(file.path), file.rows])

describe('the files that hold rows', () => {
  it('are the early file, one for a page, whatever the elements and the window hold, and no other file', () => {
    expect(rowsOf('<body onload="a()"><button onclick="b()">x</button></body>')).toEqual([['early', true]])
    expect(rowsOf('<html onclick="a()"><body><p>x</p></body></html>')).toEqual([['early', true]])
  })

  it('are not a moved script, whatever its text says', () => {
    expect(rowsOf('<body><script>var rows = [1, 2]</script><button onclick="b()">x</button></body>')).toEqual([['inline', undefined], ['early', true]])
    expect(rowsOf('<script>var rows = [1, 2]</script><p>x</p>')).toEqual([['inline', undefined]])
  })

  it('are counted by `build` for what they are: a page named as a row list is read, and a script of the site that holds the text of one is not', () => {
    const root = temporary()
    mkdirSync(root, { recursive: true })
    const page = '<body><button onclick="go()">x</button><script>var rows = [1, 2]</script></body>'
    writeFileSync(join(root, 'index.html'), page)
    writeFileSync(join(root, 'var rows = [.html'), page)
    const fitted = fitTree(root)
    expect(fitted.findings.filter((finding) => finding.level === 'problem')).toEqual([])
    // The two pages hold the same script, which is one file.
    expect(fitted.files.map(kindOf).sort()).toEqual(['early', 'early', 'inline'])
    expect(fitted.attributeFiles).toBe(2)
  })
})
