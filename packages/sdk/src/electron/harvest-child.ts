// The process an app's bundler config is run in (`harvest.ts` starts it, in the project's folder). A config is the app's code,
// so it runs here and never in the SDK's own process. This file loads each config it is asked for as its tool would (a function
// is called, a promise awaited), takes what the tool would replace in the main process and in the preload, as plain data, and
// sends it to its parent. It imports only Node's own modules, and what it sends holds no function and no object of the app.
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs'
import * as nodeModule from 'node:module'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { compileFunction } from 'node:vm'

export type Role = 'main' | 'preload'
export type Tool = 'webpack' | 'vite' | 'electron-vite' | 'forge'

export interface ChildJob {
  /** The project's folder, absolute. */
  root: string
  /** The source file of each part, absolute; a part the app has none of is absent. */
  sources: Partial<Record<Role, string>>
  /** Each config to read: `file` is absolute, and `roles` the parts it is known to build (none: the config's own entries tell). */
  configs: { file: string, tool: Tool, roles: Role[] }[]
}

/** One name a config replaces: by `code`, or not readable, for the reason `unread` gives. */
export interface RawDefine {
  key: string
  code?: string
  unread?: 'function' | 'made'
  /** Set for an object's own entry, whose members are listed beside it: said through them. */
  whole?: boolean
  /** The file of variables the value was read from. */
  envFile?: string
}

/** One name a config resolves elsewhere: to `to`, to nothing (`ignored`), or in a way that is no path. */
export interface RawAlias { name: string, to?: string, ignored?: boolean }

export interface RawPart { defines: RawDefine[], aliases: RawAlias[] }

export interface RawConfig {
  file: string
  /** Why the config could not be read. */
  error?: string
  parts: Partial<Record<Role, RawPart>>
  /** The windows Electron Forge's plugin names, each a name the main process reads its address by. */
  forge?: { tool: 'webpack' | 'vite', windows: { name: string, preload: boolean }[] }
}

export interface ChildAnswer { configs: RawConfig[] }

type Fields = Record<string, unknown>
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)
const isPlain = (value: unknown): value is Fields => isFields(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
const MODE = 'production'
/** What a tool calls a config that is a function with. */
const WEBPACK_ARGS: unknown[] = [{ production: true, WEBPACK_BUILD: true, WEBPACK_BUNDLE: true }, { mode: MODE, env: {} }]
const VITE_ARGS: unknown[] = [{ command: 'build', mode: MODE, isSsrBuild: false, isPreview: false }]
/** The endings a tool tries for an entry or an import written without one. */
const ENDINGS = ['', '.js', '.ts', '.mjs', '.cjs', '.jsx', '.tsx', '.mts', '.cts', '/index.js', '/index.ts']

function real (path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

/** A module written in TypeScript imports the file beside it without its ending; Node resolves it once the ending is tried. */
function resolveBareEndings (): void {
  const hooks = (nodeModule as unknown as { registerHooks?: (hooks: { resolve: (specifier: string, context: unknown, next: (specifier: string, context: unknown) => unknown) => unknown }) => void }).registerHooks
  hooks?.({
    resolve (specifier, context, next) {
      try {
        return next(specifier, context)
      } catch (error) {
        if (!/^\.{1,2}\//.test(specifier) || /\.[cm]?[jt]sx?$/.test(specifier)) throw error
        for (const ending of ['.ts', '.mts', '.cts', '.js', '/index.ts', '/index.js']) {
          try {
            return next(specifier + ending, context)
          } catch {
            // The next ending is tried; the first refusal is the one that is said.
          }
        }
        throw error
      }
    }
  })
}

/** The names of CommonJS a tool gives a config that is a module, and what each is there. */
const GIVEN: Readonly<Record<string, string>> = { __dirname: 'import.meta.dirname', __filename: 'import.meta.filename', require: "(await import('node:module')).createRequire(import.meta.url)" }

/** `text` with each of those names it reads and does not declare itself, on its first line so that every line keeps its number. */
function withGivenNames (text: string): string {
  const named = Object.entries(GIVEN).filter(([name]) => new RegExp(`(?<![\\w$.])${name}(?![\\w$])`).test(text) && !new RegExp(`\\b(?:const|let|var|import|function)\\b[^;='"]*(?<![\\w$.])${name}(?![\\w$])`).test(text))
  return named.length === 0 || text.startsWith('#!') ? text : `${named.map(([name, code]) => `const ${name} = ${code};`).join(' ')} ${text.replace(/^\uFEFF/, '')}`
}

/** Whether `text`, a file that `package.json` does not say is a module, is written as one: it compiles as no CommonJS module, for a word only a module has. */
function writtenAsModule (text: string, typed: boolean): boolean {
  try {
    const { stripTypeScriptTypes } = nodeModule as unknown as { stripTypeScriptTypes?: (code: string) => string }
    compileFunction(typed && stripTypeScriptTypes !== undefined ? stripTypeScriptTypes(text) : text, ['exports', 'require', 'module', '__filename', '__dirname'])
    return false
  } catch (error) {
    return /import statement|import\.meta|token 'export'|await is only valid/.test((error as Error).message)
  }
}

/**
 * Vite and electron-vite bundle a config before they run it, so one written as a module runs whatever `package.json` says of its type,
 * and may read `__dirname`. Node alone refuses both: each file of the project that is written as a module is given to it as one,
 * with those names.
 */
function giveModuleNames (root: string): void {
  const hooks = (nodeModule as unknown as { registerHooks?: (hooks: { load: (url: string, context: { format?: string | null }, next: (url: string, context: unknown) => unknown) => unknown }) => void }).registerHooks
  const own = `${pathToFileURL(root).href}/`
  hooks?.({
    load (url, context, next) {
      const ending = /\.([cm]?)([jt])s$/.exec(url)
      if (!url.startsWith(own) || url.includes('/node_modules/') || ending === null || ending[1] === 'c') return next(url, context)
      const typed = ending[2] === 't'
      const text = readFileSync(fileURLToPath(url), 'utf8')
      if (ending[1] !== 'm' && context.format?.startsWith('module') !== true && !writtenAsModule(text, typed)) return next(url, context)
      return { format: typed ? 'module-typescript' : 'module', source: withGivenNames(text), shortCircuit: true }
    }
  })
}

/** What the module at `file` exports as its config: the default export, through the wrapper a compiled module puts around it. */
async function load (file: string): Promise<unknown> {
  const loaded: unknown = await import(pathToFileURL(file).href)
  let value: unknown = isFields(loaded) && 'default' in loaded ? loaded['default'] : loaded
  if (isFields(value) && value['__esModule'] === true && 'default' in value) value = value['default']
  return value
}

/** What a package's `exports` or `main` names for an `import`, from the entry `.` on. */
export function entryOf (manifest: Fields): string | undefined {
  const exported = manifest['exports']
  let entry: unknown = (isFields(exported) ? exported['.'] ?? exported : exported) ?? manifest['main']
  while (isFields(entry)) entry = entry['import'] ?? entry['node'] ?? entry['default'] ?? entry['require']
  return typeof entry === 'string' ? entry : undefined
}

type LoadConfig = (env: unknown, file: string, root: string, logLevel: string, last?: unknown) => Promise<unknown>

/** The config loader of the Vite or electron-vite the config at `file` would import; `undefined` where the app has none installed. */
async function toolLoader (tool: 'vite' | 'electron-vite', file: string): Promise<LoadConfig | undefined> {
  let entry: string
  try {
    const manifest = nodeModule.findPackageJSON(tool, pathToFileURL(file))
    const main = manifest === undefined ? undefined : entryOf(JSON.parse(readFileSync(manifest, 'utf8')) as Fields)
    if (manifest === undefined || main === undefined) return undefined
    entry = join(manifest, '..', main)
  } catch {
    return undefined
  }
  const loaded = await import(pathToFileURL(entry).href) as Fields
  return typeof loaded['loadConfigFromFile'] === 'function' ? loaded['loadConfigFromFile'] as LoadConfig : undefined
}

/**
 * The config at `file` as its tool loads it. Vite and electron-vite bundle a config before they run it, and give it and
 * the project's files it imports the `__dirname`, `__filename` and `import.meta.url` of each file, in an ES module too:
 * their own loader, the app's, does that here. Without one, or where it cannot load or read the config (a Vite whose
 * native part is not installed), the file is imported as it is; where that fails too, the loader's own reason is said.
 */
async function loadAsTool (file: string, tool: Tool, root: string): Promise<unknown> {
  if (tool !== 'vite' && tool !== 'electron-vite') return load(file)
  try {
    const loader = await toolLoader(tool, file)
    if (loader === undefined) return await load(file)
    // electron-vite writes what it bundled beside the folder it is given, for the moment of importing it: in the SDK's own.
    const at = tool === 'electron-vite' ? join(root, '.orivon') : root
    mkdirSync(at, { recursive: true })
    const found = await loader(VITE_ARGS[0], file, at, 'silent', tool === 'electron-vite')
    return isFields(found) ? found['config'] : undefined
  } catch (error) {
    return await load(file).catch(() => { throw error })
  }
}

/** `value` as the tool would take it: a function called with `args`, a promise awaited. */
async function settled (value: unknown, args: readonly unknown[]): Promise<unknown> {
  return await (typeof value === 'function' ? (value as (...given: unknown[]) => unknown)(...args) : value)
}

/** The code a value written in a webpack definition stands for: text is code already, an object and a list are written out. */
function codeOf (value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (value === undefined || value === null || typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (typeof value === 'bigint') return `${String(value)}n`
  if (Array.isArray(value)) {
    const items = value.map(codeOf)
    return items.includes(undefined) ? undefined : `[${items.join(',')}]`
  }
  if (!isPlain(value)) return undefined
  const members = Object.entries(value).map(([name, member]) => [name, codeOf(member)] as const)
  return members.some(([, code]) => code === undefined) ? undefined : `{${members.map(([name, code]) => `${JSON.stringify(name)}:${code ?? ''}`).join(',')}}`
}

/** The names a webpack DefinePlugin replaces: each member of an object is a name of its own, and so is the object. */
function webpackDefines (definitions: unknown, prefix: string, out: RawDefine[]): void {
  if (!isFields(definitions)) return
  for (const [name, value] of Object.entries(definitions)) {
    const key = prefix === '' ? name : `${prefix}.${name}`
    if (typeof value === 'function') {
      out.push({ key, unread: 'function' })
    } else if (isPlain(value)) {
      webpackDefines(value, key, out)
      const code = codeOf(value)
      if (code !== undefined) out.push({ key, code, whole: true })
    } else {
      const code = codeOf(value)
      out.push(code === undefined ? { key, unread: 'made' } : { key, code })
    }
  }
}

function webpackAliases (alias: unknown, out: RawAlias[]): void {
  const rows: [unknown, unknown][] = Array.isArray(alias)
    ? alias.filter(isFields).map((row) => [row['onlyModule'] === true ? `${String(row['name'])}$` : row['name'], row['alias']])
    : isFields(alias) ? Object.entries(alias) : []
  for (const [name, target] of rows) {
    if (typeof name !== 'string') continue
    const to: unknown = Array.isArray(target) ? target.find((one) => typeof one === 'string') : target
    out.push(typeof to === 'string' ? { name, to } : to === false ? { name, ignored: true } : { name })
  }
}

function webpackPart (config: Fields): RawPart {
  const part: RawPart = { defines: [], aliases: [] }
  for (const plugin of Array.isArray(config['plugins']) ? config['plugins'] : []) {
    if (!isFields(plugin)) continue
    const kind = (plugin.constructor as { name?: string } | undefined)?.name
    if (kind === 'DefinePlugin') webpackDefines(plugin['definitions'], '', part.defines)
    if (kind === 'EnvironmentPlugin') {
      const defaults = isFields(plugin['defaultValues']) ? plugin['defaultValues'] : {}
      for (const key of Array.isArray(plugin['keys']) ? plugin['keys'] : []) {
        if (typeof key !== 'string') continue
        const value = process.env[key] ?? defaults[key]
        part.defines.push({ key: `process.env.${key}`, code: value === undefined ? 'undefined' : JSON.stringify(value) })
      }
    }
  }
  if (isFields(config['resolve'])) webpackAliases(config['resolve']['alias'], part.aliases)
  return part
}

/** The files an entry of a config names: a path, a list of them, or an object of either or of `{ import }`. */
function entryPaths (value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(entryPaths)
  if (!isFields(value)) return []
  return 'import' in value && Object.keys(value).every((key) => ['import', 'filename', 'dependOn', 'runtime', 'library', 'layer'].includes(key)) ? entryPaths(value['import']) : Object.values(value).flatMap(entryPaths)
}

/** Whether `written`, read from the folder `base`, is the file `wanted`. */
function names (written: string, base: string, wanted: string | undefined): boolean {
  if (wanted === undefined) return false
  const path = isAbsolute(written) ? written : resolve(base, written)
  return ENDINGS.some((ending) => existsSync(path + ending) && real(path + ending) === wanted)
}

/** The parts the webpack configs at `file` build: for each role, the config whose entry is the part's source, else the only one, else the one made for that process. */
async function readWebpack (value: unknown, job: ChildJob, roles: readonly Role[], args: readonly unknown[] = WEBPACK_ARGS): Promise<Partial<Record<Role, RawPart>>> {
  const given = await settled(value, args)
  const configs = (await Promise.all((Array.isArray(given) ? given : [given]).map((one) => settled(one, args)))).filter(isFields)
  const parts: Partial<Record<Role, RawPart>> = {}
  for (const role of ['main', 'preload'] as const) {
    const context = (config: Fields): string => (typeof config['context'] === 'string' ? config['context'] : job.root)
    const byEntry = configs.find((config) => entryPaths(config['entry']).some((path) => names(path, context(config), job.sources[role])))
    const known = roles.includes(role) ? (configs.length === 1 ? configs[0] : configs.find((config) => config['target'] === `electron-${role}`)) : undefined
    const config = byEntry ?? known
    if (config !== undefined) parts[role] = webpackPart(config)
  }
  return parts
}

/** The variables of the files `names` in `dir`, later files first in line: `NAME=value`, a value in quotes read without them. */
function envFiles (dir: string, files: readonly string[]): Map<string, { value: string, file: string }> {
  const found = new Map<string, { value: string, file: string }>()
  for (const file of files) {
    let text: string
    try {
      text = readFileSync(join(dir, file), 'utf8')
    } catch {
      continue
    }
    for (const line of text.split(/\r?\n/)) {
      const match = /^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*?)\s*$/.exec(line)
      if (match === null || line.trimStart().startsWith('#')) continue
      const raw = match[2] ?? ''
      const quoted = /^(['"`])([\s\S]*)\1$/.exec(raw)
      const value = quoted === null ? raw.replace(/\s+#.*$/, '') : quoted[1] === '"' ? (quoted[2] ?? '').replaceAll('\\n', '\n') : quoted[2] ?? ''
      found.set(match[1] as string, { value, file })
    }
  }
  return found
}

/** What Vite replaces for a config: its `define`, the aliases of `resolve.alias`, and `import.meta.env` with the variables whose names start as `prefixes` say. */
function vitePart (config: Fields, root: string, prefixes: readonly string[], ssr: boolean): RawPart {
  const part: RawPart = { defines: [], aliases: [] }
  if (isFields(config['define'])) {
    for (const [key, value] of Object.entries(config['define'])) {
      const code = typeof value === 'string' ? value : typeof value === 'function' ? undefined : JSON.stringify(value) as string | undefined
      part.defines.push(code === undefined ? { key, unread: typeof value === 'function' ? 'function' : 'made' } : { key, code })
    }
  }
  const alias: unknown = isFields(config['resolve']) ? config['resolve']['alias'] : undefined
  const rows: [unknown, unknown][] = Array.isArray(alias) ? alias.filter(isFields).map((row) => [row['find'], row['replacement']]) : isFields(alias) ? Object.entries(alias) : []
  for (const [find, to] of rows) part.aliases.push(typeof find === 'string' && typeof to === 'string' ? { name: find, to } : { name: String(find) })

  const mode = typeof config['mode'] === 'string' ? config['mode'] : MODE
  const viteRoot = resolve(root, typeof config['root'] === 'string' ? config['root'] : '.')
  const written = config['envPrefix']
  const starts = typeof written === 'string' ? [written] : Array.isArray(written) ? written.filter((one): one is string => typeof one === 'string') : prefixes
  const env = new Map<string, { code: string, file?: string }>()
  if (config['envDir'] !== false) {
    const dir = resolve(viteRoot, typeof config['envDir'] === 'string' ? config['envDir'] : '.')
    for (const [name, { value, file }] of envFiles(dir, ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`])) {
      if (starts.some((start) => start !== '' && name.startsWith(start))) env.set(name, { code: JSON.stringify(value), file })
    }
  }
  for (const [name, value] of Object.entries(process.env)) if (value !== undefined && starts.some((start) => start !== '' && name.startsWith(start))) env.set(name, { code: JSON.stringify(value) })
  const own = { BASE_URL: typeof config['base'] === 'string' ? config['base'] : '/', DEV: false, MODE: mode, PROD: true, SSR: ssr }
  for (const [name, value] of Object.entries(own)) env.set(name, { code: JSON.stringify(value) })
  for (const name of [...env.keys()].sort()) {
    const one = env.get(name) as { code: string, file?: string }
    part.defines.push({ key: `import.meta.env.${name}`, code: one.code, ...(one.file === undefined ? {} : { envFile: one.file }) })
  }
  return part
}

/** The files a Vite config builds: the entry of a library, the inputs of the bundle, the file of a build for Node. */
function viteEntries (config: Fields): string[] {
  const build = isFields(config['build']) ? config['build'] : {}
  const lib = isFields(build['lib']) ? build['lib']['entry'] : undefined
  const input = isFields(build['rollupOptions']) ? build['rollupOptions']['input'] : undefined
  return [...entryPaths(lib), ...entryPaths(input), ...entryPaths(typeof build['ssr'] === 'string' ? build['ssr'] : undefined)]
}

/** The parts a Vite config builds, told by its entries; `roles` names a part it is known to build whatever they say. */
async function readVite (value: unknown, job: ChildJob, roles: readonly Role[]): Promise<Partial<Record<Role, RawPart>>> {
  const config = await settled(value, VITE_ARGS)
  if (!isFields(config)) return {}
  const viteRoot = resolve(job.root, typeof config['root'] === 'string' ? config['root'] : '.')
  const parts: Partial<Record<Role, RawPart>> = {}
  for (const role of ['main', 'preload'] as const) {
    if (roles.includes(role) || viteEntries(config).some((path) => names(path, viteRoot, job.sources[role]))) parts[role] = vitePart(config, job.root, ['VITE_'], false)
  }
  return parts
}

/** electron-vite's config: a section for each process, each a Vite config with variables of its own beside Vite's. */
async function readElectronVite (value: unknown, job: ChildJob): Promise<Partial<Record<Role, RawPart>>> {
  const sections = await settled(value, VITE_ARGS)
  if (!isFields(sections)) return {}
  const parts: Partial<Record<Role, RawPart>> = {}
  for (const role of ['main', 'preload'] as const) {
    const section = await settled(sections[role], VITE_ARGS)
    if (job.sources[role] !== undefined && isFields(section)) parts[role] = vitePart(section, job.root, [`${role.toUpperCase()}_VITE_`, 'VITE_'], true)
  }
  return parts
}

/** A config Electron Forge's plugin is given: an object, or the path of the file that exports one. */
const forgeConfig = async (value: unknown, root: string): Promise<unknown> => (typeof value === 'string' ? load(resolve(root, value)) : value)

/** Electron Forge's config: the config its webpack or Vite plugin builds each part with, and the windows the plugin names. */
async function readForge (value: unknown, job: ChildJob): Promise<Pick<RawConfig, 'parts' | 'forge'>> {
  const config = await settled(value, [])
  const plugins = isFields(config) && Array.isArray(config['plugins']) ? config['plugins'].filter(isFields) : []
  const named = (short: string): Fields | undefined => {
    const plugin = plugins.find((one) => one['name'] === short || one['name'] === `@electron-forge/plugin-${short}`)
    return plugin !== undefined && isFields(plugin['config']) ? plugin['config'] : undefined
  }
  const parts: Partial<Record<Role, RawPart>> = {}
  const webpack = named('webpack')
  if (webpack !== undefined) {
    const renderer = isFields(webpack['renderer']) ? webpack['renderer'] : {}
    const points = (Array.isArray(renderer['entryPoints']) ? renderer['entryPoints'] : []).filter(isFields)
    const main = (await readWebpack(await forgeConfig(webpack['mainConfig'], job.root), job, ['main'])).main
    if (main !== undefined) parts.main = main
    const point = points.find((one) => isFields(one['preload']) && typeof one['preload']['js'] === 'string' && names(one['preload']['js'], job.root, job.sources.preload))
    const built = point !== undefined && isFields(point['preload']) ? point['preload']['config'] ?? renderer['config'] : undefined
    const preload = built === undefined ? undefined : (await readWebpack(await forgeConfig(built, job.root), job, ['preload'])).preload
    if (preload !== undefined) parts.preload = preload
    return { parts, forge: { tool: 'webpack', windows: points.flatMap((one) => (typeof one['name'] === 'string' ? [{ name: one['name'], preload: isFields(one['preload']) }] : [])) } }
  }
  const vite = named('vite')
  if (vite === undefined) return { parts }
  for (const build of (Array.isArray(vite['build']) ? vite['build'] : []).filter(isFields)) {
    const role = (['main', 'preload'] as const).find((one) => typeof build['entry'] === 'string' && names(build['entry'], job.root, job.sources[one]))
    if (role === undefined) continue
    const read = build['config'] === undefined ? {} : await settled(await forgeConfig(build['config'], job.root), VITE_ARGS)
    parts[role] = vitePart(isFields(read) ? read : {}, job.root, ['VITE_'], false)
  }
  const windows = (Array.isArray(vite['renderer']) ? vite['renderer'] : []).filter(isFields).flatMap((one) => (typeof one['name'] === 'string' ? [{ name: one['name'], preload: false }] : []))
  return { parts, forge: { tool: 'vite', windows } }
}

async function read (job: ChildJob): Promise<ChildAnswer> {
  const configs: RawConfig[] = []
  for (const { file, tool, roles } of job.configs) {
    try {
      const value = await loadAsTool(file, tool, job.root)
      if (tool === 'forge') configs.push({ file, ...await readForge(value, job) })
      else configs.push({ file, parts: tool === 'webpack' ? await readWebpack(value, job, roles) : tool === 'vite' ? await readVite(value, job, roles) : await readElectronVite(value, job) })
    } catch (error) {
      configs.push({ file, error: error instanceof Error ? error.message.split('\n')[0] ?? '' : String(error), parts: {} })
    }
  }
  return { configs }
}

// Only as the file a process was started with: the SDK's own process reads the types above and runs nothing of this.
if (typeof process.send === 'function' && process.argv[1] !== undefined && process.argv[2] !== undefined && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  resolveBareEndings()
  const send = process.send.bind(process)
  const job = JSON.parse(process.argv[2]) as ChildJob
  // Node names a module by its real path.
  giveModuleNames(real(job.root))
  void read(job).then((answer) => { send(answer, () => { process.exit(0) }) })
}
