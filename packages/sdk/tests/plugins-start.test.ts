// `start` with plugins whose answer changes while it runs: orivon.json edited, a plugin added or left out, a slow build, a
// plugin that fails; and what the pages of a site hold where a replaced import is reached through the site's own module.
import { existsSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { viteAdapter } from '../src/adapters/vite.ts'
import { detect } from '../src/detect/index.ts'
import { run as dev } from '../src/commands/dev.ts'
import { loadPlugins } from '../src/plugins/find.ts'
import { livePlugins } from '../src/plugins/live.ts'
import { shimRoot } from '../src/shim-location.ts'
import * as words from '../src/words.ts'
import { folderOf, projectOf } from './adapter-support.ts'
import { run } from './bundle-support.ts'
import { ENV } from './build-support.ts'
import { bootOf, startDevToy } from './electron-dev-support.ts'
import { ask } from './dev-proxy-support.ts'
import { contextOf } from './own-bundler-support.ts'
import { installPlugin, packageWith, setupCode } from './plugins-support.ts'

vi.setConfig({ testTimeout: 120_000 })

const PAGE = '<!doctype html><title>x</title><script type="module" src="./app.js"></script>\n'
const APP = "import w from 'words'\nimport v from 'scratchy'\nconsole.log(w, v)\n// note AAA\n"
const WORDS = { 'node_modules/words/package.json': '{"name":"words","version":"1.0.0"}', 'node_modules/words/index.js': 'module.exports = "REAL-WORDS"\n' }

/** A plugin whose build, slowly, writes a module into its scratch from the note of app.js, and which fails on a `note FAIL`. */
const PLUGIN = `
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
export default { api: 1, setup (app) {
  const scratch = join(app.scratch, 'm.js')
  const text = () => readFileSync(join(app.dir, 'app.js'), 'utf8')
  if (text().includes('note FAIL')) throw new Error('told to fail')
  const word = app.options.word ?? 'ONE'
  return {
    imports: { scratchy: scratch, words: fileURLToPath(new URL(word === 'ONE' ? './one.js' : './two.js', import.meta.url)) },
    manifest: { capabilities: { net: { concurrentSockets: word === 'ONE' ? 11 : 22 } } },
    async build () {
      await new Promise((done) => setTimeout(done, 400))
      const note = /note (\\w+)/.exec(text())[1]
      writeFileSync(scratch, 'export default "SCRATCH-' + note + '-' + word + '"')
      return { files: { 'w.txt': Buffer.from(word + note) } }
    }
  }
} }
`

function installNoting (dir: string): void {
  installPlugin(dir, 'p', PLUGIN)
  writeFileSync(join(dir, 'node_modules/p/one.js'), 'export default "MODULE-ONE"\n')
  writeFileSync(join(dir, 'node_modules/p/two.js'), 'export default "MODULE-TWO"\n')
}

/** `start` in the folder `dir`, with what it printed and a way to read what the page holds. */
async function started (dir: string) {
  const controller = new AbortController()
  const lines: string[] = []
  let listening: (at: { port: number }) => void = () => undefined
  const at = new Promise<{ port: number }>((done) => { listening = done })
  const ran = dev({ values: {}, switches: new Set(), positional: [] }, { cwd: dir, env: ENV, out: (line) => { lines.push(line) }, err: (line) => { lines.push(line) } }, { port: 0, signal: controller.signal, listening })
  const { port } = await Promise.race([at, ran.then(() => { throw new Error(lines.join('\n')) })])
  const get = async (path: string): Promise<string> => (await ask(port, path, { headers: { accept: '*/*' } })).text()
  /** What the scripts of the page hold of the modules the tests name. */
  const held = async (): Promise<string[]> => {
    const html = (await ask(port, '/', { headers: { accept: 'text/html', 'sec-fetch-dest': 'document' } })).text()
    const scripts = await Promise.all([...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((found) => get(new URL(found[1] as string, 'http://x/').pathname)))
    return [...new Set(scripts.join('\n').match(/MODULE-\w+|REAL-\w+|SCRATCH-[\w-]+/g))].sort()
  }
  const sockets = async (): Promise<unknown> => (JSON.parse(await get('/.well-known/orivon.json')) as { capabilities?: { net?: { concurrentSockets?: number } } }).capabilities?.net?.concurrentSockets
  return { lines, held, get, sockets, async stop () { controller.abort(); await ran } }
}

const until = (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 30_000, interval: 100 })
const conf = (plugins: object): string => JSON.stringify({ framework: 'html', plugins })

describe('start of a plain site whose plugins change', () => {
  it('serves the build of the latest edit, the options as they are written, and no module of a plugin left out', async () => {
    const dir = folderOf({ 'orivon.json': conf({}), 'package.json': packageWith({ dependencies: ['p', 'words'] }), 'index.html': PAGE, 'app.js': APP, ...WORDS })
    installNoting(dir)
    const s = await started(dir)
    try {
      expect(await s.held()).toEqual(['MODULE-ONE', 'SCRATCH-AAA-ONE'])
      writeFileSync(join(dir, 'app.js'), APP.replace('AAA', 'BBB'))
      await until(async () => { expect(await s.held()).toEqual(['MODULE-ONE', 'SCRATCH-BBB-ONE']) })
      writeFileSync(join(dir, 'orivon.json'), conf({ p: { word: 'TWO' } }))
      await until(async () => { expect(await s.held()).toEqual(['MODULE-TWO', 'SCRATCH-BBB-TWO']) })
      expect(await s.sockets()).toBe(22)

      // A plugin that fails leaves the page and its manifest, and says so.
      writeFileSync(join(dir, 'app.js'), APP.replace('AAA', 'FAIL'))
      await until(async () => { expect(s.lines).toContain(words.PLUGINS_KEPT) })
      expect(await s.held()).toEqual(['MODULE-TWO', 'SCRATCH-BBB-TWO'])
      expect(await s.sockets()).toBe(22)
      expect(await s.get('/orivon-plugins/p/w.txt')).toBe('TWOBBB')

      writeFileSync(join(dir, 'app.js'), "import w from 'words'\nconsole.log(w)\n// note CCC\n")
      writeFileSync(join(dir, 'orivon.json'), conf({ p: false }))
      await until(async () => { expect(await s.held()).toEqual([]) })
      // The manifest follows the page: it is composed once the source was read again.
      await until(async () => { expect(await s.sockets()).toBeUndefined() })
    } finally {
      await s.stop()
    }
  })

  it('takes a plugin added while it runs', async () => {
    const dir = folderOf({ 'orivon.json': conf({}), 'package.json': packageWith({ dependencies: ['words'] }), 'index.html': PAGE, 'app.js': "import { readFileSync } from 'node:fs'\nimport w from 'words'\nconsole.log(w, readFileSync)\n", ...WORDS })
    const s = await started(dir)
    try {
      expect(await s.held()).toEqual(['REAL-WORDS'])
      installPlugin(dir, 'q', setupCode(`return { imports: { words: ${JSON.stringify(join(dir, 'one.mjs'))} } }`))
      writeFileSync(join(dir, 'one.mjs'), 'export default "MODULE-ONE"\n')
      writeFileSync(join(dir, 'package.json'), packageWith({ dependencies: ['words', 'q'] }))
      await until(async () => { expect(await s.held()).toEqual(['MODULE-ONE']) })
    } finally {
      await s.stop()
    }
  })
})

describe('start of an Electron app with a dev server of its own', () => {
  const app = (plugin: string) => startDevToy({ 'package.json': packageWith({ dependencies: ['p'] }), 'data.json': '"D1"' }, (dir) => {
    installPlugin(dir, 'p', setupCode(plugin))
  })

  it('makes the app again when a file only the plugin\'s build read is edited, and when its options are', async () => {
    const { run: s, dir, port } = await app(`
      return { build: async () => {
        const { readFileSync } = await import('node:fs')
        const data = JSON.parse(readFileSync(app.dir + '/data.json', 'utf8'))
        return { files: { 'w.txt': Buffer.from(data + (app.options.word ?? 'ONE')) } }
      } }`)
    try {
      const page = async (): Promise<string> => (await ask(port, '/', { headers: { accept: 'text/html', 'sec-fetch-dest': 'document' } })).text()
      // A page is what names the files held for it.
      const file = async (): Promise<string> => {
        await page()
        return (await ask(port, '/orivon-plugins/p/w.txt', { headers: { accept: '*/*' } })).text()
      }
      expect(await file()).toBe('D1ONE')
      writeFileSync(join(dir, 'data.json'), '"D2"')
      await until(async () => { expect(await file()).toBe('D2ONE') })
      const toy = JSON.parse(readFileSync(join(dir, 'orivon.json'), 'utf8')) as object
      writeFileSync(join(dir, 'orivon.json'), JSON.stringify({ ...toy, plugins: { p: { word: 'TWO' } } }))
      await until(async () => { expect(await file()).toBe('D2TWO') })
      expect(bootOf(await page())).not.toBe('none')
    } finally {
      s.stop()
      await s.done
    }
  })
})

describe('a replaced import reached through the site\'s own module', () => {
  it('is bundled as one the page\'s script names itself', async () => {
    const dir = folderOf({ 'orivon.json': '{ "framework": "html" }', 'package.json': packageWith({ dependencies: ['p', 'words'] }), 'index.html': PAGE, 'app.js': "import w from './own.js'\nconsole.log(w)\n", 'own.js': "import w from 'words'\nexport default w\n", ...WORDS })
    installPlugin(dir, 'p', setupCode(`return { imports: { words: ${JSON.stringify(join(dir, 'one.mjs'))} } }`))
    writeFileSync(join(dir, 'one.mjs'), 'export default "MODULE-ONE"\n')
    const ran = await run(dir, ENV, 'build')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    const page = readFileSync(join(dir, 'dist/index.html'), 'utf8')
    const script = /src="\.\/([^"]+)"/.exec(page)?.[1] ?? ''
    expect(readFileSync(join(dir, 'dist', script), 'utf8')).toContain('MODULE-ONE')
  })
})

describe('a CommonJS module a replacement meets, under Vite\'s start', () => {
  const VITE = fileURLToPath(new URL('../../../node_modules/vite', import.meta.url))

  it('has the exports the page imports: a replacing module and a wrapped package', async () => {
    const project = projectOf({
      'orivon.json': '{}',
      'package.json': JSON.stringify({ name: 'app', version: '1.0.0', type: 'module', dependencies: { p: '*', words: '*', cjs: '*' }, devDependencies: { vite: '*' } }),
      'index.html': '<script type="module" src="/app.js"></script>\n',
      'app.js': "import b from 'cjs'\nimport c from 'words'\nconsole.log(b, c)\n",
      'node_modules/words/package.json': '{"name":"words","version":"1.0.0"}',
      'node_modules/words/index.js': 'exports.named = require("./more.js")\nexports.said = "REAL-WORDS"\n',
      'node_modules/words/more.js': 'module.exports = "MORE"\n'
    })
    const { dir } = project
    installPlugin(dir, 'p', setupCode(`return { imports: { cjs: ${JSON.stringify(join(dir, 'node_modules/p/two.cjs'))}, words: ${JSON.stringify(join(dir, 'node_modules/p/wrap.js'))} } }`))
    writeFileSync(join(dir, 'node_modules/p/two.cjs'), 'module.exports = "MODULE-TWO"\n')
    writeFileSync(join(dir, 'node_modules/p/wrap.js'), "import real, { said } from 'words'\nexport default 'WRAPPED-' + real.said + said\n")
    symlinkSync(VITE, join(dir, 'node_modules/vite'))
    const running = await viteAdapter.start({ ...contextOf(project, 'start'), shim: shimRoot() })
    try {
      const seen = new Map<string, string>()
      const walk = async (url: string): Promise<void> => {
        if (seen.has(url) || url.includes('/@vite/')) return
        const text = await (await fetch(`${running.upstream}${url}`, { headers: { 'sec-fetch-dest': 'script' } })).text()
        seen.set(url, text)
        for (const found of text.matchAll(/(?:from\s*|import\s*)"(\/[^"]+)"/g)) await walk(found[1] as string)
      }
      await walk('/app.js')
      const served = (name: string): string => [...seen].find(([url]) => url.includes(name))?.[1] ?? `no ${name} in ${[...seen.keys()].join(' ')}`
      for (const name of ['two.cjs', 'words/index.js', 'words/more.js']) expect(served(name)).toContain('export default')
      expect(served('words/index.js')).toContain('as said')
    } finally {
      await running.close()
    }
  })
})

describe('detection where the page\'s bundler does not replace an import', () => {
  const GREETER = { 'node_modules/greeter/package.json': '{"name":"greeter","version":"1.0.0"}', 'node_modules/greeter/index.js': "const net = require('net')\nnet.connect(80, 'example.com')\nmodule.exports = 1\n" }
  const project = (config: Record<string, string> = {}) => {
    const made = projectOf({ 'orivon.json': '{ "build": { "command": "node b.mjs", "output": "built" } }\n', 'index.html': '<script type="module" src="./main.js"></script>\n', 'main.js': "import g from 'greeter'\n", 'package.json': packageWith({ dependencies: ['p', 'greeter'] }), ...GREETER, ...config })
    installPlugin(made.dir, 'p', setupCode(`return { imports: { greeter: ${JSON.stringify(join(made.dir, 'other.js'))} } }`))
    writeFileSync(join(made.dir, 'other.js'), '')
    return made
  }
  const detected = async (made: ReturnType<typeof project>) => detect(made, await loadPlugins(made, { mode: 'build', env: {} }))

  it('reads the real package and says the line that is missing', async () => {
    const found = await detected(project())
    expect(Object.keys(found.capabilities)).toContain('net')
    expect(found.warnings.map((one) => one.text)).toContain(words.replacedNeedsLine('p', 'greeter'))
  })

  it('leaves it where a config, or a file it imports, carries the plugin of orivon-sdk', async () => {
    for (const config of [
      { 'vite.config.js': "import { orivon } from 'orivon-sdk/vite'\nexport default { plugins: [orivon()] }\n" },
      { 'vite.config.js': "import shared from './shared.js'\nexport default shared\n", 'shared.js': "import { orivon } from 'orivon-sdk/vite'\nexport default { plugins: [orivon()] }\n" }
    ]) {
      const found = await detected(project(config))
      expect(found.capabilities).toEqual({})
      expect(found.warnings).toEqual([])
    }
  })
})

describe('the holder of the plugins', () => {
  it('answers the same until the project is edited, and says when the answer changed', async () => {
    const made = projectOf({ 'orivon.json': '{}', 'package.json': packageWith({ dependencies: ['p'] }), 'a.js': '1\n' })
    installPlugin(made.dir, 'p', setupCode(`return { sources: app.options.sources ?? [] }`))
    const live = livePlugins(made, { env: {}, quietMs: 20 })
    let changes = 0
    live.onChange(() => { changes += 1 })
    try {
      const first = await live.answer()
      expect(await live.answer()).toBe(first)
      writeFileSync(join(made.dir, 'orivon.json'), '{ "plugins": { "p": { "sources": ["a.js"] } } }')
      await until(async () => { expect(changes).toBe(1) })
      expect(live.held()?.loaded.sources).toEqual(['a.js'])
      expect(existsSync(join(made.dir, '.orivon'))).toBe(true)
    } finally {
      live.close()
    }
  })
})

