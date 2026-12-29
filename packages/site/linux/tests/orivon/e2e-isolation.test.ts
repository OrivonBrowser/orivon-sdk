// What it takes for a page served from this computer to be isolated, which the display needs: programs share memory with
// it. A small page of its own, no program and no built site.
import { afterAll, expect, it } from 'vitest'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { browser, closeElectronApp, delay, ISOLATING, open, serve } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

const pages = (capabilities: object): Record<string, string> => ({
  '/index.html': '<!doctype html><meta charset="utf-8"><title>isolation</title><link rel="orivon-manifest" href="/.well-known/orivon.json"><body>isolation</body>',
  '/.well-known/orivon.json': JSON.stringify({ orivonApiVersion: 0, id: 'test.orivon.isolation', name: 'isolation', version: '1.0.0', entry: 'index.html', capabilities, crossOriginIsolated: true })
})

async function isolated (capabilities: object, headers: Record<string, string>): Promise<boolean> {
  const site = await serve(undefined, pages(capabilities), headers)
  const on = await browser()
  try {
    const page = await open(on, site.url)
    await delay(1500)
    return await page.evaluate(() => crossOriginIsolated)
  } finally {
    await closeElectronApp(on.app)
    site.server.close()
  }
}

it('is isolated where its server sends the two headers', async () => {
  expect(await isolated({}, ISOLATING)).toBe(true)
}, 90_000)

it('is isolated by the browser, with no header, where its manifest is granted something', async () => {
  expect(await isolated({ fs: {} }, {})).toBe(true)
}, 90_000)

// A need of the browser, not met: a manifest that asks for isolation and for no capability gets no grant, and the
// browser adds the headers for granted origins only. This turns red the day it is met; it is then a plain `it`.
it.fails('is isolated by the browser, with no header, where its manifest asks for isolation alone', async () => {
  expect(await isolated({}, {})).toBe(true)
}, 90_000)
