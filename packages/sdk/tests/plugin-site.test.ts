// A plugin of the SDK in a site that is no Electron app: `build` places its files under orivon-plugins/ and widens a page's
// own policy where one is a WebAssembly program, `start` serves them, and a manifest value the plugin adds is printed.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { shimTakesReplacements } from '../src/bundle/own-bundler.ts'
import { run as dev } from '../src/commands/dev.ts'
import { shimRoot } from '../src/shim-location.ts'
import { bundleShimNoReplace } from '../src/words.ts'
import { run } from './bundle-support.ts'
import { folderOf } from './adapter-support.ts'
import { ENV } from './build-support.ts'

const WASM = [0, 97, 115, 109, 1, 0, 0, 0]
const PAGE = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'"><title>Site</title><h1>Site</h1>\n'

const PLUGIN = `export default {
  api: 1,
  setup () {
    return {
      manifest: { capabilities: { net: { concurrentSockets: 128 } } },
      build: () => Promise.resolve({ files: { 'tool.wasm': new Uint8Array(${JSON.stringify(WASM)}), 'deep/words.txt': Buffer.from('words') } })
    }
  }
}
`

const site = (): string => folderOf({
  'orivon.json': '{ "id": "org.example.site", "name": "Site", "framework": "html" }',
  'package.json': JSON.stringify({ name: 'site', version: '1.0.0', devDependencies: { '@example/tool': '1.0.0' } }),
  'index.html': PAGE,
  'node_modules/@example/tool/package.json': JSON.stringify({ name: '@example/tool', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js' } }),
  'node_modules/@example/tool/plugin.js': PLUGIN
})

const manifestOf = (dir: string): { capabilities?: { net?: { concurrentSockets?: number } } } => JSON.parse(readFileSync(join(dir, '.well-known/orivon.json'), 'utf8')) as ReturnType<typeof manifestOf>

describe('build of a site with a plugin', () => {
  it('places its files, says what it adds to the manifest, and widens the page\'s own policy for the program', async () => {
    const root = site()
    const ran = await run(root, ENV, 'build')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    const out = join(root, 'dist')
    expect([...readFileSync(join(out, 'orivon-plugins/@example/tool/tool.wasm'))]).toEqual(WASM)
    expect(readFileSync(join(out, 'orivon-plugins/@example/tool/deep/words.txt'), 'utf8')).toBe('words')
    expect(manifestOf(out).capabilities?.net?.concurrentSockets).toBe(128)
    const page = readFileSync(join(out, 'index.html'), 'utf8')
    expect(page).toContain("'wasm-unsafe-eval'")
    expect(page).toContain('blob:')
    expect(ran.out.join('\n')).toContain('plugins: @example/tool 1.0.0')
    expect(ran.out.join('\n')).toContain(' adds net.concurrentSockets ')
  })

  it('places nothing and leaves the page\'s policy for a plugin that orivon.json leaves out', async () => {
    const root = site()
    const written = '{ "id": "org.example.site", "name": "Site", "framework": "html", "plugins": { "@example/tool": false } }'
    writeFileSync(join(root, 'orivon.json'), written)
    const ran = await run(root, ENV, 'build')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(existsSync(join(root, 'dist/orivon-plugins'))).toBe(false)
    expect(readFileSync(join(root, 'dist/index.html'), 'utf8')).not.toContain('wasm-unsafe-eval')
    expect(ran.out.join('\n')).not.toContain('plugins:')
  })
})

describe('start of a site with a plugin', () => {
  it('serves the plugin\'s files with their types and widens the page\'s policy', async () => {
    const root = site()
    const controller = new AbortController()
    const lines: string[] = []
    let listening: (at: { port: number }) => void = () => undefined
    const at = new Promise<{ port: number }>((done) => { listening = done })
    const ran = dev({ values: {}, switches: new Set(), positional: [] }, { cwd: root, env: ENV, out: (line) => { lines.push(line) }, err: (line) => { lines.push(line) } }, { port: 0, signal: controller.signal, listening })
    try {
      const { port } = await Promise.race([at, ran.then(() => { throw new Error(lines.join('\n')) })])
      const origin = `http://127.0.0.1:${String(port)}`
      const program = await fetch(`${origin}/orivon-plugins/@example/tool/tool.wasm`)
      expect(program.headers.get('content-type')).toBe('application/wasm')
      expect([...new Uint8Array(await program.arrayBuffer())]).toEqual(WASM)
      expect(await (await fetch(`${origin}/orivon-plugins/@example/tool/deep/words.txt`)).text()).toBe('words')
      expect(await (await fetch(`${origin}/index.html`)).text()).toContain("'wasm-unsafe-eval'")
    } finally {
      controller.abort()
      await ran
    }
  })
})

describe('the example plugin of docs/plugins.md', () => {
  /** The fenced block that follows the line that names `file`. */
  const blockOf = (page: string, file: string): string => {
    const found = new RegExp(`\`${file.replace('.', '\\.')}\`[^\\n]*:\\n\\n\`\`\`\\w+\\n([\\s\\S]*?)\`\`\``).exec(page)?.[1]
    if (found === undefined) throw new Error(`docs/plugins.md shows no ${file}`)
    return found
  }

  it('builds, or stops at a shim that takes no replaced import', async () => {
    const page = readFileSync(join(import.meta.dirname, '../../../docs/plugins.md'), 'utf8')
    const root = folderOf({
      'orivon.json': '{ "id": "org.example.site", "name": "Site", "framework": "html", "plugins": { "orivon-greeting": { "greeting": "good day" } } }',
      'package.json': JSON.stringify({ name: 'site', version: '1.0.0', devDependencies: { 'orivon-greeting': '1.0.0' } }),
      'index.html': '<!doctype html><title>Site</title><script type="module" src="main.js"></script>\n',
      'main.js': "import greet from 'greeting'\ndocument.body.textContent = await greet()\n",
      'node_modules/orivon-greeting/package.json': blockOf(page, 'package.json'),
      'node_modules/orivon-greeting/plugin/index.js': blockOf(page, 'plugin/index.js'),
      'node_modules/orivon-greeting/plugin/greeting.js': blockOf(page, 'plugin/greeting.js')
    })
    // The shim the command is given is the one asked: the one the environment names, else the installed one.
    const named = process.env['ORIVON_SHIM_ROOT']
    const env = { ...ENV, ...(named === undefined ? {} : { ORIVON_SHIM_ROOT: named }) }
    const takes = await shimTakesReplacements(shimRoot(env), root)
    const ran = await run(root, env, 'build')
    const said = ran.out.join('\n')
    expect(said).toContain('plugins: orivon-greeting 1.0.0')
    if (!takes) {
      expect(ran.code).toBe(1)
      expect(said).toContain(bundleShimNoReplace(shimRoot(env)))
      return
    }
    expect(ran.code, said).toBe(0)
    expect(readFileSync(join(root, 'dist/orivon-plugins/orivon-greeting/words.txt'), 'utf8')).toBe('good day')
    expect(manifestOf(join(root, 'dist')).capabilities?.net?.concurrentSockets).toBe(128)
    const scripts = readdirSync(join(root, 'dist')).filter((name) => name.endsWith('.js'))
    expect(scripts.map((name) => readFileSync(join(root, 'dist', name), 'utf8')).join('\n')).toContain('orivon-plugins/orivon-greeting/words.txt')
  })
})
