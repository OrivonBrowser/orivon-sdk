// What `orivon-sdk/esbuild` gives a project esbuild builds: `orivon()`, the one line of its build options, `plugins: [orivon()]`.
// For a page (every platform but `node`) it is the shim's own esbuild plugin, which sends every Node built-in and `electron` to
// the shim's modules and stops on a built-in the shim has none for, with the options of a page: the modules in the bundle, the
// page's own `process`. A build asked for no legal comment keeps them at the end of each file, since the shim's licence asks
// for its notice in every copy. What the project's plugins of the SDK replace and defer (`replaced.ts`) goes to the shim's
// plugin with them. For Node (`platform: 'node'`) it sends only `electron`, to the shim's stand-in. The project
// stays built by its own commands (`build` and `start` in orivon.json): the SDK runs no esbuild of the project's.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Plugin } from 'esbuild-wasm'
import { keptImports } from '../bundle/kept-imports.ts'
import { wrappedImports } from '../bundle/wrapped-imports.ts'
import { shimTakesReplacements } from '../bundle/own-bundler.ts'
import type { BundleExtras } from '../bundle/own-bundler.ts'
import { isFields } from '../findings.ts'
import { shimRoot } from '../shim-location.ts'
import * as words from '../words.ts'
import { pluginsFor } from './replaced.ts'
import { shimModules } from './shim-modules.ts'

export interface OrivonOptions {
  /** The folder of the shim package, in place of the installed one. */
  shim?: string
}

/** What esbuild hands a plugin's `setup`, as far as this plugin and the shim's read it. */
export interface EsbuildBuild {
  initialOptions: { absWorkingDir?: string | undefined, platform?: string | undefined, legalComments?: string | undefined, plugins?: { name: string }[] | undefined }
  onResolve (options: { filter: RegExp }, callback: (args: { path: string }) => { path: string } | undefined): void
}

export interface OrivonEsbuildPlugin {
  name: 'orivon'
  setup (build: EsbuildBuild): Promise<void>
}

/** The shim's plugin, as its main export makes it. */
interface ShimPlugin {
  setup (build: EsbuildBuild): void | Promise<void>
}

type ShimPluginOf = (options: { modules: 'bundled', role: 'page' } & BundleExtras) => ShimPlugin

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/** The shim's own plugin for a page, from its folder: its main export, as Node resolves the package's own name there. */
async function pagePlugin (shim: string, extras: BundleExtras): Promise<ShimPlugin> {
  try {
    const manifest: unknown = JSON.parse(readFileSync(join(shim, 'package.json'), 'utf8'))
    const name = isFields(manifest) && typeof manifest['name'] === 'string' ? manifest['name'] : ''
    const loaded: unknown = await import(pathToFileURL(createRequire(join(shim, 'package.json')).resolve(name)).href)
    if (isFields(loaded) && typeof loaded['orivonShimPlugin'] === 'function') return (loaded['orivonShimPlugin'] as ShimPluginOf)({ ...extras, modules: 'bundled', role: 'page' })
  } catch {
    // No package.json, no main export or one that does not load: said below, by the folder.
  }
  throw new Error(words.bundleShimNoPlugin(shim))
}

/** The esbuild plugin: `plugins: [orivon()]` in the options of a build. */
export function orivon (options: OrivonOptions = {}): OrivonEsbuildPlugin {
  return {
    name: 'orivon',
    async setup (build) {
      const shim = options.shim ?? shimRoot()
      if (build.initialOptions.platform !== 'node') {
        // The shim's plugin builds the app again to read what it imports, with every plugin of this build but its own, which it
        // knows by name. This one would set the shim's up inside that build, and that one would build the app again, without end.
        build.initialOptions.plugins = build.initialOptions.plugins?.filter((plugin) => plugin.name !== 'orivon')
        if (build.initialOptions.legalComments === 'none') build.initialOptions.legalComments = 'eof'
        const { dir, loaded } = await pluginsFor(build.initialOptions.absWorkingDir ?? process.cwd(), 'build')
        const extras: BundleExtras = {
          ...(Object.keys(loaded.replace).length === 0 ? {} : { replace: loaded.replace }),
          ...(loaded.deferAddons.length === 0 ? {} : { deferAddons: loaded.deferAddons })
        }
        if (Object.keys(extras).length > 0 && !await shimTakesReplacements(shim, dir)) throw new Error(words.bundleShimNoReplace(shim))
        if (loaded.sources.length > 0) Object.assign(extras, { apart: loaded.sources.map((file) => join(dir, file)) })
        // Before the shim's, so it answers first.
        if (Object.keys(loaded.wraps).length > 0) wrappedImports(loaded.wraps, loaded.kept, shim).setup(build as unknown as Parameters<Plugin['setup']>[0])
        if (extras.replace !== undefined) await keptImports(extras.replace, loaded.kept).setup(build as unknown as Parameters<Plugin['setup']>[0])
        await (await pagePlugin(shim, extras)).setup(build)
        return
      }
      const modules = shimModules(shim)
      const served = modules.specifiers.filter((specifier) => modules.fileOf(specifier, 'server') !== undefined)
      if (served.length === 0) return
      build.onResolve({ filter: new RegExp(`^(?:${served.map(escaped).join('|')})$`) }, (args) => {
        const file = modules.fileOf(args.path, 'server')
        return file === undefined ? undefined : { path: file }
      })
    }
  }
}
