// What a person reads when the site's question is refused or dismissed, and what a new version, a server that serves
// only the gzip copy and a cut file do. ORIVON_LINUX_SITES names what sites.mjs wrote.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, truncateSync, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { pressCommand } from '../support/e2e-helpers.js'
import { answerQuestion } from '../support/question-support.js'
import { browser, closeElectronApp, delay, ISOLATING, open, SITES, viewAt, waitFor, type Browser } from './support.js'

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.gz': 'application/gzip', '.css': 'text/css' }
const report = (name: string, what: unknown): void => { console.log(`## ${name}: ${JSON.stringify(what)}`) }

interface Site { base: string, root: string, gone: Set<string>, hits: string[], args?: string[], close: () => void }

/** A copy of a built site, served so that a test can change its files, hide one or change the program's arguments. */
async function site (name: string): Promise<Site> {
  const root = mkdtempSync(join(tmpdir(), `life-${name}-`))
  cpSync(join(SITES, name, 'dist'), root, { recursive: true })
  const made: Site = { base: '', root, gone: new Set(), hits: [], close: () => {} }
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://x').pathname
    made.hits.push(path)
    const file = path.endsWith('/') ? `${path}index.html` : path
    if (made.gone.has(file) || !existsSync(join(root, file))) { response.writeHead(404, ISOLATING).end(); return }
    let bytes = readFileSync(join(root, file))
    if (file === '/orivon-linux/app.json' && made.args !== undefined) bytes = Buffer.from(JSON.stringify({ ...JSON.parse(bytes.toString()), args: made.args }))
    response.writeHead(200, { ...ISOLATING, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(bytes)
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  made.base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
  made.close = () => { server.close(); rmSync(root, { recursive: true, force: true }) }
  return made
}

/** The browser, one site, and the person's answer; `check` reads what came of it. */
async function visit (name: string, press: string | undefined, check: (on: Browser, site: Site, asked: string) => Promise<void>, prepare: (site: Site) => void = () => {}): Promise<void> {
  const served = await site(name)
  prepare(served)
  const on = await browser()
  on.app.context().on('dialog', () => {})
  try {
    const asked: { question?: string } = {}
    await open(on, served.base, asked, press)
    await delay(5000)
    await check(on, served, asked.question ?? '')
  } finally {
    served.close()
    await closeElectronApp(on.app)
  }
}

/** What the person reads in the tab, and what the program said. */
async function read (on: Browser, base: string): Promise<{ page: string, said: string[], errors: string[] }> {
  const page = await (await viewAt(on, `${base}/`)).evaluate(() => document.body.innerText)
  return { page: page.slice(0, 600), said: on.lines.filter((line) => !/^\[main\]/.test(line)).slice(-8), errors: on.errors.slice(-5) }
}

describe('what a refusal leaves the person', () => {
  for (const [name, part] of [['keep', 'fs'], ['dial', 'network']] as const) {
    it(`a refused ${part} is said`, async () => {
      await visit(name, 'Close', async (on, served, asked) => {
        const got = await read(on, served.base)
        report(`${part} refused`, { asked, ...got })
        expect(got.page.trim(), 'the tab says why nothing happens').not.toBe('')
      })
    }, 120_000)
  }
})

describe('the files of a site', () => {
  it('runs the new version after a reload', async () => {
    await visit('life', undefined, async (on, served) => {
      expect(await waitFor(() => on.lines.some((line) => /^tick 3$/m.test(line)), 20_000)).toBe(true)
      served.args = ['exit3']
      const from = on.lines.length
      await pressCommand(on.app, served.base, 'nav.reload')
      // A person who has not pressed into the program is not asked; one who has, leaves.
      await answerQuestion(on.app, 'Leave', 5_000).catch(() => {})
      const said = await waitFor(() => on.lines.slice(from).some((line) => /cannot go on/.test(line)), 30_000)
      report('new version', { said, got: await read(on, served.base), hits: served.hits.slice(-12), ticks: on.lines.slice(from).filter((line) => /tick/.test(line)).length })
      expect(said).toBe(true)
    })
  }, 150_000)

  // A program too large to serve as it is ("gzipOnly" of app.json) is fetched as its gzip copy.
  const gzipOnly = (served: Site): void => {
    const app = join(served.root, 'orivon-linux/app.json')
    writeFileSync(app, JSON.stringify({ ...JSON.parse(readFileSync(app, 'utf8')), gzipOnly: true }))
    rmSync(join(served.root, 'orivon-linux/app.wasm'))
  }

  it('runs from the gzip copy alone', async () => {
    await visit('life', undefined, async (on, served) => {
      const ran = await waitFor(() => on.lines.some((line) => /^tick 3$/m.test(line)), 30_000)
      report('gzip only', { ran, hits: served.hits.filter((hit) => /wasm/.test(hit)), ...await read(on, served.base) })
      expect(ran).toBe(true)
    }, gzipOnly)
  }, 150_000)

  it('says that a cut gzip copy is damaged', async () => {
    await visit('life', undefined, async (on, served) => {
      const got = await read(on, served.base)
      report('cut gzip', got)
      expect(got.page).toMatch(/damaged|not.*complete|could not|cannot|fail/i)
    }, (served) => {
      gzipOnly(served)
      truncateSync(join(served.root, 'orivon-linux/app.wasm.gz'), 2000)
    })
  }, 150_000)
})
