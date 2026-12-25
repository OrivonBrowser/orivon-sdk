// `withOrivon`: the one line a Next.js project's configuration carries. It gives the project's two bundlers what sends a page's
// Node built-ins and `electron` to the shim, and leaves every setting the developer wrote. For webpack that is a `webpack`
// function, which runs the developer's own first and adds one plugin that answers each request before webpack resolves it. For
// Turbopack it is an alias for every name, to the files `next-links.ts` writes into the project. On a server every built-in is
// Node's own, and only `electron` goes to the shim's stand-in for it. Turbopack also gets the chunking weights of `next-output.ts`,
// for fewer files, where the configuration has none. A configuration that writes a static export and names no image loader gets
// `images.unoptimized`: Next.js stops such an export at a page that uses `next/image`, whose default loader needs a server. One that
// writes a static export and sets no `trailingSlash` gets `trailingSlash: true`, so each route is exported as a folder. It is
// written against the shape of Next's configuration and of webpack's hooks, with no import of either: the project's own Next.js
// calls it. An import a plugin of the SDK replaces leads to the plugin's module (`replaced.ts`) in a page's bundle: asked file
// by file under webpack, and an alias for the whole app under Turbopack, which asks no importer, so there a module that loads the
// package it stands for is left out and said. A project with a plugin gets a function for its configuration, since a plugin's
// `setup` may take time.
import { existsSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { shimRoot } from '../shim-location.ts'
import * as words from '../words.ts'
import { linksOf } from './next-links.ts'
import { fewerChunks, nextVersionOf } from './next-output.ts'
import { NOTHING_REPLACED, hasPlugins, refuseShimNames, replacedFor } from './replaced.ts'
import type { Replaced } from './replaced.ts'
import { turbopackAliases } from './next-replaced.ts'
import type { Links } from './next-links.ts'

export interface WithOrivonOptions {
  /** The folder of the shim package, in place of the installed one. */
  shim?: string
  /** The project's folder, in place of the one Next.js runs in. */
  project?: string
}

/** What Next.js hands a `webpack` function beside the configuration, as far as it is read here. */
export interface WebpackContext {
  isServer: boolean
  nextRuntime?: string
}

/** A webpack configuration, as far as it is read here. */
export interface WebpackSettings {
  plugins?: unknown[]
  resolve?: { alias?: unknown }
  [key: string]: unknown
}

/** A Next.js configuration, as far as it is read here. */
export interface NextSettings {
  webpack?: unknown
  turbopack?: unknown
  [key: string]: unknown
}

/** The variable that names a file `withOrivon` writes when it runs: how the SDK knows a project's configuration calls it, and what that configuration exports. */
export const APPLIED_VARIABLE = 'ORIVON_NEXT_APPLIED'

/**
 * The module Next.js itself puts in a page's bundle for a Node built-in, by the built-in's name. Turbopack reads these before
 * it reads an alias for a `node:` name, so each one whose built-in the shim has a module for is aliased to that module too.
 * `process` is not among them: Next's own code for a page names that global before a visitor grants anything, and gets Next's.
 */
export const NEXT_STAND_INS: Readonly<Record<string, string>> = {
  assert: 'next/dist/compiled/assert',
  buffer: 'next/dist/compiled/buffer',
  constants: 'next/dist/compiled/constants-browserify',
  crypto: 'next/dist/compiled/crypto-browserify',
  domain: 'next/dist/compiled/domain-browser',
  http: 'next/dist/compiled/stream-http',
  https: 'next/dist/compiled/https-browserify',
  os: 'next/dist/compiled/os-browserify',
  path: 'next/dist/compiled/path-browserify',
  punycode: 'next/dist/compiled/punycode',
  querystring: 'next/dist/compiled/querystring-es3',
  stream: 'next/dist/compiled/stream-browserify',
  string_decoder: 'next/dist/compiled/string_decoder',
  sys: 'next/dist/compiled/util',
  timers: 'next/dist/compiled/timers-browserify',
  tty: 'next/dist/compiled/tty-browserify',
  url: 'next/dist/compiled/native-url',
  util: 'next/dist/compiled/util',
  vm: 'next/dist/compiled/vm-browserify',
  zlib: 'next/dist/compiled/browserify-zlib',
  events: 'next/dist/compiled/events'
}

const NAME = 'orivon'
const IN_PACKAGE = /[\\/]node_modules[\\/]/
/** The global Next.js provides to a page's own code and to its own, left to Next. */
const PROCESS = 'process'
/** How webpack marks a request that stands for a global a file names and never imports. */
const PROVIDED = 'provided'
const STATIC_EXPORT = 'export'
const TRAILING_SLASH = 'trailingSlash'
/** The settings of `images` that choose how an image is served, any of which the developer's own choice is. */
const IMAGE_CHOICES = ['loader', 'loaderFile', 'unoptimized']

/** One request for a module, as webpack hands it to a plugin before it resolves it. */
interface Asked {
  request: string
  contextInfo?: { issuer?: string }
  dependencies?: readonly { type?: string }[]
}

interface Hook<Given> {
  tap (name: string, run: (given: Given) => void): void
}

/** What the plugin reads of a webpack compiler. */
interface Compiler {
  hooks: { normalModuleFactory: Hook<{ hooks: { beforeResolve: Hook<Asked> } }> }
}

/** Whether a package named `name` is installed where `importer` would find it. */
function installed (name: string, importer: string): boolean {
  for (let folder = dirname(importer); ; folder = dirname(folder)) {
    if (existsSync(join(folder, 'node_modules', name, 'package.json'))) return true
    if (dirname(folder) === folder) return false
  }
}

/** What a webpack configuration's `resolve.alias` answers, by the name as it is written there (`fs$` for `fs` alone). */
function aliasesOf (config: WebpackSettings): Map<string, unknown> {
  const alias = config.resolve?.alias
  const found = new Map<string, unknown>()
  if (Array.isArray(alias)) {
    for (const entry of alias) if (isFields(entry) && typeof entry['name'] === 'string') found.set(entry['onlyModule'] === true ? `${entry['name']}$` : entry['name'], entry['alias'])
  } else if (isFields(alias)) {
    for (const [name, to] of Object.entries(alias)) found.set(name, to)
  }
  return found
}

/** Whether `request` is one an alias written as `written` answers: the name alone for `name$`, else the name and every path under it. */
const answers = (written: string, request: string): boolean => (written.endsWith('$') ? request === written.slice(0, -1) : request === written || request.startsWith(`${written}/`))

/** The plugin over the project's files: `theirs` are the aliases the developer's own webpack function wrote, which stay theirs. */
function pluginOf (links: Links, context: WebpackContext, theirs: readonly string[], replaced: Replaced): { name: string, apply (compiler: Compiler): void } {
  const answer = (asked: Asked): void => {
    const { request } = asked
    if (theirs.some((written) => answers(written, request))) return
    if (context.isServer) {
      asked.request = links.serverFile(request) ?? request
      return
    }
    const swapped = replaced.fileOf(request, asked.contextInfo?.issuer === '' ? undefined : asked.contextInfo?.issuer)
    if (swapped !== undefined) {
      asked.request = swapped
      return
    }
    const file = links.pageFile(request)
    if (file !== undefined) {
      if (request !== PROCESS || asked.dependencies?.[0]?.type !== PROVIDED) asked.request = file
      return
    }
    const issuer = asked.contextInfo?.issuer ?? ''
    if (issuer === '' || !links.isUnmapped(request) || IN_PACKAGE.test(issuer)) return
    if (!request.startsWith('node:') && installed(request.split('/')[0] as string, issuer)) return
    throw new Error(words.adaptersUnmapped(request))
  }
  return {
    name: NAME,
    apply (compiler) {
      compiler.hooks.normalModuleFactory.tap(NAME, (factory) => { factory.hooks.beforeResolve.tap(NAME, answer) })
    }
  }
}

/** The `webpack` function of a configuration whose own is `written`. */
function webpackOf (links: Links, written: unknown, replaced: Replaced): (config: WebpackSettings, context: WebpackContext) => WebpackSettings {
  return (config, context) => {
    const before = aliasesOf(config)
    const made = typeof written === 'function' ? (written as (config: WebpackSettings, context: WebpackContext) => WebpackSettings)(config, context) : config
    const theirs = [...aliasesOf(made)].filter(([name, to]) => before.get(name) !== to).map(([name]) => name)
    made.plugins = [...(made.plugins ?? []), pluginOf(links, context, theirs, replaced)]
    return made
  }
}

/** The `turbopack` settings of a configuration whose own are `written`: an alias for every name, and the developer's own over them. */
function turbopackOf (links: Links, project: string, written: unknown, replaced: Replaced): Fields {
  const own = isFields(written) ? written : {}
  const from = (file: string): string => `./${relative(project, file).split(sep).join('/')}`
  const alias: Record<string, unknown> = {}
  for (const name of links.specifiers) {
    const page = links.pageFile(name)
    if (page === undefined) continue
    const server = links.serverFile(name)
    alias[name] = server === undefined ? { browser: from(page) } : { browser: from(page), default: from(server) }
  }
  for (const [name, standIn] of Object.entries(NEXT_STAND_INS)) if (alias[name] !== undefined) alias[standIn] = alias[name]
  Object.assign(alias, turbopackAliases(replaced, project))
  return { ...own, resolveAlias: { ...alias, ...(isFields(own['resolveAlias']) ? own['resolveAlias'] : {}) } }
}

/**
 * The `trailingSlash` of a configuration `written` that writes a static export and sets none: `true`, which exports a route as a folder with its
 * `index.html` (`about/index.html`), the file Orivon opens at `/about` and `/about/` and a static host at `/about/`. Next.js exports it as
 * `about.html` by default, which Orivon opens at `/about.html` alone, and a static host the same.
 */
function slashOf (written: NextSettings): { trailingSlash?: true } {
  return written['output'] === STATIC_EXPORT && written[TRAILING_SLASH] === undefined ? { [TRAILING_SLASH]: true } : {}
}

/** The `images` of a configuration `written` that writes a static export and chooses no way to serve an image: each file as it is. */
function imagesOf (written: NextSettings): { images?: Fields } {
  const own = written['images'] ?? {}
  if (written['output'] !== STATIC_EXPORT || !isFields(own) || IMAGE_CHOICES.some((key) => own[key] !== undefined)) return {}
  return { images: { ...own, unoptimized: true } }
}

/**
 * Writes the file the environment names, when it names one: that `withOrivon` ran, where the configuration it was handed
 * writes a static export, and that it sets `trailingSlash: false`, which `build` says it kept. The file is put in place whole,
 * since more than one of Next's processes reads the configuration.
 */
function say (written: NextSettings): void {
  const file = process.env[APPLIED_VARIABLE]
  if (file === undefined || file === '') return
  const told = { ...(typeof written['output'] === 'string' ? { output: written['output'] } : {}), ...(typeof written['distDir'] === 'string' ? { distDir: written['distDir'] } : {}), ...(written[TRAILING_SLASH] === false ? { [TRAILING_SLASH]: false } : {}) }
  const partial = `${file}.${String(process.pid)}.part`
  writeFileSync(partial, JSON.stringify(told))
  renameSync(partial, file)
}

/**
 * The Next.js configuration `config` with what sends a page's Node built-ins and `electron` to the shim: `export default
 * withOrivon(nextConfig)` in `next.config`. A configuration written as a function is answered with a function. Throws the
 * sentence that says so when the shim ships no compiled modules.
 */
export function withOrivon<Config extends object> (config: Config, options: WithOrivonOptions = {}): Config {
  const project = options.project ?? process.cwd()
  const links = linksOf(project, options.shim ?? shimRoot())
  const version = nextVersionOf(project)
  const over = (written: NextSettings, replaced: Replaced = NOTHING_REPLACED): NextSettings => {
    say(written)
    return { ...written, webpack: webpackOf(links, written.webpack, replaced), turbopack: turbopackOf(links, project, written.turbopack, replaced), ...fewerChunks(written, version), ...imagesOf(written), ...slashOf(written) }
  }
  const plugins = hasPlugins(project)
  if (!plugins && typeof config !== 'function') return over(config as NextSettings) as Config
  say({})
  const made = (...given: unknown[]): unknown => {
    const answer: unknown = typeof config === 'function' ? (config as (...given: unknown[]) => unknown)(...given) : config
    if (plugins) {
      // The first of Next's arguments names the phase: its development server, or a build.
      const mode = given[0] === 'phase-development-server' ? 'start' : 'build'
      return Promise.all([answer, replacedFor(project, mode).then((found) => refuseShimNames(found, (name) => links.pageFile(name) !== undefined && links.specifiers.includes(name)))]).then(([settled, replaced]) => over(settled as NextSettings, replaced))
    }
    return answer instanceof Promise ? answer.then((settled: NextSettings) => over(settled)) : over(answer as NextSettings)
  }
  return made as Config
}
