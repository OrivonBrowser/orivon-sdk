// The four packages release together: each package.json carries the root's
// version, so a release is one number and the compatibility table has one row.
import { join } from 'node:path'
import { isInvokedDirectly, readText, report, rootFromArgv, walk } from './lib.ts'
import type { Problem } from './lib.ts'

export const PACKAGES = ['contracts', 'standards', 'integration', 'sdk'] as const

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
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:version', await checkVersion(rootFromArgv()))
