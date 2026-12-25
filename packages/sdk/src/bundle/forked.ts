// The scripts a page's code starts with `child_process.fork`, bundled for Orivon as a page's own scripts are: the shim runs a
// forked module in a Worker of the site's origin that loads it by the address the fork writes, as an ES module that holds
// everything it imports, so the script is bundled from its source into one ES module with the shim's modules for Node's own,
// and put at that address. `build` writes the bundle over the file the output holds there (a path leads to the public folder's
// copy; a script a URL names beside the code is the asset a bundler emitted for it, found as the output's file whose bytes are the
// script's), or at the address when the output holds none. A script the output does not hold as it is, for a URL, is left as the
// build wrote it, with a warning at the fork. What a bundle asks to bundle and cannot (a Node module the shim has none for) is a
// problem named at the script's line, which stops the build before the out folder is replaced.
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import type { ForkedScript } from '../detect/types.ts'
import { problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { ownBundler } from './own-bundler.ts'
import type { BundleExtras, OwnBundler } from './own-bundler.ts'
import { canonicalOf } from './walk.ts'
import type { BundleFile } from './walk.ts'

/** The name the entry of a script is bundled under, and the file it is written to before it is read back. */
const ENTRY = 'forked'
/** The files a URL beside the code may be shipped as: what a Worker takes for a script. */
const SCRIPT_FILE = /\.[cm]?js$/i

/** A script bundled: its text, the files it was made from (absolute), and what the bundler said. No text where it could not be made. */
export interface BundledScript {
  text?: string
  inputs: string[]
  findings: Finding[]
}

function real (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

/**
 * `script` bundled by `bundler` as an ES module of the browser's kind, written to `scratch` and read back. `build` asks for a
 * minified bundle with the names of functions kept, as it asks for a main process's; `start` asks for one that is read.
 */
export async function bundleScript (bundler: OwnBundler, project: Project, script: ForkedScript, mode: 'start' | 'build', scratch: string): Promise<BundledScript> {
  const root = real(project.dir)
  try {
    const result = await bundler.bundle({
      entries: { [ENTRY]: join(project.dir, script.file) },
      outDir: scratch,
      role: 'page',
      format: 'esm',
      shimModules: 'bundled',
      define: { 'process.env.NODE_ENV': JSON.stringify(mode === 'build' ? 'production' : 'development') },
      alias: {},
      dirname: null,
      ...(mode === 'build' ? { minify: true } : {})
    })
    const notes = result.notes.map((note) => {
      const file = relative(root, real(note.file)).split(sep).join('/')
      return warning(note.line > 0 ? `${file}:${String(note.line)}` : file, words.electronStandIn(note.kind, note.name))
    })
    const written = result.files[ENTRY]
    if (written === undefined) return { inputs: result.inputs, findings: [...result.problems, ...notes] }
    const text = readFileSync(join(scratch, written), 'utf8')
    rmSync(join(scratch, written), { force: true })
    return { text, inputs: result.inputs, findings: [...result.problems, ...notes] }
  } catch (error) {
    return { inputs: [], findings: [problem(script.file, (error as Error).message)] }
  }
}

/** The output's files that a script named by a URL beside the code was shipped as: those whose bytes are the script's and that no path names. */
function shippedAs (script: ForkedScript, files: readonly BundleFile[], project: Project, named: ReadonlySet<string>): string[] {
  let bytes: Buffer
  try {
    bytes = readFileSync(join(project.dir, script.file))
  } catch {
    return []
  }
  return files.filter((file) => file.size === bytes.length && SCRIPT_FILE.test(file.relative) && !named.has(file.relative) && readFileSync(file.absolute).equals(bytes)).map((file) => file.relative)
}

export interface ForkedBuild {
  /** The output's files with each script's bundle in place of the file it was shipped as. */
  files: BundleFile[]
  /** Each address a bundle was put at, from the site's root. */
  placed: string[]
  findings: Finding[]
}

/**
 * The files of an output with the scripts of `forks` bundled into them. Each bundle is written in `scratch`, which is made here,
 * and its file is the one the returned list names, so the caller removes `scratch` once it has copied the files.
 */
export async function bundleForked (input: { project: Project, forks: readonly ForkedScript[], files: readonly BundleFile[], shim: string, scratch: string, extras?: BundleExtras }): Promise<ForkedBuild> {
  const { project, forks, files, scratch } = input
  if (forks.length === 0) return { files: [...files], placed: [], findings: [] }
  let bundler: OwnBundler
  try {
    bundler = await ownBundler(project, input.shim, input.extras)
  } catch (error) {
    return { files: [...files], placed: [], findings: [problem((forks[0] as ForkedScript).file, (error as Error).message)] }
  }
  const findings: Finding[] = []
  const put = new Map<string, BundleFile>()
  const named = new Set(forks.flatMap((script) => (script.address === null ? [] : [script.address])))
  try {
    rmSync(scratch, { recursive: true, force: true })
    mkdirSync(scratch, { recursive: true })
    for (const [index, script] of forks.entries()) {
      const at = `${script.fork.file}:${String(script.fork.line)}`
      const targets = script.address === null ? shippedAs(script, files, project, named) : [script.address]
      if (targets.length === 0) {
        findings.push(warning(at, words.forkedNotShipped(script.file)))
        continue
      }
      const made = await bundleScript(bundler, project, script, 'build', scratch)
      findings.push(...made.findings)
      if (made.text === undefined) continue
      const absolute = join(scratch, `${String(index)}.js`)
      writeFileSync(absolute, made.text)
      const size = Buffer.byteLength(made.text)
      for (const target of targets) {
        const canonical = canonicalOf(target)
        if ('why' in canonical) findings.push(warning(at, words.walkNoCanonical(canonical.why)))
        else put.set(target, { relative: target, canonical: canonical.path, absolute, size })
      }
    }
  } finally {
    await bundler.close()
  }
  const kept = files.filter((file) => !put.has(file.relative))
  return { files: [...kept, ...put.values()], placed: [...put.keys()], findings }
}
