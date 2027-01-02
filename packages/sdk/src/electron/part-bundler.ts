// The SDK's bundler as the main process, the preload and each process of an app are bundled with it: over what `bundles.ts` asks,
// each part is given what the app's own build replaces in it (`harvest.ts`; a process reads what main does, as the config of a
// process is not read), a member of `globalThis` for each name nothing declares (`free-names.ts`), and a module that throws for each
// package that loads a native addon, or the package of JavaScript that answers in the addon's place (`stand-ins.ts`). The last two are known only from a bundle, so a part that has either is
// bundled twice the first time, and once from then on, as long as this process lives. A part asked for minified, or with a source
// map, is read in those bundles as they are written for a developer to read, and written once more as asked. The SDK's own settings
// win over the app's, and a page is bundled as it is asked.
import { readFileSync, realpathSync, rmSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import type { OwnBundleInput, OwnBundleResult, OwnBundler } from '../bundle/own-bundler.ts'
import { warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { ElectronSettings, Project } from '../project.ts'
import * as words from '../words.ts'
import { freeLinesIn, freeNamesIn } from './free-names.ts'
import { harvestApp } from './harvest.ts'
import { fatalLoads } from './addon-fatal.ts'
import { LOADERS, inJavaScript, loaderAliases, loaderFindings, loadersIn, stubModules } from './stand-ins.ts'

export interface AppBundler {
  /** What was read from the app's own bundler config, and what could not be: said once, whatever is bundled after. */
  findings: Finding[]
  bundle (input: OwnBundleInput): Promise<OwnBundleResult>
}

/** How many times one part is bundled at most: once as asked, once with what that bundle showed, once more if that showed more. */
const MAX_PASSES = 3
/** What a bundle of a part showed, by project, role and entry: the free names it reads, the loaders it holds, the files given a stub, and the addons a package of JavaScript answers for. */
const remembered = new Map<string, { names: string[], loaders: string[], stubbed: string[], answered: Record<string, string> }>()

function real (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

/** More than any offset in a bundle: what keeps the names of one file of a bundle before those of the next. */
const FAR = 2 ** 40
const posix = (path: string): string => path.split(sep).join('/')
const escaped = (name: string): string => name.replace(/[$]/g, '\\$&')
/** A name the bundler takes a setting for as it is written. */
const PLAIN_NAME = /^[A-Za-z_$][\w$]*$/
/** The global the shim's `AsyncLocalStorage` rewrite calls: its runtime installs it, so no source declares it. */
const CARRIER_GLOBAL = '$oc$'

/** The text of each file a bundle wrote; a file that cannot be read has none. */
function textsOf (result: OwnBundleResult, outDir: string): string[] {
  return Object.values(result.files).flatMap((file) => {
    try {
      return [readFileSync(join(outDir, file), 'utf8')]
    } catch {
      return []
    }
  })
}

/**
 * Where the source first reads each of `names`, found from the bundle: a name bundled as a member of `globalThis` is looked
 * for in the module the bundler's own comment names above it, and counts where that module's source reads it as a free name.
 * In the order the bundle reads them.
 */
function freeFindings (texts: readonly string[], names: readonly string[], root: string, inputs: ReadonlySet<string>): Finding[] {
  const lines = new Map<string, { text: string, free: Map<string, number> }>()
  const sourceOf = (file: string): { text: string, free: Map<string, number> } => {
    let source = lines.get(file)
    if (source === undefined) {
      let text = ''
      try {
        text = readFileSync(file, 'utf8')
      } catch {
        // A module with no file to read has no line to name.
      }
      source = { text, free: freeLinesIn(text, file) }
      lines.set(file, source)
    }
    return source
  }
  const found: { at: number, finding: Finding }[] = []
  for (const [index, text] of texts.entries()) {
    const modules = [...text.matchAll(/^[ \t]*\/\/ (.+)$/gm)].flatMap((match) => {
      const file = resolve(root, match[1] as string)
      return inputs.has(file) ? [{ at: match.index, file }] : []
    })
    if (modules.length === 0) continue
    for (const name of names) {
      if (found.some((one) => one.finding.what === words.electronFreeName(name))) continue
      let unnamed: { at: number, file: string } | undefined
      for (const match of text.matchAll(new RegExp(`(?<![\\w$.])globalThis\\.${escaped(name)}(?![\\w$])`, 'g'))) {
        const module = modules.findLast((one) => one.at <= match.index)
        if (module === undefined) continue
        const source = sourceOf(module.file)
        const line = source.free.get(name)
        const file = posix(relative(root, module.file))
        if (line !== undefined) {
          found.push({ at: index * FAR + match.index, finding: warning(`${file}:${String(line)}`, words.electronFreeName(name)) })
          unnamed = undefined
          break
        }
        // Written by the source itself as a member of `globalThis`: the app's own doing, and nothing to say.
        if (!source.text.includes(`globalThis.${name}`)) unnamed ??= { at: match.index, file }
      }
      if (unnamed !== undefined) found.push({ at: index * FAR + unnamed.at, finding: warning(unnamed.file, words.electronFreeName(name)) })
    }
  }
  return found.sort((one, other) => one.at - other.at).map((one) => one.finding)
}

/** The bundler `bundles.ts` bundles the parts of `project` with. The app's own config is read here, before any part is bundled. */
export async function appBundler (project: Project, electron: ElectronSettings, inner: OwnBundler): Promise<AppBundler> {
  const harvest = await harvestApp(project, electron)
  const root = real(project.dir)
  const ownFolder = real(join(project.stateDir, 'electron')) + sep
  return {
    findings: harvest.findings,
    async bundle (input) {
      if (input.role === 'page') return inner.bundle(input)
      const app = harvest[input.role === 'preload' ? 'preload' : 'main']
      const key = [root, input.role, ...Object.keys(input.entries)].join('\0')
      const known = remembered.get(key) ?? { names: [], loaders: [], stubbed: [], answered: {} }
      // The bundles read for what the part needs are the ones a developer reads: as asked, but not minified and with no map.
      const readable: OwnBundleInput = { ...input }
      delete readable.minify
      delete readable.sourceMaps
      const ask = (final: boolean): Promise<OwnBundleResult> => inner.bundle({
        ...(final ? input : readable),
        define: { ...app.define, ...Object.fromEntries(known.names.map((name) => [name, `globalThis.${name}`])), ...input.define },
        alias: { ...loaderAliases(project, known.loaders), ...known.answered, ...app.alias, ...input.alias },
        ...(known.stubbed.length === 0 ? {} : { addons: { loaders: known.loaders, stubs: stubModules(project, root, known.stubbed) } })
      })
      const taken = (name: string): boolean => Object.hasOwn(app.define, name) || Object.hasOwn(input.define, name)
      let result = await ask(false)
      let texts = textsOf(result, input.outDir)
      for (let pass = 1; pass < MAX_PASSES; pass += 1) {
        const names = [...new Set(texts.flatMap((text) => freeNamesIn(text)))].filter((name) => PLAIN_NAME.test(name) && name !== CARRIER_GLOBAL && !known.names.includes(name) && !taken(name))
        const loaders = loadersIn(result.inputs).filter((loader) => !known.loaders.includes(loader) && !Object.hasOwn(app.alias, loader) && !Object.hasOwn(input.alias, loader))
        const answered = Object.entries(inJavaScript(result.inputs, project.dir)).filter(([addon]) => !Object.hasOwn(known.answered, addon) && !Object.hasOwn(app.alias, addon) && !Object.hasOwn(input.alias, addon))
        const entries = Object.values(input.entries).map(real)
        const stubbed = known.loaders.length + loaders.length === 0 ? [] : fatalLoads(result.edges ?? [], entries, LOADERS).sort()
        const moved = stubbed.join('\0') !== known.stubbed.join('\0')
        if (names.length === 0 && loaders.length === 0 && answered.length === 0 && !moved) break
        known.stubbed = stubbed
        known.names.push(...names)
        known.loaders.push(...loaders)
        Object.assign(known.answered, Object.fromEntries(answered))
        remembered.set(key, known)
        const before = result
        result = await ask(false)
        texts = textsOf(result, input.outDir)
        // The bundle made to learn what the part needs is no file of the site.
        const kept = new Set(Object.values(result.files))
        for (const file of Object.values(before.files)) if (!kept.has(file)) rmSync(join(input.outDir, file), { force: true })
      }
      if (input.minify === true || input.sourceMaps === true) {
        // What was read above is the bundle a developer reads: the file written is the same code as asked, and the readable one is no file of the site.
        const written = await ask(true)
        for (const file of Object.values(result.files)) rmSync(join(input.outDir, file), { force: true })
        result = Object.keys(written.files).length === 0 ? written : { ...result, files: written.files }
      }
      const inputs = result.inputs.filter((file) => !file.startsWith(ownFolder))
      return { ...result, inputs, problems: [...result.problems, ...freeFindings(texts, known.names, root, new Set(inputs)), ...loaderFindings(root, inputs, known.loaders, known.answered, known.stubbed)] }
    }
  }
}
