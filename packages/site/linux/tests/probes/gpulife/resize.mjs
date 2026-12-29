// The window's size, the browser's zoom, hiding and minimising, while programs draw: they go on drawing, say no error,
// and end at the right size.
import { check, note, press, run } from './lib.mjs'

const content = (b, w, h) => b.on.app.evaluate(({ BaseWindow }, [w, h]) => { const win = BaseWindow.getAllWindows()[0]; win.setMinimumSize(1, 1); win.setContentSize(w, h) }, [w, h])
const size = (b) => b.on.app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows()[0].getContentSize())
const bad = (b, url) => b.text(url).split('\n').filter((l) => /swap 0|fail|lost|stopped|ended with|pageerror|not supported/.test(l))

async function moving (b, page) {
  const a = await page.screenshot()
  await b.delay(900)
  return !a.equals(await page.screenshot())
}

/** Takes what the program says from now on: it must still be drawing, and have said nothing bad at all. */
async function still (id, b, url, pattern) {
  const errors = bad(b, url)
  b.clear()
  const alive = await b.said(url, pattern, 15_000)
  check(id, alive && errors.length === 0 && bad(b, url).length === 0, `${alive ? '' : 'silent '}${[...errors, ...bad(b, url)].slice(0, 5).join(' | ')}`)
}

const PROGRAMS = {
  glvk: ['gpu', ['gl', 'vk'], /alive \d+ gl 1 vk 1/],
  vkcube: ['vkcube', ['--suppress_popups'], null],
  // Its picture does not change by itself: after each step at the first size it is the first picture again.
  shm: ['shm', [], null]
}

await run(import.meta.url, Object.fromEntries(Object.entries(PROGRAMS).map(([name, [program, args, alive]]) => [name, async (s) => {
  const b = await s.browser()
  const site = await s.site(program, args)
  const url = site.url
  await b.open(url)
  if (name !== 'shm') await b.answer('Allow')
  await b.delay(5000)
  const page = b.page(url)
  let first
  const ok = async (step) => {
    if (name === 'shm') {
      const now = await page.screenshot()
      first ??= now
      check(`r-shm-${step}`, step === 'zoomed-in' || (now.equals(first) && bad(b, url).length === 0), bad(b, url).slice(0, 5).join(' | '))
    } else if (alive !== null) await still(`r-${name}-${step}`, b, url, alive)
    else check(`r-${name}-${step}`, await moving(b, page) && bad(b, url).length === 0, bad(b, url).slice(0, 5).join(' | '))
    await b.shot(page, `r-${name}-${step}`)
  }
  await ok('before')
  const [w0, h0] = await size(b)
  const from = Date.now()
  for (let i = 0; i < 200; i++) {
    await content(b, 500 + (i * 37) % 700, 400 + (i * 53) % 400)
    await b.delay(45)
  }
  await content(b, w0, h0)
  note(`200 sizes in ${(Date.now() - from) / 1000} s`)
  await b.delay(2000)
  await ok('storm')
  await content(b, 1, 1)
  await b.delay(1500)
  await content(b, w0, h0)
  await b.delay(1500)
  await ok('tiny')
  for (const key of ['=', '=', '=', '-', '-', '-', '-', '-', '0']) { await press(b.on.app, url, key, ['control']); await b.delay(500) }
  await b.delay(1500)
  await ok('zoom')
  await press(b.on.app, url, '=', ['control'])
  await press(b.on.app, url, '=', ['control'])
  await b.delay(2000)
  await ok('zoomed-in')
  await press(b.on.app, url, '0', ['control'])
  await press(b.on.app, url, 'T', ['control'])
  await b.delay(30_000)
  await press(b.on.app, '/newtab/', 'Tab', ['control', 'shift'])
  await b.delay(2000)
  await ok('hidden-30s')
  await b.on.app.evaluate(({ BaseWindow }) => { BaseWindow.getAllWindows()[0].minimize() })
  await b.delay(20_000)
  await b.on.app.evaluate(({ BaseWindow }) => { const w = BaseWindow.getAllWindows()[0]; w.restore(); w.showInactive() })
  await b.delay(2000)
  await ok('minimised')
}])))
