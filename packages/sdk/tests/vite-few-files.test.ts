// What a build through the Vite adapter writes, file by file: one CSS file for a site of one page, a small file put into what
// loads it, and the shim's modules that the page loads only later in one chunk, each unless the project's own configuration sets
// it, which is then kept and named. Over the Vite this repository installs and a small shim folder.
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { INLINE_LIMIT, SHIM_CHUNK, fewFiles } from '../src/adapters/vite-output.ts'
import { viteAdapter } from '../src/adapters/vite.ts'
import type { AdapterContext } from '../src/adapters/types.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { folderOf, smallShim } from './adapter-support.ts'

const VITE = join(REPO_ROOT, 'node_modules/vite')

/** A page that imports a style sheet, an image of 6000 bytes and `events`, and loads three modules later: `a` (with a style sheet of its own) and `b` share `fs`, `b` and `c` share `http`. */
const FILES = {
  'orivon.json': '{ "framework": "vite" }',
  'package.json': '{ "name": "acme-shop", "version": "1.0.0", "type": "module" }',
  'index.html': '<!doctype html>\n<html><head><title>t</title></head><body><script type="module" src="/src/main.js"></script></body></html>\n',
  'src/main.js': [
    "import './main.css'",
    "import events from 'node:events'",
    "import logo from './logo.png'",
    'document.title = events.name + logo',
    "window.load = (name) => name === 'a' ? import('./a.js') : name === 'b' ? import('./b.js') : import('./c.js')",
    ''
  ].join('\n'),
  'src/a.js': "import './a.css'\nimport fs from 'node:fs'\nexport const run = () => fs.name\n",
  'src/b.js': "import fs from 'node:fs'\nimport http from 'node:http'\nexport const run = () => fs.name + http.name\n",
  'src/c.js': "import http from 'node:http'\nimport path from 'node:path'\nexport const run = () => http.name + path.name\n",
  'src/main.css': 'body { color: red }\n',
  'src/a.css': '.a { color: blue }\n',
  'src/logo.png': 'p'.repeat(6000)
}

function viteProject (files: Readonly<Record<string, string>>): Project {
  const dir = folderOf(files)
  mkdirSync(join(dir, 'node_modules'), { recursive: true })
  symlinkSync(VITE, join(dir, 'node_modules/vite'), 'junction')
  return loadProject(dir).project as Project
}

const contextOf = (project: Project, shim: string, lines: string[] = []): AdapterContext => ({ project, mode: 'build', shim, log: (line) => { lines.push(line) } })

/** The files of a folder, from it and with `/` between folders, with the hash Vite puts in a name taken out. */
const written = (dir: string): string[] => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1).split(sep).join('/').replace(/-[\w-]{8}\./, '.')).sort()

const VITE_VERSION = (): string => (JSON.parse(readFileSync(join(VITE, 'package.json'), 'utf8')) as { version: string }).version

describe.skipIf(!existsSync(VITE))('a build through the Vite adapter writes few files', () => {
  const shim = smallShim()

  it('one style sheet, the small image in the script, and the shim\'s modules the page loads later in one chunk: 7 files where Vite alone writes 10', async () => {
    const lines: string[] = []
    const { rawDir } = await viteAdapter.build(contextOf(viteProject(FILES), shim, lines))
    expect(written(rawDir)).toEqual(['assets/a.js', 'assets/b.js', 'assets/c.js', 'assets/index.js', `assets/${SHIM_CHUNK}.js`, 'assets/style.css', 'index.html'])
    const entry = readFileSync(join(rawDir, 'assets', readdirSync(join(rawDir, 'assets')).find((name) => name.startsWith('index-')) ?? ''), 'utf8')
    expect(entry, 'the image is in the script').toContain('data:image/png;base64,')
    expect(entry, 'the entry does not load the later modules itself').not.toMatch(new RegExp(`from\\s*["']\\./${SHIM_CHUNK}-`))
    expect(readFileSync(join(rawDir, 'index.html'), 'utf8'), 'nor does the page').not.toContain(SHIM_CHUNK)
    expect(lines.filter((line) => line.startsWith('kept '))).toEqual([])
  }, 60_000)

  it('the same bytes from two builds', async () => {
    const project = viteProject(FILES)
    const first = await viteAdapter.build(contextOf(project, shim))
    const read = (dir: string): string[] => written(dir).map((path) => path)
    const bytes = (dir: string): string => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => `${entry.name}:${readFileSync(join(entry.parentPath, entry.name)).toString('base64')}`).sort().join('\n')
    const before = bytes(first.rawDir)
    const again = await viteAdapter.build(contextOf(project, shim))
    expect(read(again.rawDir)).toEqual(read(first.rawDir))
    expect(bytes(again.rawDir)).toBe(before)
  }, 60_000)

  it('keeps each of these settings the project\'s Vite configuration writes, and says which', async () => {
    const config = "export default { build: { cssCodeSplit: true, assetsInlineLimit: 0, rolldownOptions: { output: { codeSplitting: true } } } }\n"
    const lines: string[] = []
    const { rawDir } = await viteAdapter.build(contextOf(viteProject({ ...FILES, 'vite.config.js': config }), shim, lines))
    const files = written(rawDir)
    expect(files.filter((path) => path.endsWith('.css'))).toEqual(['assets/a.css', 'assets/index.css'])
    expect(files).toContain('assets/logo.png')
    expect(files.some((path) => path.includes(SHIM_CHUNK))).toBe(false)
    expect(files.length).toBe(10)
    expect(lines.filter((line) => line.startsWith('kept '))).toEqual([
      words.adaptersViteKept('build.cssCodeSplit', 'css'),
      words.adaptersViteKept('build.assetsInlineLimit', 'assets'),
      words.adaptersViteKept('build.rolldownOptions.output.codeSplitting', 'chunks')
    ])
  }, 60_000)

  it('runs on the Vite this repository installs, which builds with Rolldown', () => {
    expect(Number(VITE_VERSION().split('.')[0])).toBeGreaterThanOrEqual(8)
  })
})

describe('the settings the Vite adapter adds', () => {
  type Hook = { handler: (config: object) => { build: Record<string, unknown> } }
  const patchOf = (config: object, vite = '8.4.2'): Record<string, unknown> => (fewFiles({ shim: '/shim', vite, log: () => undefined }).config as Hook).handler(config).build

  it('leaves the style sheets of a site of several pages one a page, as a page would otherwise take the rules of another', () => {
    expect(patchOf({})['cssCodeSplit']).toBe(false)
    expect(patchOf({ build: { rolldownOptions: { input: 'index.html' } } })['cssCodeSplit']).toBe(false)
    expect(patchOf({ build: { rolldownOptions: { input: ['index.html', 'about.html'] } } })['cssCodeSplit']).toBeUndefined()
    expect(patchOf({ build: { rollupOptions: { input: { main: 'index.html', about: 'about.html' } } } })['cssCodeSplit']).toBeUndefined()
    expect(patchOf({ build: { rolldownOptions: { input: 'src/theme.css' } } })['cssCodeSplit'], 'Vite refuses one CSS file with a style sheet as an entry').toBeUndefined()
  })

  it('puts a file into what loads it when it is under the limit and is no script, which a page cannot load from a data: address', () => {
    const inline = patchOf({})['assetsInlineLimit'] as (file: string, content: Buffer) => boolean
    expect(inline('/p/logo.png', Buffer.alloc(INLINE_LIMIT - 1))).toBe(true)
    expect(inline('/p/logo.png', Buffer.alloc(INLINE_LIMIT))).toBe(false)
    expect(inline('/p/worker.js', Buffer.alloc(10))).toBe(false)
    expect(inline('/p/font.woff2', Buffer.alloc(10))).toBe(true)
  })

  it('groups the shim\'s modules only on a Vite that builds with Rolldown, and never over a chunk setting of the project', () => {
    expect(patchOf({})['rolldownOptions']).toMatchObject({ output: { codeSplitting: { groups: [{ name: SHIM_CHUNK }] } } })
    expect(patchOf({}, '7.3.8')['rolldownOptions']).toBeUndefined()
    expect(patchOf({ build: { rolldownOptions: { output: [{ format: 'es' }] } } })['rolldownOptions']).toBeUndefined()
    expect(patchOf({ build: { rollupOptions: { output: { manualChunks: () => null } } } })['rolldownOptions']).toBeUndefined()
    expect(patchOf({ build: { rolldownOptions: { output: { entryFileNames: '[name].js' } } } })['rolldownOptions']).toMatchObject({ output: { codeSplitting: {} } })
  })
})
