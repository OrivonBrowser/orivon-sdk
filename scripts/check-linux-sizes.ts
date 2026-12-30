// The download sizes docs/site-linux-libraries.md gives are those of packages/site/linux/downloads.json: this writes
// them (`--write`) and fails where a page says another. MB as the command says it while fetching, 1024 * 1024 bytes.
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isInvokedDirectly, readText, report, rootFromArgv } from './lib.ts'
import type { Problem } from './lib.ts'

export const PAGE = 'docs/site-linux-libraries.md'
export const DOWNLOADS = 'packages/site/linux/downloads.json'

/** A table cell that names sets and a size: `gtk3`, `gtk4` (7 and 6 MB). */
const CELL = /((?:`[a-z0-9]+`, )*`[a-z0-9]+`) \([0-9.]+(?: and [0-9.]+)* MB\)/g

type Files = Record<string, { size: number }>

function shown (bytes: number): string {
  const mib = bytes / 1024 / 1024
  return mib < 2.95 ? Math.max(0.1, mib).toFixed(1) : String(Math.round(mib))
}

/** The page with every size as the downloads have it, and the sets no download is named for. */
export function sized (page: string, files: Files): { page: string, lacking: string[] } {
  const lacking: string[] = []
  const written = page.replace(CELL, (cell: string, sets: string) => {
    const sizes = sets.split(', ').map((quoted) => {
      const set = quoted.slice(1, -1)
      // The fork build's where a set has one: what most programs take.
      const entry = files[`orivon-linux-libs-${set}-fork.tar.xz`] ?? files[`orivon-linux-libs-${set}-eh.tar.xz`]
      if (entry === undefined) lacking.push(set)
      return entry === undefined ? undefined : shown(entry.size)
    })
    return sizes.includes(undefined) ? cell : `${sets} (${[...new Set(sizes)].join(' and ')} MB)`
  })
  return { page: written, lacking }
}

export async function checkLinuxSizes (root: string, write = false): Promise<Problem[]> {
  const page = await readText(root, PAGE).catch(() => undefined)
  const list = await readText(root, DOWNLOADS).catch(() => undefined)
  if (page === undefined || list === undefined) return []
  const { page: right, lacking } = sized(page, (JSON.parse(list) as { files: Files }).files)
  const problems: Problem[] = lacking.map((set) => ({ file: PAGE, what: `gives a size for the set "${set}", which ${DOWNLOADS} has no archive of` }))
  if (right === page) return problems
  if (write) {
    await writeFile(join(root, PAGE), right)
    return problems
  }
  const lines = page.split('\n')
  right.split('\n').forEach((line, at) => {
    if (line !== lines[at]) problems.push({ file: PAGE, line: at + 1, what: `its download size is not that of ${DOWNLOADS}: run node scripts/check-linux-sizes.ts --write` })
  })
  return problems
}

if (isInvokedDirectly(import.meta.url)) {
  report('check:linux-sizes', await checkLinuxSizes(rootFromArgv(process.argv.filter((each) => each !== '--write')), process.argv.includes('--write')))
}
