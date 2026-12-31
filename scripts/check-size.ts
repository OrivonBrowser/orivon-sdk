// No source file over 500 lines, no test over 800, no Markdown page a developer reads over 12 KB (every README, and
// every page under docs/, skills/ and templates/ and beside a package's README): a file that long has stopped being one
// thing. A copy taken from Orivon, and a file
// generated from one, is measured where it is written; here it could only be
// answered by editing it. Which files those are, the manifest says, not SOURCE.json.
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { isInvokedDirectly, readText, report, rootFromArgv, walk } from './lib.ts'
import type { Problem } from './lib.ts'
import { isSyncOwned } from './sync/owned.ts'

export const SOURCE_LIMIT = 500
export const TEST_LIMIT = 800
export const PAGE_LIMIT_BYTES = 12 * 1024

/** A README anywhere, and the pages a developer or an agent is sent to; CHANGELOG.md and the like are logs, not pages. */
const PAGE = /(?:^|\/)README\.md$|^(?:docs|skills|templates)\/.+\.md$|^packages\/[^/]+\/[^/]+\.md$/

const CODE = /\.(?:ts|mts|cts|js|mjs|cjs)$/
// Declaration files are generated from code that is itself measured.
const DECLARATION = /\.d\.[cm]?ts$/
const TEST = /\.test\.[cm]?[tj]s$/
// The Wayland protocols as TypeScript, written by packages/site/linux/scripts/protocols.mjs from their XML and never by hand:
// one file a group of interfaces, as long as the protocols are.
const GENERATED = /^packages\/site\/linux\/src\/display\/wire\/gen\/[^/]+\.ts$/

// What the display's scripts fetch or write beside themselves (.gitignore): archives of other projects, and the output of a run.
const FETCHED = /^packages\/site\/linux\/build\/(?:protocols|run)\//

export function countLines (text: string): number {
  if (text === '') return 0
  const lines = text.split('\n').length
  return text.endsWith('\n') ? lines - 1 : lines
}

export async function checkSize (root: string): Promise<Problem[]> {
  const problems: Problem[] = []
  for (const file of await walk(root)) {
    if (isSyncOwned(file) || FETCHED.test(file)) continue
    if (PAGE.test(file)) {
      const { size } = await stat(join(root, file))
      if (size > PAGE_LIMIT_BYTES) {
        problems.push({ file, what: `${String(size)} bytes, limit ${String(PAGE_LIMIT_BYTES)}: ${file.startsWith('docs/') ? 'split the page by idea' : 'move detail to a page under docs/'}` })
      }
      continue
    }
    if (!CODE.test(file) || DECLARATION.test(file) || GENERATED.test(file)) continue
    const text = await readText(root, file)
    if (text === undefined) continue
    const lines = countLines(text)
    const limit = TEST.test(file) ? TEST_LIMIT : SOURCE_LIMIT
    if (lines > limit) problems.push({ file, what: `${String(lines)} lines, limit ${String(limit)}: split it by idea` })
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:size', await checkSize(rootFromArgv()))
