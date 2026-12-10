// How an Electron app identifies itself in Orivon: the versions its code reads, which the boot sets from the config a build
// writes, or the identity script from its own tag in a page that has no boot.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { isFields } from '../findings.ts'
import type { Project } from '../project.ts'
import type { BootConfig } from './boot-config.ts'

/** Where the shim's package says which Electron its table follows. */
const FOLLOWED = 'src/shim-electron/generated/electron-exports.json'

/** The text at `key` of the JSON file at `file`, when the file reads and holds one. */
function textIn (file: string, key: string): string | undefined {
  try {
    const found: unknown = JSON.parse(readFileSync(file, 'utf8'))
    const text = isFields(found) ? found[key] : undefined
    return typeof text === 'string' && text !== '' ? text : undefined
  } catch {
    return undefined
  }
}

/** The version of the `electron` package the project installs, as Node finds the package from the project's folder. */
function installed (project: Project): string | undefined {
  try {
    return textIn(createRequire(join(project.dir, 'package.json')).resolve('electron/package.json'), 'version')
  } catch {
    return undefined
  }
}

/** The Electron the app is told it runs in: the one the project installs, else the one the table of the shim at `shim` follows; empty when neither names one. */
export const electronVersion = (project: Project, shim: string): string => installed(project) ?? textIn(join(shim, FOLLOWED), 'electronVersion') ?? ''

/** What the boot is told of the identity. `chrome` is empty: the Chromium is the one the tab runs, so the version the app reads and the browser's own user agent agree. */
export const identityOf = (project: Project, shim: string): BootConfig['identity'] => ({ electron: electronVersion(project, shim), chrome: '', identify: project.settings.identifyAsElectron })
