// The scripts of an Electron app that the boot loads: the main process, the preload and each process, bundled from source by the
// SDK's own bundler over the one shared runtime, and the shim's runtime script copied beside them, with the script a process
// starts from when the app lists one. Each file's name carries the hash of its bytes, so a build of the same source writes the
// same names.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative, resolve, sep } from 'node:path'
import type { OwnBundleInput, OwnBundleResult, OwnBundler, Release } from '../bundle/own-bundler.ts'
import { problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { ElectronSettings, Project } from '../project.ts'
import * as words from '../words.ts'
import type { ElectronPart } from '../words.ts'
import { ELECTRON_FOLDER, mainPlaceOf } from './app.ts'
import type { BundleRef } from './boot-config.ts'
import { appBundler } from './part-bundler.ts'

const HASH_LENGTH = 8
/** The files of the site's Electron folder that a build writes and a later build may leave behind: each of these names, with a hash; and the index and the parts of the packed files. */
export const BUILT_FILE = /^(?:(?:boot|runtime|main|preload|process-\d+|process-runtime|program-kernel)\.[0-9a-f]{8}\.js|files\.[0-9a-f]{8}\.json|files-\d+\.[0-9a-f]{8}\.bin|wasm-[\w.-]+\.[0-9a-f]{8}\.wasm)$/

export const hashed = (name: string, bytes: string | Buffer): string => `${ELECTRON_FOLDER}/${name}.${createHash('sha256').update(bytes).digest('hex').slice(0, HASH_LENGTH)}.js`

export interface AppParts {
  /** The shim's boot script, which the config is written behind. */
  bootText: string
  /** From the site's root, as every file here. */
  runtime: string
  main: BundleRef
  preload: BundleRef | null
  /** By the path `orivon.json` lists each process by. */
  processes: Record<string, BundleRef>
  /** The script a process starts from; left out for an app that lists no process, and where the shim has none. */
  processRuntime?: string
  /** The script the program a plugin starts early runs from; left out where no plugin starts one, and where the shim has none. */
  programKernel?: string
  /** The `.wasm` files the parts import, beside them; left out where they import none. */
  wasm?: string[]
}

export interface PartsResult {
  /** Left out when there is a problem. */
  parts?: AppParts
  /** Of every level: a warning stops nothing. */
  findings: Finding[]
  /** The source files the bundles were made from, absolute. */
  inputs: string[]
}

function isFile (path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function real (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

/**
 * The scripts of the shim at `shim` that a build places, as the shim's package exports them: the boot and the runtime, and the
 * ones a process and a program started early run from where the shim has them. Undefined when it has no boot.
 */
function shimScripts (shim: string): { boot: string, runtime: string, process: string | undefined, programKernel: string | undefined } | undefined {
  let from: NodeJS.Require
  let scripts: { boot: string, runtime: string }
  try {
    from = createRequire(join(shim, 'package.json'))
    scripts = { boot: from.resolve('orivon-shim/electron/boot'), runtime: from.resolve('orivon-shim/electron/runtime') }
  } catch {
    return undefined
  }
  const optional = (name: string): string | undefined => {
    try {
      return from.resolve(`orivon-shim/electron/${name}`)
    } catch {
      return undefined
    }
  }
  return { ...scripts, process: optional('utility-process'), programKernel: optional('program-kernel') }
}

/** What `orivon.json` names as source and the project does not hold, and a shim that has no boot: what is known before anything is bundled. */
export function partsRefused (project: Project, electron: ElectronSettings, shim: string): Finding[] {
  const named: [ElectronPart, string][] = [['main', electron.main], ...(electron.preload === undefined ? [] : [['preload', electron.preload] as [ElectronPart, string]]), ...(electron.processes ?? []).map((path) => ['processes', path] as [ElectronPart, string])]
  const missing = named.filter(([, path]) => !isFile(join(project.dir, path))).map(([key, path]) => problem(words.PROJECT_FILE, words.electronNoSource(key, path)))
  return shimScripts(shim) === undefined ? [...missing, problem(words.PROJECT_FILE, words.electronShimNoBoot(shim))] : missing
}

/**
 * The parts of the app bundled into `<outDir>/orivon-electron/`, and the runtime copied there. A part is a classic script, or an
 * ES module where its code needs one: it awaits outside every function, or holds the SQLite engine, which finds its WebAssembly
 * beside a module only. A stand-in the bundler made for a module no bundle can hold is a warning of the file and the line that
 * load it. With a `release`, each part is written as `build` writes it. Nothing of a page is read or written here.
 */
export async function bundleParts (input: { project: Project, electron: ElectronSettings, outDir: string, bundle: OwnBundler, shim: string, release?: Release, early?: boolean }): Promise<PartsResult> {
  const { project, electron, outDir } = input
  const scripts = shimScripts(input.shim)
  if (scripts === undefined) return { findings: [problem(words.PROJECT_FILE, words.electronShimNoBoot(input.shim))], inputs: [] }
  const root = real(project.dir)
  const findings: Finding[] = []
  const inputs = new Set<string>()
  const place = mainPlaceOf(project, electron)
  /** The sources whose bundle holds the SQLite engine. */
  const engines = new Set<string>()
  const wasm = new Set<string>()
  const app = await appBundler(project, electron, input.bundle)
  findings.push(...app.findings)

  async function part (name: string, source: string, role: OwnBundleInput['role'], dirname: OwnBundleInput['dirname'], first: BundleRef['format'] = 'iife'): Promise<BundleRef | undefined> {
    const entry = `${ELECTRON_FOLDER}/${name}`
    const ask = (format: OwnBundleInput['format']): Promise<OwnBundleResult> =>
      app.bundle({ entries: { [entry]: join(project.dir, source) }, outDir, role, format, shimModules: 'shared', define: { 'process.env.NODE_ENV': '"production"' }, alias: {}, dirname, ...input.release })
    let format: BundleRef['format'] = first
    let result = await ask(format)
    if (result.problems.some((finding) => finding.what === words.bundleSqliteInScript)) engines.add(source)
    if (format === 'iife' && (result.topLevelAwait || engines.has(source))) {
      format = 'esm'
      result = await ask(format)
    }
    for (const file of result.inputs) inputs.add(file)
    for (const file of result.assets ?? []) wasm.add(`${ELECTRON_FOLDER}/${file}`)
    findings.push(...result.problems)
    for (const note of result.notes) {
      const file = relative(root, real(note.file)).split(sep).join('/')
      findings.push(warning(note.line > 0 ? `${file}:${String(note.line)}` : file, words.electronStandIn(note.kind, note.name)))
    }
    const url = result.files[entry]
    return url === undefined ? undefined : { url, format }
  }

  const main = await part('main', electron.main, 'main', place.dirname)
  const preload = electron.preload === undefined ? null : await part('preload', electron.preload, 'preload', place.dirname)
  const processes: Record<string, BundleRef> = {}
  for (const [index, path] of (electron.processes ?? []).entries()) {
    const made = await part(`process-${String(index)}`, path, 'process', 'source-folder')
    if (made !== undefined) processes[path] = made
  }
  // A process built as an ES module runs in a module Worker, which loads only listed files built as ES modules: when one process
  // needs a module, each is bundled as one, and what a bundle asked twice said is said once.
  if (Object.values(processes).some((made) => made.format === 'esm')) {
    for (const [index, path] of (electron.processes ?? []).entries()) {
      if (processes[path]?.format !== 'iife') continue
      const made = await part(`process-${String(index)}`, path, 'process', 'source-folder', 'esm')
      if (made === undefined) delete processes[path]
      else processes[path] = made
    }
    const said = new Set<string>()
    const once = findings.filter((finding) => {
      const key = JSON.stringify(finding)
      if (said.has(key)) return false
      said.add(key)
      return true
    })
    findings.splice(0, findings.length, ...once)
  }
  // A process opens a database file only in a cross-origin isolated app, which orivon.json asks for: a build never sets it.
  for (const path of electron.processes ?? []) {
    if (engines.has(path) && project.manifestSource.crossOriginIsolated !== true) findings.push(warning(words.PROJECT_FILE, words.electronProcessIsolation(path)))
  }
  const unfinished = Object.keys(processes).length !== (electron.processes ?? []).length || findings.some((finding) => finding.level === 'problem')
  if (main === undefined || preload === undefined || unfinished) return { findings, inputs: [...inputs].sort() }

  /** A script of the shim copied beside the bundles under the hash of its bytes; its path from the site's root. */
  const copied = (name: string, from: string): string => {
    const bytes = readFileSync(from)
    const file = hashed(name, bytes)
    if (!existsSync(join(outDir, file))) {
      mkdirSync(join(outDir, ELECTRON_FOLDER), { recursive: true })
      writeFileSync(join(outDir, file), bytes)
    }
    return file
  }
  try {
    const runtime = copied('runtime', scripts.runtime)
    const lists = Object.keys(processes).length > 0
    if (lists && scripts.process === undefined) findings.push(warning(words.PROJECT_FILE, words.electronShimNoProcessRuntime(input.shim)))
    const processRuntime = lists && scripts.process !== undefined ? { processRuntime: copied('process-runtime', scripts.process) } : {}
    if (input.early === true && scripts.programKernel === undefined) findings.push(warning(words.PROJECT_FILE, words.electronShimNoProgramKernel(input.shim)))
    // Without it the program starts when the app asks.
    const programKernel = input.early === true && scripts.programKernel !== undefined ? { programKernel: copied('program-kernel', scripts.programKernel) } : {}
    return { parts: { bootText: readFileSync(scripts.boot, 'utf8'), runtime, main, preload, processes, ...processRuntime, ...programKernel, ...(wasm.size === 0 ? {} : { wasm: [...wasm].sort() }) }, findings, inputs: [...inputs].sort() }
  } catch (error) {
    return { findings: [...findings, problem(ELECTRON_FOLDER, words.cannotWrite(ELECTRON_FOLDER, (error as Error).message))], inputs: [...inputs].sort() }
  }
}
