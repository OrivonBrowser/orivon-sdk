// What the specs of an Electron app's build share: the toy app (a main process with one window, a preload that exposes one
// object, a page with a classic and a module script), a small stand-in for the shim's package that has the two scripts a build
// places, a bundler that records what it is asked, and what tells a shim that has the Electron boot from one that has none.
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { TestContext } from 'vitest'
import type { BundleNote, OwnBundleInput, OwnBundleResult, OwnBundler } from '../src/bundle/own-bundler.ts'
import type { BootConfig } from '../src/electron/boot-config.ts'
import type { Finding } from '../src/findings.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { SHIM, folder } from './own-bundler-support.ts'
import { FIXTURES } from './support.ts'

export const TOY = `${FIXTURES}electron-toy`

/** What the toy app's page records, in order, once its window has loaded and main has answered it: what it records in Electron. */
export const TOY_ORDER = [
  'preload',
  'classic:loading',
  'readystatechange:interactive',
  'module:interactive',
  'DOMContentLoaded:preload=dom-content-loaded',
  'readystatechange:complete',
  'load',
  'pageshow:persisted=false',
  'from-main:hello from main',
  'keep-note:note kept by main',
  'pong:2'
]

function shimHas (subpath: string): boolean {
  try {
    createRequire(join(SHIM, 'package.json')).resolve(`orivon-shim/${subpath}`)
    return true
  } catch {
    return false
  }
}

/** Whether the shim the specs build with has the two scripts a build of an Electron app places. */
export const SHIM_BOOTS = shimHas('electron/boot') && shimHas('electron/runtime')

/** Skips a spec that builds with the real shim when the one in reach has no Electron boot. */
export function needsBoot (context: TestContext): void {
  if (!SHIM_BOOTS) context.skip(`the shim at ${SHIM} has no electron/boot and electron/runtime: set ORIVON_SHIM_ROOT to a shim that has them`)
}

/** The toy app in a folder of its own, with `files` written over it, read as `loadProject` reads it. */
export function toyProject (files: Readonly<Record<string, string>> = {}): Project {
  const dir = folder()
  cpSync(TOY, dir, { recursive: true })
  writeFiles(dir, files)
  return projectIn(dir)
}

/** The toy app declared to ask for nothing: none of what its code reads is packed (`auto-files.ts`), for a test of another part of the stage. */
export const bareToy = (): Project => toyProject({ 'orivon.json': JSON.stringify({ name: 'Toy notes', capabilities: {}, detectPermissions: false, electron: { main: 'main.js', preload: 'preload.js', page: 'index.html' } }) })

export function projectIn (dir: string): Project {
  const { project, findings } = loadProject(dir)
  if (project === undefined) throw new Error(`the fixture is no project: ${findings.map((finding) => finding.what).join(' | ')}`)
  return project
}

/** The files of `from` copied into `to`: what an adapter leaves in the folder a site is staged from. */
export function copied (from: string, to: string, files: readonly string[]): string {
  for (const file of files) {
    mkdirSync(dirname(join(to, file)), { recursive: true })
    writeFileSync(join(to, file), readFileSync(join(from, file)))
  }
  return to
}

export const BOOT_SCRIPT = 'globalThis.__orivonElectronBoot = (config) => { globalThis.__booted = config }\n'
export const RUNTIME_SCRIPT = 'globalThis.__orivonElectron = { env: null, runtime: { require: () => ({}) } }\n'
export const PROCESS_SCRIPT = 'globalThis.__orivonProcessStarted = true\n'
export const KERNEL_SCRIPT = 'globalThis.__orivonProgramStarted = true\n'

/**
 * A folder that holds a package named as the shim is, with the boot and the runtime script of an Electron app, the script a
 * process of one starts from, and the Electron version its table follows. `without` names exports to leave out, as an earlier
 * shim has fewer.
 */
export function bootShim (without: readonly string[] = []): string {
  const exports = { './electron/boot': './dist/electron/boot.js', './electron/runtime': './dist/electron/runtime.js', './electron/utility-process': './dist/electron/utility-process.js', './electron/program-kernel': './dist/electron/program-kernel.js' }
  return writeFiles(folder(), {
    'package.json': JSON.stringify({ name: 'orivon-shim', version: '0.0.0', type: 'module', exports: Object.fromEntries(Object.entries(exports).filter(([name]) => !without.includes(name))) }),
    'dist/electron/boot.js': BOOT_SCRIPT,
    'dist/electron/runtime.js': RUNTIME_SCRIPT,
    'dist/electron/utility-process.js': PROCESS_SCRIPT,
    'dist/electron/program-kernel.js': KERNEL_SCRIPT,
    'src/shim-electron/generated/electron-exports.json': '{ "electronVersion": "44.9.3", "exports": [] }\n'
  })
}

export interface Recording extends OwnBundler {
  /** Every input the bundler was asked with, in order. */
  asked: OwnBundleInput[]
}

/**
 * A bundler that writes one line for each entry and records what it was asked. `answers` gives, by the entry's name and the format
 * asked (`main iife`), what to answer in place of a written file: problems, notes, or that the code awaits outside every function.
 */
export function recordingBundler (answers: Readonly<Record<string, Partial<Pick<OwnBundleResult, 'problems' | 'notes' | 'topLevelAwait'>> & { writes?: boolean }>> = {}): Recording {
  const asked: OwnBundleInput[] = []
  return {
    asked,
    bundle (input) {
      asked.push(input)
      const files: Record<string, string> = {}
      const problems: Finding[] = []
      const notes: BundleNote[] = []
      let topLevelAwait = false
      for (const [name, source] of Object.entries(input.entries)) {
        const answer = answers[`${name.slice(name.lastIndexOf('/') + 1)} ${input.format}`]
        problems.push(...answer?.problems ?? [])
        notes.push(...answer?.notes ?? [])
        topLevelAwait ||= answer?.topLevelAwait === true
        if (answer !== undefined && answer.writes !== true) continue
        const text = `// ${input.role} ${input.format} ${source.slice(source.lastIndexOf('/') + 1)}\n`
        const file = `${name}.${createHash('sha256').update(text).digest('hex').slice(0, 8)}.js`
        mkdirSync(dirname(join(input.outDir, file)), { recursive: true })
        writeFileSync(join(input.outDir, file), text)
        files[name] = file
      }
      return Promise.resolve({ files, inputs: Object.values(input.entries).sort(), topLevelAwait, problems, notes })
    },
    close: () => Promise.resolve()
  }
}

/** Every file below `dir`, from it, sorted. */
export const filesIn = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1).split('\\').join('/')).sort()

/** A file name with the hash it carries replaced, so two builds of other bytes compare. */
export const unhashed = (path: string): string => path.replace(/\.[0-9a-f]{8}\.js$/, '.<hash>.js')

/** The one file below `dir` that is `pattern` once its hash is taken out, from `dir`. */
export function named (dir: string, pattern: string): string {
  const found = filesIn(dir).filter((file) => unhashed(file) === pattern)
  if (found.length !== 1) throw new Error(`${String(found.length)} files of ${dir} are ${pattern}: ${filesIn(dir).join(', ')}`)
  return found[0] as string
}

/** The config the boot file below `dir` calls the boot with: the JSON between the call's brackets, at the end of the file. */
export function bootConfig (dir: string): BootConfig {
  const text = readFileSync(join(dir, named(dir, 'orivon-electron/boot.<hash>.js')), 'utf8')
  const call = /\n__orivonElectronBoot\((\{.*\})\)\n$/.exec(text)
  if (call === null) throw new Error('the boot file does not end with the call of the boot')
  return JSON.parse(call[1] as string) as BootConfig
}
