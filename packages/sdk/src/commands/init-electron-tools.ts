// The tools that say where they write the page of an Electron app in a place of their own, not in a bundler's config: Electron
// Forge (its plugins for Vite and for webpack), Create React App, Vue's command line, Angular's, Nextron, Quasar and Parcel.
// Each is told by the app's dependencies and gives a `Config` as a bundler's config does, so what chooses the page, the build
// and the start reads them all alike.
import { basename, dirname, join, posix } from 'node:path'
import ts from 'typescript'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { hasDependency } from '../framework-detect.ts'
import { inProject, isFile, nodesOf, sourceFile, textsOf } from './init-electron-configs.ts'
import type { Config } from './init-electron-configs.ts'
import { Reader } from './init-electron-eval.ts'
import { appFiles, programOf, textOf } from './init-electron-files.ts'
import type { Step } from './init-electron-scripts.ts'

const FORGE_CONFIG = /^forge\.config\.[cm]?[jt]s$/
/** The commands that write a Create React App, by the package that has them. */
const REACT_APPS = ['react-scripts', 'react-app-rewired', '@craco/craco']

export interface Tools {
  configs: Config[]
  /** What the globals a tool puts in main stand for: the address of the page, or its name. */
  globals: Map<string, string>
}

function json (path: string): Fields | undefined {
  try {
    const { config } = ts.parseConfigFileTextToJson(path, textOf(path) ?? '') as { config?: unknown }
    return isFields(config) ? config : undefined
  } catch {
    return undefined
  }
}

const constantOf = (name: string): string => name.toUpperCase().replace(/ /g, '_')

/** Electron Forge: each page its plugin for Vite or for webpack is told of, by the name it is given, and the source of main. */
function forge (root: string, pkg: Fields, files: readonly string[], vite: readonly Config[]): Tools {
  const made: Tools = { configs: [], globals: new Map() }
  const program = programOf(root, new Map(), (file) => dirname(file))
  const reader = new Reader(program)
  const config = isFields(pkg['config']) ? pkg['config'] : {}
  const named = typeof config['forge'] === 'string' ? inProject(root, config['forge']) : undefined
  const file = named ?? files.find((one) => FORGE_CONFIG.test(one))
  const mod = file === undefined ? undefined : program.open(join(root, file))
  if (file === undefined || mod === undefined) return made
  for (const object of nodesOf(mod.tree, ts.isObjectLiteralExpression)) {
    const here = { object, mod }
    const renderer = reader.objectsAt(object, mod, 'renderer')
    const points = renderer.flatMap((one) => reader.objectsAt(one.object, one.mod, 'entryPoints'))
    if (points.length > 0) {
      const mains = reader.textsAt(object, mod, 'mainConfig').concat(reader.objectsAt(object, mod, 'mainConfig').flatMap((one) => reader.textsAt(one.object, one.mod, 'entry')))
      const source = mains.flatMap((path) => {
        const at = inProject(root, path)
        const own = at === undefined || !/config/i.test(basename(at)) ? undefined : program.open(join(root, sourceFile(root, at)))
        return own === undefined ? (at === undefined ? [] : [at]) : reader.exported(own).flatMap((one) => reader.textsAt(one.object, one.mod, 'entry')).flatMap((entry) => inProject(root, entry) ?? [])
      }).map((path) => sourceFile(root, path)).find((path) => isFile(join(root, path)))
      const pages = points.flatMap((point) => {
        const name = textsOf(reader, [point], 'name').at(0)
        if (name === undefined || (reader.at(point.object, point.mod, 'html').length === 0)) return []
        const page = `.webpack/renderer/${name}/index.html`
        made.globals.set(`${constantOf(name)}_WEBPACK_ENTRY`, `file://${join(root, page)}`)
        return [page]
      })
      const preloads = points.flatMap((point) => reader.objectsAt(point.object, point.mod, 'preload').flatMap((one) => reader.textsAt(one.object, one.mod, 'js')).flatMap((path) => {
        const at = inProject(root, path)
        const name = textsOf(reader, [point], 'name').at(0)
        if (at === undefined || name === undefined) return []
        const built = `.webpack/renderer/${name}/preload.js`
        made.globals.set(`${constantOf(name)}_PRELOAD_WEBPACK_ENTRY`, join(root, built))
        return [{ built, source: sourceFile(root, at), preload: true }]
      }))
      made.configs.push({ tool: 'forge', file, entries: [...(source === undefined ? [] : [{ built: '.webpack/main/index.js', source, preload: false }]), ...preloads], pages })
      continue
    }
    const builds = reader.objectsAt(object, mod, 'build')
    if (renderer.length === 0 || builds.length === 0) continue
    const entries = builds.flatMap((one) => reader.textsAt(one.object, one.mod, 'entry').flatMap((entry) => {
      const source = inProject(root, entry)
      return source === undefined ? [] : [{ built: `.vite/build/${basename(source).replace(/\.[cm]?[jt]sx?$/, '')}.js`, source: sourceFile(root, source), preload: /preload/i.test(source) || textsOf(reader, [one], 'target').includes('preload') }]
    }))
    made.configs.push({ tool: 'forge', file, entries, pages: [] })
    for (const one of renderer) {
      const name = textsOf(reader, [one], 'name').at(0)
      const own = textsOf(reader, [one], 'config').map((path) => inProject(root, path)).find((path) => path !== undefined)
      if (name === undefined || own === undefined || here.mod !== one.mod) continue
      made.globals.set(`${constantOf(name)}_VITE_NAME`, name)
      const read = vite.find((config) => config.file === own)
      // The plugin gives the folder unless the config names one.
      const out = `.vite/renderer/${name}`
      const pages = (read?.pages ?? ['dist/index.html']).map((page) => page.replace(/^(?:.*\/)?dist\//, `${out}/`))
      made.configs.push({ ...(read ?? { entries: [] }), tool: 'vite', file: own, pages, outDir: out })
    }
  }
  return made
}

/** Angular's command line: the folder angular.json names for each project's build, and `browser` in it for the builder that writes one. */
function angular (root: string, files: readonly string[]): Config[] {
  const file = files.find((one) => basename(one) === 'angular.json')
  const projects = file === undefined ? undefined : json(join(root, file))?.['projects']
  if (file === undefined || !isFields(projects)) return []
  return Object.values(projects).flatMap((project): Config[] => {
    const targets = isFields(project) ? project['architect'] ?? project['targets'] : undefined
    const build = isFields(targets) ? targets['build'] : undefined
    const options = isFields(build) ? build['options'] : undefined
    if (!isFields(build) || !isFields(options)) return []
    const out = options['outputPath']
    const base = typeof out === 'string' ? out : isFields(out) && typeof out['base'] === 'string' ? out['base'] : undefined
    if (base === undefined) return []
    const builder = String(build['builder'])
    const below = isFields(out) && typeof out['browser'] === 'string' ? out['browser'] : /:(?:application|browser-esbuild)$/.test(builder) && builder.endsWith('application') ? 'browser' : ''
    const index = typeof options['index'] === 'string' ? basename(options['index']) : 'index.html'
    return [{ tool: 'angular', file, entries: [], pages: [posix.normalize(posix.join(base, below, index))] }]
  })
}

/** Vue's command line with its plugin for Electron: the page of its plain build where a script runs one, else the one it packages; and the source of `background.js`. */
function vue (root: string, scripts: readonly Step[]): Config[] {
  const source = sourceFile(root, 'src/background')
  const plain = scripts.some((step) => step.includes('vue-cli-service') && step.includes('build'))
  return [{ tool: 'vue', file: 'vue.config.js', entries: isFile(join(root, source)) ? [{ built: 'background.js', source, preload: false }] : [], pages: [plain ? 'dist/index.html' : 'dist_electron/bundled/index.html'] }]
}

/** Nextron: main from `main/`, and the pages Next.js exports beside it into `app/`; `home` is the one its templates open. */
function nextron (root: string, files: readonly string[]): Config[] {
  const source = ['background', 'main', 'index'].map((name) => sourceFile(root, `main/${name}`)).find((path) => isFile(join(root, path)))
  const pages = files.flatMap((file) => {
    const route = /^renderer\/(?:src\/)?(?:pages\/((?!_|api\/)[^[\]]+)|app\/(?:(.+)\/)?page)\.[jt]sx?$/.exec(file)
    return route === null ? [] : [`app/${(route[1] ?? route[2] ?? 'index')}.html`]
  })
  const first = ['app/home.html', 'app/index.html'].filter((page) => pages.includes(page))
  return [{ tool: 'next', file: 'nextron.config.js', entries: source === undefined ? [] : [{ built: 'app/background.js', source, preload: false }, { built: 'app/main.js', source, preload: false }], pages: [...new Set([...first, ...pages])] }]
}

/** Parcel, by the script that runs it: the page of each HTML file it is given, in its folder. */
function parcel (root: string, scripts: readonly Step[]): Config[] {
  const pages = scripts.flatMap((step) => {
    const at = step.indexOf('parcel')
    if (at === -1 || step[at + 1] !== 'build') return []
    const folder = step.findIndex((word) => ['--dist-dir', '--out-dir', '-d'].includes(word))
    const out = folder === -1 ? 'dist' : step[folder + 1] ?? 'dist'
    return step.slice(at + 2).filter((word) => /\.html?$/i.test(word)).flatMap((word) => inProject(root, join(out, basename(word))) ?? [])
  })
  return pages.length === 0 ? [] : [{ tool: 'parcel', file: 'package.json', entries: [], pages }]
}

/** What the tools of the app in `root` write; `vite` holds the Vite configs already read, which Forge's plugin runs, and `steps` the commands of the scripts. */
export function toolConfigs (root: string, pkg: Fields, files: readonly string[], vite: readonly Config[], steps: readonly Step[]): Tools {
  const forged = forge(root, pkg, files, vite)
  const others: Config[] = []
  if (REACT_APPS.some((name) => hasDependency(pkg, name))) others.push({ tool: 'react', file: 'package.json', entries: [], pages: ['build/index.html'], server: { host: 'localhost', port: 3000 } })
  if (hasDependency(pkg, '@angular/cli') || hasDependency(pkg, '@angular/core')) others.push(...angular(root, files))
  if (hasDependency(pkg, '@vue/cli-service') && hasDependency(pkg, 'vue-cli-plugin-electron-builder')) others.push(...vue(root, steps))
  if (hasDependency(pkg, '@react-router/dev')) others.push({ tool: 'router', file: 'package.json', entries: [], pages: ['build/client/index.html'] })
  if (hasDependency(pkg, 'nextron')) others.push(...nextron(root, appFiles(root)))
  if (hasDependency(pkg, '@quasar/app-vite') || hasDependency(pkg, '@quasar/app-webpack')) others.push({ tool: 'quasar', file: 'package.json', entries: ['src-electron/electron-main', 'src-electron/main-process/electron-main'].map((path) => sourceFile(root, path)).filter((path) => isFile(join(root, path))).map((source) => ({ built: 'dist/electron/UnPackaged/electron-main.js', source, preload: false })), pages: ['dist/electron/UnPackaged/index.html'] })
  if (hasDependency(pkg, 'electron-webpack')) others.push({ tool: 'packed', file: 'package.json', entries: ['src/main/index', 'src/main/main'].map((path) => sourceFile(root, path)).filter((path) => isFile(join(root, path))).map((source) => ({ built: 'dist/main/main.js', source, preload: false })), pages: ['dist/renderer/index.html'] })
  return { configs: [...forged.configs, ...others, ...parcel(root, steps)], globals: forged.globals }
}
