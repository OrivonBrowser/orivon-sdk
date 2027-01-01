// What `init` needs of a plugin that can start a project: the kinds of folder the SDK knows to be one plugin's, so it can
// name it, and the plugin's own `orivon.init` module, which asks its own questions. The SDK names no setting of any plugin.
import { pathToFileURL } from 'node:url'
import { join, resolve, sep } from 'node:path'
import { statSync } from 'node:fs'
import { isFields } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import { installedPlugins } from './installed.ts'
import { DEFAULT_SETTINGS } from '../project.ts'
import type { Project } from '../project.ts'
import { PLUGIN_API } from './types.ts'
import type { InitAnswer, InitPlugin } from './types.ts'

/** Folders that are one plugin's to start: `init` says how to install it where none of the project's plugins claims the folder. */
export const SUGGESTED: readonly { name: string, files: RegExp, what: string }[] = [
  { name: 'orivon-jvm-wasm', files: /^(?:[^/]+\.jar|pom\.xml|(?:build|settings)\.gradle(?:\.kts)?)$/, what: 'a Java program (a jar, or a Maven or Gradle project)' }
]

/** The suggested plugin of the files of a folder, its own top ones. */
export const suggestedFor = (files: readonly string[]): (typeof SUGGESTED)[number] | undefined =>
  SUGGESTED.find((row) => files.some((file) => row.files.test(file)))

/** The init modules of the plugins `packageJson` lists that are installed in `dir`, each loaded; a module that cannot be is a finding. */
export async function initModules (dir: string, packageJson: Fields | null): Promise<{ modules: Array<{ name: string, module: InitPlugin }>, broken: string[] }> {
  const project = { dir, packageJson, settings: DEFAULT_SETTINGS } as unknown as Project
  const modules: Array<{ name: string, module: InitPlugin }> = []
  const broken: string[] = []
  for (const plugin of installedPlugins(project)) {
    // A plugin starts the folder it is installed in.
    if (plugin.dir !== join(resolve(dir), 'node_modules', ...plugin.name.split('/')) || typeof plugin.init !== 'string') continue
    const file = resolve(plugin.dir, plugin.init)
    try {
      if (!file.startsWith(resolve(plugin.dir) + sep) || !statSync(file).isFile()) throw new Error('orivon.init names no file of the package')
      const loaded = await import(pathToFileURL(file).href) as { default?: unknown }
      const made = loaded.default
      if (!isFields(made) || typeof made['init'] !== 'function' || made['api'] !== PLUGIN_API) throw new Error(`orivon.init exports no init for plugin api ${String(PLUGIN_API)}`)
      modules.push({ name: plugin.name, module: made as unknown as InitPlugin })
    } catch (error) {
      broken.push(`${plugin.name}: ${(error as Error).message}`)
    }
  }
  return { modules, broken }
}

/** The answer of a plugin's `init`, held to its shape. */
export function initAnswerOf (value: unknown): InitAnswer | string {
  if (!isFields(value)) return 'init answered no object'
  const { package: fields, lines, findings } = value
  if (fields !== undefined && !isFields(fields)) return '"package" of the answer is no object'
  if (lines !== undefined && !(Array.isArray(lines) && lines.every((line) => typeof line === 'string'))) return '"lines" of the answer are no list of strings'
  if (findings !== undefined && !Array.isArray(findings)) return '"findings" of the answer are no list'
  return { ...(fields === undefined ? {} : { package: fields }), ...(lines === undefined ? {} : { lines: lines as string[] }), ...(findings === undefined ? {} : { findings: findings as Finding[] }) }
}
