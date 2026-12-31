// A project of SvelteKit, Nuxt, Astro or React Router run by its own commands whose code imports a Node module needs the SDK's Vite plugin in
// its configuration: without it Vite writes an empty module for the import, `build` ends 0 and the page breaks where it uses
// it. `build` and `start` read the configuration before the command runs and stop with one problem that names the file, the line
// where the plugin goes and the line to add. One fixture of each framework has the line and one has not.
import { copyFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { pluginLineMissing } from '../src/adapters/plugin-line.ts'
import { detect } from '../src/detect/index.ts'
import { problem } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { ENV } from './build-support.ts'
import { spyingSpawn, start, unusedPort } from './dev-site-support.ts'
import { projectOf, writeFolder } from './docs-pages-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const FIXTURES = fileURLToPath(new URL('./fixtures/plugin-line/', import.meta.url))
const FAKE_DEV = fileURLToPath(new URL('./fixtures/dev-site/fake-dev.mjs', import.meta.url))
const copies: string[] = []
afterAll(() => { for (const folder of copies.splice(0)) rmSync(folder, { recursive: true, force: true }) })

const FRAMEWORKS = [
  { framework: 'sveltekit', config: 'vite.config.ts', output: 'build', imports: 'src/routes/+page.svelte:2', line: 5, from: 'vite.config.ts:5' },
  { framework: 'nuxt', config: 'nuxt.config.ts', output: '.output/public', imports: 'app/app.vue:2', line: 1, from: 'nuxt.config.ts:1' },
  { framework: 'astro', config: 'astro.config.mjs', output: 'dist', imports: 'src/pages/index.astro:8', line: 3, from: 'astro.config.mjs:3' },
  { framework: 'react-router', config: 'vite.config.ts', output: 'build/client', imports: 'app/routes/home.tsx:1', line: 5, from: 'vite.config.ts:5' }
] as const

/** What each framework's problem asks the config for, at its end. */
const ASKS = { sveltekit: 'before sveltekit()', nuxt: 'vite: { plugins: [orivon()] }', astro: 'vite: { plugins: [orivon()] }', 'react-router': 'before reactRouter()' } as const

/** A fixture copied to a new folder, its build command a stand-in that writes the framework's output folder and a file that says it ran, and its dev server the specs' own. */
function copyOf (name: string, framework: string, output: string, devPort?: number): string {
  const dir = mkdtempSync(join(tmpdir(), 'orivon-plugin-line-'))
  copies.push(dir)
  cpSync(join(FIXTURES, name), dir, { recursive: true })
  writeFileSync(join(dir, 'build.mjs'), `import { mkdirSync, writeFileSync } from 'node:fs'\nmkdirSync(${JSON.stringify(output)}, { recursive: true })\nwriteFileSync(${JSON.stringify(`${output}/index.html`)}, '<!doctype html><title>t</title>')\nwriteFileSync('ran.txt', 'built')\n`)
  copyFileSync(FAKE_DEV, join(dir, 'fake-dev.mjs'))
  const file = JSON.parse(readFileSync(join(dir, 'orivon.json'), 'utf8')) as { framework: string, build: { command: string, output: string }, start: { command: string, url: string } }
  const start = devPort === undefined ? file.start : { command: `node fake-dev.mjs --port ${String(devPort)}`, url: `http://localhost:${String(devPort)}` }
  writeFileSync(join(dir, 'orivon.json'), JSON.stringify({ ...file, framework, build: { command: 'node build.mjs', output }, start }))
  return dir
}

describe.each(FRAMEWORKS)('a $framework project', ({ framework, config, output, imports, from, line }) => {
  const said = (): string => words.findingLine(problem(from, words.buildPluginLineMissing(framework, 'node:os', imports)))

  it('has its first problem at the line of the config where the plugin goes, in the words of its framework', () => {
    expect(line).toBeGreaterThan(0)
    expect(from).toBe(`${config}:${String(line)}`)
    expect(words.buildPluginLineMissing(framework, 'node:os', imports)).toContain(`${imports} imports 'node:os'`)
    expect(words.buildPluginLineMissing(framework, 'node:os', imports)).toContain("import { orivon } from 'orivon-sdk/vite'")
    expect(words.buildPluginLineMissing(framework, 'node:os', imports)).toContain(ASKS[framework])
  })

  it('stops `build` before its command runs when the config lacks the plugin line', async () => {
    const root = copyOf(`${framework}-without`, framework, output)
    const ran = await run(root, ENV, 'build')
    expect(ran.code).toBe(1)
    expect(ran.out).toContain(said())
    expect(existsSync(join(root, 'ran.txt')), 'the command did not run').toBe(false)
    expect(existsSync(join(root, 'dist'))).toBe(false)
  })

  it('builds when the config has the plugin line', async () => {
    const root = copyOf(`${framework}-with`, framework, output)
    const ran = await run(root, ENV, 'build')
    expect(ran.out.filter((out) => out.includes('plugin'))).toEqual([])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(existsSync(join(root, 'ran.txt'))).toBe(true)
  })

  it('does not look at the config with --no-run, since nothing is built', async () => {
    const root = copyOf(`${framework}-without`, framework, output)
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.out).not.toContain(said())
    expect(existsSync(join(root, 'ran.txt'))).toBe(false)
  })

  it('stops `start` before it starts the dev server or the proxy when the config lacks the plugin line', async () => {
    const dev = await unusedPort()
    const spawned = spyingSpawn()
    const started = await start(copyOf(`${framework}-without`, framework, output, dev), [], { spawn: spawned.spawn })
    expect(await started.done).toBe(1)
    expect(started.out).toContain(said())
    expect(started.port, 'the proxy never listened').toBeUndefined()
    expect(spawned.calls).toEqual([])
  })

  it('starts the dev server when the config has the plugin line', async () => {
    const dev = await unusedPort()
    const spawned = spyingSpawn()
    const started = await start(copyOf(`${framework}-with`, framework, output, dev), [], { spawn: spawned.spawn })
    await started.line((text) => text.startsWith('Your dev server answers at'))
    expect(spawned.calls).toHaveLength(1)
    expect(started.out.some((text) => text.includes('imports'))).toBe(false)
    expect(await started.stop()).toBe(0)
  })
})

describe('what the check reads of the config', () => {
  const SVELTEKIT = { 'orivon.json': '{ "framework": "sveltekit", "build": { "command": "vite build", "output": "build" } }', 'package.json': '{ "name": "notes" }', 'src/routes/+page.svelte': "<script>\n  import os from 'node:os'\n  os.platform()\n</script>\n" }
  const missing = async (files: Readonly<Record<string, string>>): Promise<string | undefined> => {
    const project = projectOf(writeFolder({ ...SVELTEKIT, ...files }))
    const found = await pluginLineMissing(project, await detect(project))
    return found === undefined ? undefined : `${found.level} ${found.file}`
  }
  const WITH = (body: string, extension = 'ts'): Record<string, string> => ({ [`vite.config.${extension}`]: body })

  it('takes the plugin imported under another name, as a namespace, by require, or by import()', async () => {
    expect(await missing(WITH("import { orivon as sdk } from 'orivon-sdk/vite'\nexport default { plugins: [sdk()] }\n"))).toBeUndefined()
    expect(await missing(WITH("import * as sdk from 'orivon-sdk/vite'\nexport default { plugins: [sdk.orivon()] }\n"))).toBeUndefined()
    expect(await missing(WITH("const { orivon } = require('orivon-sdk/vite')\nmodule.exports = { plugins: [orivon()] }\n", 'cjs'))).toBeUndefined()
    expect(await missing(WITH("const { orivon } = await import('orivon-sdk/vite')\nexport default { plugins: [orivon()] }\n", 'mjs'))).toBeUndefined()
  })

  it('asks for the call too: an import nothing calls, a call in a comment, and the plugin of another bundler are each a problem at the line of the plugins', async () => {
    expect(await missing(WITH("import { orivon } from 'orivon-sdk/vite'\n\nexport default {\n  plugins: []\n}\n"))).toBe('problem vite.config.ts:4')
    expect(await missing(WITH("import { orivon } from 'orivon-sdk/vite'\nexport default {\n  // plugins: [orivon()]\n  plugins: []\n}\n"))).toBe('problem vite.config.ts:4')
    expect(await missing(WITH("import { orivon } from 'orivon-sdk/webpack'\nexport default { plugins: [orivon()] }\n"))).toBe('problem vite.config.ts:2')
  })

  it('names the object the config exports when it has no plugins, and the file to write when there is no config', async () => {
    expect(await missing(WITH("import { defineConfig } from 'vite'\n\nexport default defineConfig({\n  server: {}\n})\n"))).toBe('problem vite.config.ts:3')
    expect(await missing({})).toBe('problem vite.config.ts')
  })

  it('reads every config the project holds: the plugin is there when one of them carries it', async () => {
    expect(await missing({ 'vite.config.ts': 'export default { plugins: [] }\n', 'vite.config.mjs': "import { orivon } from 'orivon-sdk/vite'\nexport default { plugins: [orivon()] }\n" })).toBeUndefined()
  })

  it('does not ask of a config that loads a file of the project, which may hold the plugin or the whole config', async () => {
    expect(await missing(WITH("import base from './base.ts'\nexport default { ...base }\n"))).toBeUndefined()
    expect(await missing(WITH("export default await import('./base.ts')\n"))).toBeUndefined()
  })

  it('asks only when the project\'s own code imports a Node module: not a package, a page API, or code with no import of one', async () => {
    const page = { 'src/routes/+page.svelte': "<script>\n  import lib from 'lib'\n  const found = fetch('/data')\n</script>\n", 'node_modules/lib/package.json': '{ "name": "lib", "main": "index.js" }', 'node_modules/lib/index.js': "import os from 'node:os'\nexport default os.platform()\n" }
    expect(await missing(page)).toBeUndefined()
    expect(await missing({ 'src/routes/+page.svelte': '<p>hello</p>\n' })).toBeUndefined()
  })

  it('names the module as the code writes it: with its node: prefix, without it, a subpath, Electron\'s own name, and where the import comes after a use of it', async () => {
    const said = async (page: string): Promise<string | undefined> => {
      const project = projectOf(writeFolder({ ...SVELTEKIT, 'src/routes/+page.svelte': `<script>\n${page}\n</script>\n` }))
      return (await pluginLineMissing(project, await detect(project)))?.what.replace(/^src\/routes\/\+page\.svelte:(\d+) imports ('[^']*').*$/, '$1 $2')
    }
    expect(await said("  import os from 'node:os'\n  os.platform()")).toBe("2 'node:os'")
    expect(await said("  import os from 'os'\n  os.platform()")).toBe("2 'os'")
    expect(await said("  import { readFile } from 'node:fs/promises'\n  readFile('a')")).toBe("2 'node:fs/promises'")
    expect(await said("  const http = require('node:http')\n  http.get('a')")).toBe("2 'node:http'")
    expect(await said("  const net = await import('node:net')\n  net.connect(80)")).toBe("2 'node:net'")
    expect(await said("  import { app } from 'electron'\n  app.quit()")).toBe("2 'electron'")
    expect(await said("  os.platform()\n  import os from 'node:os'")).toBe("3 'node:os'")
  })

  it('asks only of the four frameworks, and only where their own commands run', async () => {
    // Detection reads the import in the other frameworks too, so it is the framework that keeps them from being asked.
    for (const other of ['gatsby', 'cra']) {
      const project = projectOf(writeFolder({ ...SVELTEKIT, 'orivon.json': `{ "framework": "${other}", "build": { "command": "node build.mjs", "output": "build" } }`, 'src/index.js': "import os from 'node:os'\nos.platform()\n", 'src/pages/index.js': "import os from 'node:os'\nos.platform()\n" }))
      const detected = await detect(project)
      expect(detected.uses.some((use) => use.own && use.module === 'os'), `${other}: detection reads the import`).toBe(true)
      expect(await pluginLineMissing(project, detected), other).toBeUndefined()
    }
    expect(await missing({ 'orivon.json': '{ "framework": "vite" }', 'index.html': '<script type="module" src="/main.ts"></script>', 'main.ts': "import os from 'node:os'\nos.platform()\n" })).toBeUndefined()
    expect(await missing({ 'orivon.json': '{ "framework": "html" }', 'index.html': '<script type="module">import os from "node:os"; os.platform()</script>' })).toBeUndefined()
  })
})
