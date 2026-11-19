// A file may not open with more than 25 comment lines before its first line of
// code. The run is measured, not the density: comments beside the code they
// explain are fine, an essay every reader crosses before line one is not. A copy
// taken from Orivon is left to the side that writes it.
import { isInvokedDirectly, readText, report, rootFromArgv, walk } from './lib.ts'
import type { Problem } from './lib.ts'
import { recordedPaths } from './sync/source-file.ts'

export const LEADING_LIMIT = 25

const CODE = /\.(?:ts|mts|cts|js|mjs|cjs)$/

/** Comment lines at the top of a source text; blank lines and a shebang do not end the run or count. */
export function leadingCommentLines (source: string): number {
  let run = 0
  let inBlock = false
  for (const raw of source.split('\n')) {
    const line = raw.trim()
    if (inBlock) {
      run += 1
      if (line.includes('*/')) inBlock = false
    } else if (line === '' || line.startsWith('#!')) {
      continue
    } else if (line.startsWith('//')) {
      run += 1
    } else if (line.startsWith('/*')) {
      run += 1
      inBlock = !line.includes('*/', 2)
    } else {
      break
    }
  }
  return run
}

export async function checkComments (root: string): Promise<Problem[]> {
  const problems: Problem[] = []
  const synced = await recordedPaths(root)
  for (const file of await walk(root)) {
    if (!CODE.test(file) || synced.has(file)) continue
    const text = await readText(root, file)
    if (text === undefined) continue
    const run = leadingCommentLines(text)
    if (run > LEADING_LIMIT) {
      problems.push({ file, what: `${String(run)} leading comment lines, limit ${String(LEADING_LIMIT)}: keep the code's reason in the directory README` })
    }
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:comments', await checkComments(rootFromArgv()))
