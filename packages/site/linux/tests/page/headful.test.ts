// The page in a headful Chromium under an X server, driven by xdotool with real keyboard layouts, and by the browser's own
// composition, drag and clipboard. What a program would read is told by libxkbcommon (replay.c). Run with
// `HEADFUL=1 xvfb-run -a npx vitest run tests/page/headful.test.ts`; it needs xdotool, setxkbmap and libxkbcommon-dev.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild-wasm'
import { chromium, type Browser, type BrowserContext, type CDPSession, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { shimAt } from '../../tool/shim.js'

const here = import.meta.dirname
const scratch = mkdtempSync(join(tmpdir(), 'headful-'))
const replay = join(scratch, 'replay')
let server: Server
let browser: Browser
let context: BrowserContext
let page: Page
let cdp: CDPSession
let url = ''

interface Call { call: string, args: any[] }
const seen = (): Promise<Call[]> => page.evaluate(() => (globalThis as any).seen)
const clear = (): Promise<void> => page.evaluate(() => { (globalThis as any).seen.length = 0 })
const calls = async (name: string): Promise<any[][]> => (await seen()).filter((c) => c.call === name).map((c) => c.args)
const inputs = async (): Promise<any[]> => (await calls('input')).map((args) => args[0])
const tell = (what: string, value?: unknown): Promise<void> => page.evaluate(([w, v]) => { (globalThis as any).tell(w, v) }, [what, value] as const)
const settle = (ms = 250): Promise<void> => page.waitForTimeout(ms)
const xdo = (...args: string[]): void => { execFileSync('xdotool', args, { env: { ...process.env, LC_ALL: 'C.UTF-8' } }) }
let keymap = ''

/** What a program would read of the events seen since the last `clear`. */
async function typed (): Promise<string> {
  const parts: Buffer[] = []
  const say = (line: string): void => { parts.push(Buffer.from(line)) }
  const map = (text: string): void => { say(`K ${Buffer.byteLength(text)}\n${text}`) }
  map(keymap)
  for (const event of await inputs()) {
    if (event.type === 'keymap') { keymap = event.text; map(keymap) } else if (event.type === 'modifiers') say(`m ${event.depressed} ${event.latched} ${event.locked} ${event.group}\n`)
    else if (event.type === 'key') say(`k ${event.code} ${event.down ? 1 : 0}\n`)
    else if (event.type === 'text' && event.kind === 'commit') say(`t ${event.text}\n`)
  }
  return execFileSync(replay, { input: Buffer.concat(parts), encoding: 'utf8' })
}

/** A new page, so that nothing learned of one layout stays for the next. */
async function open (layout: string): Promise<void> {
  execFileSync('setxkbmap', [layout])
  await page?.close()
  page = await context.newPage()
  await page.goto(url)
  await page.waitForFunction(() => (globalThis as any).display !== undefined, undefined, { timeout: 15000 })
  cdp = await context.newCDPSession(page)
  await page.bringToFront()
  await page.mouse.click(400, 300)
  await settle(500)
  keymap = (await inputs()).filter((e) => e.type === 'keymap').at(-1).text
  await clear()
}

describe.skipIf(process.env.HEADFUL === undefined)('a headful browser', () => {
  beforeAll(async () => {
    execFileSync('gcc', ['-O1', '-o', replay, join(here, 'replay.c'), '-lxkbcommon'])
    const files = new Map<string, string>()
    for (const [name, entry] of [['page.js', 'page.ts'], ['stand-in.js', 'stand-in.ts']] as const) {
      const out = await build({ entryPoints: [join(here, entry)], bundle: true, write: false, format: 'esm', alias: { 'node:child_process': join(here, 'fake/child_process.ts'), 'node:fs/promises': join(here, 'fake/fs.ts'), 'orivon-shim/electron': join(shimAt(), 'src/shim-electron') } })
      files.set(`/${name}`, out.outputFiles[0]!.text)
    }
    files.set('/', '<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module" src="page.js"></script>')
    files.set('/other', '<!doctype html><meta charset="utf-8"><textarea autofocus></textarea>')
    server = createServer((request, response) => {
      const body = files.get(request.url ?? '/')
      response.writeHead(body === undefined ? 404 : 200, { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'content-type': request.url?.endsWith('.js') === true ? 'text/javascript' : 'text/html; charset=utf-8' })
      response.end(body)
    })
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`
    execFileSync('setxkbmap', ['de'])
    browser = await chromium.launch({ headless: false, ...(process.env.CHROMIUM === undefined ? {} : { executablePath: process.env.CHROMIUM }), args: ['--no-sandbox', '--window-position=0,0'] })
    context = await browser.newContext({ viewport: null, permissions: ['clipboard-read', 'clipboard-write'] })
  }, 90000)

  afterAll(async () => {
    await browser?.close()
    server?.close()
  })

  it('types AltGr and dead keys on a German layout', async () => {
    await open('de')
    xdo('type', '--delay', '40', 'zy')
    for (const key of ['q', 'e', '7', '0', 'less']) xdo('keydown', 'ISO_Level3_Shift', 'key', key, 'keyup', 'ISO_Level3_Shift')
    await settle()
    expect(await typed()).toBe('zy@€{}|')
    await clear()
    xdo('key', '--delay', '60', 'dead_acute', 'e', 'dead_circumflex', 'a', 'e')
    await settle()
    expect(await typed()).toBe('éâe')
  }, 30000)

  it('types a circumflex with the dead key of a French layout', async () => {
    await open('fr')
    xdo('key', '--delay', '60', 'dead_circumflex', 'e', 'dead_circumflex', 'i', 'dead_diaeresis', 'u', 'z')
    await settle()
    expect(await typed()).toBe('êîüz')
  }, 30000)

  it('types AltGr and accented letters on an Italian layout', async () => {
    await open('it')
    xdo('type', '--delay', '40', 'ciò è')
    for (const key of ['ograve', 'agrave', 'egrave']) xdo('keydown', 'ISO_Level3_Shift', 'key', key, 'keyup', 'ISO_Level3_Shift')
    await settle()
    expect(await typed()).toBe('ciò è@#[')
  }, 30000)

  it('takes a Japanese composition, as text for an input method and as keys without one', async () => {
    await open('us')
    const compose = async (): Promise<void> => {
      for (const text of ['n', 'に', 'にほ', 'にほん']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
      await cdp.send('Input.imeSetComposition', { text: '日本', selectionStart: 2, selectionEnd: 2 })
      await cdp.send('Input.insertText', { text: '日本' })
    }
    await tell('text-input', { x: 100, y: 100, height: 16 })
    await settle()
    await compose()
    await settle()
    const events = (await inputs()).filter((e) => e.type === 'text')
    // The browser tells the last composition once more as it ends it.
    expect(events.filter((e) => e.kind === 'preedit').map((e) => e.text)).toEqual(['n', 'に', 'にほ', 'にほん', '日本', '日本', ''])
    expect(events.filter((e) => e.kind === 'commit').map((e) => e.text)).toEqual(['日本'])
    await tell('text-input', undefined)
    await settle()
    await clear()
    await compose()
    await settle()
    expect(await typed()).toBe('日本')
  }, 30000)

  it('copies out to another page and pastes back in', async () => {
    await open('us')
    await tell('copy', 'from the program')
    await settle()
    const other = await context.newPage()
    await other.goto(`${url}other`)
    await other.bringToFront()
    await other.click('textarea')
    xdo('key', 'ctrl+v')
    await settle()
    expect(await other.inputValue('textarea')).toBe('from the program')
    await other.fill('textarea', 'from another page')
    await other.press('textarea', 'Control+a')
    xdo('key', 'ctrl+c')
    await settle()
    await other.close()
    await page.bringToFront()
    await page.mouse.click(400, 300)
    await clear()
    xdo('key', 'ctrl+v')
    await settle(500)
    await tell('paste')
    await settle()
    expect((await calls('pasted'))[0]?.[0]).toBe('from another page')
  }, 30000)

  it('goes to fullscreen and holds the pointer when the program asks', async () => {
    await open('us')
    await tell('fullscreen', true)
    await settle()
    xdo('mousemove', '300', '300', 'click', '1')
    await settle(800)
    expect((await calls('fullscreen')).map((a) => a[0])).toContain(true)
    await tell('fullscreen', false)
    await settle(800)
    expect((await calls('fullscreen')).map((a) => a[0]).at(-1)).toBe(false)
    await tell('pointer-lock', true)
    await settle()
    xdo('click', '1')
    await settle(800)
    expect(await page.evaluate(() => document.pointerLockElement?.tagName)).toBe('CANVAS')
    await clear()
    for (let i = 0; i < 40; i++) xdo('mousemove_relative', '--sync', '40', '0')
    await settle(500)
    const moves = (await inputs()).filter((e) => e.type === 'pointer' && e.kind === 'move')
    expect(moves.at(-1)!.x - moves[0]!.x).toBeGreaterThan(1200)
    await tell('pointer-lock', false)
    await settle()
    expect(await page.evaluate(() => document.pointerLockElement)).toBeNull()
  }, 40000)

  it('hands a dropped file to the program', async () => {
    await open('us')
    const file = join(scratch, 'a note.txt')
    writeFileSync(file, 'dropped')
    const data = { items: [], files: [file], dragOperationsMask: 1 }
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type, x: 120, y: 80, data })
    await settle(500)
    expect(await calls('drop')).toEqual([[120, 80, [expect.stringMatching(/^file:\/\/\/orivon\/picked\/[0-9a-f]{24}\/a%20note\.txt$/)]]])
  }, 30000)
})
