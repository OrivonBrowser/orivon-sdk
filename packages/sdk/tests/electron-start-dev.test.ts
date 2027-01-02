// `start` for an Electron app whose page has a dev server of its own (`electron.start`), with the real shim: the toy app's page
// served by a small dev server of its own (`fixtures/electron-dev/dev-server.js`), the proxy in front of it. Each answer of a listed
// page is held behind the boot by request, the boot and the bundles are answered from memory, an edit of the main process bundles it
// again and sends the reload event, an edit of a page file is the dev server's alone, and close ends the dev server.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { HELD_KIND, HELD_TYPE } from '../src/electron/page-hold.ts'
import { RELOAD_TAG } from '../src/dev/proxy-reload.ts'
import { loadProject } from '../src/project.ts'
import * as words from '../src/words.ts'
import { ENV, start } from './dev-site-support.ts'
import { ask, page } from './dev-proxy-support.ts'
import { BOOT_TAG, DEV_TOY, SERVED_BY, bootOf, configOf, reloads, startDevToy } from './electron-dev-support.ts'
import { SHIM_BOOTS, TOY, toyProject } from './electron-support.ts'
import { SHIM } from './own-bundler-support.ts'
import { saveByRename } from './save-by-rename.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

/** Resolves once `ready()` answers true, looking again every few milliseconds; rejects after 30 seconds with what was awaited. */
async function until (what: string, ready: () => boolean | Promise<boolean>): Promise<void> {
  for (let waited = 0; !await ready(); waited += 25) {
    if (waited >= 30_000) throw new Error(`still waiting after 30 seconds: ${what}`)
    await new Promise<void>((resolve) => { setTimeout(resolve, 25) })
  }
}

describe.skipIf(!SHIM_BOOTS)('start for an Electron app whose page has a dev server of its own', () => {
  it('answers each listed page held behind the boot, with the boot first, and the boot and the bundles from memory', async () => {
    const { run, dir, port } = await startDevToy()
    expect(run.out).toContain(words.electronAssembled(1, true, 0))
    const held = (await page(port, '/')).text()
    expect(held, 'the page is the one the dev server answers').toContain(SERVED_BY)
    const boot = bootOf(held)
    expect(boot).not.toBe('none')
    const tags = [...held.matchAll(/<script\b[^>]*>/gi)].map((found) => found[0])
    expect(tags.slice(0, 3), 'an app waits for its permissions: the visitor page\'s tags stand first, as build places them, behind the script that reloads a waiting page').toEqual(['<script src="/orivon-start/wait/reload.js">', '<script src="orivon-gate/core.js">', '<script src="orivon-gate/gate.js" data-wait="grant">'])
    expect(`${tags[3] ?? ''}</script>`, 'the reload script, then the boot, ahead of every script of the page').toBe(RELOAD_TAG)
    expect(tags[4]).toMatch(BOOT_TAG)
    expect(tags.slice(5).every((tag) => tag.includes(`type="${HELD_TYPE}"`)), tags.join(' ')).toBe(true)
    for (const kind of ['classic', 'module']) expect(held).toContain(`<script type="${HELD_TYPE}" ${HELD_KIND}="${kind}" src="${kind}.js"></script>`)

    const config = configOf((await ask(port, `/${boot}`)).text())
    expect(config).toMatchObject({ schema: 1, dev: true, pages: [{ path: 'index.html', hidden: false, require: false }] })
    expect(config.files, 'package.json is packed for an app that reads files').not.toBeNull()
    for (const file of [config.runtime, config.main.url, config.preload?.url ?? 'none']) {
      const got = await ask(port, `/${file}`)
      expect([file, got.status, got.headers['content-type']]).toEqual([file, 200, 'text/javascript; charset=utf-8'])
    }
    expect((await ask(port, `/${config.main.url}`)).text()).toContain('keep-note')

    expect((await ask(port, '/classic.js')).text(), 'a script of the page is the dev server\'s, as it serves it').toBe(readFileSync(join(TOY, 'classic.js'), 'utf8'))
    const about = (await page(port, '/about.html')).text()
    expect(about, 'a page the list does not name is not held').not.toContain(HELD_TYPE)
    expect(about).toContain(SERVED_BY)
    expect(about).toContain('<script src="classic.js"></script>')
    expect(readFileSync(join(dir, 'index.html'), 'utf8'), 'the page of the project is as its author wrote it').toBe(readFileSync(join(TOY, 'index.html'), 'utf8'))
  })

  it('gives the policy of a page the addresses the app\'s own scheme arrives at, as build does, and leaves the page of the project', async () => {
    const policy = "default-src 'self'; img-src 'self' app-pic:"
    const html = readFileSync(join(TOY, 'index.html'), 'utf8').replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="${policy}">`)
    const { dir, port } = await startDevToy({ 'index.html': html, 'main.js': `${readFileSync(join(TOY, 'main.js'), 'utf8')}\napp.whenReady().then(() => require('electron').protocol.handle('app-pic', () => new Response('')))\n` })
    expect((await page(port, '/')).text()).toContain(`content="${policy} blob: data: orivon-file:"`)
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toBe(html)
  })

  it('holds a page the dev server answers at a route, an address that is no file of the page folder, as the first page, as Orivon answers the built site there', async () => {
    const notes = '<!doctype html>\n<html><head><title>Notes</title><script src="../classic.js"></script></head><body></body></html>\n'
    const { port } = await startDevToy({ 'notes/index.html': notes })
    const first = bootOf((await page(port, '/')).text())
    for (const route of ['/budget', '/budget?account=2', '/accounts/2']) {
      const held = (await page(port, route)).text()
      expect(held, route).toContain(SERVED_BY)
      expect(bootOf(held.replace('src="../orivon-electron/', 'src="orivon-electron/')), `${route}: the main process starts at a route as at the first page`).toBe(first)
      expect(held, route).toMatch(new RegExp(`<script type="${HELD_TYPE}" ${HELD_KIND}="classic" src="classic\\.js"></script>`))
    }
    // A page of the folder the list does not name, and a folder of it that holds an index page, are files of the site: not held.
    for (const unlisted of ['/about.html', '/notes/', '/notes']) {
      const text = (await page(port, unlisted)).text()
      expect(text, unlisted).toContain(SERVED_BY)
      expect(text, unlisted).not.toContain(HELD_TYPE)
    }
  })

  it('bundles the main process again when it is edited and sends the reload event; an edit of a page file is the dev server\'s alone', async () => {
    const { run, dir, port } = await startDevToy()
    const stream = await reloads(port)
    const first = await stream.next()
    expect(first).toMatch(/^data: \S+$/)
    const before = bootOf((await page(port, '/')).text())

    writeFileSync(join(dir, 'main.js'), `${readFileSync(join(TOY, 'main.js'), 'utf8')}\nconsole.log('edited')\n`)
    const second = await stream.next()
    expect(second).toMatch(/^data: \S+$/)
    expect(second).not.toBe(first)
    expect(run.out).toContain(words.electronStartChanged)
    const after = bootOf((await page(port, '/')).text())
    expect(after).not.toBe(before)
    expect((await ask(port, `/${configOf((await ask(port, `/${after}`)).text()).main.url}`)).text()).toContain('console.log("edited")')

    const said = run.out.length
    writeFileSync(join(dir, 'classic.js'), `${readFileSync(join(TOY, 'classic.js'), 'utf8')}window.edited = true\n`)
    await until('the dev server serves the edited script', async () => (await ask(port, '/classic.js')).text().includes('window.edited = true'))
    expect(await stream.next(1500), 'no reload event for a file the dev server serves').toBeUndefined()
    expect(run.out.slice(said)).toEqual([])
    expect(bootOf((await page(port, '/')).text())).toBe(after)
    stream.close()
  })

  it('bundles the main process again when it is saved by rename, as `sed -i` and editors that save safely do, and again at the edit written in place after it', async () => {
    const { dir, port } = await startDevToy()
    const stream = await reloads(port)
    const first = await stream.next()
    saveByRename(join(dir, 'main.js'), `${readFileSync(join(TOY, 'main.js'), 'utf8')}\nconsole.log('saved by rename')\n`)
    const renamed = await stream.next()
    expect(renamed, 'the reload event of the save by rename').toMatch(/^data: \S+$/)
    expect(renamed).not.toBe(first)
    writeFileSync(join(dir, 'main.js'), `${readFileSync(join(TOY, 'main.js'), 'utf8')}\nconsole.log('written in place')\n`)
    const written = await stream.next()
    expect(written, 'the reload event of the edit written in place after it').toMatch(/^data: \S+$/)
    expect(written).not.toBe(renamed)
    const after = bootOf((await page(port, '/')).text())
    expect((await ask(port, `/${configOf((await ask(port, `/${after}`)).text()).main.url}`)).text()).toContain('console.log("written in place")')
    stream.close()
  })

  it('says what is wrong when the main process cannot be bundled after an edit, and holds the pages behind the boot before it', async () => {
    const { run, dir, port } = await startDevToy()
    const before = bootOf((await page(port, '/')).text())
    writeFileSync(join(dir, 'main.js'), "require('node:quic').listen()\n")
    await until('the problem is said', () => run.out.some((line) => line.startsWith('problem main.js:1:')))
    expect(bootOf((await page(port, '/')).text())).toBe(before)
    expect((await ask(port, `/${before}`)).status).toBe(200)
  })

  it('ends the dev server and everything it started when it closes', async () => {
    const { run, dir } = await startDevToy()
    const pid = Number(readFileSync(join(dir, 'dev-server.pid'), 'utf8'))
    expect(() => process.kill(pid, 0)).not.toThrow()
    expect(await run.stop()).toBe(0)
    expect(() => process.kill(pid, 0), 'the dev server is gone').toThrow()
  })

  it('says so when the dev server ends while start runs', async () => {
    const { run, dir } = await startDevToy()
    process.kill(Number(readFileSync(join(dir, 'dev-server.pid'), 'utf8')), 'SIGTERM')
    // The shell the command runs in reports the end of the program it started as its own exit, 128 and the signal's number, unless it became that program.
    // Windows has no signals: there `kill` ends the program with the code 1, which the shell reports as its own.
    const lines = (process.platform === 'win32' ? [1] : ['SIGTERM', 143]).map((how) => words.findingLine({ level: 'problem', file: 'orivon.json', what: words.electronStartGone('node dev-server.js', how) }))
    await until('the end of the dev server is said', () => run.out.some((line) => lines.includes(line)))
  })

  it('says so and starts nothing when the dev server ends before it prints where it serves', async () => {
    const project = toyProject({ ...DEV_TOY, 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html', start: 'node -e "process.exit(3)"' } }) })
    const run = await start(project.dir, [], {}, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
    expect(await run.done).toBe(1)
    expect(run.out).toContain(words.findingLine({ level: 'problem', file: 'orivon.json', what: words.electronStartEnded('node -e "process.exit(3)"', 3) }))
    const tried = words.startOwnCommand('app-no-build')
    expect(run.out.filter((line) => line === tried[0]), 'said as the command is run, and again below why it ended').toHaveLength(2)
    expect(run.out.slice(-2)).toEqual(tried)
  })

  it('names the page the dev server does not answer', async () => {
    const project = toyProject({ ...DEV_TOY, 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'missing.html', start: 'node dev-server.js' } }) })
    const run = await start(project.dir, [], {}, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
    expect(await run.done).toBe(1)
    const said = run.out.map((line) => line.replace(/127\.0\.0\.1:\d+/, '127.0.0.1:1'))
    expect(said).toContain(words.findingLine({ level: 'problem', file: 'orivon.json', what: words.electronStartNoPage('missing.html', 'http://127.0.0.1:1/missing.html', 404) }))
  })
})

describe('a project file with an electron block and a start of its own', () => {
  it('is a problem that names electron.start, the key an app\'s dev server goes in', () => {
    const project = toyProject()
    writeFileSync(join(project.dir, 'orivon.json'), JSON.stringify({ electron: { main: 'main.js', page: 'index.html' }, start: { command: 'vite', url: 'http://localhost:5173' } }))
    const loaded = loadProject(project.dir)
    expect(loaded.project).toBeUndefined()
    expect(loaded.findings.map((finding) => finding.what)).toEqual([words.electronTopStart])
  })
})
