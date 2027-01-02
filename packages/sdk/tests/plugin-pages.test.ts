// The pages a plugin brings: the site of a project that says nothing of what its site is made from, and of no other. With the
// shell and the utilities beside every page that can start a program.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadProject, makingOf } from '../src/project.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { folderOf } from './adapter-support.ts'
import { ENV } from './build-support.ts'

const PLUGIN = `export default { api: 1, setup: () => ({ manifest: { capabilities: { net: { concurrentSockets: 128 } } } }) }\n`

const program = (more: Record<string, string> = {}): string => folderOf({
  'package.json': JSON.stringify({ name: 'program', version: '1.0.0', scripts: { start: 'node server.js' }, dependencies: { runner: '1.0.0' } }),
  'server.js': "require('net').connect(443, 'example.com')\nrequire('express')()\n",
  'dist/bundle.js': 'the program\'s own build\n',
  'node_modules/runner/package.json': JSON.stringify({ name: 'runner', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js', pages: './pages', runsProject: true } }),
  'node_modules/runner/plugin.js': PLUGIN,
  'node_modules/runner/start.js': "import { spawn } from 'child_process'\nexport const start = () => spawn('tool')\n",
  'node_modules/runner/pages/index.html': '<!doctype html><title>Runner</title><script type="module" src="main.js"></script>\n',
  'node_modules/runner/pages/main.js': "import { start } from '../start.js'\nstart()\n",
  ...more
})

const textOf = (root: string, path: string): string => readFileSync(join(root, path), 'utf8')

describe('a project with a plugin that brings pages', () => {
  it('is those pages with no orivon.json, asks for what the plugin adds alone, and leaves the project as it was', async () => {
    const root = program()
    const ran = await run(root, ENV, 'build')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(textOf(root, 'dist-orivon/index.html')).toContain('<title>Runner</title>')
    expect((JSON.parse(textOf(root, 'dist-orivon/.well-known/orivon.json')) as { capabilities: unknown }).capabilities).toEqual({ net: { concurrentSockets: 128 } })
    expect(textOf(root, 'dist/bundle.js')).toContain('own build')
    expect(existsSync(join(root, 'orivon.json'))).toBe(false)
    expect((await run(root, ENV, 'check')).out.join('\n')).not.toContain('names no site')
  }, 180_000)

  it('serves the shell a program asks for beside a page that can start one', async () => {
    const root = program()
    expect((await run(root, ENV, 'build')).code).toBe(0)
    // `.gz` or `.gzip`, by the shim's version, which asks for the name it gave.
    const names = readdirSync(join(root, 'dist-orivon/orivon-programs')).map((name) => name.replace(/\.gz(?:ip)?$/, ''))
    expect(names).toEqual(expect.arrayContaining(['dash.wasm', 'toybox.wasm', 'LICENSE.toybox.txt']))
  }, 180_000)

  it('keeps an `out` of its own, and is the site orivon.json describes where it does', async () => {
    const named = program({ 'orivon.json': '{ "out": "site-out", "plugins": { "runner": { "a": 1 } } }' })
    expect((await run(named, ENV, 'build')).code).toBe(0)
    expect(textOf(named, 'site-out/index.html')).toContain('Runner')
    const own = program({ 'orivon.json': '{ "framework": "html", "out": "site-out" }', 'site/index.html': '<!doctype html><title>Own</title>\n' })
    expect((await run(own, ENV, 'build')).code).toBe(0)
    expect(textOf(own, 'site-out/index.html')).toContain('<title>Own</title>')
  }, 180_000)

  it('names no site where the plugin is left out or its folder holds no page', async () => {
    const root = program({ 'orivon.json': '{ "plugins": { "runner": false } }' })
    expect((await run(root, ENV, 'build')).out.join('\n')).toContain('orivon.json')
    expect(existsSync(join(root, 'dist-orivon'))).toBe(false)
    const empty = program()
    writeFileSync(join(empty, 'node_modules/runner/package.json'), JSON.stringify({ name: 'runner', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js', pages: '../..' } }))
    expect((await run(empty, ENV, 'build')).code).not.toBe(0)
  }, 180_000)

  // A page here is the project's site for one plugin (it only brings pages) and the program's own for the other (it runs the project).
  it('keeps the page or the framework a project has, unless the plugin runs the project', () => {
    const page = '<!doctype html><title>Own</title>\n'
    const own: Array<Record<string, string>> = [
      { 'index.html': page },
      { 'index.html': page, 'orivon.json': '{ "name": "Own" }' },
      { 'public/index.html': page },
      { 'package.json': JSON.stringify({ name: 'own', version: '1.0.0', dependencies: { runner: '1.0.0' }, devDependencies: { vite: '7.0.0' } }), 'vite.config.js': 'export default {}\n' }
    ]
    const runs = JSON.stringify({ name: 'runner', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js', pages: './pages', runsProject: true } })
    const read = (files: Record<string, string>): NonNullable<ReturnType<typeof loadProject>['project']> => {
      const { project, findings } = loadProject(program(files))
      if (project === undefined) throw new Error(JSON.stringify(findings))
      return project
    }
    const brings = JSON.stringify({ name: 'runner', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js', pages: './pages' } })
    expect(read({}).pluginPages).toMatch(/pages$/)
    expect(read({ 'node_modules/runner/package.json': brings }).settings.out).toBe('dist')
    for (const given of own) {
      const files = { ...given, 'node_modules/runner/package.json': brings }
      expect(read(files).pluginPages, Object.keys(files).join()).toBeUndefined()
      expect(read(files).settings.out).toBe('dist')
      const run = read({ ...files, 'node_modules/runner/package.json': runs })
      expect(run.pluginPages, Object.keys(files).join()).toMatch(/pages$/)
      expect(run.settings.out).toBe('dist-orivon')
      expect(makingOf(run)?.maker).toBe('static')
    }
    for (const said of ['{ "site": "web" }', '{ "framework": "html" }', '{ "start": { "command": "npm start", "url": "http://localhost:3000" } }']) {
      expect(read({ 'orivon.json': said, 'node_modules/runner/package.json': runs }).pluginPages, said).toBeUndefined()
    }
  })

  // `"framework": "html"` and `start` say that a project is no program for a plugin to run; they say nothing against a folder of pages.
  it('has a page beside "framework": "html" or "start", from a plugin that only brings pages', async () => {
    const brings = JSON.stringify({ name: 'runner', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js', pages: './pages' } })
    for (const said of [{ framework: 'html' }, { start: { command: 'npm start', url: 'http://localhost:3000' } }]) {
      const root = program({ 'orivon.json': JSON.stringify({ ...said, out: 'site-out' }), 'node_modules/runner/package.json': brings })
      const ran = await run(root, ENV, 'build')
      expect(ran.code, ran.out.join('\n')).toBe(0)
      expect(textOf(root, 'site-out/index.html')).toContain('<title>Runner</title>')
    }
    const { project } = loadProject(program({ 'orivon.json': '{ "framework": "html" }', 'public/index.html': '<!doctype html>\n', 'node_modules/runner/package.json': brings }))
    expect(project?.pluginPages).toBeUndefined()
    expect(loadProject(program({ 'orivon.json': '{ "framework": "vite" }', 'node_modules/runner/package.json': brings })).project?.pluginPages).toBeUndefined()
  }, 180_000)

  it('takes the plugin that runs the project before one that only brings pages, and says how to have the other', async () => {
    const two = (more: Record<string, string> = {}): string => program({
      'package.json': JSON.stringify({ name: 'two', version: '1.0.0', dependencies: { aaa: '1.0.0', runner: '1.0.0' } }),
      'node_modules/aaa/package.json': JSON.stringify({ name: 'aaa', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js', pages: './pages' } }),
      'node_modules/aaa/plugin.js': PLUGIN,
      'node_modules/aaa/pages/index.html': '<!doctype html><title>Other</title>\n',
      ...more
    })
    const line = words.pluginPagesChosen('runner', 'aaa')
    const root = two()
    const ran = await run(root, ENV, 'build')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(textOf(root, 'dist-orivon/index.html')).toContain('<title>Runner</title>')
    expect(ran.out.filter((one) => one.includes(line))).toHaveLength(1)
    // With a page of its own the project is that page without the runner, not the other plugin's.
    const paged = loadProject(two({ 'public/index.html': '<!doctype html>\n' })).project
    expect(paged?.pluginPages).toMatch(/runner/)
    expect(paged?.pagesChosen).toEqual({ taken: 'runner', other: 'own' })
    const other = two({ 'orivon.json': '{ "plugins": { "runner": false }, "out": "site-out" }' })
    const second = await run(other, ENV, 'build')
    expect(second.code, second.out.join('\n')).toBe(0)
    expect(textOf(other, 'site-out/index.html')).toContain('<title>Other</title>')
    expect(second.out.join('\n')).not.toContain('the site is the page of')
  }, 180_000)

  // The folder of a Node.js project may hold the sources of an addon, which a folder with no orivon.json is otherwise read by.
  it('is the program also where its folder holds the sources of a Linux program', () => {
    const sources = { 'CMakeLists.txt': 'add_executable(own main.c)\n', 'main.c': 'int main (void) { return 0; }\n' }
    const brings = JSON.stringify({ name: 'runner', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js', pages: './pages' } })
    const runs = JSON.stringify({ name: 'runner', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js', pages: './pages', runsProject: true } })
    const bare = { ...sources, 'package.json': JSON.stringify({ name: 'own', version: '1.0.0', dependencies: { runner: '1.0.0' } }) }
    const asProgram = loadProject(program({ ...bare, 'node_modules/runner/package.json': runs })).project
    expect(asProgram?.settings.linux).toBeUndefined()
    expect(asProgram?.pluginPages).toMatch(/pages$/)
    const linux = loadProject(program({ ...bare, 'node_modules/runner/package.json': brings })).project
    expect(linux?.settings.linux).toEqual({})
    expect(linux?.pluginPages).toBeUndefined()
  })
})
