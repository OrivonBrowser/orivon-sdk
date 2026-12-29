// A program in a tab with a tunnel: what it dials leaves through the person's SOCKS5 proxy, and it draws and takes input as
// anywhere. The address dialled is one out in the world, which only the proxy answers here. A page served from this computer is
// never sent through a tunnel, so each site is installed as the browser keeps an app, under a name of its own.
import { afterAll, describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { startSocks5Fixture } from '../../src/broker/route/tests/socks5-fixture.test-helpers.js'
import type { Page } from 'playwright'
import { counting } from '../app-behaviours/tab-tunnel-support.js'
import { serveApp } from '../node-runtime/pinned-app.js'
import { clickAddressBarRetrying } from '../support/e2e-helpers.js'
import type { Manifest } from '../../src/contracts/index.js'
import { browser, closeElectronApp, colours, siteBuilt, SITES, viewAt, waitFor, type Browser } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

/** What sites.json's `dial` dials: an address out in the world, which only the proxy answers here. */
const HOST = '93.184.216.34'
const PORT = 47811

/** The built site as an installed app: its files pinned in the loader's cache, as the browser keeps one. */
async function installed (on: Browser, name: string, patterns: string[]): Promise<string> {
  const origin = `https://ui-${name}.orivon.test`
  const dist = join(SITES, name, 'dist')
  const files: Record<string, Uint8Array> = {}
  for (const path of readdirSync(dist, { recursive: true, encoding: 'utf8' })) {
    if (statSync(join(dist, path)).isFile() && path !== '.well-known/orivon.json') files[`/${path}`] = readFileSync(join(dist, path))
  }
  const manifest = JSON.parse(readFileSync(join(dist, '.well-known/orivon.json'), 'utf8')) as Manifest
  const served = await serveApp(on.app, origin, manifest, patterns.length === 0 ? null : 'tcp.connect', files, patterns)
  expect(served).toEqual({ granted: true, registered: true })
  return origin
}

async function show (on: Browser, origin: string): Promise<Page> {
  await clickAddressBarRetrying(on.chrome, `${origin}/`)
  return await viewAt(on, `${origin}/`)
}

/** As a person does: the tunnel button, then their proxy. The app loads again. */
async function throughMyProxy (on: Browser): Promise<void> {
  await on.chrome.click('#tunnel-btn')
  const popover = (): Page | undefined => on.app.windows().find((one) => one.url().includes('/site-info/') && !one.isClosed())
  expect(await waitFor(() => popover() !== undefined, 15_000), 'no tunnel list opened').toBe(true)
  await (popover() as Page).click('#tunnel-switch-socks5')
}

/** A browser whose person has a SOCKS5 proxy set, with no tunnel on yet. */
async function withProxy (port: number): Promise<Browser> {
  return await browser([], undefined, (folder) => {
    writeFileSync(join(folder, 'settings.json'), JSON.stringify({ version: 2, values: { 'network.route.proxy': `127.0.0.1:${String(port)}` } }))
  })
}

describe.skipIf(!siteBuilt('dial') || !siteBuilt('input'))('a program in a tab with a tunnel', () => {
  it('dials through the proxy once the person turns the tunnel on', async () => {
    const through = await counting()
    const socks = await startSocks5Fixture({ preferAuth: true, refuseUnmapped: true, names: { [`${HOST}:${String(PORT)}`]: { host: '127.0.0.1', port: through.port } } })
    const on = await withProxy(socks.port)
    try {
      await show(on, await installed(on, 'dial', [`${HOST}:${String(PORT)}`]))
      // Without the tunnel nothing answers for that address.
      expect(await waitFor(() => on.lines.some((line) => /ended with exit/.test(line)), 90_000), on.lines.join('\n')).toBe(true)
      expect(socks.requests.length).toBe(0)
      await throughMyProxy(on)
      expect(await waitFor(() => on.lines.some((line) => line === 'dial: answered hello'), 60_000), `asked of the proxy: ${JSON.stringify(socks.requests)}\n${on.lines.join('\n')}`).toBe(true)
      expect(socks.requests.filter((one) => one.command === 'connect' && one.destination === HOST && one.port === PORT).length).toBe(1)
      expect(through.connections()).toBe(1)
    } finally {
      await closeElectronApp(on.app)
      await socks.close()
      await through.close()
    }
  }, 240_000)

  it('draws its window and takes a key there', async () => {
    const socks = await startSocks5Fixture({ preferAuth: true, refuseUnmapped: true, names: {} })
    const on = await withProxy(socks.port)
    try {
      const origin = await installed(on, 'input', [])
      await show(on, origin)
      expect(await waitFor(() => on.lines.some((line) => line === 'focus'), 90_000), on.lines.join('\n')).toBe(true)
      await throughMyProxy(on)
      expect(await waitFor(() => on.lines.filter((line) => line === 'focus').length >= 2, 90_000), on.lines.join('\n')).toBe(true)
      const page = await viewAt(on, `${origin}/`)
      expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
      await page.mouse.click(200, 200)
      await page.keyboard.type('a')
      expect(await waitFor(() => on.lines.some((line) => line === 'key 30 down')), on.lines.join('\n')).toBe(true)
      expect(await colours(page)).toBeGreaterThanOrEqual(2)
    } finally {
      await closeElectronApp(on.app)
      await socks.close()
    }
  }, 240_000)
})
