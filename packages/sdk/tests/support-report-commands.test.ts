// What `start` and `build` print of the Node and Electron support report: its block among their lines, its marks as they
// are while each value of the project is shown by its code points, and an exit code the report never changes. Read against
// the table of the shim at `ORIVON_SHIM_ROOT`; skipped, saying why, while that shim has none.
import type { TestContext } from 'vitest'
import { describe, expect, it, vi } from 'vitest'
import { readSupportTable } from '../src/report/read-table.ts'
import * as words from '../src/words.ts'
import { blockAfter, freePort, placed, plainSite, runCli, startOutput, writeFolder } from './docs-pages-support.ts'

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

/** A site whose own script reads a file, and a package it imports that reads one, asks for the host name and makes a link. */
const WITH_PACKAGE = {
  ...plainSite("import 'pkg'\nimport { readFileSync } from 'node:fs'\nreadFileSync('a')\n", 'src/main.ts'),
  'package.json': JSON.stringify({ name: 'acme-shop', version: '1.0.0', dependencies: { pkg: '1.0.0' } }),
  'node_modules/pkg/package.json': JSON.stringify({ name: 'pkg', version: '1.0.0', main: 'index.js' }),
  'node_modules/pkg/index.js': placed({
    1: "const { readFileSync, symlinkSync } = require('node:fs')",
    2: "const os = require('node:os')",
    3: "readFileSync('b')",
    4: 'os.hostname()',
    5: "symlinkSync('a', 'b')"
  })
}

describe('the report of a project with a package, by default and with --full', () => {
  const SUMMARIZED = ['pkg: 2 functions work slightly differently']

  it('build prints the project\'s own lines and the package\'s unsupported one, then one line for the rest of the package', async (context) => {
    tableOrSkip(context)
    const built = await runCli(writeFolder(WITH_PACKAGE), ['build'])
    const block = blockAfter(built.text, words.SUPPORT_TITLE).split('\n')
    expect(block.slice(1, 3).map((line) => line.split(/ {3,}/).slice(0, 3).join(' | '))).toEqual([
      '  ◐ partial | fs.readFileSync | src/main.ts:3',
      '  ✕ unsupported | fs.symlinkSync | node_modules/pkg/index.js:5'
    ])
    expect(block.slice(3, -2)).toEqual(SUMMARIZED.map((line) => `  ${line}`))
    expect(block.at(-1)).toBe('1 unsupported, 3 to review')
    expect(built.text).toContain(words.SUPPORT_FULL_HINT)
    expect(built.code).toBe(0)
  })

  it('build --full prints every line, with no line for the package and no hint, and the same summary', async (context) => {
    tableOrSkip(context)
    const built = await runCli(writeFolder(WITH_PACKAGE), ['build', '--full'])
    const block = blockAfter(built.text, words.SUPPORT_TITLE).split('\n')
    expect(block.slice(1, -2).map((line) => line.split(/ {3,}/).slice(0, 3).join(' | '))).toEqual([
      '  ◐ partial | fs.readFileSync | src/main.ts:3',
      '  ✕ unsupported | fs.symlinkSync | node_modules/pkg/index.js:5',
      '  ◐ partial | fs.readFileSync | node_modules/pkg/index.js:3',
      '  ≠ different | os.hostname | node_modules/pkg/index.js:4'
    ])
    expect(block.at(-1)).toBe('1 unsupported, 3 to review')
    expect(built.text).not.toContain(words.SUPPORT_FULL_HINT)
    expect(built.code).toBe(0)
  })

  it('start takes --full as build does', async (context) => {
    tableOrSkip(context)
    const port = await freePort()
    const write = (): string => writeFolder({ ...WITH_PACKAGE, 'orivon.json': JSON.stringify({ port }) })
    const by = await runCli(write(), ['start'], /^Web3site ready/)
    expect(by.text).toContain(SUMMARIZED[0])
    expect(by.text).toContain(words.SUPPORT_FULL_HINT)
    const full = await runCli(write(), ['start', '--full'], /^Web3site ready/)
    expect(full.text).not.toContain(SUMMARIZED[0])
    expect(blockAfter(full.text, words.SUPPORT_TITLE)).toContain('node_modules/pkg/index.js:4')
  })

  it('start --full in a folder it loads as it is, which has no support report, is a usage error', async () => {
    const ran = await runCli(writeFolder({ 'index.html': '<!doctype html>\n' }), ['start', '--full'])
    expect(ran.code).toBe(2)
    expect(ran.text).toContain(words.devFlagNeedsSite('--full'))
  })
})
