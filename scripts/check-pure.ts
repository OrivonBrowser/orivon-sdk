// What a copied file imports must stand inside its package: a sibling .ts or
// .json, or @orivon/contracts. The sync refuses such a file before writing it;
// this reads what is on disk, so a hand edit that adds an import fails too.
import { join } from 'node:path'
import { isInvokedDirectly, readText, report, rootFromArgv, walkTree } from './lib.ts'
import type { Problem } from './lib.ts'
import { MANIFEST, packageOfPath, syncedDirectories } from './sync/manifest.ts'
import { PURITY_ADVICE, isCodeFile, purityViolations } from './sync/purity.ts'
import { recordedPaths } from './sync/source-file.ts'

export interface PureOptions {
  directories?: readonly string[]
}

export async function checkPure (root: string, options: PureOptions = {}): Promise<Problem[]> {
  const found = await recordedPaths(root)
  for (const directory of options.directories ?? syncedDirectories(MANIFEST)) {
    for (const file of (await walkTree(join(root, directory))).files) found.add(`${directory}${file}`)
  }
  const problems: Problem[] = []
  for (const file of [...found].filter(isCodeFile).sort()) {
    const pkg = packageOfPath(file)
    const text = pkg === undefined ? undefined : await readText(root, file).catch(() => undefined)
    if (pkg === undefined || text === undefined) continue
    for (const violation of purityViolations(file, text, pkg)) {
      problems.push({ file, line: violation.line, what: `imports "${violation.specifier}", which ${violation.why}; ${PURITY_ADVICE}` })
    }
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:pure', await checkPure(rootFromArgv()))
