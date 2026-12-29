// One program's site in one tab of Orivon, driven by a scenario: `session(run, scenario)` gives the scenario the tab, a
// CDP session, what the program said since it was last asked, and xdotool and setxkbmap on the run's X display.
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { headless } from '../../orivon/lib/headless.mjs'
import { answering, press, settledTab, sizeView, startBrowser, tabView, tools } from '../../orivon/lib/browser.mjs'
import { listen } from '../../orivon/lib/said.mjs'
import { asksAtInstall, freePort, makeSite, preview } from '../../orivon/lib/site.mjs'
import { counter, coverageFile } from '../../run/lib/coverage.mjs'

await headless(pathToFileURL(process.argv[1]).href)

export const xdo = (...args) => execFileSync('xdotool', args, { encoding: 'utf8' }).trim()
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

export async function session ({ program, args = [], out, size = [800, 600], env = {}, files, layout, ready = 'ready' }, scenario) {
  const run = { program: resolve(program), args, env, files: files ?? (process.env.PROBE_FILES || undefined), capabilities: undefined }
  mkdirSync(out, { recursive: true })
  const work = join(resolve(out), '.site')
  const kit = await tools()
  await makeSite(run, work)
  const asks = asksAtInstall(work)
  const site = await preview(work, await freePort())
  const on = await startBrowser(kit)
  // Set while the browser is connected: with no client left an X server goes back to its first keymap.
  if (layout !== undefined) setLayout(layout)
  const result = { console: [], errors: [], questions: [], documents: 0 }
  const origin = new URL(site.url).origin
  const counts = counter()
  const said = listen(on, origin, result, counts)
  const stopAnswers = answering(kit, on, 'allow', result.questions)
  let read = 0
  try {
    await on.chrome.click('#address')
    await on.chrome.fill('#address', site.url)
    await on.chrome.press('#address', 'Enter')
    if (asks) await kit.waitFor(() => result.questions.length > 0, 20000)
    let page
    if (!(await kit.waitFor(async () => {
      page = tabView(kit, on, origin)
      return page !== undefined && await page.evaluate(() => document.readyState !== 'loading').catch(() => false)
    }, 30000))) throw new Error('no tab')
    await sizeView(kit, on, page, size[0], size[1])
    page = (await settledTab(kit, on, origin)) ?? page
    const cdp = await page.context().newCDPSession(page)
    const t = {
      kit, on, origin, cdp, result, said,
      get page () { return page },
      press: (part, key, mods) => press(on.app, part, key, mods),
      /** The lines the program said that were not read yet. */
      lines () { const all = said.output.split('\n').filter((l) => l !== ''); const fresh = all.slice(read); read = all.length; return fresh },
      async until (text, limit = 20000) { if (!(await kit.waitFor(() => said.output.includes(text), limit))) throw new Error(`the program did not say ${text}`) },
      async settle (ms = 400) { await sleep(ms) },
      shot: async (name) => { writeFileSync(join(out, `${name}.png`), await page.screenshot()) },
      /** Where the canvas sits on the X screen, for xdotool's pointer. */
      async screenAt () {
        const box = await on.app.evaluate(({ BaseWindow, webContents }, part) => {
          const win = BaseWindow.getAllWindows()[0]
          const content = win.getContentBounds()
          const view = win.contentView.children.find((child) => child.webContents?.getURL().includes(part))
          return { x: content.x + (view?.getBounds().x ?? 0), y: content.y + (view?.getBounds().y ?? 0), found: view !== undefined }
        }, origin)
        return box
      }
    }
    if (ready !== null) await t.until(ready, 40000)
    await sleep(500)
    await scenario(t)
  } finally {
    writeFileSync(join(out, 'output.txt'), said.output)
    writeFileSync(join(out, 'console.txt'), result.console.join('\n'))
    await stopAnswers()
    said.stop()
    const counted = coverageFile(undefined)
    if (counted !== undefined) counts.write(counted)
    site.close()
    await on.close()
    rmSync(work, { recursive: true, force: true })
  }
  return result
}

/** `name` or `name:variant`, as xkeyboard-config has them. */
export function setLayout (name) {
  const [layout, variant] = name.split(':')
  execFileSync('setxkbmap', ['-model', layout === 'jp' ? 'jp106' : 'pc105', '-layout', layout, ...(variant === undefined ? [] : ['-variant', variant])])
}
