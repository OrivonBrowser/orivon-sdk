// Orivon's question for the graphics card, as a person answers it.
import { check, note, press, run } from './lib.mjs'

const GOOD = /vk init ok/
const NONE = /vk init fail|vk fail/

await run(import.meta.url, {
  async allow (s) {
    const b = await s.browser()
    const site = await s.site('gpu', ['gl', 'vk'])
    await b.open(site.url)
    const said = await b.answer('Allow')
    check('q-asks', said !== null && /webgpu|graphics/i.test(said), said)
    check('q-allow', await b.said(site.url, /alive \d+ gl 1 vk 1/), b.text(site.url))
    check('q-gl-without-question', /gl init ok .* pixel 255 0 0/.test(b.text(site.url)), b.text(site.url))
    const page = b.page(site.url)
    await b.shot(page, 'allow')
    b.clear()
    await b.reload(page)
    const again = await b.said(site.url, /alive \d+ gl 1 vk 1/)
    check('q-next-visit-allowed', again && !(await b.shown()), b.text(site.url))
  },
  async block (s) {
    const b = await s.browser()
    const site = await s.site('gpu', ['gl', 'vk'])
    await b.open(site.url)
    await b.answer('Block')
    check('q-block-vk-refused', await b.said(site.url, NONE), b.text(site.url))
    check('q-block-gl-goes-on', await b.said(site.url, /alive \d+ gl 1 vk 0/), b.text(site.url))
    note(b.text(site.url))
    b.clear()
    await b.reload(b.page(site.url))
    const refused = await b.said(site.url, NONE)
    check('q-block-kept', refused && !(await b.shown()), b.text(site.url))
  },
  // A private window is a browser of its own: it asks as any other and draws once allowed.
  async private (s) {
    const b = await s.browser(['--orivon-private'])
    const site = await s.site('gpu', ['gl', 'vk'])
    await b.open(site.url)
    const said = await b.answer('Allow')
    check('q-private-asks', said !== null, said)
    check('q-private-draws', await b.said(site.url, /alive \d+ gl 1 vk 1/), b.text(site.url))
    await b.shot(b.page(site.url), 'private')
  },
  // Orivon's notice of a newer version is up before the program asks: the question waits behind it and comes once it is answered.
  async notice (s) {
    process.env.ORIVON_TEST_UPDATE_RELEASE = 'v99.0.0'
    const b = await s.browser()
    delete process.env.ORIVON_TEST_UPDATE_RELEASE
    const up = () => b.on.app.windows().filter((w) => /overlay=/.test(w.url())).map((w) => w.url().replace(/.*overlay=/, ''))
    // The notice waits for a window in use: a page with the keyboard. It is answered later, so the look is not waited for.
    const before = await s.site('gpu', ['gl'])
    await b.open(before.url)
    await b.said(before.url, /gl init ok/)
    await b.on.app.evaluate(({ webContents }, url) => { webContents.getAllWebContents().find((w) => w.getURL().startsWith(url))?.focus() }, before.url)
    await b.on.app.evaluate(() => { void globalThis.__orivonDevUpdateCheckNow?.() })
    const shown = await b.wait(async () => await b.kit.popoverShown(b.on.app, 'overlay=question'), 20_000)
    const notice = () => b.on.app.windows().find((w) => /overlay=question/.test(w.url()))
    const words = await notice()?.locator('body').innerText().catch(() => '') ?? ''
    check('q-notice-is-up', shown && /99\.0\.0/.test(words), [shown, words])
    const site = await s.site('gpu', ['gl', 'vk'])
    await b.open(site.url)
    const at = Date.now()
    const asked = await b.asked(20_000)
    note(`the question ${asked ? `came after ${Date.now() - at} ms` : 'did not come in 20 s'} with the notice up: ${up().join(' ')}`)
    check('q-notice-gl-draws', await b.said(site.url, /gl init ok/), b.text(site.url))
    if (!asked) {
      // What a person does with the notice: its last button puts it off.
      note(`its buttons: ${(await notice().locator('.btn').allInnerTexts()).join(', ')}`)
      await notice().locator('.btn').first().click()
      const later = await b.asked(20_000)
      check('q-notice-question-comes-once-answered', later, up())
      if (later) await b.answer('Allow')
      check('q-notice-draws-once-answered', await b.said(site.url, /alive \d+ gl 1 vk 1/), b.text(site.url))
    }
    else { await b.answer('Allow'); check('q-notice-draws', await b.said(site.url, /alive \d+ gl 1 vk 1/), b.text(site.url)) }
  },
  async escape (s) {
    const b = await s.browser()
    const site = await s.site('gpu', ['vk'])
    await b.open(site.url)
    await b.answer('Escape')
    check('q-escape-refused', await b.said(site.url, NONE), b.text(site.url))
    b.clear()
    await b.reload(b.page(site.url))
    const again = await b.asked(15_000)
    check('q-escape-asked-next-visit', again, b.text(site.url))
  },
  // Longer than the decoder's wait (ASK_MS): the program gives up, the question stays.
  async late (s) {
    const b = await s.browser()
    const site = await s.site('gpu', ['gl', 'vk'])
    await b.open(site.url)
    check('q-late-asked', await b.asked())
    check('q-late-gl-draws-meanwhile', await b.said(site.url, /gl init ok/, 20_000), b.text(site.url))
    const gaveUp = await b.said(site.url, NONE, 190_000)
    check('q-late-gives-up', gaveUp, b.text(site.url))
    await b.delay(60_000)
    check('q-late-stays-up', await b.shown())
    note(b.text(site.url))
    if (await b.shown()) await b.answer('Allow')
    await b.delay(3000)
    b.clear()
    await b.reload(b.page(site.url))
    const later = await b.said(site.url, GOOD)
    check('q-late-allow-counts-next-visit', later, b.text(site.url))
  },
  async twotabs (s) {
    const b = await s.browser()
    const site = await s.site('gpu', ['vk'])
    await b.open(site.url)
    await b.asked()
    await b.open(site.url + '/?2', true)
    await b.delay(2000)
    check('q-two-tabs-second-answered', await b.answer('Allow') !== null && await b.said(site.url + '/?2', /vk init ok/), '')
    // Back to the first tab: it was asking before the second one was opened.
    await press(b.on.app, '/?2', 'Tab', ['control', 'shift'])
    await b.delay(1500)
    const still = await b.shown()
    note(`first tab, after the answer in the second: question ${still ? 'still up' : 'gone'}`)
    if (still) await b.answer('Allow')
    const first = await b.wait(() => b.lines.some((l) => l.url === `${site.url}/` && /vk init (ok|fail)|draws a frame/.test(l.text)), 140_000)
    const said = b.lines.filter((l) => l.url === `${site.url}/` && !/alive/.test(l.text)).map((l) => l.text.slice(0, 200)).join(' | ')
    check('q-two-tabs-first-gets-card', first && /vk init ok/.test(said), `question still up ${still}: ${said}`)
  }
})
