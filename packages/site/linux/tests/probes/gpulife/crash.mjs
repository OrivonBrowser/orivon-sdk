// The browser's graphics process is killed under programs that draw. Linux's answer to a card that resets is the judge:
// EGL_CONTEXT_LOST (0x300e), VK_ERROR_DEVICE_LOST (-4), and a program that draws in memory goes on.
import { cpSync, mkdirSync } from 'node:fs'
import { check, note, run, join, OUT, PROGRAMS } from './lib.mjs'

const BOTH = /alive \d+ gl 1 vk 1/
const EGL_LOST = /egl 0x300e/
const VK_LOST = /result -4/
const tail = (b, url) => b.text(url).split('\n').filter((l) => !/^alive/.test(l)).slice(-8).join(' | ')

async function opened (s, program, args, extra) {
  const b = await s.browser()
  const site = await s.site(program, args, extra)
  if (extra?.files !== undefined) note(`asked: ${JSON.stringify(b.allowAll())}`)
  await b.open(site.url)
  if (!args.includes('noask') && extra?.files === undefined) await b.answer('Allow')
  return { b, site, url: site.url }
}

/** A program started after the loss draws: the same site in a new tab. */
async function later (id, b, url, want) {
  b.clear()
  await b.reload(b.page(url))
  if (await b.asked(3000)) await b.answer('Allow')
  check(id, await b.said(url, want, 40_000), tail(b, url))
}

async function moving (b, page) {
  const a = await page.screenshot()
  await b.delay(900)
  return !a.equals(await page.screenshot())
}

await run(import.meta.url, {
  async gl (s) {
    const { b, url } = await opened(s, 'gpu', ['gl'])
    await b.said(url, /alive \d+ gl 1/)
    await b.crashGpu()
    check('c-gl-told-context-lost', await b.said(url, EGL_LOST, 20_000), tail(b, url))
    await later('c-gl-later-program-draws', b, url, /alive \d+ gl 1/)
  },
  async vk (s) {
    const { b, url } = await opened(s, 'gpu', ['vk'])
    await b.said(url, /alive \d+ gl 0 vk 1/)
    await b.crashGpu()
    check('c-vk-told-device-lost', await b.said(url, VK_LOST, 20_000), tail(b, url))
    await later('c-vk-later-program-draws', b, url, /alive \d+ gl 0 vk 1/)
  },
  async both (s) {
    const { b, url } = await opened(s, 'gpu', ['gl', 'vk'])
    await b.said(url, BOTH)
    await b.crashGpu()
    check('c-both-gl-told', await b.said(url, EGL_LOST, 20_000), tail(b, url))
    check('c-both-vk-told', await b.said(url, VK_LOST, 20_000), tail(b, url))
    await later('c-both-later-program-draws', b, url, BOTH)
  },
  // A still window: after the loss it is the same picture as before it.
  async shm (s) {
    const { b, url } = await opened(s, 'shm', ['noask'])
    await b.delay(4000)
    const page = b.page(url)
    const before = await page.screenshot()
    await b.shot(page, 'shm-before')
    await b.crashGpu()
    await b.delay(5000)
    await b.shot(page, 'shm-after')
    check('c-shm-window-whole', before.equals(await page.screenshot()), 'shm-before.png and shm-after.png')
  },
  async vkcube (s) {
    const { b, url } = await opened(s, 'vkcube', ['--suppress_popups'])
    await b.delay(5000)
    const page = b.page(url)
    check('c-vkcube-draws', await moving(b, page), tail(b, url))
    await b.shot(page, 'vkcube-before')
    await b.crashGpu()
    await b.delay(8000)
    await b.shot(page, 'vkcube-after')
    note(tail(b, url))
    b.clear()
    await b.reload(page)
    await b.delay(8000)
    await b.shot(page, 'vkcube-again')
    check('c-vkcube-later-draws', await moving(b, page), tail(b, url))
  },
  async three (s) {
    const files = join(OUT, 'three-files')
    mkdirSync(files, { recursive: true })
    for (const f of ['gpu.wasm', 'anim.wasm']) cpSync(join(PROGRAMS, f), join(files, f))
    const { b, url } = await opened(s, 'three', [], { files })
    const all = await b.said(url, /alive \d+ gl 1 vk 0[\s\S]*alive \d+ gl 0 vk 1|alive \d+ gl 0 vk 1[\s\S]*alive \d+ gl 1 vk 0/, 40_000)
    check('c-three-run', all, b.text(url).slice(0, 800))
    const page = b.page(url)
    await b.shot(page, 'three-before')
    b.clear()
    await b.crashGpu()
    check('c-three-gl-told', await b.said(url, EGL_LOST, 20_000), tail(b, url))
    check('c-three-vk-told', await b.said(url, VK_LOST, 20_000), tail(b, url))
    await b.delay(4000)
    await b.shot(page, 'three-after')
    check('c-three-shm-window-lives', await moving(b, page), 'three-after.png')
    note(tail(b, url))
  },
  // A browser each: Chromium counts the crashes and takes more away with each.
  ...Object.fromEntries([0, 150, 400, 900].map((ms) => [`start-${ms}`, async (s) => {
    const b = await s.browser()
    const site = await s.site('gpu', ['gl', 'vk'], { name: 'start' })
    await b.open(site.url)
    await b.answer('Allow')
    b.clear()
    await b.reload(b.page(site.url))
    await b.delay(ms)
    await b.crashGpu()
    // Whatever it was told, it either draws or says why it stops: never silence.
    await b.delay(12_000)
    const text = b.text(site.url)
    const last = text.split('\n').filter((l) => /^alive/.test(l)).at(-1) ?? ''
    const told = /init fail|vk fail|gl frame \d+ swap|stopped|lost/.test(text)
    check(`c-start-${ms}ms-not-silent`, /gl 1 vk 1/.test(last) || told, tail(b, site.url) + ` last ${last}`)
    await later(`c-start-${ms}ms-later-program-draws`, b, site.url, BOTH)
  }])),
  async compile (s) {
    const { b, url } = await opened(s, 'gpu', ['gl', 'compile'])
    await b.said(url, /alive \d+ gl 1/)
    await b.crashGpu()
    check('c-compile-told', await b.said(url, EGL_LOST, 20_000), tail(b, url))
    await later('c-compile-later-draws', b, url, /alive \d+ gl 1/)
  },
  async twice (s) {
    const { b, url } = await opened(s, 'gpu', ['gl', 'vk'], { name: 'twice' })
    await b.said(url, BOTH)
    for (const n of [1, 2, 3, 4]) {
      await b.crashGpu()
      await b.said(url, VK_LOST, 20_000)
      await b.delay(2000)
      await later(`c-crash-${n}-then-program-draws`, b, url, BOTH)
    }
    // A new tab, another site, asked anew.
    const other = await s.site('gpu', ['gl', 'vk'], { name: 'other' })
    await b.open(other.url, true)
    await b.answer('Allow')
    check('c-crash-then-other-site-draws', await b.said(other.url, BOTH), tail(b, other.url))
  }
})
