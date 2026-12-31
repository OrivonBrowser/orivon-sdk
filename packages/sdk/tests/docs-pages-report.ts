// What the three pages that describe the support report say of its length, held to `start` and `build`: the lines of the site's own code and of every
// function that does not work at all, one line for the rest of a package, and `--full` for every line. The site is the Web3sites page's four calls and a
// package, `ws`, whose four functions work a little differently and one does not work at all.
import { expect } from 'vitest'
import { reportSite } from './docs-pages-fixtures.ts'
import { blockAfter, placed, runCli, writeFolder } from './docs-pages-support.ts'
import { freePort } from './port.ts'

const TITLE = 'Node and Electron support'
/** The time of a row that holds `start` and `build` to the report: four runs, about 30 s on Windows alone and more in a full run. */
export const REPORT_ROW_MS = 1_200_000

/** The page's four calls, and `import 'ws'` ahead of them. */
export function packageReportSite (): Record<string, string> {
  const files = reportSite()
  return {
    ...files,
    'src/main.ts': `import 'ws'\n${files['src/main.ts'] ?? ''}`,
    'package.json': JSON.stringify({ name: 'acme-shop', version: '1.0.0', dependencies: { ws: '8.0.0' } }),
    'node_modules/ws/package.json': JSON.stringify({ name: 'ws', version: '8.0.0', main: 'index.js' }),
    'node_modules/ws/index.js': placed({
      1: "const fs = require('node:fs')",
      2: "const os = require('node:os')",
      3: "const tls = require('node:tls')",
      4: "fs.readFileSync('a')",
      5: "fs.writeFile('b', 'x', () => undefined)",
      6: 'os.hostname()',
      7: "tls.connect({ host: 'example.com', port: 443 })",
      8: "require('node:v8').writeHeapSnapshot()"
    })
  }
}

/** The report of `start` with `extra` after it. */
async function started (extra: readonly string[]): Promise<string> {
  const dir = writeFolder({ ...packageReportSite(), 'orivon.json': JSON.stringify({ port: await freePort() }) })
  return (await runCli(dir, ['start', ...extra], /^Web3site ready/)).text
}

/** The report of `build` with `extra` after it. */
async function built (extra: readonly string[]): Promise<string> {
  return (await runCli(writeFolder(packageReportSite()), ['build', ...extra])).text
}

/**
 * What a page that says "your own code is listed in full, and so is every function that does not work at all, wherever it is; the rest of each package is
 * one line, such as `example`, and `--full` prints every line" holds `start` and `build` to: `example` is the line the report prints for the package.
 */
export async function expectDefaultThenFull (example: string): Promise<void> {
  const own = ['src/api.ts:8', 'src/settings.ts:4', 'src/mail.ts:21', 'src/About.tsx:9']
  for (const [name, text] of [['start', await started([])], ['build', await built([])]] as const) {
    const block = blockAfter(text, TITLE).split('\n')
    for (const place of own) expect(block.some((line) => line.includes(place)), `${name}: ${place}`).toBe(true)
    expect(block.filter((line) => line.includes('node_modules/ws/')).map((line) => line.trim().split(/ {3,}/).slice(0, 3).join(' | ')), `${name}: the package's rows`).toEqual(['✕ unsupported | v8.writeHeapSnapshot | node_modules/ws/index.js:8'])
    expect(block, `${name}: the package's line`).toContain(`  ${example}`)
    expect(block.at(-1), `${name}: the summary counts every row`).toBe('2 unsupported, 7 to review')
  }
  for (const [name, text] of [['start --full', await started(['--full'])], ['build --full', await built(['--full'])]] as const) {
    const block = blockAfter(text, TITLE).split('\n')
    expect(block.filter((line) => line.includes('node_modules/ws/')).map((line) => line.trim().split(/ {3,}/)[1]), name).toEqual(['v8.writeHeapSnapshot', 'fs.readFileSync', 'fs.writeFile', 'os.hostname', 'tls.connect'])
    expect(block.some((line) => line.startsWith('  ws: ')), `${name}: no line for a package`).toBe(false)
    expect(block.at(-1), name).toBe('2 unsupported, 7 to review')
  }
}
