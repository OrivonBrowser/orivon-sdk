// A site that already holds other grants, and a private window: is the card still asked about, and what is the program told?
import { cpSync, mkdirSync } from 'node:fs'
import { check, note, press, run, join, OUT, PROGRAMS } from './lib.mjs'
import { CHROME } from '../../orivon/lib/browser.mjs'

await run(import.meta.url, {
  async othergrants (s) {
    const files = join(OUT, 'grant-files')
    mkdirSync(files, { recursive: true })
    cpSync(join(PROGRAMS, 'gpu.wasm'), join(files, 'other.wasm'))
    const b = await s.browser()
    const site = await s.site('gpu', ['gl', 'vk'], { name: 'grants', files })
    const asked = b.allowAll()
    await b.open(site.url)
    const drew = await b.said(site.url, /vk init (ok|fail)/, 40_000)
    const said = b.text(site.url)
    note(`questions: ${asked.map((q) => q.question).join(' ;; ')}`)
    check('q-other-grants', drew && /vk init ok/.test(said) === asked.some((q) => /graphics card/.test(q.question)), `asked about the card: ${asked.some((q) => /graphics card/.test(q.question))}; ${said.split('\n').filter((l) => /vk |adapter/.test(l)).slice(0, 3).join(' | ')}`)
  },
  async private (s) {
    const b = await s.browser()
    const site = await s.site('gpu', ['gl', 'vk'], { name: 'private' })
    const before = b.on.app.windows().length
    await press(b.on.app, CHROME, 'N', ['control', 'shift'])
    await b.delay(5000)
    const chromes = b.on.app.windows().filter((w) => w.url().includes(CHROME))
    note(`chrome views ${chromes.length}, windows ${before} -> ${b.on.app.windows().length}`)
    const chrome = chromes.at(-1)
    await chrome.click('#address')
    await chrome.fill('#address', site.url)
    await chrome.press('#address', 'Enter')
    const q = await b.answer('Allow', 20_000)
    const drew = await b.said(site.url, /vk init (ok|fail)/, 30_000)
    check('q-private-window', chromes.length > 1 && drew && q !== null && /vk init ok/.test(b.text(site.url)), `asked ${q}; ${b.text(site.url).split('\n').filter((l) => /init|adapter|pageerror/.test(l)).slice(0, 4).join(' | ')}`)
  }
})
