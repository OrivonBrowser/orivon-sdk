import { appendFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, vi } from 'vitest'
import { serveSite } from './site.ts'
import type { Site, SiteOptions } from './site.ts'

// The gate in real browsers. The driver is a `playwright-core` package that the repository does not carry: `ORIVON_GATE_DRIVER` names
// its folder and the driver's own `PLAYWRIGHT_BROWSERS_PATH` the engines. Without the folder every browser test is skipped, and the
// skipped title says so. `ORIVON_GATE_ENGINES` limits the run to some of the three engines, `ORIVON_GATE_SHOTS` is a folder that
// takes one PNG per state (`<engine>-<state>-<width>-<scheme>.png`).

// The driver is loaded at run time from a folder, so its types are not here: each value that comes from it is named for what the tests use it as.
export type Page = any
export type Context = any
export type Frame = any

/** The three engines; `chromium-full` is Chromium's whole browser, which the run names when it wants it: it puts up its own prompt for an `orivon:` link and holds the tab until that is answered. */
export const ENGINES = ['chromium', 'firefox', 'webkit'] as const
export type Engine = typeof ENGINES[number] | 'chromium-full'
/** The engine a build belongs to. */
export const family = (engine: Engine): 'chromium' | 'firefox' | 'webkit' => (engine === 'chromium-full' ? 'chromium' : engine)

const FOLDER = process.env['ORIVON_GATE_DRIVER']
const ENTRY = FOLDER === undefined ? '' : join(FOLDER, 'index.mjs')
export const DRIVER_FOUND = ENTRY !== '' && existsSync(ENTRY)
export const SKIPPED = 'no browser driver: set ORIVON_GATE_DRIVER to the folder of a playwright-core package'
const SHOTS = process.env['ORIVON_GATE_SHOTS']

export const ENGINES_RUN: readonly Engine[] = (process.env['ORIVON_GATE_ENGINES'] ?? ENGINES.join(',')).split(',').map((name) => name.trim()).filter((name): name is Engine => (ENGINES as readonly string[]).includes(name) || name === 'chromium-full')
const FACTS = process.env['ORIVON_GATE_FACTS']

/** Records what an engine did where that is a finding and not a pass or a fail: one JSON line per fact in the file `ORIVON_GATE_FACTS` names. */
export function fact (engine: Engine, name: string, value: unknown): void {
  if (FACTS !== undefined) appendFileSync(FACTS, `${JSON.stringify({ engine, name, value })}\n`)
}

let loaded: Promise<any> | undefined
/** The driver's module. */
export function driver (): Promise<any> {
  loaded ??= import(/* @vite-ignore */ pathToFileURL(ENTRY).href)
  return loaded
}

async function launch (engine: Engine): Promise<any> {
  const pw = await driver()
  // The headless shell is Chromium's engine with no browser around it; the whole browser holds a tab behind its own prompt after an `orivon:` link.
  if (engine === 'chromium-full') return pw.chromium.launch({ headless: true, channel: 'chromium' })
  return pw[engine].launch({ headless: true })
}

export interface Entry { type: string, text: string }

export interface VisitOptions {
  site?: SiteOptions
  /** Options of the browser context: viewport, colour scheme, reduced motion, forced colours, user agent. */
  context?: Record<string, unknown>
  /** Scripts that run in every document before the page's own. */
  init?: string[]
  /** Answers every request to this address from the test, so it never reaches the network. */
  fulfil?: Record<string, { status?: number, body: string, headers?: Record<string, string> }>
}

export interface Visit {
  engine: Engine
  page: Page
  context: Context
  site: Site
  /** Console messages, in order. */
  console: Entry[]
  /** Errors that reached the page. */
  errors: string[]
  /** Every request the page made, by address. */
  requests: string[]
  dialogs: string[]
  /** What the test answered itself instead of the network: the address and the headers of each request. */
  answered: Array<{ url: string, headers: Record<string, string> }>
  /** Goes to a path of the site and returns when the document is parsed, or at the first byte (`commit`) for a page that never ends its parsing. */
  open: (path?: string, until?: 'commit' | 'domcontentloaded') => Promise<void>
}

export type Run = (options: VisitOptions, body: (visit: Visit) => Promise<void>) => Promise<void>

/** A phone as the engine can pretend to be one: a descriptor where it has them, a user agent where it does not. */
export async function phone (engine: Engine): Promise<Record<string, unknown>> {
  const pw = await driver()
  if (family(engine) === 'chromium') return { ...pw.devices['Pixel 7'] }
  if (engine === 'webkit') return { ...pw.devices['iPhone 13'] }
  return { viewport: { width: 393, height: 727 }, userAgent: 'Mozilla/5.0 (Android 14; Mobile; rv:150.0) Gecko/150.0 Firefox/150.0', hasTouch: true }
}

/** Writes the page as it is to the shots folder, named for the engine, the state, the page's width and the colour scheme. */
export async function shot (visit: Visit, state: string, scheme: 'light' | 'dark' = 'light'): Promise<void> {
  if (SHOTS === undefined) return
  mkdirSync(SHOTS, { recursive: true })
  const width = visit.page.viewportSize()?.width ?? 0
  await visit.page.screenshot({ path: join(SHOTS, `${visit.engine}-${state}-${String(width)}-${scheme}.png`) })
}

/**
 * The tests of one file, once per engine. `body` gets a runner: `run(options, visit => ...)` starts a site, opens a fresh context and
 * a page on it, and closes both when the test ends, so no test leaves anything for the next.
 */
export function inBrowsers (title: string, body: (run: Run, engine: Engine) => void): void {
  vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })
  describe.skipIf(!DRIVER_FOUND)(`${title}, in real browsers (${DRIVER_FOUND ? ENGINES_RUN.join(', ') : SKIPPED})`, () => {
    describe.each(ENGINES_RUN)('%s', (engine) => {
      let browser: any
      beforeAll(async () => { browser = await launch(engine); fact(engine, 'version', browser.version()) })
      afterAll(async () => { await browser?.close() })

      const run: Run = async (options, test) => {
        const site = await serveSite(options.site)
        const context = await browser.newContext(options.context ?? {})
        const answered: Visit['answered'] = []
        try {
          for (const script of options.init ?? []) await context.addInitScript({ content: script })
          for (const [address, answer] of Object.entries(options.fulfil ?? {})) {
            await context.route(address, async (route: any) => {
              answered.push({ url: route.request().url(), headers: await route.request().allHeaders() })
              await route.fulfill({ status: answer.status ?? 200, body: answer.body, headers: answer.headers ?? { 'content-type': 'text/html' } })
            })
          }
          const page = await context.newPage()
          const visit: Visit = { engine, page, context, site, console: [], errors: [], requests: [], dialogs: [], answered, open: async (path = '', until = 'domcontentloaded') => { await page.goto(`${site.url}${path}`, { waitUntil: until }) } }
          page.on('console', (message: any) => { visit.console.push({ type: message.type(), text: message.text() }) })
          page.on('pageerror', (error: unknown) => { visit.errors.push(String(error)) })
          page.on('request', (request: any) => { visit.requests.push(request.url()) })
          page.on('dialog', (dialog: any) => { visit.dialogs.push(dialog.message()); void dialog.dismiss() })
          await test(visit)
        } finally {
          await context.close().catch(() => undefined)
          await site.close()
        }
      }
      body(run, engine)
    })
  })
}
