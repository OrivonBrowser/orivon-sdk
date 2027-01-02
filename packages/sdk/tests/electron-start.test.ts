// `start` for an Electron app, with the real shim: the app made ready in a folder of its own and served on loopback with a
// config that says it is `start`, made again when a file of the project changes, and the pages left as they were when it cannot be.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { electronAdapter } from '../src/electron/adapter.ts'
import type { BootConfig } from '../src/electron/boot-config.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { SHIM_BOOTS, TOY, toyProject } from './electron-support.ts'
import { contextOf, projectOf } from './own-bundler-support.ts'
import { saveByRename } from './save-by-rename.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const RELOAD_TAG = '<script src="/orivon-start/reload.js"></script>'

/** Resolves once `ready()` answers true, looking again every few milliseconds; rejects after 30 seconds with what was awaited. */
async function until (what: string, ready: () => boolean | Promise<boolean>): Promise<void> {
  for (let waited = 0; !await ready(); waited += 25) {
    if (waited >= 30_000) throw new Error(`still waiting after 30 seconds: ${what}`)
    await new Promise<void>((resolve) => { setTimeout(resolve, 25) })
  }
}

describe.skipIf(!SHIM_BOOTS)('the electron adapter starts, with a shim that has the Electron boot', () => {
  let project: Project
  let upstream: string
  let close: () => Promise<void>
  const lines: string[] = []
  const text = async (path: string): Promise<string> => (await fetch(`${upstream}${path}`)).text()
  const bootOf = (page: string): string => /src="(orivon-electron\/boot\.[0-9a-f]{8}\.js)"/.exec(page)?.[1] ?? 'none'
  const configOf = (boot: string): BootConfig => JSON.parse(/\n__orivonElectronBoot\((\{.*\})\)\n$/.exec(boot)?.[1] ?? '{}') as BootConfig

  beforeAll(async () => {
    project = toyProject()
    const running = await electronAdapter.start(contextOf(project, 'start', lines))
    upstream = running.upstream
    close = running.close
  })

  afterAll(async () => {
    await close()
  })

  it('serves the page held behind the boot, with the reload script ahead of both and a config that says it is start', async () => {
    expect(lines).toEqual([expect.stringContaining('the app\'s own files: 1 file'), words.electronAssembled(1, true, 0)])
    const page = await text('/')
    expect(page.indexOf(RELOAD_TAG)).toBeGreaterThan(-1)
    expect(page.indexOf(RELOAD_TAG)).toBeLessThan(page.indexOf('orivon-electron/boot.'))
    expect(page.indexOf('orivon-electron/boot.')).toBeLessThan(page.indexOf('type="orivon/held"'))
    const config = configOf(await text(`/${bootOf(page)}`))
    expect(config).toMatchObject({ schema: 1, dev: true, pages: [{ path: 'index.html', hidden: false, require: false }] })
    expect((await fetch(`${upstream}/${config.main.url}`)).status).toBe(200)
    expect(await text(`/${config.main.url}`), 'start leaves the main process readable, a comment above each module that names its file').toContain('// main.js')
    expect((await fetch(`${upstream}/${config.runtime}`)).status).toBe(200)
    expect(existsSync(join(project.stateDir, 'start/index.html'))).toBe(true)
    expect(['main.js', 'preload.js'].filter((file) => existsSync(join(project.stateDir, 'start', file))), 'the sources of the bundles are not served').toEqual([])
    expect(readFileSync(join(project.dir, 'index.html'), 'utf8'), 'the page of the project is as its author wrote it').toBe(readFileSync(join(TOY, 'index.html'), 'utf8'))
  })

  it('makes the app again when the main process is edited, and the pages load the new boot', async () => {
    const before = bootOf(await text('/'))
    writeFileSync(join(project.dir, 'main.js'), `${readFileSync(join(TOY, 'main.js'), 'utf8')}\nconsole.log('edited')\n`)
    await until('the page names another boot script', async () => bootOf(await text('/')) !== before)
    expect(lines).toContain(words.electronChanged)
    const page = await text('/')
    const config = configOf(await text(`/${bootOf(page)}`))
    expect(await text(`/${config.main.url}`)).toContain('console.log("edited")')
    expect((await fetch(`${upstream}/${before}`)).status, 'the boot script of the making before is gone').toBe(404)
  })

  it('makes it again when a script of the page is edited', async () => {
    const said = lines.filter((line) => line === words.electronChanged).length
    writeFileSync(join(project.dir, 'classic.js'), `${readFileSync(join(TOY, 'classic.js'), 'utf8')}window.edited = true\n`)
    await until('the script is served as edited', async () => (await text('/classic.js')).includes('window.edited = true'))
    await until('the change is said', () => lines.filter((line) => line === words.electronChanged).length > said)
  })

  it('says what is wrong when the main process cannot be bundled after an edit, and serves the pages as they were', async () => {
    const before = bootOf(await text('/'))
    writeFileSync(join(project.dir, 'main.js'), "require('node:quic').listen()\n")
    await until('the problem is said', () => lines.some((line) => line.startsWith('problem main.js:1:')))
    expect(bootOf(await text('/'))).toBe(before)
    expect((await fetch(`${upstream}/${before}`)).status).toBe(200)
    writeFileSync(join(project.dir, 'main.js'), readFileSync(join(TOY, 'main.js'), 'utf8'))
    await until('the app is made again once the file is mended', async () => bootOf(await text('/')) !== before)
  })

  it('makes it again when the main process is saved by rename, as `sed -i` and editors that save safely do, and again at the edit written in place after it', async () => {
    const before = bootOf(await text('/'))
    saveByRename(join(project.dir, 'main.js'), `${readFileSync(join(TOY, 'main.js'), 'utf8')}\nconsole.log('saved by rename')\n`)
    await until('the page names another boot script after the save by rename', async () => bootOf(await text('/')) !== before)
    const renamed = bootOf(await text('/'))
    writeFileSync(join(project.dir, 'main.js'), `${readFileSync(join(TOY, 'main.js'), 'utf8')}\nconsole.log('written in place')\n`)
    await until('the page names another boot script after the edit written in place', async () => bootOf(await text('/')) !== renamed)
    expect(await text(`/${configOf(await text(`/${bootOf(await text('/'))}`)).main.url}`)).toContain('console.log("written in place")')
  })
})

/** An app whose own command writes its page into `dist/`, and beside it a file at the project's root each time it runs, as a compiler that keeps a record of its last run does. */
const STAMPING = {
  'package.json': JSON.stringify({ name: 'stamping-app', version: '1.0.0', main: 'main.js' }),
  'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'dist/index.html', build: 'node build.js' } }),
  'build.js': [
    "const fs = require('node:fs')",
    "fs.mkdirSync('dist', { recursive: true })",
    "fs.writeFileSync('dist/index.html', '<!doctype html>\\n<title>App</title>\\n<script src=\"plain.js\"></script>\\n')",
    "fs.writeFileSync('dist/plain.js', 'window.plain = true\\n')",
    "fs.writeFileSync('build.record', String(Date.now()))",
    "fs.writeFileSync('build.pid', String(process.pid))",
    "if (fs.existsSync('slow')) setTimeout(() => undefined, 20000)",
    ''
  ].join('\n'),
  'main.js': readFileSync(join(TOY, 'main.js'), 'utf8')
}

describe.skipIf(!SHIM_BOOTS)('the electron adapter starts an app whose own command writes into the project', () => {
  it('runs the command once for each edit: a file the command itself writes outside its pages is no edit', async () => {
    const project = projectOf(STAMPING)
    const lines: string[] = []
    const runs = (): number => lines.filter((line) => line === words.buildRunning('node build.js')).length
    const quiet = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 900) })
    const running = await electronAdapter.start(contextOf(project, 'start', lines))
    try {
      await quiet()
      expect(runs(), 'the command ran once to make the app, and its own file started no other run').toBe(1)
      writeFileSync(join(project.dir, 'main.js'), `${STAMPING['main.js']}\nconsole.log('edited')\n`)
      await until('the command to run again for the edit', () => runs() === 2)
      await quiet()
      expect(runs(), 'one run for the one edit').toBe(2)
    } finally {
      await running.close()
    }
  })

  it('closes while the command runs for an edit: the command and what it started are ended, and the making it was part of says nothing more', async () => {
    const project = projectOf(STAMPING)
    const lines: string[] = []
    const runs = (): number => lines.filter((line) => line === words.buildRunning('node build.js')).length
    const running = await electronAdapter.start(contextOf(project, 'start', lines))
    writeFileSync(join(project.dir, 'slow'), '')
    const first = readFileSync(join(project.dir, 'build.pid'), 'utf8')
    await until('the command to run again for the edit', () => runs() === 2)
    await until('the process the command started to say which it is', () => readFileSync(join(project.dir, 'build.pid'), 'utf8') !== first)
    const pid = Number(readFileSync(join(project.dir, 'build.pid'), 'utf8'))
    const said = lines.length
    const from = Date.now()
    await running.close()
    expect(Date.now() - from, 'close does not wait for the command to end by itself').toBeLessThan(5000)
    expect(() => process.kill(pid, 0), 'the process the command started is gone').toThrow()
    await new Promise<void>((resolve) => { setTimeout(resolve, 300) })
    expect(lines.slice(said)).toEqual([])
  })
})
