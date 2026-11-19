// A package published to npm carries the licence its `license` field names, as a
// `LICENSE` file inside the tarball: the root files are not in it. An MIT package
// also carries the one `NOTICE` that says which of its files are copied from Orivon
// and under what grant. The check asks npm what it would pack, so a `files` list
// that leaves either out, or a copy that has drifted from the root text or from
// the other notices, fails here and not after a publish.
import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { isInvokedDirectly, report, rootFromArgv } from './lib.ts'
import type { Problem } from './lib.ts'

/** The root file that holds the text of each licence a package may name. */
export const ROOT_LICENCE_FILES: Readonly<Record<string, string>> = { MIT: 'LICENSE-MIT', 'BUSL-1.1': 'LICENSE' }

const PACKED_NAME = 'LICENSE'
const NOTICE_NAME = 'NOTICE'
/** The licences whose packages carry the NOTICE. */
const NOTICE_LICENCES: ReadonlySet<string> = new Set(['MIT'])
const run = promisify(execFile)

async function packedPaths (directory: string): Promise<string[] | { failure: string }> {
  try {
    const { stdout } = await run('npm', ['pack', '--dry-run', '--json'], { cwd: directory, shell: process.platform === 'win32', maxBuffer: 64 * 1024 * 1024 })
    const packed = JSON.parse(stdout) as { files?: { path: string }[] }[]
    return (packed[0]?.files ?? []).map((file) => file.path)
  } catch (error) {
    return { failure: (error as Error).message.split('\n')[0] ?? 'failed' }
  }
}

async function readOptional (path: string): Promise<Buffer | undefined> {
  return readFile(path).catch(() => undefined)
}

export async function checkLicenceFiles (root: string): Promise<Problem[]> {
  const problems: Problem[] = []
  const names = (await readdir(join(root, 'packages'), { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
  const packages = []
  for (const name of names) {
    const manifest = await readOptional(join(root, 'packages', name, 'package.json'))
    if (manifest !== undefined) packages.push({ name, manifest })
  }
  if (packages.length === 0) return [{ file: 'packages', what: 'holds no package with a package.json: there is nothing to check, which is not a pass' }]
  const missing = new Set<string>()
  const notices = new Map<string, Buffer>()
  for (const { name, manifest } of packages) {
    const directory = `packages/${name}`
    let license: unknown
    try {
      license = (JSON.parse(manifest.toString('utf8')) as { license?: unknown }).license
    } catch {
      problems.push({ file: `${directory}/package.json`, what: 'is not valid JSON' })
      continue
    }
    const rootFile = typeof license === 'string' ? ROOT_LICENCE_FILES[license] : undefined
    if (rootFile === undefined) {
      problems.push({ file: `${directory}/package.json`, what: `has the license ${JSON.stringify(license)}, which has no root file to copy: this guard knows ${Object.keys(ROOT_LICENCE_FILES).join(' and ')}` })
      continue
    }
    const expected = await readOptional(join(root, rootFile))
    if (expected === undefined) {
      if (!missing.has(rootFile)) problems.push({ file: rootFile, what: `is missing: ${directory} names the license ${String(license)} and copies this file` })
      missing.add(rootFile)
      continue
    }
    const packed = await packedPaths(join(root, directory))
    if ('failure' in packed) {
      problems.push({ file: directory, what: `npm pack --dry-run failed: ${packed.failure}` })
      continue
    }
    const copy = await readOptional(join(root, directory, PACKED_NAME))
    if (!packed.includes(PACKED_NAME) || copy === undefined) {
      problems.push({ file: `${directory}/${PACKED_NAME}`, what: `is not in what npm pack would publish: copy ${rootFile} there and list it in "files"` })
    } else if (!copy.equals(expected)) {
      problems.push({ file: `${directory}/${PACKED_NAME}`, what: `differs from ${rootFile}, the licence its package.json names: copy it again` })
    }
    if (typeof license === 'string' && NOTICE_LICENCES.has(license)) {
      const notice = await readOptional(join(root, directory, NOTICE_NAME))
      if (!packed.includes(NOTICE_NAME) || notice === undefined) problems.push({ file: `${directory}/${NOTICE_NAME}`, what: `is not in what npm pack would publish: ${directory} is ${license}, so it carries the NOTICE of the packages that copy files from Orivon: write it there and list it in "files"` })
      else notices.set(directory, notice)
    }
  }
  const [first, ...others] = [...notices]
  for (const [directory, notice] of others) {
    if (first !== undefined && !notice.equals(first[1])) problems.push({ file: `${directory}/${NOTICE_NAME}`, what: `differs from ${first[0]}/${NOTICE_NAME}: the packages carry one text, copy it again` })
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:licence-files', await checkLicenceFiles(rootFromArgv()))
