// The display package's two entries for Node, loaded only for a project with a `linux` block: `site.js`, called as a plugin's
// module is, and `tool.js`, which builds the program. Tests give their own.
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import type { Plugin } from '../plugins/types.ts'

export type LinuxTool = typeof import('orivon-site/linux/tool.js')
export type BuildKind = 'fork' | 'eh'
export type System = ReturnType<LinuxTool['systemOf']> & string
export type BuildOptions = Parameters<LinuxTool['buildProgram']>[1]

export interface LinuxSite {
  /** The plugin's module. */
  plugin: Plugin
  /** The folder of `site.js`, which holds everything the plugin reads of itself. */
  dir: string
  /** The folder of the display's own page, for a project that has none. */
  pagesDir (): Promise<string>
  /** A program an older host rewrote ahead, rewritten by this one's; any other bytes as they are. */
  renew (bytes: Uint8Array): Promise<Uint8Array>
}

const need = createRequire(import.meta.url)
const SITE = 'orivon-site/linux/site.js'
const TOOL = 'orivon-site/linux/tool.js'

let site: LinuxSite | undefined

/** The plugin part of the display. Loaded without a promise: what a project's plugins are is asked without one. */
export function linuxSite (): LinuxSite {
  if (site !== undefined) return site
  const file = need.resolve(SITE)
  const module = need(file) as { default: Plugin, pagesDir: LinuxSite['pagesDir'], renew: LinuxSite['renew'] }
  site = { plugin: module.default, dir: dirname(file), pagesDir: module.pagesDir, renew: module.renew }
  return site
}

/** The builder where nothing can wait for it: reading a project is not asynchronous. */
export const linuxToolNow = (): LinuxTool => need(TOOL) as LinuxTool

/** The builder, loaded when a command needs it. */
export async function linuxTool (): Promise<LinuxTool> {
  return await import(TOOL) as LinuxTool
}
