// What the specs of this folder share: the built sites served from this computer the way a developer serves them, a
// browser with a fresh profile, and a tab read the way a person sees it. Copied by run.mjs into a browser checkout,
// below its test folder, beside its own support.
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, normalize } from 'node:path'
import type { ElectronApplication, Page } from 'playwright'
import { launchElectron, profileDirOf } from '../support/launch-electron.mjs'
import { delay, findChrome, findViewShowing, HERMETIC_RESOLVER, waitFor } from '../support/smoke-helpers.mjs'
import { clickAddressBarRetrying, closeElectronApp, pressCommand, shellWindowCount, waitForAddressBarStable, waitForTcpReady } from '../support/e2e-helpers.js'
import { answerQuestion, waitQuestion } from '../support/question-support.js'
import { popoverShown } from '../support/smoke-helpers.mjs'

export { closeElectronApp, delay, profileDirOf, waitFor }

/** The folder sites.mjs wrote into: <SITES>/<name>/dist is a site. */
export const SITES = process.env['ORIVON_LINUX_SITES'] ?? ''
export const siteBuilt = (name: string): boolean => SITES !== '' && existsSync(join(SITES, name, 'dist/index.html'))

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.gz': 'application/gzip', '.txt': 'text/plain' }

export interface Served { url: string, server: Server, hits: { path: string, at: number }[] }

/** A folder on 127.0.0.1, with no header but the type: what any static server does. `pages` answers paths from memory. */
export async function serve (folder: string | undefined, pages: Record<string, string> = {}, headers: Record<string, string> = {}, at = 0): Promise<Served> {
  const hits: Served['hits'] = []
  const server = createServer((request, response) => {
    const asked = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname)
    hits.push({ path: asked, at: Date.now() })
    const path = asked.endsWith('/') ? `${asked}index.html` : asked
    const held = pages[path]
    if (held !== undefined) { response.writeHead(200, { ...headers, 'content-type': TYPES[extname(path)] ?? 'text/html' }).end(held); return }
    const file = folder === undefined ? undefined : join(folder, normalize(path))
    if (file === undefined || !file.startsWith(folder as string) || !existsSync(file) || !statSync(file).isFile()) { response.writeHead(404).end(); return }
    response.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': statSync(file).size })
    createReadStream(file).pipe(response)
  })
  await new Promise<void>((resolve) => { server.listen(at, '127.0.0.1', resolve) })
  return { url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, server, hits }
}

/** The site served by `orivon-sdk preview`, as a developer serves it: with the headers an installed site is given. */
export async function previewSite (name: string, at?: number): Promise<{ url: string, port: number, close: () => void }> {
  const port = at ?? await freePort()
  // The command line of the SDK's checkout, which run.mjs names.
  const bin = process.env['ORIVON_LINUX_SDK'] ?? ''
  const child = spawn(process.execPath, [bin, 'preview', '--quiet', '--port', String(port)], { cwd: join(SITES, name), stdio: ['ignore', 'pipe', 'pipe'] })
  let said = ''
  for (const stream of [child.stdout, child.stderr]) stream?.on('data', (chunk) => { said += String(chunk) })
  // A site that is stale or half built is refused with a sentence, which is the failure to read.
  await waitForTcpReady('127.0.0.1', port, 40_000).catch((error: unknown) => { throw new Error(`orivon-sdk preview of ${name} did not serve: ${said.trim() || String(error)}`) })
  return { url: `http://127.0.0.1:${String(port)}`, port, close: () => { child.kill() } }
}

async function freePort (): Promise<number> {
  const held = createServer()
  await new Promise<void>((resolve) => { held.listen(0, '127.0.0.1', resolve) })
  const { port } = held.address() as AddressInfo
  await new Promise((resolve) => { held.close(resolve) })
  return port
}

/** What a server says to isolate its pages, as `orivon-sdk preview` does. */
export const ISOLATING = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless' }

/** Closes the tab at `url` as the person does. One they pressed into, whose program still runs, asks first and is left. */
export async function closeTab (on: Browser, url: string): Promise<void> {
  await pressCommand(on.app, url, 'tab.close')
  await answerQuestion(on.app, 'Leave', 5_000).catch(() => {})
}

/** Reloads the tab as the person does. One they pressed into, whose program still runs, asks first and is left. */
export async function reloadTab (on: Browser, url: string): Promise<void> {
  await pressCommand(on.app, url, 'nav.reload')
  await answerQuestion(on.app, 'Leave', 5_000).catch(() => {})
  // The old page is gone before anything is read of the new one.
  await delay(1000)
}

/** `lines` is all a tab's console said; `errors` only what it said as an error, with the pages' uncaught ones. */
export interface Browser { app: ElectronApplication, chrome: ReturnType<typeof findChrome>, lines: string[], errors: string[] }

/** `profile`: the folder of an earlier browser closed with `keepProfile`, which is this one started again. */
export async function browser (args: string[] = [], profile?: string, seedProfile?: (folder: string) => void | Promise<void>): Promise<Browser> {
  // A machine with no graphics card gives no WebGL2 without this, and the display draws with it.
  const app = await launchElectron({ appPath: '.', args: [HERMETIC_RESOLVER, '--enable-unsafe-swiftshader', ...args], ...(profile === undefined ? {} : { reuseProfile: profile }), ...(seedProfile === undefined ? {} : { seedProfile }) })
  const lines: string[] = []
  const errors: string[] = []
  await waitFor(async () => await shellWindowCount(app) === 2)
  const chrome = findChrome(app)
  // The leave question is Orivon's to ask and a spec's to answer: Playwright would answer the dialog behind it itself,
  // and fail the run when Orivon had already closed it.
  app.context().on('dialog', () => {})
  // From the context, not a page: a tab's view is replaced when a site's question is answered.
  app.context().on('console', (message) => {
    lines.push(message.text())
    if (message.type() === 'error') errors.push(`${message.page()?.url() ?? 'worker'}: ${message.text()}`)
  })
  app.context().on('weberror', (error) => {
    lines.push(`pageerror: ${error.error().message}`)
    errors.push(`${error.page()?.url() ?? 'worker'}: uncaught ${error.error().message}`)
  })
  return { app, chrome, lines, errors }
}

/** The tab's page at `url`, once shown. Its console goes into `lines`. */
export async function viewAt (on: Browser, url: string, timeoutMs = 20_000): Promise<Page> {
  if (!(await waitFor(() => findViewShowing(on.app, on.chrome, url) !== undefined, timeoutMs))) throw new Error(`no tab shows ${url}`)
  return findViewShowing(on.app, on.chrome, url) as unknown as Page
}

/** Types the address, and answers the question the site's manifest raises, if one is asked: with `press`, else by granting. */
export async function open (on: Browser, url: string, asked: { question?: string } = {}, press?: string): Promise<Page> {
  await waitForAddressBarStable(on.chrome)
  await clickAddressBarRetrying(on.chrome, url)
  const answer = await waitQuestion(on.app, 6_000).then(async (panel) => {
    const said = (await panel.locator('.q').innerText()).replaceAll('\n', ' | ')
    const buttons = await panel.locator('.q .btn-row .btn').allInnerTexts()
    await panel.waitForSelector('.q:not(.arming)')
    // The first button is the one that accepts, in every question of consent.
    await panel.click(press === undefined ? '.q .btn-row .btn[data-button="0"]' : `.q .btn-row .btn:text-is("${press}")`)
    return `${said} [${buttons.join(', ')}]`
  }, () => undefined)
  if (answer !== undefined) asked.question = answer
  // A granted site's tab is rebuilt with what it was granted: the view is read anew until it has its isolation.
  if (answer !== undefined) await delay(3000)
  return await viewAt(on, `${url}/`)
}

/** A website is asked in the prompt under the address bar: what it says, then the button pressed, or Escape for neither. */
export async function answerPrompt (on: Browser, label: 'Allow' | 'Block' | 'Escape', timeoutMs = 10_000): Promise<string> {
  if (!(await waitFor(async () => await popoverShown(on.app, 'overlay=site-prompt'), timeoutMs))) throw new Error('no question was asked')
  const prompt = on.app.windows().filter((one) => one.url().includes('overlay=site-prompt') && !one.isClosed()).at(-1) as Page
  await prompt.waitForSelector('.site-prompt:not(.arming)')
  const said = await prompt.locator('.site-prompt').innerText()
  if (label === 'Escape') await prompt.keyboard.press('Escape').catch(() => {})
  // The button that says yes is worded by what it grants ("Grant WebGPU"), and stands last.
  else if (label === 'Allow') await prompt.locator('.btn-row .btn').last().click().catch(() => {})
  else await prompt.click('.btn-row .btn:text-is("Block")').catch(() => {})
  return said.replaceAll('\n', ' | ')
}

/** With ORIVON_LINUX_PICTURES naming a folder, the tab's picture is kept there, for reading beside the program on Linux. */
export async function picture (page: Page, name: string): Promise<void> {
  const to = process.env['ORIVON_LINUX_PICTURES']
  if (to !== undefined && to !== '') await page.screenshot({ path: join(to, `${name}.png`) })
}

/** How many colours the tab's picture holds, sampled: a page with a window drawn holds more than the backdrop's one. */
export async function colours (page: Page): Promise<number> {
  const shot = await page.screenshot()
  return await page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
    context.drawImage(image, 0, 0)
    const pixels = new Uint32Array(context.getImageData(0, 0, image.width, image.height).data.buffer)
    const seen = new Set<number>()
    for (let i = 0; i < pixels.length; i += 97) seen.add(pixels[i] as number)
    return seen.size
  }, shot.toString('base64'))
}
