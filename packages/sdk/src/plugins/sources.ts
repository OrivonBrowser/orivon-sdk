// The project's own code as a plugin reads it: each JavaScript and TypeScript file of the folder, with what it loads by a
// written name and which of the project's files each leads to. Loaded only when a plugin asks.
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import { loadsIn } from '../detect/loads.ts'
import { projectResolver } from '../detect/resolve.ts'
import { DEFAULTS } from '../project-settings.ts'
import { makingOf } from '../project.ts'
import type { Project } from '../project.ts'
import { layoutOf } from '../electron/app.ts'
import type { PluginSource } from './types.ts'

const CODE = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx'])
const posix = (path: string): string => path.split(sep).join('/')

/** Where electron-builder and Forge write an app, when the project uses one. */
function packagedOf (project: Project): string[] {
  const pkg = project.packageJson ?? {}
  const listed = (name: string): boolean => ['dependencies', 'devDependencies'].some((list) => Object.hasOwn((pkg[list] ?? {}) as object, name))
  const build = pkg['build'] as { directories?: { output?: unknown } } | undefined
  const written = typeof build?.directories?.output === 'string' ? [build.directories.output] : []
  return [...written, ...(listed('electron-builder') ? ['release'] : []), ...(listed('@electron-forge/cli') ? ['out'] : [])]
}

/** The folders, from the project's, that hold what a build wrote: never one that holds a part `orivon.json` names. */
export function outputsOf (project: Project): string[] {
  const { settings } = project
  const electron = settings.electron
  const pages = electron?.build === undefined ? '' : layoutOf(electron).folder
  const making = electron === undefined ? makingOf(project) : undefined
  const written = [settings.out, DEFAULTS.out, DEFAULTS.electronOut, pages, making?.build?.output ?? '', ...packagedOf(project)]
    .map((folder) => folder.replace(/^\.\//, '').replace(/\/+$/, ''))
  const parts = electron === undefined ? [] : [electron.main, electron.preload, ...electron.processes ?? []].flatMap((part) => (part === undefined ? [] : [part.replace(/^\.\//, '')]))
  return [...new Set(written)].filter((folder) => folder !== '' && folder !== '.' && (folder === pages || !parts.some((part) => part.startsWith(`${folder}/`))))
}

function filesOf (project: Project): string[] {
  const outputs = outputsOf(project)
  const found: string[] = []
  const walk = (from: string): void => {
    for (const entry of readdirSync(join(project.dir, from), { withFileTypes: true })) {
      const path = from === '' ? entry.name : `${from}/${entry.name}`
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || outputs.includes(path)) continue
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile() && CODE.has(extname(entry.name)) && !/\.d\.[mc]?ts$/.test(entry.name)) found.push(path)
    }
  }
  walk('')
  return found.sort()
}

/** Every source of `project`, in the order of their paths. */
export function projectSources (project: Project): PluginSource[] {
  const resolver = projectResolver(project.dir)
  return filesOf(project).map((path) => {
    const file = join(project.dir, path)
    const text = readFileSync(file, 'utf8')
    const loads = loadsIn(text).map(({ specifier, line }) => {
      const found = resolver.resolve(specifier, file, { side: 'node', packages: false })
      return { specifier, line, ...(found.kind === 'own' ? { file: posix(relative(project.dir, found.file)) } : {}) }
    })
    return { path, text, loads }
  })
}
