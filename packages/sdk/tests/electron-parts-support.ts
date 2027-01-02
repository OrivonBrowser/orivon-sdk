// What the specs of an app's bundled parts share: the parts of a project bundled with the real bundler and the real shim into a
// folder of their own, and a bundle of them run in a context that stands in for the tab's one runtime.
import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import vm from 'node:vm'
import { ownBundler } from '../src/bundle/own-bundler.ts'
import type { BundleExtras } from '../src/bundle/own-bundler.ts'
import { bundleParts } from '../src/electron/bundles.ts'
import type { PartsResult } from '../src/electron/bundles.ts'
import type { Finding } from '../src/findings.ts'
import type { ElectronSettings, Project } from '../src/project.ts'
import { SHIM, folder } from './own-bundler-support.ts'

export interface Bundled extends PartsResult {
  outDir: string
  /** The text of the part's bundle, read from the folder. */
  text (part: 'main' | 'preload'): string
  /** The text of the bundle of the process `orivon.json` lists as `path`, read from the folder. */
  processText (path: string): string
}

/** The parts of `project` bundled into a new folder, as `build` writes them when `minify` is set; `extras` are what the project's plugins ask. */
export async function partsOf (project: Project, outDir: string = folder(), minify = false, extras: BundleExtras = {}): Promise<Bundled> {
  const electron = project.settings.electron as ElectronSettings
  const bundle = await ownBundler(project, SHIM, extras)
  try {
    const made = await bundleParts({ project, electron, outDir, bundle, shim: SHIM, ...(minify ? { release: { minify: true } } : {}) })
    const read = (url: string | undefined): string => readFileSync(join(outDir, url ?? 'no such part'), 'utf8')
    return { ...made, outDir, text: (part) => read(made.parts?.[part]?.url), processText: (path) => read(made.parts?.processes[path]?.url) }
  } finally {
    await bundle.close()
  }
}

export const said = (findings: readonly Finding[], level: Finding['level']): { file: string, what: string }[] =>
  findings.filter((finding) => finding.level === level).map(({ file, what }) => ({ file, what }))

/** The folder the app believes it runs from, in a bundle run here. */
export const RUN_APP_PATH = '/app'

/**
 * `text`, a bundle built over the shared runtime, run as a script: `modules` are what the runtime answers by name (`path` is
 * Node's own, with forward slashes), and the answer is the global object the script ran with.
 */
export function runBundle (text: string, modules: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  const answered: Record<string, unknown> = { path: posix, ...modules }
  const context: Record<string, unknown> = { console, setTimeout, URL }
  context['globalThis'] = context
  context['__orivonElectron'] = {
    env: { config: { appPath: RUN_APP_PATH, mainDirname: RUN_APP_PATH } },
    runtime: {
      require: (name: string) => {
        if (!(name in answered)) throw new Error(`the bundle asked the runtime for ${name}`)
        return answered[name]
      },
      process: () => ({ env: {}, platform: 'orivon', versions: {} }),
      console: () => console
    }
  }
  vm.runInNewContext(text, context)
  return context
}
