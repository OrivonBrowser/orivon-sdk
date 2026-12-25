import { expect, it } from 'vitest'
import { fact, family, inBrowsers, phone, shot } from './driver.ts'
import type { Page } from './driver.ts'
import { INSTALLER, boxes, contrast, drawn, pause, placed, press, snapshot, spread, styleOf } from './view.ts'

// The page and the card in each engine: focus, the live region, Tab, Escape, width, colours, motion, direction, a hostile host, a phone,
// no address to hand over, and the card's size. The shots folder gets one PNG per state, named for engine, state, width and scheme.

const ADDRESS = 'data-address="mysite.eth"'
const CARD = `data-mode="card" ${ADDRESS}`
const WIDE = { viewport: { width: 1280, height: 800 } }
const NARROW = { viewport: { width: 320, height: 568 } }
/** Windows shorter than the page and its padding: a small window with the address bar shown, a phone on its side. */
const SHORT = [{ viewport: { width: 1280, height: 200 } }, { viewport: { width: 320, height: 260 } }]
/** The page's content may stand above the middle of the window by this share of the window's height, and no more. */
const LIFT = 0.08
/** A clipboard that refuses every copy, so the page shows the address in a field. */
const REFUSE = 'Object.defineProperty(navigator.clipboard, "writeText", { value: () => Promise.reject(new DOMException("denied", "NotAllowedError")) })'
const HOSTILE = [
  '*, *::before, *::after { margin: 0 !important; padding: 0 !important; border: 0 !important; background: none !important; color: #ff00ff !important; font: 9px/1 monospace !important; letter-spacing: 6px !important; text-transform: uppercase !important; display: inline !important; position: static !important; width: auto !important; height: auto !important; transform: none !important; }',
  'button, a { all: unset !important; display: none !important; }',
  'html, body { direction: rtl !important; unicode-bidi: bidi-override !important; }',
  // What a page can still do to an element it names: the gate's host takes none of it.
  'orivon-gate { opacity: 0.2 !important; visibility: hidden !important; filter: blur(4px) !important; transform: translate(40px, 40px) !important; pointer-events: none !important; clip-path: circle(10px) !important; margin: 90px !important; width: 10px !important; height: 10px !important; mix-blend-mode: difference !important; }'
].join('\n')

/** The three heights of attention: a page, a card, and the same at a phone's width, in both colour schemes. */
/** The names of the viewport and Dark Reader lock tags in the document's head, in their order. */
const asked = (page: Page): Promise<string[]> => page.evaluate(() => [...document.head.querySelectorAll('meta[name="viewport"], meta[name="darkreader-lock"]')].map((node) => node.getAttribute('name') ?? ''))

async function inBothSchemes (page: Page, body: (scheme: 'light' | 'dark') => Promise<void>): Promise<void> {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await pause(150)
    await body(scheme)
  }
}

inBrowsers('the page and the card', (run, engine) => {
  it('puts the focus on the heading, orders Tab as Open then Continue, announces through one status element, and ignores Escape', async () => {
    await run({ site: { attributes: ADDRESS } }, async (visit) => {
      await visit.open()
      const first = await drawn(visit.page)
      expect(first).toMatchObject({ mode: 'page', state: 'idle', focus: 'heading', documentFocus: 'orivon-gate' })
      expect(first.controls.map((control) => control.id)).toEqual(['open', 'continue'])
      expect(await visit.page.locator('orivon-gate [role="status"]').count()).toBe(1)
      await visit.page.evaluate(() => { (document.querySelector('orivon-gate')?.shadowRoot?.querySelector('[role="status"]') as unknown as { kept: boolean }).kept = true })
      await visit.page.keyboard.press('Tab')
      expect((await snapshot(visit.page)).focus).toBe('open')
      await visit.page.keyboard.press('Tab')
      expect((await snapshot(visit.page)).focus).toBe('continue')
      await visit.page.keyboard.press('Escape')
      await pause(200)
      expect(await snapshot(visit.page)).toMatchObject({ present: true, state: 'idle', focus: 'continue' })
      // Each state is announced by the same element, whose text changes in place.
      await press(visit.page, 'open')
      await visit.page.locator('orivon-gate main[data-state="unsure"]').waitFor({ timeout: 15000 })
      expect(await visit.page.evaluate(() => (document.querySelector('orivon-gate')?.shadowRoot?.querySelector('[role="status"]') as unknown as { kept?: boolean }).kept)).toBe(true)
    })
  })

  it('fits 320 px with no sideways scroll, in light and dark, and holds the colours of the page apart from the site\'s', async () => {
    await run({ site: { attributes: ADDRESS }, context: NARROW }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await inBothSchemes(visit.page, async (scheme) => {
        const place = await boxes(visit.page)
        expect(place.scroll.host, 'the page scrolls sideways').toBeLessThanOrEqual(place.scroll.hostClient)
        expect(place.scroll.document).toBeLessThanOrEqual(place.scroll.documentClient)
        const ground = await styleOf(visit.page, 'main', ['background-color', 'color'])
        // One dark scheme, whatever the visitor's.
        expect(ground['background-color'], scheme).toBe('rgb(43, 45, 49)')
        for (const [selector, label] of [['h1', 'heading'], ['.line', 'line'], ['.primary', 'Open'], ['.secondary', 'Continue']] as const) {
          const colours = await styleOf(visit.page, selector, ['color', 'background-color'])
          const behind = colours['background-color'] === 'rgba(0, 0, 0, 0)' ? ground['background-color'] as string : colours['background-color'] as string
          expect(contrast(colours['color'] as string, behind), `${label} in ${scheme}`).toBeGreaterThanOrEqual(4.5)
        }
        await shot(visit, 'page', scheme)
      })
    })
  })

  it('shows the page at the width of a desktop in both schemes', async () => {
    await run({ site: { attributes: ADDRESS }, context: WIDE }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await inBothSchemes(visit.page, async (scheme) => { await shot(visit, 'page', scheme) })
    })
  })

  it('keeps the card in the bottom right corner of the screen at both widths and in both schemes, unfolded and folded', async () => {
    for (const context of [WIDE, NARROW]) {
      await run({ site: { attributes: CARD }, context }, async (visit) => {
        await visit.open()
        const card = await drawn(visit.page, 'card')
        expect(card).toMatchObject({ mode: 'card', fold: 'open', focus: null })
        expect(await asked(visit.page), 'the site runs under the card: no lock, which would hold for all of it').toEqual(['viewport'])
        await inBothSchemes(visit.page, async (scheme) => {
          const place = await boxes(visit.page)
          expect(place.host.right).toBeCloseTo(place.viewport.width - (place.viewport.width <= 420 ? 12 : 16), 0)
          expect(place.host.bottom).toBeCloseTo(place.viewport.height - (place.viewport.width <= 420 ? 12 : 16), 0)
          await shot(visit, 'card', scheme)
        })
        await press(visit.page, 'fold')
        await pause(150)
        expect(await snapshot(visit.page)).toMatchObject({ fold: 'folded', focus: 'chip' })
        await inBothSchemes(visit.page, async (scheme) => { await shot(visit, 'chip', scheme) })
      })
    }
  })

  it('draws the card with no motion where the visitor asked for none, and with its entry otherwise', async () => {
    await run({ site: { attributes: CARD }, context: { reducedMotion: 'reduce' } }, async (visit) => {
      await visit.open()
      await drawn(visit.page, 'card')
      expect((await styleOf(visit.page, '.card', ['animation-name']))['animation-name']).toBe('none')
    })
    await run({ site: { attributes: CARD }, context: { reducedMotion: 'no-preference' } }, async (visit) => {
      await visit.open()
      await drawn(visit.page, 'card')
      expect((await styleOf(visit.page, '.card', ['animation-name']))['animation-name']).toBe('enter')
    })
  })

  it('keeps the chip and the fold and close glyphs visible in forced colours, where the engine emulates them', async (task) => {
    await run({ site: { attributes: CARD }, context: { viewport: { width: 800, height: 600 }, forcedColors: 'active' } }, async (visit) => {
      await visit.open()
      await drawn(visit.page, 'card')
      const applied = await visit.page.evaluate(() => matchMedia('(forced-colors: active)').matches)
      fact(engine, 'forced colours emulation applied', applied)
      if (!applied) task.skip(`${engine} does not emulate forced colours`)
      await inBothSchemes(visit.page, async (scheme) => {
        await shot(visit, 'card-forced', scheme)
        const glyph = async (selector: string): Promise<{ farthest: number, colours: number }> => {
          const region = await visit.page.locator(`orivon-gate ${selector}`).first().boundingBox()
          return spread(visit.page, await visit.page.screenshot({ clip: { x: region.x + 4, y: region.y + 4, width: region.width - 8, height: region.height - 8 } }))
        }
        expect((await glyph('.fold')).farthest, `the fold glyph in ${scheme}`).toBeGreaterThanOrEqual(3)
        expect((await glyph('.close')).farthest, `the close glyph in ${scheme}`).toBeGreaterThanOrEqual(3)
        const text = await styleOf(visit.page, '.card', ['border-top-style', 'border-top-color', 'background-color'])
        expect(text['border-top-style']).toBe('solid')
        expect(contrast(text['border-top-color'] as string, text['background-color'] as string)).toBeGreaterThanOrEqual(3)
      })
      await press(visit.page, 'fold')
      await pause(150)
      await inBothSchemes(visit.page, async (scheme) => {
        await shot(visit, 'chip-forced', scheme)
        const region = await visit.page.locator('orivon-gate .chip').first().boundingBox()
        const inside = await spread(visit.page, await visit.page.screenshot({ clip: { x: region.x + 10, y: region.y + 10, width: region.width - 20, height: region.height - 20 } }))
        expect(inside.farthest, `the mark in the chip in ${scheme}`).toBeGreaterThanOrEqual(3)
      })
    })
  })

  it('keeps the card at the physical bottom right and the page where it is on a page that reads right to left', async () => {
    const places: Array<Awaited<ReturnType<typeof boxes>>> = []
    for (const site of [{ attributes: CARD }, { attributes: CARD, htmlAttributes: 'dir="rtl" lang="ar"' }]) {
      await run({ site, context: WIDE }, async (visit) => {
        await visit.open()
        await drawn(visit.page, 'card')
        await shot(visit, site.htmlAttributes === undefined ? 'card-ltr' : 'card-rtl')
        places.push(await boxes(visit.page))
      })
    }
    expect(places[1]?.box).toEqual(places[0]?.box)
    expect(places[1]?.host).toEqual(places[0]?.host)
    const heading: Array<{ x: number, y: number, width: number }> = []
    for (const site of [{ attributes: ADDRESS }, { attributes: ADDRESS, htmlAttributes: 'dir="rtl" lang="ar"' }]) {
      await run({ site, context: WIDE }, async (visit) => {
        await visit.open()
        await drawn(visit.page)
        await shot(visit, site.htmlAttributes === undefined ? 'page-ltr' : 'page-rtl')
        heading.push(await visit.page.locator('orivon-gate h1').boundingBox())
        expect(await visit.page.locator('orivon-gate main').evaluate((node: Element) => getComputedStyle(node).direction)).toBe('ltr')
      })
    }
    expect(heading[1]).toEqual(heading[0])
  })

  it('looks the same behind a host page whose own stylesheet resets every element, button and link as hard as it can', async () => {
    const reset = { '/reset.css': HOSTILE }
    for (const [name, context] of [['wide', WIDE], ['narrow', NARROW]] as const) {
      let plain: Buffer | undefined
      await run({ site: { attributes: ADDRESS }, context }, async (visit) => {
        await visit.open()
        await drawn(visit.page)
        await pause(200)
        plain = await visit.page.screenshot()
      })
      await run({ site: { attributes: ADDRESS, before: '<link rel="stylesheet" href="/reset.css">', files: reset }, context }, async (visit) => {
        await visit.open()
        const first = await drawn(visit.page)
        expect(first.controls.map((control) => control.id)).toEqual(['open', 'continue'])
        await pause(200)
        await shot(visit, `page-hostile-${name}`)
        expect((await visit.page.screenshot()).equals(plain as Buffer), `the page behind the hostile stylesheet, ${name}`).toBe(true)
      })
      await run({ site: { attributes: CARD, before: '<link rel="stylesheet" href="/reset.css">', files: reset }, context }, async (visit) => {
        await visit.open()
        await drawn(visit.page, 'card')
        const place = await boxes(visit.page)
        expect(place.host.right).toBeCloseTo(place.viewport.width - (place.viewport.width <= 420 ? 12 : 16), 0)
        expect(place.box?.width).toBeGreaterThan(200)
        await shot(visit, `card-hostile-${name}`)
      })
    }
  })

  it('sends a phone straight to the download, offers no orivon: link, and lays out at the width of the screen though the site has no viewport tag', async () => {
    const device = await phone(engine)
    await run({ site: { attributes: ADDRESS, viewport: false }, context: device }, async (visit) => {
      await visit.open()
      const first = await drawn(visit.page)
      expect(first.controls[0]).toMatchObject({ id: 'download', tag: 'a', href: 'https://latest.orivonstack.com/#open=mysite.eth', rel: 'noreferrer', referrerpolicy: 'no-referrer' })
      expect(await visit.page.locator('orivon-gate a[href^="orivon:"]').count()).toBe(0)
      const place = await boxes(visit.page)
      expect(place.viewport.width, 'the layout width of a page that has no viewport tag').toBe((device['viewport'] as { width: number }).width)
      expect(await asked(visit.page), 'the viewport and the lock that asks dark-mode extensions to leave the page as drawn, in the head').toEqual(['viewport', 'darkreader-lock'])
      expect(place.scroll.host).toBeLessThanOrEqual(place.scroll.hostClient)
      const at = await placed(visit.page)
      expect(at.middle, 'the middle of the page on a phone').toBeLessThanOrEqual(at.window.height / 2 + 1)
      expect(at.middle, 'the middle of the page on a phone').toBeGreaterThanOrEqual(at.window.height * (0.5 - LIFT))
      await shot(visit, 'page-phone')
    })
  })

  it('offers the download and a copy of the address where it has no address to hand over, and says so where the clipboard is refused', async () => {
    const granted = family(engine) === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}
    await run({ site: {}, context: { ...WIDE, ...granted } }, async (visit) => {
      await visit.open()
      const first = await drawn(visit.page)
      expect(first.controls.map((control) => control.id)).toEqual(['download', 'copy', 'continue'])
      expect(first.controls[0]).toMatchObject({ tag: 'a', rel: 'noreferrer', referrerpolicy: 'no-referrer' })
      expect(first.controls[0]?.href, 'the newest installer of this computer').toMatch(INSTALLER)
      expect(await visit.page.locator('orivon-gate a[href^="orivon:"]').count()).toBe(0)
      await shot(visit, 'page-no-address')
      await press(visit.page, 'copy')
      await visit.page.locator('orivon-gate main .hint', { hasText: 'Copied.' }).waitFor({ timeout: 10000 })
      expect((await snapshot(visit.page)).field).toBeNull()
      if (family(engine) === 'chromium') expect(await visit.page.evaluate(() => navigator.clipboard.readText())).toBe(visit.site.url)
    })
    await run({ site: {}, context: WIDE, init: [REFUSE] }, async (visit) => {
      await visit.open()
      await drawn(visit.page)
      await press(visit.page, 'copy')
      await visit.page.locator('orivon-gate input.field').waitFor({ timeout: 10000 })
      const shown = await snapshot(visit.page)
      expect(shown.field).toEqual({ value: visit.site.url, readonly: true, selectedAll: true, focused: true })
      expect(shown.hint).toBe('Copy the address below, then open it in Orivon.')
      await shot(visit, 'page-address-shown')
    })
  })

  it('stands in the middle of the window at a desktop and a phone width: a little above its middle, and in the middle from left to right', async () => {
    for (const context of [WIDE, NARROW]) {
      await run({ site: { attributes: ADDRESS }, context }, async (visit) => {
        await visit.open()
        await drawn(visit.page)
        const at = await placed(visit.page)
        const { width, height } = at.window
        fact(engine, `page place ${String(width)}x${String(height)}`, { top: at.top, middle: at.middle, bottom: at.bottom, left: at.left, right: at.right })
        expect(at.middle, `the middle of the content in a window ${String(height)} px high`).toBeLessThanOrEqual(height / 2 + 1)
        expect(at.middle, `the middle of the content in a window ${String(height)} px high`).toBeGreaterThanOrEqual(height * (0.5 - LIFT))
        // The card is 480 px wide, or the window less 16 px each side: in the middle from left to right, it starts here.
        expect(at.left, 'the card stands in the middle from left to right').toBeCloseTo(Math.max(16, (width - 480) / 2), 0)
        expect(at.scroll.sideways).toBe(false)
      })
    }
  })

  it('keeps the middle of the page where it is when a state changes its height, and its top within half the change', async () => {
    for (const context of [WIDE, NARROW]) {
      await run({ site: { attributes: ADDRESS }, context }, async (visit) => {
        await visit.open()
        await drawn(visit.page)
        const idle = await placed(visit.page)
        await press(visit.page, 'open')
        await visit.page.locator('orivon-gate main[data-state="unsure"]').waitFor({ timeout: 20000 })
        const unsure = await placed(visit.page)
        const { width, height } = unsure.window
        fact(engine, `page moves ${String(width)}x${String(height)}`, { idleTop: idle.top, unsureTop: unsure.top, idleHeight: idle.height, unsureHeight: unsure.height })
        expect(unsure.middle, 'the middle when asking "Did Orivon open?"').toBeLessThanOrEqual(height / 2 + 1)
        expect(unsure.middle, 'the middle when asking "Did Orivon open?"').toBeGreaterThanOrEqual(height * (0.5 - LIFT))
        expect(Math.abs(unsure.middle - idle.middle), 'the middle moves').toBeLessThanOrEqual(1)
        expect(Math.abs(unsure.top - idle.top), 'the top moves by half of what the height changes by').toBeLessThanOrEqual(Math.abs(unsure.height - idle.height) / 2 + 1)
        await shot(visit, 'page-unsure-placed')
      })
    }
  })

  it('starts at the top with its padding and scrolls where the window is shorter than the page, so nothing is cut off or out of reach', async () => {
    for (const context of SHORT) {
      await run({ site: { attributes: ADDRESS }, context }, async (visit) => {
        await visit.open()
        await drawn(visit.page)
        const at = await placed(visit.page)
        const { width, height } = at.window
        fact(engine, `page short ${String(width)}x${String(height)}`, { top: at.top, bottom: at.bottom, padding: at.padding, scrollHeight: at.scroll.height })
        expect(at.scroll.height, 'the page holds more than the window shows').toBeGreaterThan(height)
        expect(at.scroll.sideways, 'the page scrolls sideways').toBe(false)
        expect(at.start, 'the content starts at its padding').toBeCloseTo(at.padding, 0)
        expect(at.top, 'the top of the content is on the screen').toBeGreaterThanOrEqual(0)
        await shot(visit, 'page-short')
        const last = visit.page.locator('orivon-gate .actions > *').last()
        await last.scrollIntoViewIfNeeded()
        expect((await placed(visit.page)).scroll.top, 'the page scrolled').toBeGreaterThan(0)
        const control = await last.boundingBox()
        expect(control.y, 'the last control is below the top of the window').toBeGreaterThanOrEqual(0)
        expect(control.y + control.height, 'the last control is above the bottom of the window').toBeLessThanOrEqual(height)
        await shot(visit, 'page-short-scrolled')
      })
    }
  })

  it('shows the start of a long address in the field, in the middle of the window, and not the end of it', async () => {
    await run({ site: {}, context: WIDE, init: [REFUSE] }, async (visit) => {
      const path = '0123456789'.repeat(9).slice(0, 90 - visit.site.url.length)
      await visit.open(path)
      await drawn(visit.page)
      const before = await placed(visit.page)
      await press(visit.page, 'copy')
      await visit.page.locator('orivon-gate input.field').waitFor({ timeout: 10000 })
      const shown = await snapshot(visit.page)
      expect(shown.field).toEqual({ value: `${visit.site.url}${path}`, readonly: true, selectedAll: true, focused: true })
      expect(shown.field?.value).toHaveLength(90)
      const field = await visit.page.locator('orivon-gate input.field').evaluate((node: HTMLInputElement) => ({ scrolled: node.scrollLeft, overflows: node.scrollWidth > node.clientWidth }))
      expect(field.overflows, 'the address is longer than the field').toBe(true)
      expect(field.scrolled, 'the field is scrolled to the start of the address').toBe(0)
      const at = await placed(visit.page)
      fact(engine, 'page moves with the field 1280x800', { top: before.top, fieldTop: at.top, height: before.height, fieldHeight: at.height })
      expect(at.middle, 'the middle of the page with the field').toBeLessThanOrEqual(at.window.height / 2 + 1)
      expect(at.middle, 'the middle of the page with the field').toBeGreaterThanOrEqual(at.window.height * (0.5 - LIFT))
      expect(Math.abs(at.top - before.top), 'the top moves by half of what the height changes by').toBeLessThanOrEqual(Math.abs(at.height - before.height) / 2 + 1)
      await shot(visit, 'page-address-long')
    })
  })

  it('keeps the card to a third of a short screen, unfolded, however much it says', async () => {
    await run({ site: { attributes: CARD }, context: NARROW }, async (visit) => {
      await visit.open()
      await drawn(visit.page, 'card')
      const idle = await boxes(visit.page)
      expect(idle.box?.height).toBeLessThanOrEqual(568 / 3)
      expect(idle.box?.width).toBeLessThanOrEqual(320 - 24)
      await press(visit.page, 'open')
      await visit.page.locator('orivon-gate aside[data-state="unsure"]').waitFor({ timeout: 15000 })
      const full = await boxes(visit.page)
      expect(full.box?.height).toBeLessThanOrEqual(568 / 3)
      expect(full.scroll.host).toBeLessThanOrEqual(full.scroll.hostClient)
      await shot(visit, 'card-unsure')
    })
  })
})
