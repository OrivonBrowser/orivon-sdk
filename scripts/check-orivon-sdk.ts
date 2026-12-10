// The files of `packages/orivon-sdk/` that `npm run generate:orivon-sdk` writes are what it would write now: none edited, none missing, none left
// over from a module the shim no longer has, none missing for one it gained. Nothing here is written, so a stale file is a failure and not a fix.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { shimRoot } from '../packages/sdk/src/shim-location.ts'
import { ELECTRON_FILES, NODE_DIR, PACKAGE_DIR, reexportFiles, shimModules } from './gen-orivon-sdk.ts'
import { isInvokedDirectly, report, rootFromArgv, walk } from './lib.ts'
import type { Problem } from './lib.ts'

/** The problems of the generated files of `root`, held to the shim at `shim` (the one `shimRoot()` names by default). */
export async function checkOrivonSdk (root: string, shim: string = shimRoot()): Promise<Problem[]> {
  let wanted: Record<string, string>
  try {
    wanted = reexportFiles(shimModules(shim).names)
  } catch (error) {
    return [{ file: PACKAGE_DIR, what: (error as Error).message }]
  }
  const problems: Problem[] = []
  const folder = join(root, PACKAGE_DIR)
  const onDisk = new Set([...(await walk(join(folder, NODE_DIR))).map((file) => `${NODE_DIR}/${file}`), ...ELECTRON_FILES.filter((file) => readOrNothing(join(folder, file)) !== undefined)])
  for (const path of [...new Set([...Object.keys(wanted), ...onDisk])].sort()) {
    const here = onDisk.has(path) ? readOrNothing(join(folder, path)) : undefined
    const file = `${PACKAGE_DIR}/${path}`
    if (!(path in wanted)) problems.push({ file, what: 'is in the package and nothing generates it: run `npm run generate:orivon-sdk`, which removes it' })
    else if (here === undefined) problems.push({ file, what: 'is missing: run `npm run generate:orivon-sdk`' })
    else if (here !== wanted[path]) problems.push({ file, what: 'differs from what `npm run generate:orivon-sdk` writes: run it, never edit the file' })
  }
  return problems
}

function readOrNothing (path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

if (isInvokedDirectly(import.meta.url)) report('check:orivon-sdk', await checkOrivonSdk(rootFromArgv()))
