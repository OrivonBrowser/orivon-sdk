// Where the shim is: the folder the environment names for a shim that is being built, otherwise the package installed
// beside this one. Every file of the SDK that needs the shim asks here.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { isFields } from './findings.ts'
import * as words from './words.ts'

/** The variable that names a folder of the shim package to use in place of the installed one. */
export const SHIM_ROOT_VARIABLE = 'ORIVON_SHIM_ROOT'

const SHIM_PACKAGE = '@orivon/shim'

/** Whether `folder` holds a `package.json` that names the shim. */
function isShimFolder (folder: string): boolean {
  try {
    const found: unknown = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
    return isFields(found) && found['name'] === SHIM_PACKAGE
  } catch {
    return false
  }
}

/** The shim's folder: `ORIVON_SHIM_ROOT` made absolute when it is set and not empty, else the installed `@orivon/shim`. Throws when neither is a shim. */
export function shimRoot (env: NodeJS.ProcessEnv = process.env): string {
  const named = env[SHIM_ROOT_VARIABLE]
  if (named !== undefined && named !== '') {
    const folder = resolve(named)
    if (!isShimFolder(folder)) throw new Error(words.shimRootNotShim(SHIM_ROOT_VARIABLE, folder))
    return folder
  }
  try {
    return dirname(createRequire(import.meta.url).resolve(`${SHIM_PACKAGE}/package.json`))
  } catch {
    throw new Error(words.shimNotInstalled(SHIM_ROOT_VARIABLE))
  }
}
