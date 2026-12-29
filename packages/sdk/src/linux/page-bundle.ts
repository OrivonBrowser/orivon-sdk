// A plain page that imports `orivon-sdk/linux`, bundled: the library it loads is the site's own file, which the bundler
// must neither take in nor wrap in the shim's loader of Node modules, as it does for an import it cannot read.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'esbuild-wasm'
import type { BundleExtras } from '../bundle/own-bundler.ts'
import type { Project } from '../project.ts'
import { LINUX_FOLDER, LINUX_NAME } from './names.ts'

const LIBRARY = `/${LINUX_FOLDER}/library.js`
const STUB = `export * from '${LINUX_NAME}'
export async function openDisplay (options) { return await (await import('${LIBRARY}')).openDisplay(options) }
`

/** `extras` with `orivon-sdk/linux` taking the site's library by its written address, for a project with a `linux` block. */
export function withLinuxPage (project: Project, extras: BundleExtras): BundleExtras {
  if (project.settings.linux === undefined) return extras
  const folder = join(project.stateDir, 'linux-page')
  mkdirSync(folder, { recursive: true })
  const stub = join(folder, 'display.js')
  writeFileSync(stub, STUB)
  return { ...extras, replace: { ...extras.replace, [LINUX_NAME]: stub }, kept: { ...extras.kept, [LINUX_NAME]: [realpathSync(folder)] } }
}

/** Leaves the site's library where the page asks for it. */
export const siteLibrary: Plugin = {
  name: 'orivon-linux-library',
  setup (build) {
    build.onResolve({ filter: new RegExp(`^${LIBRARY}$`) }, () => ({ external: true }))
  }
}
