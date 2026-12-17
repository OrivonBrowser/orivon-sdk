// `orivon.fs`, the files of the site's private folder that the page reaches through its own `orivon`, is the permission `fs` as
// Node's `fs` is: a page that calls it asks for it, in the page's code and in a script a component forks.
import { describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'
import { readSite } from './detect-site-support.ts'

describe('a call of orivon.fs', () => {
  it.each([
    ['through window', "await window.orivon.fs.writeFile('notes.txt', 'a')\n"],
    ['through globalThis', "await globalThis.orivon.fs.readFile('notes.txt')\n"],
    ['through self', "await self.orivon.fs.mkdir('notes')\n"],
    ['as the global orivon', "await orivon.fs.readdir('.')\n"],
    ['a name that holds it', "const files = window.orivon.fs\nawait files.readFile('notes.txt')\n"],
    ['through getOrivon', "import { getOrivon } from '@orivon/site'\nconst site = getOrivon()\nawait site.fs.unlink('notes.txt')\n"]
  ])('%s declares fs, at the line of the use', async (_form, code) => {
    const found = await readSite(code)
    expect(found.detection.capabilities).toEqual({ fs: {} })
    expect(found.rows).toHaveLength(1)
    expect(found.rows[0]).toMatch(/^fs {2}main\.js:\d+$/)
    expect(found.detection.rows[0]?.reads).toBe(words.READS_FS)
    expect(found.warnings).toEqual([])
  })

  it('declares fs once for a file that calls it more than once', async () => {
    const found = await readSite("await orivon.fs.writeFile('a', 'b')\nawait orivon.fs.readFile('a')\n")
    expect(found.rows).toEqual(['fs  main.js:1'])
  })

  it('declares fs for a script a component forks, with the fork named', async () => {
    const found = await readSite("import { fork } from 'node:child_process'\nfork('/child.js')\n", { 'child.js': "await orivon.fs.writeFile('child.txt', 'x')\nprocess.send('written')\n" })
    expect(found.rows).toEqual(['fs  child.js:1'])
    expect(found.detection.rows[0]?.reads).toBe(words.readsForked(words.READS_FS, 'main.js', 2))
    expect(found.detection.capabilities).toEqual({ fs: {} })
  })

  it('leaves the page\'s other functions as they were: fetch is fetch, and a member that is no file call is no fs', async () => {
    const fetched = await readSite("await orivon.fetch('https://example.com')\n")
    expect(fetched.detection.capabilities).toEqual({ fetch: {} })
    const other = await readSite("const mine = { fsx: 1 }\nconsole.log(mine.fsx, orivon.version)\n")
    expect(other.detection.capabilities).toEqual({})
  })

  it('does not ask for fs for an orivon the code makes itself', async () => {
    const found = await readSite("const orivon = { fs: { readFile: () => 'x' } }\norivon.fs.readFile('a')\n")
    expect(found.detection.capabilities).toEqual({})
  })
})
