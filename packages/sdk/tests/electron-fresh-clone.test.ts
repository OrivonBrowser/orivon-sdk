// An Electron app in a folder where its own build has never run, with the real shim: the main process is one line that requires
// a file that build writes, and the page and its script are files of that build too. What `build` and `start` say and declare
// comes from the project as that build left it, so a first `build` and a second one write the same site.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { ENV, start } from './dev-site-support.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { SHIM, projectOf } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const BUILT_MAIN = "const { app, BrowserWindow } = require('electron')\napp.whenReady().then(() => { new BrowserWindow().loadFile('dist/index.html') })\n"
const BUILT_PAGE = '<!doctype html>\n<title>App</title>\n<script src="renderer.js"></script>\n'
const BUILT_SCRIPT = "fetch('https://api.example.org/list').then((answer) => answer.json())\n"

/** The app's own build: it writes the main process the one line of `index.js` requires, the page, and the page's script, which asks a named server. */
const BUILD = [
  "const fs = require('node:fs')",
  "fs.mkdirSync('build', { recursive: true })",
  "fs.mkdirSync('dist', { recursive: true })",
  `fs.writeFileSync('build/main.js', ${JSON.stringify(BUILT_MAIN)})`,
  `fs.writeFileSync('dist/index.html', ${JSON.stringify(BUILT_PAGE)})`,
  `fs.writeFileSync('dist/renderer.js', ${JSON.stringify(BUILT_SCRIPT)})`,
  ''
].join('\n')

const FRESH_APP = {
  'package.json': JSON.stringify({ name: 'fresh-app', version: '1.0.0', main: 'index.js' }),
  'orivon.json': JSON.stringify({ electron: { main: 'index.js', page: 'dist/index.html', build: 'node build.js' } }),
  'index.js': "require('./build/main')\n",
  'build.js': BUILD
}

const HOST_ROW = /^ {2}net\.https\.connect api\.example\.org:443 +connect securely to this server +dist\/renderer\.js:1$/
const REPORT_ROW = /electron\.BrowserWindow +build\/main\.js:2 /
/** What the app declares: the server its page asks. No line of it asks for files and it lists none, so its start waits for no private folder. */
const DECLARED = { net: { https: { connect: ['api.example.org:443'] } } }
const FILES_ROW = /^ {2}fs /
const env = { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }
const manifestOf = (dir: string): string => readFileSync(join(dir, 'dist-orivon/.well-known/orivon.json'), 'utf8')
const hashOf = (out: readonly string[]): string | undefined => out.map((line) => /sha256:[0-9a-f]{64}/.exec(line)?.[0]).find((found) => found !== undefined)

describe.skipIf(!SHIM_BOOTS)('an Electron app whose own build has not run yet, with a shim that has the Electron boot', () => {
  it('build: the first build declares and says what the second does, and writes the same site', async () => {
    const project = projectOf(FRESH_APP)
    const first = await run(project.dir, env, 'build')
    const declared = manifestOf(project.dir)
    const second = await run(project.dir, env, 'build')
    expect([first.code, second.code], first.out.join(' | ')).toEqual([0, 0])
    expect((JSON.parse(declared) as { capabilities: unknown }).capabilities).toEqual(DECLARED)
    expect(first.out).toContain(words.PERMISSIONS_TITLE)
    expect(first.out).toContainEqual(expect.stringMatching(HOST_ROW))
    expect(first.out).not.toContainEqual(expect.stringMatching(FILES_ROW))
    expect(first.out, 'the support report reads the main process the build wrote').toContainEqual(expect.stringMatching(REPORT_ROW))
    expect(first.out.indexOf(words.buildRunning('node build.js')), 'the blocks follow the build they read').toBeLessThan(first.out.indexOf(words.PERMISSIONS_TITLE))
    expect(second.out).toEqual(first.out)
    expect(manifestOf(project.dir)).toBe(declared)
    expect(hashOf(first.out)).toBeDefined()
    expect(hashOf(second.out)).toBe(hashOf(first.out))
  })

  it('start: the manifest served and the blocks said are those of the app as its first making left it, said once', async () => {
    const project = projectOf(FRESH_APP)
    const started = await start(project.dir, [], {}, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
    await Promise.race([started.line((line) => line.startsWith('Web3site ready')), started.done.then((code) => { throw new Error(`start ended with ${String(code)}: ${started.out.join(' | ')}`) })])
    const manifest = await (await fetch(`http://127.0.0.1:${String(started.port)}/.well-known/orivon.json`)).json() as { capabilities: unknown }
    expect(manifest.capabilities).toEqual(DECLARED)
    expect(started.out.filter((line) => line === words.PERMISSIONS_TITLE)).toHaveLength(1)
    expect(started.out).toContainEqual(expect.stringMatching(HOST_ROW))
    expect(started.out).not.toContainEqual(expect.stringMatching(FILES_ROW))
    expect(started.out).toContainEqual(expect.stringMatching(REPORT_ROW))
    expect(started.out.indexOf(words.PERMISSIONS_TITLE)).toBeLessThan(started.out.findIndex((line) => line.startsWith('Web3site ready')))
    expect(await started.stop()).toBe(0)
  })
})
