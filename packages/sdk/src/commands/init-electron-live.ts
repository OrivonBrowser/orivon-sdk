// The dev server of an Electron app's page, where no script of package.json serves that page alone: a command, and a script of
// its own where the command needs one, made from the bundler config that writes the page. Nothing is answered where the server
// could start Electron or serve the page somewhere else than at its path in the page folder.
import { readFileSync } from 'node:fs'
import { isBuiltin } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import ts from 'typescript'
import { isFields } from '../findings.ts'
import type { Fields } from '../findings.ts'
import { USUAL_CONFIG, isFile } from './init-electron-configs.ts'
import type { Config, Tool } from './init-electron-configs.ts'
import { APART, appFiles, textOf } from './init-electron-files.ts'

export interface LiveStart {
  /** What `electron.start` is. */
  command: string
  /** Where it serves, for the row init prints. */
  address: string
  /** Whether init made the command, and package.json has no script for it. */
  made?: boolean
  /** The script the command runs, from the project's folder, which init writes beside orivon.json. */
  script?: { path: string, text: string }
}

const SCRIPT = 'orivon.start.mjs'
const PORTS: Readonly<Partial<Record<Tool, number>>> = { vite: 5173, bundle: 5173, webpack: 8080 }
const EXTENSIONS = ['', '.ts', '.mts', '.cts', '.js', '.mjs', '.cjs', '.tsx', '.json', '/index.ts', '/index.js']
/** What a config imports to run a program, or Electron itself. */
const RUNS_PROGRAMS = new Set(['child_process', 'node:child_process', 'electron', 'execa', 'cross-spawn'])
/** The values of `base` and `publicPath` under which a page is served at its path in the page folder. */
const AT_ROOT = new Set(['', '/', './', 'auto'])

/** The config's own text and that of each file it imports by a relative path, with every specifier they import; undefined when one cannot be read. */
function read (root: string, file: string): { text: string, imports: string[] } | undefined {
  const seen = new Set<string>()
  const queue = [resolve(root, file)]
  const imports: string[] = []
  let text = ''
  for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
    if (seen.has(at)) continue
    seen.add(at)
    let own: string
    try {
      own = readFileSync(at, 'utf8')
    } catch {
      return undefined
    }
    if (at.endsWith('.json')) continue
    text += `${own}\n`
    for (const { fileName } of ts.preProcessFile(own, true, true).importedFiles) {
      imports.push(fileName)
      if (!fileName.startsWith('.')) continue
      const path = resolve(dirname(at), fileName)
      // TypeScript names a source file by the `.js` it becomes.
      const found = [...EXTENSIONS.map((extension) => path + extension), path.replace(/\.([cm]?)js$/, '.$1ts')].find(isFile)
      if (found === undefined) return undefined
      queue.push(found)
    }
  }
  return { text, imports }
}

/** The values the text writes for the key `key` as strings. */
const written = (text: string, key: 'base' | 'publicPath'): string[] =>
  [...text.matchAll(new RegExp(`\\b${key}\\s*:\\s*(['"\`])(.*?)\\1`, 'g'))].map((found) => found[2] as string)

/** Whether the text moves the pages away from the server's root. */
const moved = (text: string, key: 'base' | 'publicPath'): boolean => written(text, key).some((value) => !AT_ROOT.has(value))

/** `path` as one word of a command, on a POSIX shell and on cmd; undefined when no quoting does for both. */
function word (path: string): string | undefined {
  if (/^[\w./@+-]+$/.test(path)) return path
  return /["$`\\%!\n]/.test(path) ? undefined : `"${path}"`
}

type Script = NonNullable<LiveStart['script']>

const script = (from: string, lines: readonly string[]): Script => ({
  path: SCRIPT,
  text: [
    "// Serves the app's page alone for `orivon-sdk start`, without starting Electron.",
    `// It reads ${from.replace(/[\r\n]/g, ' ')}. You may edit it.`,
    ...lines,
    'await server.listen()',
    'server.printUrls()',
    ''
  ].join('\n')
})

/** A script that runs Vite's server on the config `file` without the plugins that start Electron; the renderer's stays, as it makes the page's imports of `electron`. */
const withoutElectron = (file: string): Script => script(`${file}, leaving out vite-plugin-electron`, [
  "import { createServer, loadConfigFromFile } from 'vite'",
  '',
  `const loaded = await loadConfigFromFile({ command: 'serve', mode: 'development' }, ${JSON.stringify(file)})`,
  'const config = loaded?.config ?? {}',
  'const flat = async (value) => {',
  '  const one = await value',
  '  return Array.isArray(one) ? (await Promise.all(one.map(flat))).flat() : one ? [one] : []',
  '}',
  "const startsElectron = (name = '') => name === 'vite-plugin-electron' || name.startsWith('vite-plugin-electron:') || name.startsWith('vite-plugin-electron-multi-env')",
  'const plugins = (await flat(config.plugins)).filter((plugin) => !startsElectron(plugin.name))',
  'const server = await createServer({ ...config, configFile: false, plugins, server: { ...config.server, open: false } })'
])

/** A script that runs Vite's server on the renderer config electron-vite makes of `file`, or of the usual one. */
const rendererOf = (file: string, named: boolean): Script => script(`the renderer of ${file}`, [
  "import { resolveConfig } from 'electron-vite'",
  "import { createServer } from 'vite'",
  '',
  "process.env.NODE_ENV_ELECTRON_VITE = 'development'",
  `const { config } = await resolveConfig(${named ? `{ configFile: ${JSON.stringify(file)} }` : '{}'}, 'serve', 'development')`,
  `if (!config?.renderer) throw new Error(${JSON.stringify(`${file} has no renderer`)})`,
  'const server = await createServer({ ...config.renderer, server: { ...config.renderer.server, open: false } })'
])

/** Whether a source of the page, one that lies beside neither main nor the preload, imports `electron` or a module of Node. */
function pageAsksNode (root: string, config: Config): boolean {
  const beside = config.entries.map((entry) => dirname(entry.source)).filter((folder) => folder !== '.')
  const own = (file: string): boolean => config.entries.some((entry) => entry.source === file) || beside.some((folder) => file.startsWith(`${folder}/`))
  return appFiles(root).some((file) => /^(?!.*\.(?:config|d)\.).*\.(?:[cm]?[jt]sx?|vue|svelte)$/.test(file) && file.includes('/') && !APART.test(file) && !own(file) &&
    [...(textOf(join(root, file)) ?? '').matchAll(/(?:from|import|require\()\s*['"]([^'"./][^'"]*)['"]/g)].some((found) => found[1] === 'electron' || isBuiltin(found[1] ?? '')))
}

/** The command, and its script, that serve what `config` writes. */
function served (root: string, deps: Fields, config: Config): Pick<LiveStart, 'command' | 'script'> | undefined {
  const has = (name: string): boolean => Object.hasOwn(deps, name)
  const run = { command: `node ${SCRIPT}` }
  if (config.tool === 'bundle') {
    // Before 2, electron-vite's exports are not the ones the script uses.
    if (!has('electron-vite') || !has('vite') || /^\D*[01]\./.test(String(deps['electron-vite']))) return undefined
    return { ...run, script: rendererOf(config.file, !/^electron\.vite\.config\.[cm]?[jt]s$/.test(config.file)) }
  }
  if (config.tool === 'vite') {
    const source = has('vite') ? read(root, config.file) : undefined
    if (source === undefined || moved(source.text, 'base')) return undefined
    if (config.startsApp !== true) {
      if (USUAL_CONFIG.vite.test(config.file)) return { command: 'vite' }
      const [file, folder] = [word(config.file), config.runsIn === undefined ? '' : word(config.runsIn)]
      return file === undefined || folder === undefined ? undefined : { command: `vite ${folder === '' ? '' : `${folder} `}--config ${file}` }
    }
    if (config.runsIn !== undefined) return undefined
    // The script takes out one plugin: what starts Electron has to be that one.
    const byPlugin = source.imports.some((name) => /^vite-plugin-electron(?:\/(?:simple|multi-env))?$/.test(name))
    const otherwise = source.imports.some((name) => RUNS_PROGRAMS.has(name) || name.startsWith('vite-electron-plugin')) ||
      /import\s+(?:[\w$]+\s*,\s*)?\{[^}]*\bstartup\b[^}]*\}\s*from\s*['"]vite-plugin-electron/.test(source.text)
    // The plugin for the page gives its modules `require`, which `start` looks for in the scripts the page names alone.
    const inPage = /vite-plugin-electron-renderer|\brenderer\s*:/.test(source.text) && pageAsksNode(root, config)
    return byPlugin && !otherwise && !inPage ? { ...run, script: withoutElectron(config.file) } : undefined
  }
  if (config.tool !== 'webpack' || config.startsApp === true || !has('webpack-cli') || !has('webpack-dev-server')) return undefined
  const source = read(root, config.file)
  const file = word(config.file)
  if (source === undefined || file === undefined || source.imports.some((name) => RUNS_PROGRAMS.has(name)) || moved(source.text, 'publicPath')) return undefined
  // webpack's dev server answers no page under the public path './', which a packaged app's page needs.
  const relative = written(source.text, 'publicPath').includes('./') ? ' --output-public-path auto' : ''
  return { command: `webpack serve --config ${file}${relative}` }
}

/** What serves the page the configs `producers` write, or undefined where that cannot be told for certain. */
export function liveStart (root: string, pkg: Fields, producers: readonly Config[]): LiveStart | undefined {
  const deps = Object.assign({}, ...['dependencies', 'devDependencies'].map((key) => (isFields(pkg[key]) ? pkg[key] : {}))) as Fields
  // A config that describes a dev server is the one written for serving.
  const described = (config: Config): number => (config.tool === 'webpack' && config.server !== undefined ? 0 : 1)
  for (const config of [...producers].sort((a, b) => described(a) - described(b))) {
    const found = served(root, deps, config)
    if (found === undefined) continue
    const host = config.server?.host ?? 'localhost'
    const shown = host === '::' || host === '0.0.0.0' ? 'localhost' : host.includes(':') ? `[${host}]` : host
    return { ...found, address: `http://${shown}:${String(config.server?.port ?? PORTS[config.tool])}` }
  }
  return undefined
}
