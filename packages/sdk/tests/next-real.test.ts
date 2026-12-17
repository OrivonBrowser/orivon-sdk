// What `withOrivon` and the Next.js adapter do with the real Next.js and the real shim: a page whose client component imports
// `node:http`, `node:fs/promises` and `node:events`, names the global `Buffer`, and imports a CommonJS package that requires
// `events` and `path`. Under Turbopack (the SDK's `build` and `start`, which run Next's default) and under webpack (Next run
// with `--webpack`), in a build and in the dev server: one copy of the shim, none of Next's own stand-ins, no `require()` left.
// A page that imports every Node built-in of the shim builds under both, and one that imports `electron` has the shim's module
// in the page and its stand-in on the server.
// It runs where the environment names a shim that is built (`ORIVON_SHIM_ROOT`) and a `node_modules` that holds next, react
// and react-dom (`ORIVON_SDK_FIXTURE_MODULES`), and is skipped elsewhere. Each project is made beside that `node_modules`, and its
// configuration names the folder that holds them as Turbopack's root: Turbopack reads no file outside its root, and Next takes
// as the root the folder of the outermost lock file or workspace file above the project that is below the home folder and inside
// the project's git repository (`findRootDirAndLockFiles`, `next/dist/lib/find-root.js`), or the project's own folder where there
// is none, which holds none of the packages. Each project is removed when the tests end.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { LINKS_FOLDER } from '../src/adapters/next-links.ts'
import { shimModules } from '../src/adapters/shim-modules.ts'
import { systemKiller, taskkillCommand } from '../src/dev/tree-end.ts'
import * as words from '../src/words.ts'
import { FIXTURE_MODULES_VARIABLE, builtShim } from './adapter-support.ts'
import { run } from './bundle-support.ts'
import { start, unusedPort } from './dev-site-support.ts'

// Next.js sends nothing of these runs to its makers.
process.env['NEXT_TELEMETRY_DISABLED'] = '1'

const PACKAGES = ['next', 'react', 'react-dom']
/** The `node_modules` the environment names, when it holds Next.js and React; undefined otherwise. */
function nextModules (): string | undefined {
  const named = process.env[FIXTURE_MODULES_VARIABLE]
  return named !== undefined && named !== '' && PACKAGES.every((name) => existsSync(join(named, name, 'package.json'))) ? realpathSync(named) : undefined
}

const shim = builtShim()
const modules = nextModules()
const version = modules === undefined ? '' : (JSON.parse(readFileSync(join(modules, 'next/package.json'), 'utf8')) as { version: string }).version
/** Turbopack is what `next dev` and `next build` run with no flag from Next.js 16 on, and `--webpack` chooses the other. */
const recent = Number(version.split('.')[0]) >= 16
const missing = [
  shim === undefined ? 'no built shim: set ORIVON_SHIM_ROOT' : '',
  modules === undefined ? `no Next.js and React: set ${FIXTURE_MODULES_VARIABLE}` : recent ? '' : `Next.js ${version} is older than 16`
].filter((why) => why !== '').join('; ')

const WITH_ORIVON = pathToFileURL(fileURLToPath(new URL('../src/adapters/next-config.ts', import.meta.url))).href
const CONFIG = `import { withOrivon } from ${JSON.stringify(WITH_ORIVON)}\n\nexport default withOrivon({ output: 'export', images: { unoptimized: true }, generateBuildId: () => 'fixture', turbopack: { root: ${JSON.stringify(dirname(modules ?? ''))} } })\n`
const LAYOUT = 'export default function RootLayout({ children }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  )\n}\n'
const PAGE_MARK = 'NEXT-FIXTURE-PAGE'
const DEP_MARK = 'CJS-DEP-MARK'
const page = (builtIn = 'node:http'): string => `'use client'

import { useEffect, useState } from 'react'
import http from '${builtIn}'
import { readFile } from 'node:fs/promises'
import { EventEmitter } from 'node:events'
import dep from 'cjs-dep'

export default function Page() {
  const [said, setSaid] = useState('')

  useEffect(() => {
    const emitter = new EventEmitter()
    emitter.on('said', setSaid)
    const server = http.createServer((request, response) => {
      response.end(Buffer.from(String(request.url)))
    })
    server.listen(8080, '127.0.0.1')
    readFile('note.txt', 'utf8').then((text) => emitter.emit('said', dep.join(text)), () => emitter.emit('said', dep.made()))
    return () => {
      server.close()
    }
  }, [])

  return <p>${PAGE_MARK} {said}</p>
}
`
const DEP = `'use strict'
const EventEmitter = require('events')
const path = require('path')
module.exports = { join: (...parts) => path.join('${DEP_MARK}', ...parts), made: () => String(new EventEmitter() instanceof EventEmitter) }
`
// The Electron example of the Web3sites page, as its Next.js variant writes it.
const ELECTRON_PAGE = `'use client'

import { useState } from 'react'
import { clipboard, dialog } from 'electron'
import { readFile } from 'node:fs/promises'

export default function Page() {
  const [text, setText] = useState('')

  async function open() {
    const picked = await dialog.showOpenDialog({ properties: ['openFile'] })
    if (!picked.canceled) setText(await readFile(picked.filePaths[0], 'utf8'))
  }

  return (
    <>
      <button onClick={open}>Open a file</button>
      <button onClick={() => clipboard.writeText(text)}>Copy</button>
      <pre>{text}</pre>
    </>
  )
}
`
const FILES: Readonly<Record<string, string>> = {
  'orivon.json': '{ "framework": "next" }\n',
  'package.json': '{ "name": "next-fixture", "version": "1.0.0", "private": true }\n',
  'next.config.mjs': CONFIG,
  'app/layout.jsx': LAYOUT,
  'app/page.jsx': page(),
  'node_modules/cjs-dep/package.json': '{ "name": "cjs-dep", "version": "1.0.0", "main": "index.js" }\n',
  'node_modules/cjs-dep/index.js': DEP
}

// What tells one copy, and whose: a sentence the events module of the shim and Next's stand-in for it both carry, one the two
// path modules both carry, a name only the shim's events has, and one only Next's stand-in for http has.
const EVENTS_MARK = 'Unhandled error.'
const PATH_MARK = 'Path must be a string. Received'
const SHIM_EVENTS = 'getEventListeners'
const STAND_IN_HTTP = 'moz-chunked-arraybuffer'
// A sentence only the shim's Electron module says, and one only its stand-in for a server render says. That module imports an
// address it only knows when it runs: Turbopack builds it when the import carries the comment that leaves one alone, and
// stops on it otherwise.
const SHIM_ELECTRON = 'clipboard.writeText: the browser refused the copy'
const SERVER_ELECTRON = 'this is a server render'
const LEFT_ALONE = 'turbopackIgnore: true'
const STAND_IN_PATHS = /next\/dist\/compiled\/(?:stream-http|events|path-browserify|buffer)\//
const REQUIRE_LEFT = /\b(?:__)?require\(\\?["'](?:node:)?(?:fs|fs\/promises|http|events|path|buffer)\\?["']\)/

const made: string[] = []
afterAll(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true })
})

/** A project of `files` in a new folder beside the `node_modules` of the environment, which it reads its packages from. */
function fixtureProject (files: Readonly<Record<string, string>> = FILES): string {
  const root = mkdtempSync(join(dirname(modules as string), 'orivon-sdk-next-'))
  made.push(root)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

const count = (text: string, part: string): number => text.split(part).length - 1
const scriptsUnder = (folder: string): string => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js')).map((name) => readFileSync(join(folder, name), 'utf8')).join('\n')
const hashOf = (out: readonly string[]): string | undefined => out.map((line) => /sha256:[0-9a-f]{64}/.exec(line)?.[0]).find((found) => found !== undefined)

/** Next's own program run in `project` with `args`: its exit code and what it wrote. */
function next (project: string, args: readonly string[], mode: 'development' | 'production'): Promise<{ code: number | null, text: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(modules as string, 'next/dist/bin/next'), ...args], { cwd: project, env: { ...process.env, NODE_ENV: mode, ORIVON_SHIM_ROOT: shim as string }, stdio: ['ignore', 'pipe', 'pipe'] })
    let text = ''
    child.stdout.on('data', (chunk: Buffer) => { text += chunk.toString() })
    child.stderr.on('data', (chunk: Buffer) => { text += chunk.toString() })
    child.once('close', (code) => { resolve({ code, text }) })
  })
}

/** Every script the page at `origin` loads, as the dev server gives them: the ones its HTML names and the ones its payload names. */
async function clientCode (origin: string): Promise<string> {
  const html = await (await fetch(`${origin}/`)).text()
  const paths = new Set<string>()
  for (const found of html.matchAll(/(?:\/_next\/)?static\/chunks\/[^"'\\\s<>]+?\.js/g)) paths.add(found[0].startsWith('/') ? found[0] : `/_next/${found[0]}`)
  const texts = await Promise.all([...paths].map(async (path) => {
    const answer = await fetch(`${origin}${path}`)
    return answer.ok ? await answer.text() : ''
  }))
  return texts.join('\n')
}

/** The status the server at `port` answers a request to open a socket at `path` with, sent from a page of `origin`. */
function upgrade (port: number, path: string, origin: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const asked = request({ host: '127.0.0.1', port, path, headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': randomBytes(16).toString('base64'), Origin: origin } })
    asked.once('upgrade', (answer, socket) => { socket.destroy(); resolve(answer.statusCode ?? 0) })
    asked.once('response', (answer) => { answer.resume(); resolve(answer.statusCode ?? 0) })
    asked.once('error', reject)
    asked.setTimeout(5000, () => { asked.destroy(); resolve(0) })
    asked.end()
  })
}

describe.skipIf(missing !== '')(`a Next.js project with the real shim (${missing === '' ? `Next.js ${version}` : missing})`, () => {
  const env = { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: shim as string }
  const own = (): string => {
    const folder = join(shim as string, 'dist/chunks')
    const notices = shimModules(shim as string).noticesOf(readdirSync(folder).map((name) => join(folder, name))).filter((notice) => notice.includes('@orivon/shim'))
    expect(notices).toHaveLength(1)
    return notices[0] as string
  }

  /** One copy of the shim's modules, the shim's own and none of Next's, and no `require()` of a built-in left, in `code`. */
  function holdsTheShim (code: string, how: string): void {
    expect(code, how).toContain(PAGE_MARK)
    expect(code, how).toContain(DEP_MARK)
    expect(count(code, EVENTS_MARK), `${how}: one copy of events`).toBe(1)
    expect(count(code, PATH_MARK), `${how}: one copy of path`).toBe(1)
    expect(code, `${how}: the events module is the shim's`).toContain(SHIM_EVENTS)
    expect(code, `${how}: no stand-in for http`).not.toContain(STAND_IN_HTTP)
    expect(code, `${how}: no require() left`).not.toMatch(REQUIRE_LEFT)
  }

  it('reads the marks from files that carry them as it says', () => {
    const standIn = (name: string): string => readFileSync(join(modules as string, 'next/dist/compiled', name), 'utf8')
    const shimEvents = `${scriptsUnder(join(shim as string, 'dist/chunks'))}\n${readFileSync(join(shim as string, 'dist/node/events.js'), 'utf8')}`
    expect(standIn('events/events.js')).toContain(EVENTS_MARK)
    expect(standIn('events/events.js')).not.toContain(SHIM_EVENTS)
    expect(standIn('path-browserify/index.js')).toContain(PATH_MARK)
    expect(standIn('stream-http/index.js')).toContain(STAND_IN_HTTP)
    for (const mark of [EVENTS_MARK, PATH_MARK, SHIM_EVENTS]) expect(shimEvents, mark).toContain(mark)
    expect(shimEvents).not.toContain(STAND_IN_HTTP)
  })

  it('builds under Turbopack through the SDK: the shim once, its notice kept, and the same bytes from a second build', async () => {
    const root = fixtureProject()
    const built = await run(root, env, 'build')
    expect(built.err).toEqual([])
    expect(built.code, built.out.join('\n')).toBe(0)
    expect(built.out).toContain(`> Next.js ${version} build`)
    expect(built.out.some((line) => line.includes('(Turbopack)'))).toBe(true)
    const code = scriptsUnder(join(root, 'dist/_next'))
    holdsTheShim(code, 'Turbopack build')
    expect(count(code, own()), 'the notice a minifier would drop').toBe(1)
    expect(existsSync(join(root, 'dist/index.html'))).toBe(true)
    expect(existsSync(join(root, 'out'))).toBe(false)
    expect(existsSync(join(root, LINKS_FOLDER, 'node/http.cjs'))).toBe(true)

    const again = await run(root, env, 'build')
    expect(again.code, again.out.join('\n')).toBe(0)
    expect(hashOf(built.out)).toBeDefined()
    expect(hashOf(again.out)).toBe(hashOf(built.out))
  }, 300_000)

  it('builds under webpack: the shim once and its notice kept', async () => {
    const root = fixtureProject()
    const built = await next(root, ['build', '--webpack'], 'production')
    expect(built.code, built.text).toBe(0)
    const code = scriptsUnder(join(root, 'out/_next'))
    holdsTheShim(code, 'webpack build')
    expect(count(code, own()), 'the notice a minifier would drop').toBe(1)
  }, 300_000)

  it('starts under Turbopack through the SDK: the page and its scripts through the proxy, the shim behind each built-in, and the socket Next reloads over', async () => {
    const root = fixtureProject()
    const running = await start(root, [], { quietMs: 50 }, { env })
    const ready = await Promise.race([running.line((line) => line.startsWith('Web3site ready')), running.done.then((code) => `ended with ${String(code)}: ${running.out.join(' | ')}`)])
    expect(ready).toBe(`Web3site ready: open http://127.0.0.1:${String(running.port)} in Orivon`)
    const at = `http://127.0.0.1:${String(running.port)}`
    expect((await fetch(`${at}/`)).status).toBe(200)
    const code = await clientCode(at)
    holdsTheShim(code, 'Turbopack dev')
    for (const name of ['http', 'events', 'path', 'buffer', 'fs/promises']) expect(code, name).toContain(`${LINKS_FOLDER}/node/${name}.cjs`)
    expect(code).not.toMatch(STAND_IN_PATHS)
    expect(code).toContain(own())
    const opened = await Promise.all(['/_next/hmr', '/_next/webpack-hmr'].map((path) => upgrade(running.port as number, path, at)))
    expect(opened).toContain(101)
    expect(running.out.filter((line) => line.includes('- Local:'))).toEqual([])
    expect(await running.stop()).toBe(0)
  }, 300_000)

  it('serves under webpack: the shim behind each built-in, with none of Next\'s stand-ins', async () => {
    const root = fixtureProject()
    const port = await unusedPort()
    const child = spawn(process.execPath, [join(modules as string, 'next/dist/bin/next'), 'dev', '--webpack', '-H', '127.0.0.1', '-p', String(port)], { cwd: root, env: { ...process.env, NODE_ENV: 'development', ORIVON_SHIM_ROOT: shim as string }, stdio: 'ignore', detached: true })
    const ended = new Promise<void>((resolve) => { child.once('exit', () => { resolve() }) })
    try {
      const at = `http://127.0.0.1:${String(port)}`
      for (let answered = false; !answered;) {
        answered = await fetch(`${at}/`).then((answer) => answer.status === 200, () => false)
        if (!answered) await new Promise((resolve) => setTimeout(resolve, 200))
      }
      const code = await clientCode(at)
      holdsTheShim(code, 'webpack dev')
      for (const name of ['http', 'events', 'path', 'buffer', 'fs/promises']) expect(code, name).toContain(`${LINKS_FOLDER}/node/${name}.cjs`)
      expect(code).not.toMatch(STAND_IN_PATHS)
      expect(code).toContain(own())
    } finally {
      // Next's server is a child of the program started here. Linux and macOS end the group by its negative id; Windows has no
      // groups, and there taskkill ends the tree, as `start` ends a dev server.
      if (child.pid !== undefined && process.platform === 'win32') {
        const { file, args } = taskkillCommand(child.pid, process.env)
        await systemKiller.run(file, args)
      } else if (child.pid !== undefined) {
        process.kill(-child.pid, 'SIGKILL')
      }
      await ended
    }
  }, 300_000)

  it('stops a build on a built-in the shim has no module for, under either bundler, by name', async () => {
    const files = { ...FILES, 'app/page.jsx': page('node:cluster') }
    const built = await run(fixtureProject(files), env, 'build')
    expect(built.code).toBe(1)
    expect(built.out.at(-1)).toBe(words.findingLine({ level: 'problem', file: 'app/page.jsx', what: words.adaptersUnmapped('node:cluster') }))

    const direct = await next(fixtureProject(files), ['build', '--webpack'], 'production')
    expect(direct.code).toBe(1)
    expect(direct.text).toContain(words.adaptersUnmapped('node:cluster'))
    expect(direct.text).toContain('./app/page.jsx')
  }, 300_000)

  it('builds a page that imports every Node built-in the shim has a module for, under either bundler', async () => {
    const names = shimModules(shim as string).specifiers.filter((name) => name.startsWith('node:'))
    expect(names.length).toBeGreaterThan(30)
    const every = `'use client'\n\nimport { useEffect, useState } from 'react'\n${names.map((name, at) => `import * as m${String(at)} from '${name}'`).join('\n')}\n\nconst all = [${names.map((_name, at) => `m${String(at)}`).join(', ')}]\n\nexport default function Page() {\n  const [said, setSaid] = useState('')\n  useEffect(() => { setSaid(String(all.map((one) => Object.keys(one).length))) }, [])\n  return <p>${PAGE_MARK} {said}</p>\n}\n`
    const files = { ...FILES, 'app/page.jsx': every }
    const built = await run(fixtureProject(files), env, 'build')
    expect(built.code, built.out.join('\n')).toBe(0)
    const direct = await next(fixtureProject(files), ['build', '--webpack'], 'production')
    expect(direct.code, direct.text).toBe(0)
  }, 300_000)

  it('builds a page that imports electron: the shim\'s module in the page and its stand-in where Next.js renders the page on a server, under webpack, and under Turbopack when the shim marks the import Turbopack cannot follow', async () => {
    const files = { ...FILES, 'app/page.jsx': ELECTRON_PAGE }
    const module = readFileSync(join(shim as string, 'dist/electron/index.js'), 'utf8')
    expect(module).toContain(SHIM_ELECTRON)
    expect(readFileSync(join(shim as string, 'dist/ssr/electron.cjs'), 'utf8')).toContain(SERVER_ELECTRON)
    const holds = (root: string, site: string, how: string): void => {
      const inPage = scriptsUnder(join(root, site, '_next'))
      const onServer = scriptsUnder(join(root, '.next/server'))
      expect(inPage, `${how}: the page`).toContain(SHIM_ELECTRON)
      expect(inPage, `${how}: the page`).not.toContain(SERVER_ELECTRON)
      expect(onServer, `${how}: the server`).not.toContain(SHIM_ELECTRON)
      expect(onServer, `${how}: the server`).toMatch(/this is a server render|ssr\/electron\.cjs/)
    }

    const other = fixtureProject(files)
    const direct = await next(other, ['build', '--webpack'], 'production')
    expect(direct.code, direct.text).toBe(0)
    holds(other, 'out', 'webpack')

    const root = fixtureProject(files)
    const built = await run(root, env, 'build')
    if (module.includes(LEFT_ALONE)) {
      expect(built.code, built.out.join('\n')).toBe(0)
      holds(root, 'dist', 'Turbopack')
    } else {
      expect(built.code).toBe(1)
      expect(built.out.at(-1)).toContain(`problem ${LINKS_FOLDER}/shim/dist/electron/index.js: `)
      expect(built.out.at(-1)).toContain('Can\'t resolve (<dynamic>')
    }
  }, 300_000)

  it('ends a build with one finding for a route handler, which a static export has no server for', async () => {
    const root = fixtureProject({ ...FILES, 'app/api/hello/route.js': 'export async function GET(request) {\n  return Response.json({ asked: request.url })\n}\n' })
    const built = await run(root, env, 'build')
    expect(built.code).toBe(1)
    const findings = built.out.filter((line) => line.includes(words.adaptersFailed('Next.js', '')))
    expect(findings).toHaveLength(1)
    expect(findings[0]).toContain('"/api/hello"')
    expect(findings[0]).toContain('output: export')
    expect(existsSync(join(root, 'dist'))).toBe(false)
  }, 300_000)
})
