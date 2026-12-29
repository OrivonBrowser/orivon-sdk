// qBittorrent moves a 5 MB torrent from one site to another, each in a tab, through the network the person granted: each
// site is asked about its network once, and what arrives is what was sent. The trackers and the DHT node are this spec's,
// on this computer (peers.ts); torrent.mjs says which of them the torrent names.
import { afterAll, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { assertNoElectronSurvivors } from '../support/launch-electron.mjs'
import { pressCommand } from '../support/e2e-helpers.js'
import { peers } from './peers.js'
import { browser, closeElectronApp, delay, open, picture, previewSite, profileDirOf, siteBuilt, SITES, waitFor } from './support.js'

afterAll(async () => { expect(await assertNoElectronSurvivors()).toEqual([]) })

/** Files of this name below `folder`, wherever the browser keeps a site's files. */
function find (folder: string, name: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith(name)).map((path) => join(folder, path)).filter((path) => statSync(path).isFile())
}
const sum = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex')

describe.skipIf(!siteBuilt('torrent-seed') || !siteBuilt('torrent-fetch'))('a torrent between two tabs', () => {
  it('arrives whole, each site asked about the network once', async () => {
    const tracked = await peers()
    const on = await browser()
    const [seed, fetch] = [await previewSite('torrent-seed'), await previewSite('torrent-fetch')]
    const want = sum(join(SITES, 'torrent-seed/files/data.bin'))
    const said = (): string => `the peers heard ${[...new Set(tracked.said)].join(', ')}\n${on.lines.slice(-30).join('\n')}`
    try {
      const first: { question?: string } = {}
      const seeding = await open(on, seed.url, first)
      expect(first.question, 'the seeding site was not asked about').toBeDefined()
      expect(await waitFor(() => tracked.ports.has(47813), 120_000), said()).toBe(true)
      await picture(seeding, 'orivon-torrent-seeding')
      await pressCommand(on.app, seed.url, 'tab.new')
      await delay(1000)
      // What lies in the profile before the fetching tab opens is the seeding site's, and proves nothing.
      const copies = (): string[] => find(profileDirOf(on.app), 'data.bin')
      const before = new Set(copies())
      const second: { question?: string } = {}
      const began = Date.now()
      const fetching = await open(on, fetch.url, second)
      expect(second.question, 'the fetching site was not asked about').toBeDefined()
      let announced: number | undefined
      let whole = false
      while (!whole && Date.now() - began < 180_000) {
        const fresh = copies().filter((path) => !before.has(path))
        if (tracked.ports.has(47814)) announced ??= Date.now()
        whole = fresh.some((path) => sum(path) === want)
        if (!whole) await delay(50)
      }
      console.log(`5 MB whole ${String(Date.now() - (announced ?? began))} ms after the fetching client first announced, ${String(Date.now() - began)} ms after its address was typed; heard ${[...new Set(tracked.said)].join(', ')}`)
      await delay(2000)
      await picture(fetching, 'orivon-torrent-fetched')
      expect(whole, `${said()}\nbefore: ${[...before].join(' ')}\nnow: ${copies().join(' ')}`).toBe(true)
      // The program starts again in the same tab, on what was granted: nothing is asked.
      const again: { question?: string } = {}
      await pressCommand(on.app, fetch.url, 'tab.close')
      await delay(1500)
      // In a tab of its own, as the first time: the seeding tab is another site's.
      await pressCommand(on.app, seed.url, 'tab.new')
      await delay(1000)
      await open(on, fetch.url, again)
      expect(again.question).toBeUndefined()
    } finally {
      seed.close()
      fetch.close()
      await closeElectronApp(on.app)
      await tracked.close()
    }
  }, 600_000)
})
