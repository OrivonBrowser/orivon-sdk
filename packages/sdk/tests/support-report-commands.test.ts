// What `start` and `build` print of the Node and Electron support report: its block among their lines, its marks as they
// are while each value of the project is shown by its code points, and an exit code the report never changes. Read against
// the table of the shim at `ORIVON_SHIM_ROOT`; skipped, saying why, while that shim has none.
import type { TestContext } from 'vitest'
import { describe, expect, it, vi } from 'vitest'
import { readSupportTable } from '../src/report/read-table.ts'
import * as words from '../src/words.ts'
import { blockAfter, placed, plainSite, runCli, startOutput, writeFolder } from './docs-pages-support.ts'

vi.setConfig({ testTimeout: 60_000 })

/** A site whose own script, in a file named with a letter that is not ASCII, reads a file, the host name and makes a link. */
const SITE = {
  ...plainSite("import './café.ts'\n", 'src/main.ts'),
  'src/café.ts': placed({
    1: "import { readFileSync, symlinkSync } from 'node:fs'",
    2: "import os from 'node:os'",
    4: "readFileSync('settings.json', 'utf8')",
    5: 'os.hostname()',
    6: "symlinkSync('a', 'b')"
  })
}

const tableOrSkip = (context: TestContext): void => {
  const read = readSupportTable()
  if ('finding' in read) context.skip(read.finding.what)
}

describe('the support report in the commands', () => {
  it('start prints its block with the marks as they are, and the file of each use by its code points', async (context) => {
    tableOrSkip(context)
    const { text } = await startOutput(SITE)
    const block = blockAfter(text, words.SUPPORT_TITLE).split('\n')
    expect(block.slice(1, 4).map((line) => line.split(/ {3,}/).slice(0, 3).join(' | '))).toEqual([
      '  ✕ unsupported | fs.symlinkSync | src/caf<U+00E9>.ts:6',
      '  ◐ partial | fs.readFileSync | src/caf<U+00E9>.ts:4',
      '  ≠ different | os.hostname | src/caf<U+00E9>.ts:5'
    ])
    expect(block.at(-1)).toBe('1 unsupported, 2 to review')
    expect(text).not.toContain('<U+2715>')
  })

  it('build prints the same block and ends with exit 0 over an unsupported call', async (context) => {
    tableOrSkip(context)
    const built = await runCli(writeFolder(SITE), ['build'])
    expect(blockAfter(built.text, words.SUPPORT_TITLE).split('\n').at(-1)).toBe('1 unsupported, 2 to review')
    expect(built.code).toBe(0)
  })
})
