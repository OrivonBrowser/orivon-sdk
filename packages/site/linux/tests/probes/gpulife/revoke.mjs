// The grant taken back while a program draws: under the key beside the address, and what the program is told then.
import { check, note, run } from './lib.mjs'

await run(import.meta.url, {
  async popover (s) {
    const b = await s.browser()
    const site = await s.site('gpu', ['gl', 'vk'])
    await b.open(site.url)
    await b.answer('Allow')
    await b.said(site.url, /alive \d+ gl 1 vk 1/)
    await b.on.chrome.click('#site-permissions-btn')
    await b.wait(() => b.on.app.windows().some((w) => w.url().includes('/site-info/') && !w.isClosed()), 8000)
    const info = b.on.app.windows().find((w) => w.url().includes('/site-info/') && !w.isClosed())
    await info.waitForSelector('.permissions')
    await b.delay(800)
    await info.selectOption('select.perm-select', { label: 'Block' })
    await b.delay(1500)
    await b.on.chrome.click('#site-permissions-btn').catch(() => {})
    b.clear()
    await b.delay(5000)
    const now = b.text(site.url).split('\n').filter((l) => !/__orivon/.test(l))
    note(`after Block, without a reload: ${now.slice(-6).join(' | ')}`)
    // Chromium keeps a device it gave: the program goes on, or is told; never silent.
    check('q-revoked-while-drawing', now.some((l) => /alive \d+ gl 1|lost|fail/.test(l)), now.slice(-4).join(' | '))
    await b.reload(b.page(site.url))
    await b.delay(8000)
    const after = b.text(site.url)
    check('q-revoked-next-visit-refused', /vk init fail/.test(after) && /gl init ok/.test(after) && !(await b.shown()), after.slice(-400))
  }
})
