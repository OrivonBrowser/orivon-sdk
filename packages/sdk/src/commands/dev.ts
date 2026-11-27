// `orivon-sdk dev`: the bundle hash kept fresh while the site folder changes, with the steps that load the folder in
// Orivon and the hash its Unpacked card must show; or, for an Orivon with no Unpacked integrations, the from-source recipe. A project
// with a `build` is a site whose pages a framework's dev server writes: it starts that server behind a proxy (`dev-site.ts`). A site
// that declares no integration is not loaded as a folder in Orivon: it says how to serve the folder and open it, and does nothing,
// unless `--recipe` asks for the from-source recipe.
import { watch } from 'node:fs'
import { createServer } from 'node:net'
import type { CommandSpec, Parsed } from '../args.ts'
import { prepare, prepareAndWrite } from '../bundle/prepare.ts'
import type { Prepared, WriteSeams } from '../bundle/prepare.ts'
import { findTarget, knownTargets, loadCompat, nameOf } from '../compat.ts'
import type { CompatEntry } from '../compat.ts'
import { DEFAULTS, loadConfig, siteDirOf, siteNameOf } from '../config.ts'
import type { LoadedConfig } from '../config.ts'
import { isFields, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { interrupts } from '../interrupt.ts'
import type { Io } from '../main.ts'
import { declaredIntegrations, readManifest } from '../manifest-read.ts'
import { MANIFEST_PATH, diskSite, fileName } from '../site.ts'
import * as words from '../words.ts'
import { runSite } from './dev-site.ts'
import type { DevSiteOptions } from './dev-site.ts'

export const spec: CommandSpec = { values: ['config'], switches: ['no-watch', 'recipe', 'no-run'] }

export interface DevOptions extends WriteSeams, DevSiteOptions {
  /** The compatibility table that says whether the targeted Orivon loads a folder; the one the package ships by default. */
  table?: readonly CompatEntry[]
  /** How long the folder must be quiet before it is hashed again; 300 ms by default. */
  debounceMs?: number
}

const DEBOUNCE_MS = 300
const FIRST_PORT = 8900
const LAST_PORT = 8999

function isFree (port: number): Promise<boolean> {
  const server = createServer()
  return new Promise((done) => {
    server.once('error', () => { done(false) })
    server.listen(port, '127.0.0.1', () => { server.close(() => { done(true) }) })
  })
}

async function freePort (): Promise<number | undefined> {
  for (let port = FIRST_PORT; port <= LAST_PORT; port += 1) if (await isFree(port)) return port
  return undefined
}

/**
 * The recipe a ports checkout runs the folder from, named by the last label of the package name: saved as `apps/<id>/recipe.json`
 * beside a copy of the site folder at `apps/<id>/site/`, so its `site` and `manifest` are paths inside that app folder.
 */
async function recipeOf (prepared: Prepared): Promise<{ id: string, text: string } | Finding> {
  const labels = typeof prepared.manifest['id'] === 'string' ? prepared.manifest['id'].split('.') : []
  const id = labels.length < 2 ? undefined : labels.at(-1)
  if (id === undefined || id === '') return problem(MANIFEST_PATH, words.devNoPackageName)
  const port = await freePort()
  if (port === undefined) return problem(MANIFEST_PATH, words.devNoPort)
  const name = prepared.manifest['name']
  const entry = typeof prepared.manifest['entry'] === 'string' ? fileName(prepared.manifest['entry']) ?? prepared.manifest['entry'] : undefined
  const recipe = {
    id,
    name: typeof name === 'string' && name.trim() !== '' ? name : id,
    port,
    eth: `${id}.eth`,
    site: words.RECIPE_SITE,
    manifest: `${words.RECIPE_SITE}/${MANIFEST_PATH}`,
    ...(entry === undefined || entry === 'index.html' ? {} : { entry })
  }
  return { id, text: JSON.stringify(recipe, null, 2) }
}

/** The folder hashed, and, with `write`, its manifest and ddoc written as `hash` writes them; `say` names each file written. */
async function hashOnce (cwd: string, config: string | undefined, io: Io, how: { write: boolean, say: boolean, seams?: WriteSeams }): Promise<Prepared | undefined> {
  const done: Awaited<ReturnType<typeof prepare>> & { written?: string[] } = how.write ? await prepareAndWrite(cwd, config, how.seams) : await prepare(cwd, config)
  if (done.prepared === undefined) {
    for (const finding of done.findings) io.out(words.findingLine(finding))
    return undefined
  }
  if (how.say) for (const file of done.written ?? []) io.out(words.hashWrote(file))
  return done.prepared
}

/** Hashes the folder again after each quiet stretch that follows a change, until `signal` fires. */
function watchSite (siteDir: string, debounceMs: number, signal: AbortSignal, refresh: () => Promise<void>): Promise<void> {
  return new Promise((done) => {
    let timer: NodeJS.Timeout | undefined
    let running = false
    let again = false
    const settle = async (): Promise<void> => {
      if (running) {
        again = true
        return
      }
      running = true
      do {
        again = false
        await refresh()
      } while (again)
      running = false
    }
    const watcher = watch(siteDir, { recursive: true }, () => {
      clearTimeout(timer)
      timer = setTimeout(() => { void settle() }, debounceMs)
    })
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      watcher.close()
      done()
    }, { once: true })
    if (signal.aborted) signal.dispatchEvent(new Event('abort'))
  })
}

/** The one sentence for a site that has no build and declares no integration, which Orivon opens from a served address instead of loading as a folder; undefined for any other project, or when its manifest cannot be read, which the steps below report. */
function siteSentence (loaded: LoadedConfig): string | undefined {
  if (loaded.config === undefined) return undefined
  const read = readManifest(diskSite(siteDirOf(loaded.root, loaded.config)), siteNameOf(loaded.config))
  if (!isFields(read.manifest) || declaredIntegrations(read.manifest).length > 0) return undefined
  return words.devSiteFolder(siteNameOf(loaded.config), loaded.config.dev?.port ?? DEFAULTS.devPort)
}

export async function run (parsed: Parsed, io: Io, options: DevOptions = {}): Promise<number> {
  /** A line that carries a value of the project's own file (the site folder, the targeted Orivon): what a terminal acts on is shown as its code point. */
  const say = (line: string, toError = false): void => {
    if (toError) io.err(words.withCodePoints(line))
    else io.out(words.withCodePoints(line))
  }
  const config = parsed.values['config']
  const loaded = loadConfig(io.cwd, config)
  if (loaded.config?.build !== undefined) return runSite(parsed, io, { config: loaded.config, root: loaded.root, file: loaded.file }, options)
  if (loaded.config !== undefined && parsed.switches.has('no-run')) {
    io.err(words.usageError(words.devFlagNeedsBuild('--no-run')))
    return 2
  }
  const sentence = parsed.switches.has('recipe') ? undefined : siteSentence(loaded)
  if (sentence !== undefined) {
    say(sentence)
    return 0
  }
  const recipeOnly = parsed.switches.has('recipe')
  const seams: WriteSeams = options.beforeCheck === undefined ? {} : { beforeCheck: options.beforeCheck }
  const first = await hashOnce(io.cwd, config, io, { write: !recipeOnly, say: true, seams })
  if (first === undefined) return 1
  const table = options.table ?? loadCompat()
  const target = findTarget(table, first.config.orivon)
  if (target === undefined) {
    say(words.findingLine(problem(config ?? words.CONFIG_FILE, words.configOrivon(first.config.orivon ?? '', knownTargets(table)))))
    return 1
  }
  if (recipeOnly || target.developerMode !== true) {
    const recipe = await recipeOf(first)
    if ('what' in recipe) {
      io.out(words.findingLine(recipe))
      return 1
    }
    if (!recipeOnly) {
      io.out(words.devHash(first.declaration.bundleHash))
      io.out(words.devNoUnpacked(nameOf(target), target.orivonVersion !== null))
    }
    io.out(recipe.text)
    for (const line of words.devFromSource(recipe.id, first.siteDir)) say(line, recipeOnly)
  } else {
    io.out(words.devHash(first.declaration.bundleHash))
    for (const line of words.devSteps(first.siteDir)) say(line)
  }
  if (recipeOnly || parsed.switches.has('no-watch')) return 0
  say(words.devWatching(first.siteDir))
  let shown: string | undefined = first.declaration.bundleHash
  const refresh = async (): Promise<void> => {
    const prepared = await hashOnce(io.cwd, config, io, { write: true, say: false, seams })
    if (prepared === undefined) {
      shown = undefined
      return
    }
    if (prepared.declaration.bundleHash === shown) return
    shown = prepared.declaration.bundleHash
    io.out(words.devHash(shown))
  }
  try {
    await watchSite(first.siteDir, options.debounceMs ?? DEBOUNCE_MS, options.signal ?? interrupts().signal, refresh)
  } catch (error) {
    say(words.findingLine(problem(first.siteDir, words.devWatchFailed((error as Error).message))))
    return 1
  }
  return 0
}
