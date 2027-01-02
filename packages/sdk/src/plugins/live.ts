// The one holder of a project's plugins while `start` runs. It asks them again, and builds them again, when the project was
// edited since the last answer: orivon.json, package.json, a lock file, or a file they may read. Every adapter takes its
// plugins from here, so no page is made before their builds have ended. A plugin that fails after an answer that held keeps
// that one, and says so. A listener is called when an answer differs from the one before.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { layoutOf } from '../electron/app.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { loadProject } from '../project.ts'
import type { Project } from '../project.ts'
import { RELEASE_FOLDER, STATE_FOLDER } from '../project-settings.ts'
import { PLUGINS_FOLDER } from '../site.ts'
import { watchTree } from '../watch-tree.ts'
import type { TreeWatch } from '../watch-tree.ts'
import * as words from '../words.ts'
import { NOTHING_BUILT, buildPlugins } from './build.ts'
import type { BuiltPlugins } from './build.ts'
import { NO_PLUGINS, SCRATCH_FOLDER, loadPlugins, pluginManifests, pluginsLine } from './find.ts'
import type { LoadedPlugins } from './find.ts'
import { outputsOf } from './sources.ts'
import { PLACED_FOLDERS } from './place.ts'

/** How long the project's folder is quiet after an edit before the plugins are asked again, in milliseconds. */
const QUIET_MS = 100

export interface Answer {
  /** The plugins and what their builds gave: of the last answer that held, when this one failed after it. */
  loaded: LoadedPlugins
  built: BuiltPlugins
  /** What this asking found, `setup`'s and `build`'s. */
  findings: Finding[]
  /** The line that names the plugins found. */
  line: string | undefined
  /** Whether a plugin failed; `kept`, that an earlier answer is what `loaded` and `built` hold. */
  failed: boolean
  kept: boolean
  /** What tells one answer's effect on a site from another's. */
  signature: string
  /** What tells what an import leads to: all that a dev server which reads it once cannot take anew. */
  asks: string
}

export interface LivePlugins {
  /** The answer for the project as it is now: asked again when it was edited since the last one. */
  answer (): Promise<Answer>
  /** The last answer, without asking. */
  held (): Answer | undefined
  /** Calls `listener` when an answer differs from the one before; the function returned ends that. */
  onChange (listener: () => void): () => void
  close (): void
}

const digest = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

/** The files below `dir`, each with its digest; nothing where the folder is not there. */
function filesDigest (dir: string, under = ''): string {
  try {
    return readdirSync(join(dir, under), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).map((entry) => {
      const path = `${under}${entry.name}`
      return entry.isDirectory() ? filesDigest(dir, `${path}/`) : `${path}:${digest(readFileSync(join(dir, path)))}\n`
    }).join('')
  } catch {
    return ''
  }
}

const rowsOf = (loaded: LoadedPlugins): string =>
  JSON.stringify([Object.entries(loaded.replace).sort(([a], [b]) => (a < b ? -1 : 1)), loaded.deferAddons, loaded.sources, loaded.program ?? null, loaded.wraps])

function signatureOf (project: Project, loaded: LoadedPlugins, built: BuiltPlugins, line: string | undefined): string {
  const replacing = Object.values(loaded.replace).map((row) => {
    try {
      return digest(readFileSync(typeof row === 'string' ? row : row.file))
    } catch {
      return ''
    }
  })
  const served = [...built.files].flatMap(([name, own]) => [...own].map(([path, bytes]) => `${name}/${path}:${digest(bytes)}`))
  return JSON.stringify([line, rowsOf(loaded), replacing, filesDigest(join(project.stateDir, SCRATCH_FOLDER)), served, built.early, built.sources, pluginManifests(loaded)])
}

/** Whether the site has files of its own where the plugins' go: `build` refuses it, and so does `start`. */
function holdsOurFolder ({ dir, settings: { electron } }: Project): boolean {
  const root = electron === undefined ? dir : join(dir, layoutOf(electron).folder)
  return PLACED_FOLDERS.some((folder) => existsSync(join(root, folder)))
}

export function livePlugins (first: Project, { env = process.env, quietMs = QUIET_MS }: { env?: NodeJS.ProcessEnv, quietMs?: number } = {}): LivePlugins {
  const listeners = new Set<() => void>()
  let edits = 0
  let last: { edits: number, answer: Answer } | undefined
  let running: Promise<Answer> | undefined
  /** The project of the last asking that could be read. */
  let project = first
  let timer: NodeJS.Timeout | undefined
  let watcher: TreeWatch | undefined
  let closed = false

  async function ask (): Promise<Answer> {
    const at = edits
    // The project the command read holds until the first edit; a file of the project that is refused leaves the last one.
    if (at > 0) project = loadProject(first.dir).project ?? project
    const before = last?.answer
    let loaded = NO_PLUGINS
    let built = NOTHING_BUILT
    let findings: Finding[] = []
    let failed = false
    try {
      loaded = await loadPlugins(project, { mode: 'start', env })
      findings = loaded.findings
      if (loaded.plugins.length > 0 && holdsOurFolder(project)) findings = [...findings, problem(PLUGINS_FOLDER, words.pluginOwnFolder(PLUGINS_FOLDER))]
      failed = findings.some((finding) => finding.level === 'problem')
      if (!failed && loaded.plugins.length > 0) {
        const made = await buildPlugins(project, loaded)
        findings = [...findings, ...made.findings]
        if (made.built === undefined) failed = true
        else built = made.built
      }
    } catch (error) {
      findings = [...findings, problem(words.PROJECT_FILE, (error as Error).message)]
      failed = true
    }
    const line = pluginsLine(loaded)
    const good = failed && before !== undefined && (!before.failed || before.kept) ? before : undefined
    const answer: Answer = good === undefined
      ? { loaded, built, findings, line, failed, kept: false, signature: signatureOf(project, loaded, built, line), asks: rowsOf(loaded) }
      : { ...good, findings, line, failed: true, kept: true }
    last = { edits: at, answer }
    if (before !== undefined && before.signature !== answer.signature) for (const listener of listeners) listener()
    return answer
  }

  async function answer (): Promise<Answer> {
    // A watch that could not be made leaves no way to know what was edited: every asking is one of the plugins then.
    const current = (): Answer | undefined => (watcher !== undefined && last?.edits === edits ? last.answer : undefined)
    while (current() === undefined && running !== undefined) await running
    const held = current()
    if (held !== undefined) return held
    running = ask().finally(() => { running = undefined })
    return await running
  }

  // What a program's build writes on the way is no edit; what it lays in `program/` is.
  const unread = ['node_modules', '.git', STATE_FOLDER, RELEASE_FOLDER, ...(first.settings.linux === undefined ? [] : ['build', 'orivon-libs']), ...outputsOf(first)]
  try {
    watcher = watchTree(first.dir, (name) => {
      if (name !== null && unread.some((folder) => name === folder || name.startsWith(`${folder}/`))) return
      edits += 1
      clearTimeout(timer)
      timer = setTimeout(() => { if (!closed && listeners.size > 0) void answer() }, quietMs)
    })
  } catch {
    watcher = undefined
  }

  return {
    answer,
    held: () => last?.answer,
    onChange (listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    close () {
      closed = true
      clearTimeout(timer)
      watcher?.close()
      listeners.clear()
    }
  }
}
