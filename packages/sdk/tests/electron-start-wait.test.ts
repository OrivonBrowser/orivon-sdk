// `start` for the toy Electron app, both ways (made by the adapter, and served by a dev server of its own), with the real shim: an
// app's code needs its permissions, so each page waits for the grant as the built page does. The visitor page's two tags stand ahead
// of the boot and of every held script, in the order `build` gives: the link to the manifest, the two tags, the boot, the scripts.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { readPage } from '../src/bundle/page-read.ts'
import { HELD_TYPE } from '../src/electron/page-hold.ts'
import { loadPage } from '../../site/tests/gate-dom.ts'
import { sharedCore } from '../../site/tests/gate-harness.ts'
import { run as cli } from './bundle-support.ts'
import { ENV, start } from './dev-site-support.ts'
import { ask, page } from './dev-proxy-support.ts'
import { BOOT_TAG, startDevToy } from './electron-dev-support.ts'
import { SHIM_BOOTS, toyProject } from './electron-support.ts'
import { SHIM } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const WAIT_TAG = '<script src="/orivon-start/wait/reload.js">'
const RELOAD = '<script src="/orivon-start/reload.js">'
const GATE_TAGS = ['<script src="orivon-gate/core.js">', '<script src="orivon-gate/gate.js" data-wait="grant">']
const GATE_WORDS = sharedCore().WORDS as Record<string, string>

/** Every script tag of a page, in the order the page writes them. */
const tagsOf = (text: string): string[] => [...text.matchAll(/<script\b[^>]*>/g)].map((found) => found[0])

/** Where the link to the manifest and the first script stand: the link first. */
function linkFirst (text: string): void {
  const link = text.indexOf('<link rel="orivon-manifest"')
  expect(link).toBeGreaterThan(-1)
  expect(link).toBeLessThan(text.indexOf('<script'))
}

/** The gate's two scripts as `port` serves them, run on the tag the page carries, in Orivon before the grant and after it. */
async function gateRuns (port: number, text: string): Promise<void> {
  const second = readPage(text).elements.find((element) => element.name === 'script' && (element.attrs.get('src') ?? '').endsWith('orivon-gate/gate.js'))
  const data = Object.fromEntries([...(second?.attrs ?? [])].filter(([name]) => name.startsWith('data-')).map(([name, value]) => [name.slice(5), value]))
  const sources = { coreSource: (await ask(port, '/orivon-gate/core.js')).text(), gateSource: (await ask(port, '/orivon-gate/gate.js')).text() }
  vi.useFakeTimers()
  try {
    const before = loadPage({ address: `http://127.0.0.1:${String(port)}/`, data, inOrivon: true, ...sources })
    before.settle()
    expect(before.world.log.filter((entry) => entry === 'write'), 'the parser is held ahead of the boot: the main process does not start before the grant').toHaveLength(1)
    expect(before.world.errors).toEqual([])
    expect(before.all().find((node) => node.getAttribute('class') === 'title')?.textContent).toBe(GATE_WORDS['waiting'])
    const granted = loadPage({ address: `http://127.0.0.1:${String(port)}/`, data, inOrivon: true, process: true, ...sources })
    granted.settle()
    expect(granted.host(), 'with the grant the page runs: the boot, then the held scripts').toBeUndefined()
  } finally {
    vi.useRealTimers()
  }
}

describe.skipIf(!SHIM_BOOTS)('start for an Electron app waits for its permissions as its built page does', () => {
  it('made by the adapter: the link to the manifest, the script that reloads a waiting page, the two tags, the reload script, the boot, then the held scripts', async () => {
    const project = toyProject()
    const run = await start(project.dir, [], {}, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
    await Promise.race([run.line((line) => line.startsWith('Web3site ready')), run.done.then((code) => { throw new Error(`start ended with ${String(code)}: ${run.out.join(' | ')}`) })])
    const port = run.port ?? 0
    const text = (await page(port, '/')).text()
    const tags = tagsOf(text)
    expect(tags.slice(0, 4)).toEqual([WAIT_TAG, ...GATE_TAGS, RELOAD])
    expect(tags[4]).toMatch(BOOT_TAG)
    expect(tags.slice(5).length).toBeGreaterThan(0)
    expect(tags.slice(5).every((tag) => tag.includes(`type="${HELD_TYPE}"`)), tags.join(' ')).toBe(true)
    linkFirst(text)
    await gateRuns(port, text)
    expect(await run.stop()).toBe(0)

    // The same app built: the same tags in the same order, without what only `start` places.
    const built = await cli(project.dir, { ...ENV, ORIVON_SHIM_ROOT: SHIM }, 'build')
    expect(built.code, built.out.join(' | ')).toBe(0)
    const builtText = readFileSync(join(project.outDir, 'index.html'), 'utf8')
    const builtTags = tagsOf(builtText)
    expect(builtTags.slice(0, 2)).toEqual(GATE_TAGS)
    expect(builtTags[2]).toMatch(BOOT_TAG)
    expect(builtTags.slice(3).every((tag) => tag.includes(`type="${HELD_TYPE}"`)), builtTags.join(' ')).toBe(true)
    expect(tags.filter((tag) => tag !== WAIT_TAG && tag !== RELOAD).map((tag) => tag.replace(/boot\.[0-9a-f]{8}/, 'boot.<hash>')), 'what start serves is what build writes, with the two scripts that reload a page added').toEqual(builtTags.map((tag) => tag.replace(/boot\.[0-9a-f]{8}/, 'boot.<hash>')))
    linkFirst(builtText)
  })

  it('served by a dev server of its own: the same order, on the page the dev server answers', async () => {
    const { port } = await startDevToy()
    const text = (await page(port, '/')).text()
    const tags = tagsOf(text)
    expect(tags.slice(0, 4)).toEqual([WAIT_TAG, ...GATE_TAGS, RELOAD])
    expect(tags[4]).toMatch(BOOT_TAG)
    expect(tags.slice(5).length).toBeGreaterThan(0)
    expect(tags.slice(5).every((tag) => tag.includes(`type="${HELD_TYPE}"`)), tags.join(' ')).toBe(true)
    linkFirst(text)
    await gateRuns(port, text)

    const about = (await page(port, '/about.html')).text()
    expect(tagsOf(about), 'a page the list does not name has no boot, and waits all the same: its scripts are the site\'s').toEqual([WAIT_TAG, ...GATE_TAGS, '<script src="classic.js">'])
  })
})
