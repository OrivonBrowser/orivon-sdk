// Two programs side by side in split view, and a browser whose page has no navigator.gpu.
import { check, note, run } from './lib.mjs'

const bad = (b, url) => b.text(url).split('\n').filter((l) => /swap 0|fail|lost|stopped|ended with|pageerror/.test(l))

await run(import.meta.url, {
  async split (s) {
    const b = await s.browser()
    const one = await s.site('gpu', ['gl', 'vk'], { name: 'left' })
    const two = await s.site('gpu', ['gl', 'vk'], { name: 'right' })
    await b.open(one.url)
    await b.answer('Allow')
    await b.open(two.url, true)
    await b.answer('Allow')
    await b.said(two.url, /alive \d+ gl 1 vk 1/)
    await b.on.chrome.evaluate(() => { window.orivonShell.runCommand('split.toggle') })
    await b.delay(4000)
    b.clear()
    const both = await b.said(one.url, /alive \d+ gl 1 vk 1/, 15_000) && await b.said(two.url, /alive \d+ gl 1 vk 1/, 15_000)
    check('r-split', both && bad(b, one.url).length + bad(b, two.url).length === 0, [...bad(b, one.url), ...bad(b, two.url)].slice(0, 4).join(' | '))
    await b.shot(b.page(one.url), 'split-left')
    await b.shot(b.page(two.url), 'split-right')
  },
  // A browser without WebGPU, as the page sees it: the property is gone before the page's script runs.
  async nowebgpu (s) {
    const b = await s.browser()
    await b.on.app.context().addInitScript(() => { Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => undefined }) })
    const site = await s.site('gpu', ['gl', 'vk'], { name: 'nogpu' })
    await b.open(site.url)
    const told = await b.said(site.url, /vk init fail/, 30_000)
    await b.delay(3000)
    const asked = await b.shown()
    const text = b.text(site.url)
    note(text.split('\n').filter((l) => !/alive|__orivon/.test(l)).join(' | '))
    check('n-nowebgpu', told && !asked && /alive \d+ gl 1 vk 0/.test(text) && /no WebGPU adapter/.test(text), `asked ${asked}`)
  }
})
