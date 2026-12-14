// `start` in a project its framework serves, with an adapter of the test's own in place of the framework's: what is printed
// and in which order, the manifest served from what the source needs, and an edit read again.
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AdapterFailure } from '../src/adapters/failure.ts'
import type { Adapter } from '../src/adapters/types.ts'
import { supportReportLines } from '../src/commands/site-report.ts'
import { problem } from '../src/findings.ts'
import { detectionOf } from '../src/manifest/compose.ts'
import { loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { folderOf } from './adapter-support.ts'
import { listens, start } from './dev-site-support.ts'

const PAGE = '<!doctype html>\n<html><head><title>t</title></head><body><script type="module" src="./main.js"></script></body></html>\n'
const KEEPS_FILES = "import { writeFile } from 'node:fs/promises'\nawait writeFile('notes.txt', 'a')\n"
const LISTENS_TOO = `${KEEPS_FILES}import http from 'node:http'\nhttp.createServer().listen(8080)\n`
const FS_ROW = /^ {2}fs +keep files in a private folder +main\.js:1$/
const LISTEN_ROW = /^ {2}net\.tcp\.listen\.network 8080 +accept connections from the local network +main\.js:4$/

/** The lines of the Node and Electron support report for the project in `root`, as `start` prints them after its Permissions block. */
const reportOf = async (root: string): Promise<string[]> => supportReportLines(await detectionOf(loadProject(root).project as Project))

const site = (main = KEEPS_FILES): string => folderOf({
  'orivon.json': '{ "framework": "html" }',
  'package.json': '{ "name": "acme-shop", "version": "1.0.0" }',
  'index.html': PAGE,
  'main.js': main
})

/** An adapter that serves one page from a server of its own, and says what it was asked. */
function servingAdapter (): Adapter & { asked: string[], closed: number, port: number } {
  const adapter: Adapter & { asked: string[], closed: number, port: number } = {
    id: 'static',
    asked: [],
    closed: 0,
    port: 0,
    async start (ctx) {
      adapter.asked.push(`${ctx.mode} ${ctx.project.dir} ${ctx.shim === '' ? 'no shim' : 'shim'}`)
      const server = createServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(PAGE)
      })
      await new Promise<void>((done) => { server.listen(0, '127.0.0.1', () => { done() }) })
      adapter.port = (server.address() as { port: number }).port
      return {
        upstream: `http://127.0.0.1:${String(adapter.port)}`,
        close: () => new Promise<void>((done) => { adapter.closed += 1; server.close(() => { done() }); server.closeAllConnections() })
      }
    },
    build: () => Promise.reject(new Error('not asked to build'))
  }
  return adapter
}

const manifestAt = async (port: number | undefined): Promise<{ status: number, manifest: Record<string, unknown> | undefined }> => {
  const answer = await fetch(`http://127.0.0.1:${String(port)}/.well-known/orivon.json`)
  return { status: answer.status, manifest: answer.status === 200 ? await answer.json() as Record<string, unknown> : undefined }
}

/** Asks for the manifest until `settled` takes it. */
async function manifestOnce (port: number | undefined, settled: (found: Awaited<ReturnType<typeof manifestAt>>) => boolean): Promise<Awaited<ReturnType<typeof manifestAt>>> {
  for (;;) {
    const found = await manifestAt(port)
    if (settled(found)) return found
    await new Promise((done) => setTimeout(done, 20))
  }
}

describe('start in a project its framework serves', () => {
  it('prints what the source needs, starts the project through its adapter and says where to open it, alone on its line', async () => {
    const root = site()
    const adapter = servingAdapter()
    const run = await start(root, [], { adapter, quietMs: 20 })
    const ready = words.startReady(`http://127.0.0.1:${String(run.port)}`)
    expect(ready).toMatch(/^Web3site ready: open http:\/\/127\.0\.0\.1:\d+ in Orivon$/)
    expect(await run.line((line) => line === ready)).toBe(ready)
    const report = await reportOf(root)
    expect(report.length).toBeGreaterThan(0)
    expect(run.out).toEqual(['Permissions', expect.stringMatching(FS_ROW), ...report, ready])
    expect(adapter.asked).toEqual([`start ${root} shim`])
    const page = await fetch(`http://127.0.0.1:${String(run.port)}/`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('main.js')
    expect(await run.stop()).toBe(0)
    expect(adapter.closed).toBe(1)
    expect(await listens(run.port as number)).toBe(false)
  })

  it('serves the manifest it works out, and after an edit the one the source needs now, saying the block again only when it changed', async () => {
    const root = site()
    const run = await start(root, [], { adapter: servingAdapter(), quietMs: 20 })
    const first = await manifestAt(run.port)
    expect(first.manifest).toMatchObject({ id: 'acme-shop', name: 'acme-shop', version: '1.0.0', capabilities: { fs: expect.anything() } })
    expect(first.manifest?.['capabilities']).not.toHaveProperty('net')

    writeFileSync(join(root, 'main.js'), LISTENS_TOO)
    expect(await run.line((line) => LISTEN_ROW.test(line))).toMatch(LISTEN_ROW)
    const second = await manifestOnce(run.port, (found) => (found.manifest?.['capabilities'] as { net?: unknown } | undefined)?.net !== undefined)
    expect(second.manifest).toMatchObject({ capabilities: { net: { tcp: { listen: { network: ['8080'] } } } } })
    expect(run.out.filter((line) => line === 'Permissions')).toHaveLength(2)

    writeFileSync(join(root, 'notes.md'), 'an edit that changes nothing the source needs\n')
    writeFileSync(join(root, 'orivon.json'), '{ "framework": "html", "name": "Shop" }')
    const third = await manifestOnce(run.port, (found) => found.manifest?.['name'] === 'Shop')
    expect(third.manifest).toMatchObject({ name: 'Shop', capabilities: { net: { tcp: { listen: { network: ['8080'] } } } } })
    expect(run.out.filter((line) => line === 'Permissions')).toHaveLength(2)
    expect(run.out.filter((line) => line.startsWith('Web3site ready'))).toHaveLength(1)
  })

  it('serves no manifest while orivon.json is refused, and the one it gives again once it reads', async () => {
    const root = site()
    const run = await start(root, [], { adapter: servingAdapter(), quietMs: 20 })
    const file = readFileSync(join(root, 'orivon.json'), 'utf8')
    writeFileSync(join(root, 'orivon.json'), '{ "framework": ')
    expect((await manifestOnce(run.port, (found) => found.status !== 200)).status).toBe(404)
    writeFileSync(join(root, 'orivon.json'), file)
    expect((await manifestOnce(run.port, (found) => found.status === 200)).manifest).toMatchObject({ id: 'acme-shop' })
  })

  it('prints what the adapter could not start the project for, and ends', async () => {
    const failing: Adapter = { id: 'static', start: () => Promise.reject(new AdapterFailure([problem('src/main.js', words.adaptersUnmapped('node:cluster'))])), build: () => Promise.reject(new Error('never')) }
    const run = await start(site(), [], { adapter: failing })
    expect(await run.done).toBe(1)
    expect(run.port).toBeUndefined()
    expect(run.out.at(-1)).toBe("problem src/main.js: 'node:cluster' is a Node builtin the Orivon shim has no module for")
    expect(run.out.some((line) => line.startsWith('Web3site ready'))).toBe(false)
  })

  it('stops before it starts anything when the manifest cannot be composed', async () => {
    const root = folderOf({ 'orivon.json': '{ "framework": "html", "version": "one" }', 'index.html': PAGE, 'main.js': KEEPS_FILES })
    const adapter = servingAdapter()
    const run = await start(root, [], { adapter })
    expect(await run.done).toBe(1)
    expect(run.out).toContain(words.findingLine(problem('orivon.json', words.versionNotSemver('one'))))
    expect(adapter.asked).toEqual([])
  })

  it('refuses the switches of a folder and of a project whose own command is its dev server', async () => {
    for (const flag of ['--no-run', '--no-watch', '--recipe']) {
      const adapter = servingAdapter()
      const run = await start(site(), [flag], { adapter })
      expect(await run.done, flag).toBe(2)
      expect(run.err, flag).toEqual([words.usageError(flag === '--no-run' ? words.startFlagNotHere(flag) : words.devFlagWithBuild(flag))])
      expect(adapter.asked).toEqual([])
    }
  })
})
