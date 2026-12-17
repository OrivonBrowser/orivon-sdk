// The first example of the documentation (a component that starts a web server from the page) under `start`, served by Vite's own
// dev server behind the proxy: the Vite this repository's own tools install, linked into a project made of the React template's page
// and entry and the example as the page prints it. The page Vite answers waits for the grant as the built page does: the visitor
// page's two tags stand ahead of Vite's client and of the site's entry, so in Orivon neither runs before the person has answered.
import { existsSync, mkdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { readPage } from '../src/bundle/page-read.ts'
import { visitorBytes, visitorTags } from '../src/bundle/visitor.ts'
import * as words from '../src/words.ts'
import { loadPage } from '../../site/tests/gate-dom.ts'
import { sharedCore } from '../../site/tests/gate-harness.ts'
import { folderOf } from './adapter-support.ts'
import { ENV, start } from './dev-site-support.ts'
import { pageOf, templateText } from './docs-pages-support.ts'
import { SHIM } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const VITE = join(REPO_ROOT, 'node_modules/vite')
const WAIT_SCRIPT = '/orivon-start/wait/reload.js'
const GATE_WORDS = sharedCore().WORDS as Record<string, string>
const docs = await pageOf('web3sites')
const FIRST = docs.fences.find((fence) => fence.variant?.example === 'FirstApp' && fence.variant.framework === 'react')
const FIRST_EXAMPLE = FIRST?.body ?? ''
const scripts = (page: string): string[] => readPage(page).elements.filter((element) => element.name === 'script' && element.attrs.has('src')).map((element) => element.attrs.get('src') as string)
/** The script the template's page names, from the site's root: its entry. */
const ENTRY = scripts(templateText('react', 'index.html')).map((address) => address.replace(/^\//, ''))

/** The React template's page and entry with the first example as its component, and this repository's Vite as the project's own. */
function firstSite (): string {
  const root = folderOf({
    'orivon.json': '{ "framework": "react" }\n',
    'package.json': '{ "name": "first-site", "version": "1.0.0", "type": "module" }\n',
    'index.html': templateText('react', 'index.html'),
    ...Object.fromEntries(ENTRY.map((file) => [file, templateText('react', file)])),
    [FIRST?.variant?.file ?? 'src/App.tsx']: FIRST_EXAMPLE
  })
  mkdirSync(join(root, 'node_modules'), { recursive: true })
  symlinkSync(VITE, join(root, 'node_modules/vite'), 'junction')
  return root
}

describe.skipIf(!existsSync(join(VITE, 'bin/vite.js')))('start for the first example of the documentation, served by Vite behind the proxy', () => {
  it('is the example the page prints: a component that listens on port 8080', () => {
    expect(FIRST_EXAMPLE).toContain("from 'node:http'")
    expect(FIRST_EXAMPLE).toContain('.listen(8080')
  })

  it('serves the page Vite answers with the visitor page\'s two tags, marked as waiting, ahead of Vite\'s client and of the site\'s entry, and the gate holds it in Orivon until the grant', async () => {
    const run = await start(firstSite(), [], { quietMs: 20 }, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
    await Promise.race([run.line((line) => line.startsWith('Web3site ready')), run.done.then((code) => { throw new Error(`start ended with ${String(code)}: ${run.out.join(' | ')}`) })])
    expect(run.out.slice(0, 2)).toEqual(['Permissions', expect.stringMatching(/^ {2}net\.tcp\.listen\.local 8080 +accept connections on this device +src\/App\.tsx:\d+$/)])
    const base = `http://127.0.0.1:${String(run.port)}`
    const page = await (await fetch(`${base}/`, { headers: { accept: 'text/html', 'sec-fetch-dest': 'document' } })).text()
    expect(ENTRY, 'the template\'s page names one script, its entry').toHaveLength(1)
    expect(scripts(page)).toEqual([WAIT_SCRIPT, 'orivon-gate/core.js', 'orivon-gate/gate.js', '/@vite/client', ...ENTRY.map((file) => `/${file}`)])
    expect(page).toContain(`<script src="${WAIT_SCRIPT}"></script>${visitorTags('', { mode: 'page', wait: true }, 'relative')}`)
    expect(page.indexOf('<link rel="orivon-manifest" href=".well-known/orivon.json">')).toBeGreaterThan(-1)
    expect(page.indexOf('<link rel="orivon-manifest" href=".well-known/orivon.json">')).toBeLessThan(page.indexOf(WAIT_SCRIPT))
    const manifest = await (await fetch(`${base}/.well-known/orivon.json`)).json() as { capabilities?: unknown }
    expect(manifest.capabilities, 'the manifest the page waits for is the one start serves').toMatchObject({ net: { tcp: { listen: { local: ['8080'] } } } })

    const sources = { coreSource: await (await fetch(`${base}/orivon-gate/core.js`)).text(), gateSource: await (await fetch(`${base}/orivon-gate/gate.js`)).text() }
    expect(sources.gateSource).toBe(visitorBytes('gate.js').toString('utf8'))
    vi.useFakeTimers()
    try {
      const before = loadPage({ address: `${base}/`, data: { wait: 'grant' }, inOrivon: true, ...sources })
      before.settle()
      expect(before.world.log.filter((entry) => entry === 'write'), 'the parser is held ahead of Vite\'s client and of the site\'s entry: neither runs, so the server the component starts is not asked for before the grant').toHaveLength(1)
      expect(before.world.errors).toEqual([])
      expect(before.all().find((node) => node.getAttribute('class') === 'title')?.textContent).toBe(GATE_WORDS['waiting'])
      const granted = loadPage({ address: `${base}/`, data: { wait: 'grant' }, inOrivon: true, process: true, ...sources })
      granted.settle()
      expect(granted.host()).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
    expect(run.out.filter((line) => line === words.startWaits)).toEqual([])
  })
})
