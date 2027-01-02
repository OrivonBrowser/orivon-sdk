// The slow part of the plugins: each plugin's `build` run and its answer checked. Nothing is handed back to be written unless
// every one of them succeeds.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { hint, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { LINUX_NAME } from '../linux/names.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { buildOf } from './answer.ts'
import { ensureScratch } from './find.ts'
import type { LoadedPlugins } from './find.ts'
import { inPlugin } from './guard.ts'
import { renewPrograms } from './renew.ts'
import type { EarlyProgram, Replacement } from './types.ts'

const WASM_MAGIC = Buffer.from([0, 97, 115, 109])

export interface BuiltPlugins {
  /** By package name, then by path below its folder of the site. */
  files: Map<string, Map<string, Buffer>>
  early?: EarlyProgram
  /** Whether a plugin's files hold a WebAssembly module, whose start a page's own policy must allow. */
  wasm: boolean
  /** The files of the project the running app may name, as `setup` answered them. */
  sources: string[]
}

export const NOTHING_BUILT: BuiltPlugins = { files: new Map(), wasm: false, sources: [] }

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

const fileOf = (row: string | Replacement): string => (typeof row === 'string' ? row : row.file)

/** Every plugin's build. `built` is left out when a problem stops any of them. */
export async function buildPlugins (project: Project, loaded: LoadedPlugins): Promise<{ built?: BuiltPlugins, findings: Finding[] }> {
  const findings: Finding[] = []
  const files = new Map<string, Map<string, Buffer>>()
  let early: { name: string, program: EarlyProgram } | undefined
  for (const plugin of loaded.plugins) {
    const { build } = plugin.setup
    if (build === undefined) continue
    let made: unknown
    try {
      made = await inPlugin(plugin.name, build)
    } catch (error) {
      findings.push(problem(plugin.name, words.pluginThrew(error instanceof Error ? error.message : String(error))))
      continue
    }
    // What the build removed of its own folder is there again for the bundler.
    ensureScratch(project, plugin.name)
    const { answer, why, unknown } = buildOf(made)
    findings.push(...unknown.map((member) => warning(plugin.name, words.pluginUnknown(member, 'build'))))
    if (answer === undefined) {
      findings.push(problem(plugin.name, why as string))
      continue
    }
    findings.push(...answer.findings)
    const own = new Map<string, Buffer>()
    for (const [path, content] of Object.entries(answer.files)) {
      // An installed site's files hold none below a dot-name.
      if (path.split('/').some((part) => part.startsWith('.'))) {
        findings.push(problem(plugin.name, words.pluginDotName(path)))
        continue
      }
      try {
        own.set(path, typeof content === 'string' ? readFileSync(content) : Buffer.from(content))
      } catch (error) {
        findings.push(problem(plugin.name, words.pluginNoFileToCopy(path, (error as Error).message)))
      }
    }
    // The display's own programs are this host's already (`site.js`).
    const renewed = plugin.name === LINUX_NAME ? { early: answer.early, findings: [] } : await renewPrograms({ name: plugin.name, files: own, early: answer.early, dir: plugin.dir, scratch: ensureScratch(project, plugin.name) })
    findings.push(...renewed.findings)
    if (own.size > 0) files.set(plugin.name, own)
    if (renewed.early === undefined) continue
    if (project.settings.electron === undefined) findings.push(warning(plugin.name, words.pluginEarlyNoElectron))
    else if (early === undefined) early = { name: plugin.name, program: renewed.early }
    else findings.push(hint(plugin.name, words.pluginEarlyUnused(early.name)))
  }
  // A module a plugin wrote into its scratch is there by now.
  for (const plugin of loaded.plugins) {
    for (const [name, row] of Object.entries(plugin.setup.imports ?? {})) {
      if (!isFile(fileOf(row))) findings.push(problem(plugin.name, words.pluginNoFile(name, fileOf(row))))
    }
  }
  if (loaded.program !== undefined && !isFile(loaded.program.module)) findings.push(problem(loaded.program.plugin, words.serverNoModule(loaded.program.module)))
  for (const plugin of loaded.plugins) {
    for (const [name, file] of Object.entries(plugin.setup.wraps ?? {})) if (!isFile(file)) findings.push(problem(plugin.name, words.pluginNoFile(name, file)))
  }
  for (const plugin of loaded.plugins) {
    for (const path of plugin.setup.sources ?? []) if (!isFile(join(project.dir, path))) findings.push(problem(plugin.name, words.pluginNoSource(path)))
  }
  if (findings.some((finding) => finding.level === 'problem')) return { findings }
  const wasm = [...files.values()].some((own) => [...own.values()].some((bytes) => bytes.subarray(0, WASM_MAGIC.length).equals(WASM_MAGIC)))
  return { built: { files, ...(early === undefined ? {} : { early: early.program }), wasm, sources: loaded.sources }, findings }
}
