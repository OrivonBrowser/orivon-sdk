// Orivon from a built checkout (ORIVON), unseen and silent as its end-to-end tests start it, and what a run does with
// its window and its questions.
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { markDocuments } from './said.mjs'
import { shownByMain } from './shown.mjs'

const BUTTONS = '.q .btn-row .btn'
export const CHROME = '/renderer/index.html'
const PROMPTS = ['overlay=question', 'overlay=site-prompt']
// SwiftShader draws WebGL and WebGPU on a machine with no graphics card. ANGLE stays at the browser's own choice:
// forced to SwiftShader, Orivon's tab loses the WebGPU device when its canvas is probed.
// ORIVON_LINUX_CARD=1: the computer's own graphics card, chosen as the browser chooses it for a person.
export const FLAGS = process.env.ORIVON_LINUX_CARD === '1' ? ['--force-color-profile=srgb'] : [`--use-angle=${process.env.ANGLE ?? 'default'}`, '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader',
  '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--ignore-gpu-blocklist', '--force-color-profile=srgb']

export async function tools () {
  const checkout = process.env.ORIVON
  if (checkout === undefined) throw new Error('set ORIVON to a checkout of the browser, built by scripts/build/build-e2e.mjs')
  const load = (path) => import(pathToFileURL(join(resolve(checkout), path)).href)
  const launcher = await load('test/support/launch-electron.mjs')
  const helpers = await load('test/support/smoke-helpers.mjs')
  return { checkout: resolve(checkout), ...launcher, ...helpers }
}

export async function startBrowser (kit, { flags = [], profile, keepProfile = false } = {}) {
  const app = await kit.launchElectron({
    appPath: kit.checkout,
    // ORIVON_LINUX_FLAGS=none starts Orivon as a person's starts, with no switch for drawing.
    args: [kit.HERMETIC_RESOLVER, ...(process.env.ORIVON_LINUX_FLAGS === 'none' ? [] : FLAGS), ...flags],
    ...(profile === undefined ? {} : { seedProfile: profile })
  })
  app.context().setDefaultTimeout(30_000)
  // Orivon answers a page's dialogs itself. With no listener here Playwright answers too, and the loser of that race
  // ("No dialog is showing") is a rejection nobody takes, which ends the run.
  app.context().on('dialog', () => {})
  await markDocuments(app.context())
  const chrome = kit.findChrome(app)
  return { app, chrome, served: (origin) => shownByMain({ app }, origin), close: (beforeClose) => kit.closeElectron(app, { keepProfile, ...(beforeClose === undefined ? {} : { beforeClose }) }) }
}

/** On a Mac, Orivon's shortcuts take Cmd where elsewhere they take Ctrl; switching tabs stays on Ctrl+Tab. */
export const shortcut = (keyCode, modifiers, platform = process.platform) =>
  platform === 'darwin' && keyCode !== 'Tab' ? modifiers.map((one) => one === 'control' ? 'meta' : one) : modifiers

/** A key as a person presses it, which the browser's own shortcuts see. `urlPart` names the view it goes to. */
export async function press (app, urlPart, keyCode, modifiers = []) {
  await app.evaluate(({ webContents }, [part, code, mods]) => {
    const target = webContents.getAllWebContents().find((one) => one.getURL().includes(part))
    if (target === undefined) throw new Error(`no view at ${part}`)
    for (const type of ['keyDown', 'keyUp']) target.sendInputEvent({ type, keyCode: code, modifiers: mods })
  }, [urlPart, keyCode, shortcut(keyCode, modifiers)])
}

/** The page leaves without "Leave this page?", which it asks while a program runs. */
export const leaveUnasked = (page) => page.evaluate(() => { BeforeUnloadEvent.prototype.preventDefault = () => {} })

export const tabView = (kit, on, origin) => kit.tabViews(on.app, on.chrome).find((page) => page.url().startsWith(origin))

/** Answers whatever Orivon asks until `stop` is called: what it said, and what was pressed, go into `asked`. */
export function answering (kit, on, answer, asked) {
  let stopped = false
  const one = async (part) => {
    if (!(await kit.popoverShown(on.app, part))) return
    const page = on.app.windows().filter((w) => w.url().includes(part) && !w.isClosed()).at(-1)
    if (page === undefined) return
    const root = part === 'overlay=question' ? '.q' : '.site-prompt'
    await page.waitForSelector(`${root}:not(.arming)`, { timeout: 5_000 })
    const words = (await page.locator(root).innerText()).replaceAll('\n', ' | ')
    if (answer === 'escape') await page.keyboard.press('Escape')
    else {
      const buttons = part === 'overlay=question' ? page.locator(BUTTONS) : page.locator('.site-prompt .btn-row .btn')
      // In a question panel the button that says yes is number 0, wherever it stands; under the address bar it stands last.
      const names = await buttons.allInnerTexts()
      const no = names.findIndex((name) => /block|deny|cancel|not now|don.t/i.test(name))
      const panel = part === 'overlay=question'
      const button = answer === 'allow'
        ? (panel ? page.locator(`${BUTTONS}[data-button="0"]`) : buttons.nth(names.length - 1))
        : panel ? page.locator(`${BUTTONS}:not([data-button="0"])`).first() : buttons.nth(no < 0 ? 0 : no)
      await button.click()
      // Some need a second press.
      await page.waitForTimeout(700).catch(() => {})
      if (!page.isClosed() && await kit.popoverShown(on.app, part)) await button.click({ timeout: 2_000 }).catch(() => {})
    }
    asked.push({ question: words, answer })
    await kit.delay(800)
  }
  const loop = (async () => {
    while (!stopped) {
      for (const part of PROMPTS) await one(part).catch(() => {})
      await kit.delay(250)
    }
  })()
  return async () => { stopped = true; await loop }
}

/** The tab's page once its document has been the same, loaded and with nothing asked, for a second. */
export async function settledTab (kit, on, origin, limit = 30_000) {
  const until = Date.now() + limit
  let held
  let since = 0
  while (Date.now() < until) {
    const page = tabView(kit, on, origin)
    const document_ = await page?.evaluate(() => document.readyState === 'loading' ? null : performance.timeOrigin).catch(() => null) ?? null
    let asking = false
    for (const part of PROMPTS) asking ||= await kit.popoverShown(on.app, part).catch(() => false)
    if (document_ === null || asking || held?.page !== page || held.document_ !== document_) {
      held = document_ === null || asking ? undefined : { page, document_ }
      since = Date.now()
    } else if (Date.now() - since >= 1000) return page
    await kit.delay(100)
  }
  return undefined
}

/** The window sized until the tab's view is exactly `width` x `height`. Says which way held. */
export async function sizeView (kit, on, page, width, height) {
  let before
  for (let turn = 0; turn < 4; turn++) {
    const now = await page.evaluate(() => [innerWidth, innerHeight]).catch(async (error) => {
      // The document went away while it was read: read the next one.
      if (!/context was destroyed/i.test(String(error)) || turn === 3) throw error
      await page.waitForLoadState('domcontentloaded')
      return undefined
    })
    if (now === undefined) continue
    if (now[0] === width && now[1] === height) return 'window'
    // A hidden view does not follow its window: growing or shrinking it again would only move the window.
    if (before !== undefined && before[0] === now[0] && before[1] === now[1]) break
    before = now
    await on.app.evaluate(({ BaseWindow }, [dw, dh]) => {
      const win = BaseWindow.getAllWindows()[0]
      const [w, h] = win.getContentSize()
      win.setMinimumSize(1, 1)
      win.setContentSize(w + dw, h + dh)
    }, [width - now[0], height - now[1]])
    await kit.delay(300)
  }
  await page.setViewportSize({ width, height })
  return 'emulation'
}

/** The dedicated Workers of pages at `origin` the browser still holds. */
export async function workersAt (on, origin) {
  return await on.app.evaluate(async ({ webContents }, [part, chrome]) => {
    const view = webContents.getAllWebContents().find((one) => one.getURL().includes(chrome))
    view.debugger.attach('1.3')
    try {
      const { targetInfos } = await view.debugger.sendCommand('Target.getTargets')
      return targetInfos.filter((one) => /worker/.test(one.type) && one.url.startsWith(part)).length
    } finally {
      view.debugger.detach()
    }
  }, [origin, CHROME])
}
