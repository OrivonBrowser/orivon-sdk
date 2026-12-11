// What the Vite adapter sets so that a build writes few files: a Web3site is fetched a file at a time, each a round trip and a hash
// to check. One style sheet for a site of one page (`build.cssCodeSplit: false`; a site of several pages keeps one a page, since a
// page would otherwise take the rules of another). A file under `INLINE_LIMIT` put into what loads it as a `data:` address
// (`build.assetsInlineLimit`), but for a script, which a page cannot load from one. And on a Vite that builds with Rolldown (8 and
// later), the shim's modules that the page loads only after it starts, behind a dynamic import, in one chunk
// (`output.codeSplitting`), where Rolldown would cut them into a chunk for each set of later modules that shares them; the modules
// the page loads at its start stay in its entry, so nothing loads sooner than it did. Each setting is added only where the project's
// configuration sets nothing for it, read after every other plugin's: a setting of the developer's is kept, and a line names it.
import { realpathSync } from 'node:fs'
import { sep } from 'node:path'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import * as words from '../words.ts'

/** The size under which a file is put into what loads it: Vite's own default is 4 KiB. */
export const INLINE_LIMIT = 16 * 1024
/** The name of the chunk that holds the shim's later modules. */
export const SHIM_CHUNK = 'orivon-shim'

const NAME = 'orivon-few-files'
const SCRIPT = /\.(?:[cm]?[jt]sx?)$/i
const STYLE = /\.(?:css|less|sass|scss|styl|stylus|pcss|postcss|sss)$/i
/** The options of a Rolldown or Rollup output that cut chunks: any one written is the developer's way. */
const CHUNK_OPTIONS = ['codeSplitting', 'advancedChunks', 'manualChunks', 'inlineDynamicImports'] as const

export interface FewFilesSettings {
  /** The shim's folder: its modules are the ones grouped. */
  shim: string
  /** The version of the project's Vite. */
  vite: string
  log: (line: string) => void
}

/** What Rolldown tells a plugin of a module once every module is read. */
interface Graph {
  getModuleIds: () => Iterable<string>
  getModuleInfo: (id: string) => { isEntry: boolean, importedIds: readonly string[] } | null
}

export interface FewFilesPlugin {
  name: string
  config: { order: 'post', handler: (config: object) => { build: Fields } }
  buildEnd: (this: Graph) => void
}

const major = (version: string): number => Number.parseInt(version, 10)

/** The entries a build's `input` names: Vite's `index.html` when it names none. */
function inputsOf (input: unknown): string[] {
  if (typeof input === 'string') return [input]
  if (Array.isArray(input)) return input.filter((one): one is string => typeof one === 'string')
  return isFields(input) ? Object.values(input).filter((one): one is string => typeof one === 'string') : ['index.html']
}

/** The chunk option the developer wrote in `output`, by the name a line shows; undefined where there is none. */
function ownChunking (output: unknown): string | undefined {
  if (Array.isArray(output)) return 'build.rolldownOptions.output'
  const found = isFields(output) ? CHUNK_OPTIONS.find((option) => output[option] !== undefined) : undefined
  return found === undefined ? undefined : `build.rolldownOptions.output.${found}`
}

function realOf (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

/** The plugin that adds the settings, for one build: it learns which modules the pages load at their start once the build has read them. */
export function fewFiles (settings: FewFilesSettings): FewFilesPlugin {
  const atStart = new Set<string>()
  const roots = [...new Set([settings.shim, realOf(settings.shim)])].map((root) => `${root}${sep}`)
  const isLater = (id: string): boolean => !atStart.has(id) && roots.some((root) => id.startsWith(root))
  return {
    name: NAME,
    config: {
      order: 'post',
      handler (config) {
        const build: Fields = isFields((config as Fields)['build']) ? (config as Fields)['build'] as Fields : {}
        const bundling = isFields(build['rolldownOptions']) ? build['rolldownOptions'] : isFields(build['rollupOptions']) ? build['rollupOptions'] : {}
        const patch: Fields = {}
        const kept = (option: string, what: 'css' | 'assets' | 'chunks'): void => { settings.log(words.adaptersViteKept(option, what)) }
        const inputs = inputsOf(bundling['input'])
        if (build['cssCodeSplit'] !== undefined) kept('build.cssCodeSplit', 'css')
        else if (inputs.length === 1 && !inputs.some((input) => STYLE.test(input))) patch['cssCodeSplit'] = false
        if (build['assetsInlineLimit'] !== undefined) kept('build.assetsInlineLimit', 'assets')
        else patch['assetsInlineLimit'] = major(settings.vite) >= 5 ? (file: string, content: Buffer): boolean => !SCRIPT.test(file) && content.length < INLINE_LIMIT : INLINE_LIMIT
        if (major(settings.vite) >= 8) {
          const own = ownChunking(bundling['output'])
          if (own !== undefined) kept(own, 'chunks')
          else patch['rolldownOptions'] = { output: { codeSplitting: { groups: [{ name: SHIM_CHUNK, test: isLater, includeDependenciesRecursively: false }] } } }
        }
        return { build: patch }
      }
    },
    buildEnd () {
      atStart.clear()
      const queue = [...this.getModuleIds()].filter((id) => this.getModuleInfo(id)?.isEntry === true)
      for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
        if (atStart.has(id)) continue
        atStart.add(id)
        queue.push(...this.getModuleInfo(id)?.importedIds ?? [])
      }
    }
  }
}
