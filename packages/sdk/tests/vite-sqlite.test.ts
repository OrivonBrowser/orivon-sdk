// A Vite build of a project that opens databases, run in Node: the shim's engine has started by the time its code and its
// packages' `require` open one, in the page and in a module Worker, with nothing added by the project. A small shim stands for
// the real one: its engine starts after a moment, and its `Database` throws before that, as the real one does.
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { sqliteUse, waitingFor } from '../src/adapters/sqlite-ready.ts'
import { viteAdapter } from '../src/adapters/vite.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { folderOf } from './adapter-support.ts'

const VITE = join(REPO_ROOT, 'node_modules/vite')

const DATABASE = [
  'export default class Database {',
  "  constructor () { if (globalThis.__engine !== true) throw new Error('the SQLite engine has not finished loading') }",
  '}',
  ''
].join('\n')

const shim = (): string => folderOf({
  'package.json': JSON.stringify({ name: 'orivon-shim', version: '0.0.0', type: 'module', exports: { './node/*': { import: './dist/node/*.js', require: './dist/cjs/*.cjs', default: './dist/node/*.js' }, './aliases': './dist/aliases.json' } }),
  'dist/aliases.json': JSON.stringify({ schema: 1, modules: { 'better-sqlite3': 'orivon-shim/node/better-sqlite3', 'node:sqlite': 'orivon-shim/node/sqlite', events: 'orivon-shim/node/events' }, unmapped: [] }),
  'dist/node/sqlite/ready.js': 'await new Promise((resolve) => setTimeout(resolve, 20))\nglobalThis.__engine = true\n',
  'dist/node/better-sqlite3.js': DATABASE,
  'dist/cjs/better-sqlite3.cjs': "module.exports = require('../node/better-sqlite3.js').default\n",
  'dist/node/sqlite.js': DATABASE.replace('default class Database', 'class DatabaseSync'),
  'dist/node/events.js': 'export default class EventEmitter {}\n',
  'dist/cjs/events.cjs': "module.exports = require('../node/events.js').default\n"
})

const FILES = {
  'orivon.json': '{ "framework": "vite" }',
  'package.json': '{ "name": "acme-shop", "version": "1.0.0", "dependencies": { "store": "1.0.0" } }',
  'vite.config.mjs': 'export default { build: { modulePreload: false, minify: false } }\n',
  'index.html': '<!doctype html><html><head><title>t</title></head><body><script type="module" src="/src/main.js"></script></body></html>\n',
  'src/main.js': [
    "import Database from 'better-sqlite3'",
    "import opened from 'store'",
    'new Database()',
    "new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })",
    'globalThis.__page = opened.kind',
    ''
  ].join('\n'),
  'src/worker.js': "import { DatabaseSync } from 'node:sqlite'\nnew DatabaseSync()\nglobalThis.__worker = 'opened'\n",
  // A CommonJS package: its `require` of SQLite and of a built-in get the class, and it opens a database as it loads.
  'node_modules/store/package.json': '{ "name": "store", "version": "1.0.0", "main": "index.js" }',
  'node_modules/store/index.js': "const Database = require('better-sqlite3')\nconst EventEmitter = require('events')\nnew Database()\nnew EventEmitter()\nexports.kind = 'opened'\n"
}

function viteProject (): Project {
  const dir = folderOf(FILES)
  mkdirSync(join(dir, 'node_modules'), { recursive: true })
  symlinkSync(VITE, join(dir, 'node_modules/vite'), 'junction')
  return loadProject(dir).project as Project
}

describe.skipIf(!existsSync(VITE))('SQLite under the Vite adapter', () => {
  it('changes nothing else: a file that opens no database, its line numbers, a hashbang', () => {
    const dir = folderOf({
      'package.json': '{ "dependencies": { "store": "1.0.0" } }',
      'node_modules/store/package.json': '{ "name": "store", "dependencies": {} }',
      'node_modules/store/index.js': "require('better-sqlite3')\n",
      'src/w.js': "new Worker(url, { type: 'module' })\n"
    })
    symlinkSync(join(dir, 'gone'), join(dir, 'src/gone.js'))
    const use = sqliteUse(dir)
    expect(use.used).toBe(true)
    expect(use.moduleWorkers).toBe(true)
    expect(use.opens("import opened from 'store'")).toBe(true)
    expect(use.opens("import store from './store.js'\nimport x from 'storefront'")).toBe(false)
    expect(waitingFor('/ready.js', '#!/usr/bin/env node\nopen()\n')).toBe('import "/ready.js";\nopen()\n')
  })

  it('leaves a project that only lists better-sqlite3 for its server as it was', () => {
    const use = sqliteUse(folderOf({ 'package.json': '{ "dependencies": { "better-sqlite3": "1" } }', 'src/page.js': "document.title = 'x'\n" }))
    expect(use.opens("document.title = 'x'")).toBe(false)
  })

  it('starts the engine ahead of the page, of a package\'s require and of a module Worker', async () => {
    const { rawDir } = await viteAdapter.build({ project: viteProject(), mode: 'build', shim: shim(), log: () => {} })
    writeFileSync(join(rawDir, 'package.json'), '{ "type": "module" }')
    const built = readdirSync(rawDir, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js'))
    const page = built.find((name) => readFileSync(join(rawDir, name), 'utf8').includes('__page')) as string
    const worker = built.find((name) => readFileSync(join(rawDir, name), 'utf8').includes('__worker')) as string
    const scope = globalThis as unknown as Record<string, unknown>
    scope['Worker'] = class {}
    try {
      await import(pathToFileURL(join(rawDir, page)).href)
      expect(scope['__page']).toBe('opened')
      delete scope['__engine']
      await import(pathToFileURL(join(rawDir, worker)).href)
      expect(scope['__worker']).toBe('opened')
    } finally {
      for (const name of ['Worker', '__engine', '__page', '__worker']) delete scope[name]
    }
  }, 60_000)
})
