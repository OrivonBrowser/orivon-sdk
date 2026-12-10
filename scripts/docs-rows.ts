// `npm run docs:rows`: how many rows the tests of the documentation pages hold, how many of them still expect to fail, and
// which. A row is one `it` of `packages/sdk/tests/docs-pages-<page>.test.ts`, named `<page>.mdx:<line> <promise>`; one that
// the code does not keep yet carries the mark `(expected to fail)` in its name and runs as `it.fails`. A row is changed from
// `fails` to `holds` when the code starts to keep it, and then it leaves this list.
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { REPO_ROOT, isInvokedDirectly } from './lib.ts'

export const EXPECTED_MARK = '(expected to fail)'
const FILTER = 'packages/sdk/tests/docs-pages-'
const FILE = /docs-pages-([\w-]+)\.test\.ts$/

/** One test as `vitest list --json` prints it. */
export interface Row {
  name: string
  file: string
}

export interface PageRows {
  page: string
  rows: number
  /** The names of the rows that expect to fail, without the describe they sit in and without the mark. */
  expected: string[]
}

/** The rows of each page, in the order the tests list them. */
export function groupRows (list: readonly Row[]): PageRows[] {
  const pages = new Map<string, PageRows>()
  for (const row of list) {
    const page = FILE.exec(row.file)?.[1]
    if (page === undefined) continue
    const held = pages.get(page) ?? { page, rows: 0, expected: [] }
    held.rows += 1
    const inside = row.name.indexOf(` > ${EXPECTED_MARK} `)
    const marked = row.name.startsWith(`${EXPECTED_MARK} `) ? 0 : (inside === -1 ? -1 : inside + 3)
    if (marked !== -1) held.expected.push(row.name.slice(marked + EXPECTED_MARK.length + 1))
    pages.set(page, held)
  }
  return [...pages.values()]
}

/** The lines `docs:rows` prints: a count for each page and in all, then which rows expect to fail unless `countsOnly`. */
export function formatRows (pages: readonly PageRows[], countsOnly = false): string[] {
  const width = Math.max(...pages.map((page) => page.page.length), 'total'.length)
  const line = (name: string, rows: number, expected: number): string => `${name.padEnd(width)}   ${String(rows).padStart(4)} rows   ${String(expected).padStart(4)} expect to fail   ${String(rows - expected).padStart(4)} hold`
  const out = pages.map((page) => line(page.page, page.rows, page.expected.length))
  out.push(line('total', pages.reduce((sum, page) => sum + page.rows, 0), pages.reduce((sum, page) => sum + page.expected.length, 0)))
  if (countsOnly) return out
  for (const page of pages.filter((candidate) => candidate.expected.length > 0)) {
    out.push('', `${page.page}: expect to fail`)
    for (const name of page.expected) out.push(`  ${name}`)
  }
  return out
}

/** What `vitest list` finds in the tests of the pages, run from `root`. */
export function listRows (root: string): Promise<Row[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, 'node_modules/vitest/vitest.mjs'), 'list', FILTER, '--json'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk: Buffer) => { out += chunk.toString() })
    child.stderr.on('data', (chunk: Buffer) => { err += chunk.toString() })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`vitest list ended with ${String(code)}: ${err.trim()}`))
      else resolve(JSON.parse(out.slice(out.indexOf('['))) as Row[])
    })
  })
}

if (isInvokedDirectly(import.meta.url)) {
  const pages = groupRows(await listRows(REPO_ROOT))
  process.stdout.write(`${formatRows(pages, process.argv.includes('--counts')).join('\n')}\n`)
}
