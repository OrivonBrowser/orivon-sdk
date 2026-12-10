// The six packages release together: each package.json carries the root's
// version, so a release is one number and the compatibility table has one row.
// The line that says which Orivon version and commit the copies came from is
// read from SOURCE.json and must be the same on every page that states it.
import { join } from 'node:path'
import { isInvokedDirectly, readText, report, rootFromArgv, walk } from './lib.ts'
import type { Problem } from './lib.ts'
import { COMPAT_PAGES, compatLine, findCompatLine } from './sync/readme-line.ts'
import { SOURCE_FILE, parseSourceFile, readSourceText } from './sync/source-file.ts'

export const PACKAGES = ['contracts', 'standards', 'integration', 'site', 'sdk', 'orivon-sdk'] as const

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

async function readVersion (root: string, file: string, problems: Problem[]): Promise<string | undefined> {
  const text = await readText(root, file).catch(() => undefined)
  if (text === undefined) {
    problems.push({ file, what: 'is missing' })
    return undefined
  }
  let version: unknown
  try {
    version = (JSON.parse(text) as { version?: unknown } | null)?.version
  } catch {
    problems.push({ file, what: 'is not valid JSON' })
    return undefined
  }
  if (typeof version !== 'string' || !SEMVER.test(version)) {
    problems.push({ file, what: 'needs a "version" that is a semantic version such as 0.1.0' })
    return undefined
  }
  return version
}

async function checkCompatLines (root: string, problems: Problem[]): Promise<void> {
  const text = await readSourceText(root)
  if (text === undefined) return
  const parsed = parseSourceFile(text)
  if ('problem' in parsed) {
    problems.push({ file: SOURCE_FILE, what: `${parsed.problem}: the compatibility line cannot be checked` })
    return
  }
  const expected = compatLine(parsed.source.orivonVersion, parsed.source.commit)
  for (const page of COMPAT_PAGES) {
    const found = await readText(root, page).then((content) => (content === undefined ? undefined : findCompatLine(content)), () => undefined)
    if (found === undefined) problems.push({ file: page, what: `needs the line "${expected}", which ${SOURCE_FILE} gives` })
    else if (found !== expected) problems.push({ file: page, what: `says "${found}" but ${SOURCE_FILE} gives "${expected}": run npm run sync, never edit the line alone` })
  }
}

export async function checkVersion (root: string): Promise<Problem[]> {
  const problems: Problem[] = []
  const rootVersion = await readVersion(root, 'package.json', problems)
  const inPackages = (await walk(join(root, 'packages'))).filter((file) => file.includes('/'))
  const onDisk = inPackages.map((file) => file.split('/')[0] ?? '')
  const names = [...new Set<string>([...PACKAGES, ...onDisk])].filter((name) => name !== '').sort()
  for (const name of names) {
    const file = `packages/${name}/package.json`
    const version = await readVersion(root, file, problems)
    if (rootVersion !== undefined && version !== undefined && version !== rootVersion) {
      problems.push({ file, what: `version ${version} differs from the root's ${rootVersion}: the packages release together` })
    }
  }
  await checkCompatLines(root, problems)
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:version', await checkVersion(rootFromArgv()))
