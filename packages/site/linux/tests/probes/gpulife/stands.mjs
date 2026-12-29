// The question for the graphics card while something else is going on: another question standing, the tab reloaded,
// closed or hidden, the graphics process killed, two sites asking at once. In every case the program is told, never
// left silent, and a later visit still draws.
import { check, note, press, run } from './lib.mjs'

const DRAWS = /alive \d+ gl 1 vk 1/
const VK = /vk init (ok|fail)/
const tail = (b, url) => b.text(url).split('\n').filter((l) => !/^alive|__orivon/.test(l)).slice(-6).join(' | ')
const NET = JSON.stringify({ net: { tcp: { connect: ['192.0.2.1:80'] } } })

async function asked (s, extra = {}, args = ['gl', 'vk']) {
  const b = await s.browser()
  const site = await s.site('gpu', args, extra)
  await b.open(site.url)
  return { b, url: site.url }
}

/** The next visit of the same tab: asks or not, the program draws after Allow. */
async function visit (id, b, url) {
  b.clear()
  await b.reload(b.page(url))
  if (await b.asked(4000)) await b.answer('Allow')
  check(id, await b.said(url, DRAWS, 40_000), tail(b, url))
}

await run(import.meta.url, {
  // An installed site (its manifest names a capability) is asked at install; the card's question comes or does not, but
  // the program is told one thing or the other.
  async install (s) {
    const b = await s.browser()
    const site = await s.site('gpu', ['gl', 'vk'], { capabilities: NET, name: 'installed' })
    const all = b.allowAll()
    const url = site.url
    await b.open(url)
    const drew = await b.said(url, DRAWS, 60_000)
    const questions = all.map((q) => q.question)
    note(`questions: ${questions.join(' ;; ')}`)
    check('q-installed-draws', drew, `${questions.length} questions; ${tail(b, url)}`)
    check('q-installed-card-asked', questions.some((q) => /graphics card|webgpu/i.test(q ?? '')), questions.join(' ;; '))
    await visit('q-installed-next-visit', b, url)
  },
  async reload (s) {
    const { b, url } = await asked(s)
    await b.asked()
    b.clear()
    await b.reload(b.page(url))
    await b.delay(3000)
    const up = await b.shown()
    note(`after the reload the question is ${up ? 'up' : 'gone'}`)
    if (up) await b.answer('Allow')
    else if (await b.asked(10_000)) await b.answer('Allow')
    check('q-reloaded-while-asked-draws', await b.said(url, DRAWS, 40_000), `question after reload ${up}; ${tail(b, url)}`)
  },
  async reloadblock (s) {
    const { b, url } = await asked(s)
    await b.asked()
    b.clear()
    await b.reload(b.page(url))
    await b.delay(3000)
    if (await b.asked(8000)) await b.answer('Block')
    check('q-reloaded-while-asked-block', await b.said(url, /vk init fail/, 40_000) && await b.said(url, /alive \d+ gl 1 vk 0/), tail(b, url))
  },
  async closed (s) {
    const { b, url } = await asked(s)
    await b.asked()
    await press(b.on.app, url, 'T', ['control'])
    await b.delay(1000)
    await press(b.on.app, '/newtab/', 'Tab', ['control', 'shift'])
    await b.delay(1000)
    await press(b.on.app, url, 'W', ['control'])
    await b.delay(2000)
    check('q-closed-while-asked-question-goes', !(await b.shown()))
    b.clear()
    await b.open(url, true)
    const again = await b.asked(20_000)
    if (again) await b.answer('Allow')
    check('q-closed-while-asked-next-tab', await b.said(url, DRAWS, 40_000), `asked again ${again}; ${tail(b, url)}`)
  },
  // The question of a tab in the background: the program gives up after its wait, the tab shows the question when shown.
  async away (s) {
    const { b, url } = await asked(s)
    await b.asked()
    await press(b.on.app, url, 'T', ['control'])
    await b.delay(5000)
    check('q-away-question-not-over-other-tab', !(await b.shown()))
    await press(b.on.app, '/newtab/', 'Tab', ['control', 'shift'])
    await b.delay(2000)
    check('q-away-question-back-with-tab', await b.shown())
    if (await b.shown()) await b.answer('Allow')
    check('q-away-then-draws', await b.said(url, DRAWS, 40_000), tail(b, url))
  },
  async crash (s) {
    const { b, url } = await asked(s)
    await b.asked()
    await b.said(url, /gl init ok/, 20_000)
    await b.crashGpu()
    await b.delay(5000)
    const up = await b.shown()
    note(`question after the loss: ${up ? 'up' : 'gone'}`)
    if (up) await b.answer('Allow')
    check('q-crash-while-asked-vk-told', await b.said(url, VK, 40_000), `question up ${up}; ${tail(b, url)}`)
    // The OpenGL side waits for the program, which waits for the answer: it is told at its next swap.
    check('q-crash-while-asked-gl-told', await b.said(url, /egl 0x300e/, 20_000), tail(b, url))
    await visit('q-crash-while-asked-next-visit', b, url)
  },
  // Two sites, two questions.
  async twosites (s) {
    const b = await s.browser()
    const one = await s.site('gpu', ['vk'], { name: 'one' })
    const two = await s.site('gpu', ['vk'], { name: 'two' })
    await b.open(one.url)
    await b.asked()
    await b.open(two.url, true)
    check('q-two-sites-second-asked', await b.answer('Block') !== null && await b.said(two.url, /vk init fail/, 40_000), tail(b, two.url))
    await press(b.on.app, two.url, 'Tab', ['control', 'shift'])
    await b.delay(1500)
    if (await b.shown()) await b.answer('Allow')
    check('q-two-sites-first-kept-apart', await b.said(one.url, /vk init ok/, 40_000), tail(b, one.url))
  }
})
