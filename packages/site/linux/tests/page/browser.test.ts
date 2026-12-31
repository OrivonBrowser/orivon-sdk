// The page in headless Chromium, real keys and mouse, against the stand-in display Worker.

import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import { build } from 'esbuild-wasm'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { shimAt } from '../../tool/shim.js'

let server: Server
let browser: Browser
let page: Page

interface Call { call: string, args: any[] }
const seen = (): Promise<Call[]> => page.evaluate(() => (globalThis as any).seen)
const clear = (): Promise<void> => page.evaluate(() => { (globalThis as any).seen.length = 0 })
const inputs = async (): Promise<any[]> => (await seen()).filter((c) => c.call === 'input').map((c) => c.args[0])
const tell = (what: string, value?: unknown): Promise<void> => page.evaluate(([w, v]) => { (globalThis as any).tell(w, v) }, [what, value] as const)
const settle = (): Promise<void> => page.waitForTimeout(80)

beforeAll(async () => {
  const here = import.meta.dirname
  const files = new Map<string, string>()
  for (const [name, entry] of [['page.js', 'page.ts'], ['stand-in.js', 'stand-in.ts']] as const) {
    const out = await build({
      entryPoints: [join(here, entry)], bundle: true, write: false, format: 'esm',
      alias: { 'node:child_process': join(here, 'fake/child_process.ts'), 'node:fs/promises': join(here, 'fake/fs.ts'), 'orivon-shim/electron': join(shimAt(), 'src/shim-electron') }
    })
    files.set(`/${name}`, out.outputFiles[0]!.text)
  }
  files.set('/', '<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module" src="page.js"></script>')
  files.set('/orivon-linux/app.json', JSON.stringify({ program: '/orivon-linux/app.wasm', sha256: '0'.repeat(64), argv0: 'app', args: [], env: {}, cwd: '/', files: [] }))
  server = createServer((request, response) => {
    const body = files.get(request.url ?? '/')
    response.writeHead(body === undefined ? 404 : 200, {
      'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp',
      'content-type': request.url === '/' ? 'text/html' : 'text/javascript'
    })
    response.end(body)
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  // A machine may hold a Chromium of its own, named here, instead of Playwright's download.
  browser = await chromium.launch(process.env.CHROMIUM === undefined ? {} : { executablePath: process.env.CHROMIUM })
  const context = await browser.newContext({ viewport: { width: 800, height: 600 }, permissions: ['clipboard-read', 'clipboard-write'] })
  page = await context.newPage()
  const address = server.address() as { port: number }
  await page.goto(`http://127.0.0.1:${address.port}/`)
  await page.waitForFunction(() => (globalThis as any).display !== undefined, undefined, { timeout: 15000 })
  await settle()
}, 60000)

afterAll(async () => {
  await browser?.close()
  server?.close()
})

describe('the page', () => {
  it('tells the display the clock of the programs before it hears the first of them', async () => {
    // The runtime sets the clock while it starts the page's first program.
    expect((await seen()).some((c) => c.call === 'connect')).toBe(false)
    await page.evaluate(() => {
      const scope = globalThis as any
      scope[Symbol.for('orivon.shim.computer-start')] = { started: performance.timeOrigin - 5000 }
      scope.children[0].emit('spawn')
    })
    await settle()
    const clocks = (await seen()).filter((c) => c.call === 'clock').map((c) => c.args[0] as number)
    expect(clocks).toHaveLength(3)
    // The Worker's own time starts a little after the page's.
    for (const clock of clocks) expect(clock >= 5000 && clock < 65_000).toBe(true)
  })

  it('starts the Worker with the canvas and gives each program its sockets and environment', async () => {
    const calls = await seen()
    expect(calls.find((c) => c.call === 'create')?.args).toEqual([{ width: 800, height: 600, scale: 1 }, 'OffscreenCanvas'])
    expect(calls.filter((c) => c.call === 'connect').map((c) => c.args)).toEqual([['/run/user/1000/wayland-0', 1], ['/run/user/1000/orivon-gpu-0', 1], ['/run/user/1000/orivon-xwm', 1]])
    const [spawned] = await page.evaluate(() => (globalThis as any).spawned)
    expect(spawned.env).toMatchObject({ WAYLAND_DISPLAY: 'wayland-0', ORIVON_MEMFD_OWN: '1', XKB_CONFIG_ROOT: '/tmp' })
    expect(spawned.sockets).toEqual(['/run/user/1000/wayland-0', '/run/user/1000/orivon-gpu-0', '/run/user/1000/orivon-xwm', '/run/user/1000/bus', '/run/user/1000/pulse/native'])
    expect((await inputs()).find((e) => e.type === 'keymap')?.text).toContain('xkb_symbols')
  })

  it('sends keys by their place with the modifiers', async () => {
    await clear()
    await page.keyboard.down('Shift')
    await page.keyboard.press('KeyA')
    await page.keyboard.up('Shift')
    await settle()
    const events = await inputs()
    expect(events.filter((e) => e.type === 'key').map((e) => [e.code, e.down])).toEqual([[42, true], [30, true], [30, false], [42, false]])
    expect(events.filter((e) => e.type === 'modifiers').map((e) => e.depressed)).toEqual([1, 0])
  })

  it('learns a key it did not know before it sends it', async () => {
    await clear()
    await page.evaluate(() => {
      const field = document.querySelector('textarea')!
      field.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2', key: 'é', bubbles: true }))
      field.dispatchEvent(new KeyboardEvent('keyup', { code: 'Digit2', key: 'é', bubbles: true }))
    })
    await settle()
    const types = (await inputs()).map((e) => e.type)
    expect(types).toEqual(['keymap', 'key', 'key'])
  })

  it('releases every key and button when the focus goes', async () => {
    await clear()
    await page.keyboard.down('Control')
    await page.mouse.move(10, 10)
    await page.mouse.down()
    await page.evaluate(() => { (document.activeElement as HTMLElement).blur() })
    await page.mouse.up()
    await page.keyboard.up('Control')
    await settle()
    const events = await inputs()
    expect(events.filter((e) => e.type === 'key').map((e) => e.down)).toEqual([true, false])
    expect(events.filter((e) => e.type === 'pointer' && e.kind !== 'move').map((e) => e.kind)).toEqual(['down', 'cancel'])
    const off = events.findIndex((e) => e.type === 'focus' && !e.on)
    expect(events.findIndex((e) => e.type === 'key' && !e.down)).toBeLessThan(off)
  })

  it('sends the pointer in window units, buttons as Linux numbers them, a drag beyond the canvas', async () => {
    await clear()
    await page.mouse.move(100, 50)
    await page.mouse.down()
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(900, 700)
    await page.mouse.up({ button: 'right' })
    await page.mouse.up()
    await settle()
    const events = (await inputs()).filter((e) => e.type === 'pointer')
    expect(events.filter((e) => e.kind !== 'move').map((e) => [e.kind, e.button])).toEqual([['down', 0x110], ['down', 0x111], ['up', 0x111], ['up', 0x110], ['leave', 0]])
    expect(events.find((e) => e.x === 900)).toMatchObject({ kind: 'move', y: 700 })
    expect(events[0]).toMatchObject({ x: 100, y: 50 })
  })

  it('sends a wheel as notches', async () => {
    await clear()
    await page.mouse.move(20, 20)
    await page.mouse.wheel(0, 120)
    await settle()
    const wheel = (await inputs()).find((e) => e.type === 'wheel')
    expect(wheel).toMatchObject({ x: 20, y: 20 })
    expect(wheel.dy).toBeGreaterThan(0)
  })

  it('types composed text on keys of its own, or gives it to the program\'s input method', async () => {
    await clear()
    await page.keyboard.insertText('中')
    await settle()
    let events = await inputs()
    expect(events.map((e) => e.type)).toEqual(['keymap', 'key', 'key'])
    await tell('text-input', { x: 40, y: 50, height: 18 })
    await settle()
    await clear()
    await page.keyboard.insertText('語')
    await settle()
    events = await inputs()
    expect(events).toEqual([{ type: 'text', kind: 'commit', text: '語', cursor: 3 }])
    await tell('text-input', undefined)
  })

  it('shows the program\'s title and cursor', async () => {
    await tell('title', 'A window')
    await tell('cursor', { name: 'text' })
    await settle()
    expect(await page.title()).toBe('A window')
    expect(await page.evaluate(() => document.querySelector('canvas')!.style.cursor)).toBe('text')
  })

  it('writes what a program copied to the clipboard', async () => {
    await tell('copy', 'from the program')
    await page.waitForFunction(async () => (await navigator.clipboard.readText()) === 'from the program', undefined, { timeout: 5000 })
    const html = await page.evaluate(async () => { const [item] = await navigator.clipboard.read(); return (await (await item!.getType('text/html')).text()) })
    expect(html).toContain('<b>copied</b>')
  })

  it('has the clipboard in the program before the keys of a paste', async () => {
    await page.evaluate(() => navigator.clipboard.writeText('from outside'))
    await clear()
    await page.keyboard.press('Control+v')
    await settle()
    const events = (await inputs()).filter((e) => e.type === 'key')
    expect(events.map((e) => [e.code, e.down])).toEqual([[29, true], [47, true], [47, false], [29, false]])
    await tell('paste')
    await settle()
    const pasted = (await seen()).find((c) => c.call === 'pasted')
    expect(pasted?.args[0]).toBe('from outside')
    expect(pasted?.args[1]).toContain('UTF8_STRING')
  })

  it('keeps a program\'s own copy, with the kinds no browser holds, when it is pasted again', async () => {
    const outside = async (): Promise<Call[]> => (await seen()).filter((c) => c.call === 'outside')
    await page.evaluate(() => navigator.clipboard.writeText('of another day'))
    await tell('copy', 'two\nlines')
    await page.waitForFunction(async () => (await navigator.clipboard.readText()) === 'two\nlines', undefined, { timeout: 5000 })
    await clear()
    await page.keyboard.press('Control+v')
    await settle()
    expect(await outside()).toEqual([])
    await tell('copy-shape')
    await settle()
    await page.keyboard.press('Control+v')
    await settle()
    expect(await outside()).toEqual([])
    await page.evaluate(() => navigator.clipboard.writeText('newer'))
    await page.keyboard.press('Control+v')
    await settle()
    expect(await outside()).toHaveLength(1)
  })

  it('keeps a program\'s own picture, which the browser gives back encoded anew, until another is copied', async () => {
    const outside = async (): Promise<Call[]> => (await seen()).filter((c) => c.call === 'outside')
    const picture = async (alpha: number): Promise<void> => await page.evaluate(async (a) => {
      const canvas = new OffscreenCanvas(5, 3)
      const paint = canvas.getContext('2d')!
      paint.fillStyle = `rgba(200, 40, 7, ${a})`
      paint.fillRect(0, 0, 4, 3)
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
      ;(globalThis as any).picture = bytes
    }, alpha)
    await picture(0.3)
    await page.evaluate(() => { const it = globalThis as any; it.tell('copy-picture', it.picture) })
    await page.waitForFunction(async () => (await navigator.clipboard.read())[0]?.types.includes('image/png'), undefined, { timeout: 5000 })
    await clear()
    await page.keyboard.press('Control+v')
    await page.waitForTimeout(200)
    expect(await outside()).toEqual([])
    await picture(0.9)
    await page.evaluate(async () => { await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([(globalThis as any).picture], { type: 'image/png' }) })]) })
    await page.keyboard.press('Control+v')
    await page.waitForTimeout(200)
    expect(await outside()).toHaveLength(1)
  })

  it('gives the keyboard back after a minimized window\'s button', async () => {
    await tell('minimized', [{ id: 4, title: 'Away' }])
    await page.click('[role="toolbar"] button')
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA')
    await tell('minimized', [])
  })

  it('takes no key the person was typing as the answer to a question, and gives the keyboard back', async () => {
    await page.evaluate(() => {
      const it = globalThis as any
      void it.ask('Open a link?', 'Open', async () => { it.opened = true }, new AbortController().signal)
    })
    await page.waitForSelector('[role="dialog"]')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Space')
    expect(await page.evaluate(() => (globalThis as any).opened)).toBeUndefined()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => (globalThis as any).opened)).toBe(true)
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA')
  })

  it('asks before opening a link for a program the person is not typing in, though they pressed something', async () => {
    await page.evaluate(() => { const it = globalThis as any; it.tabs = []; window.open = ((url: string) => { it.tabs.push(url); return null }) as typeof window.open })
    await page.mouse.click(5, 5)
    await page.evaluate(() => { void (globalThis as any).links.openUri('https://one.example/', new AbortController().signal, 1) })
    expect(await page.evaluate(() => (globalThis as any).tabs)).toEqual(['https://one.example/'])
    await page.evaluate(() => { void (globalThis as any).links.openUri('https://two.example/', new AbortController().signal, 2) })
    await page.waitForSelector('[role="dialog"]')
    expect(await page.evaluate(() => (globalThis as any).tabs)).toEqual(['https://one.example/'])
    await page.click('[role="dialog"] button:nth-of-type(2)')
  })

  it('asks before opening a picker for a program the person is not typing in, though they pressed something', async () => {
    await page.evaluate(() => { const it = globalThis as any; it.picks = []; ;(window as any).showSaveFilePicker = async () => { it.picks.push('save'); throw new DOMException('closed', 'AbortError') } })
    await page.mouse.click(5, 5)
    await page.evaluate(() => { void (globalThis as any).links.saveFile({ title: '', name: 'a', filters: [] }, new AbortController().signal, 1) })
    expect(await page.evaluate(() => (globalThis as any).picks)).toEqual(['save'])
    await page.evaluate(() => { void (globalThis as any).links.saveFile({ title: '', name: 'b', filters: [] }, new AbortController().signal, 2) })
    await page.waitForSelector('[role="dialog"]')
    expect(await page.evaluate(() => (globalThis as any).picks)).toEqual(['save'])
    await page.click('[role="dialog"] button:nth-of-type(2)')
  })

  it('gives dropped files to the program', async () => {
    await clear()
    await page.evaluate(() => {
      const data = new DataTransfer()
      data.items.add(new File(['abc'], '../a b.txt'))
      document.querySelector('canvas')!.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: 5, clientY: 6 }))
    })
    await settle()
    const day = await page.evaluate(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}` })
    expect((await seen()).find((c) => c.call === 'drop')?.args).toEqual([5, 6, [`file:///orivon/app/drop/${day}/__a%20b.txt`]])
    expect(await page.evaluate(() => (globalThis as any).stored)).toEqual([[`/orivon/app/drop/${day}/__a b.txt`, 3]])
  })

  it('gives dragged text and links to the program', async () => {
    await clear()
    await page.evaluate(() => {
      const data = new DataTransfer()
      data.setData('text/plain', 'a line')
      data.setData('text/uri-list', 'https://example.org/')
      document.querySelector('canvas')!.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: 7, clientY: 8 }))
    })
    await settle()
    expect((await seen()).find((c) => c.call === 'drop')?.args).toEqual([7, 8, [], { 'text/plain': 'a line', 'text/uri-list': 'https://example.org/' }])
  })

  it('says why each dropped file was not taken, once for each reason', async () => {
    const said: string[] = []
    const hear = (message: { text: () => string }): void => { said.push(message.text()) }
    page.on('console', hear)
    const drop = async (count: number): Promise<void> => {
      await page.evaluate((n) => {
        const data = new DataTransfer()
        for (let i = 0; i < n; i++) data.items.add(new File(['x'], `f${i}`))
        document.querySelector('canvas')!.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
      }, count)
      await settle()
    }
    await drop(101)
    await drop(101)
    await page.evaluate(() => { (globalThis as any).refuseWrites = 'EACCES' })
    await drop(1)
    await page.evaluate(() => { (globalThis as any).refuseWrites = 'ENOSPC' })
    await drop(1)
    await page.evaluate(() => { delete (globalThis as any).refuseWrites })
    page.off('console', hear)
    expect(said).toHaveLength(3)
    expect(said[0]).toContain('at most 100 files')
    expect(said[0]).not.toContain('"fs"')
    expect(said[1]).toContain('"fs"')
    expect(said[2]).not.toContain('"fs"')
  })

  it('lets the lines about ended programs be put away, and gives the keyboard back', async () => {
    await tell('error', 'broken')
    await page.waitForSelector('[role="status"]')
    await page.click('button[aria-label="Close these lines"]')
    expect(await page.locator('[role="status"]').count()).toBe(0)
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA')
    await tell('error', 'again')
    await page.waitForSelector('[role="status"]')
    expect(await page.textContent('[role="status"]')).toContain('again')
    await page.click('button[aria-label="Close these lines"]')
  })

  it('follows the size of the window and of the screen\'s pixels', async () => {
    await clear()
    await page.setViewportSize({ width: 640, height: 480 })
    await settle()
    expect((await seen()).find((c) => c.call === 'resize')?.args[0]).toEqual({ width: 640, height: 480, scale: 1 })
  })

  it('has the browser ask before the page is left while a program runs', async () => {
    expect(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))).toBe(true)
  })

  it('says how a program ended', async () => {
    await page.evaluate(() => {
      const [child] = (globalThis as any).children
      child.stderr.emit('data', 'no such file\n')
      child.emit('exit', 3, null)
    })
    await settle()
    expect(await page.textContent('[role="status"]')).toBe('app.wasm ended with exit code 3\nno such file')
    expect((await seen()).find((c) => c.call === 'ended')?.args).toEqual([1])
  })

  it('says a program is arriving, and calls it by the name it calls itself', async () => {
    expect(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))).toBe(false)
    await page.evaluate(() => { (globalThis as any).display.spawn('/orivon-linux/app.wasm', [], { sha256: '0'.repeat(64), argv0: 'sample' }) })
    await page.waitForSelector('[role="progressbar"]', { timeout: 5000 })
    expect(await page.textContent('[role="progressbar"]')).toBe('Loading sample ...')
    // Started is not yet on the screen: the line stays until a window is.
    await page.evaluate(() => { (globalThis as any).children.at(-1).emit('spawn') })
    expect(await page.locator('[role="progressbar"]').count()).toBe(1)
    await page.evaluate(() => { (globalThis as any).children.at(-1).emit('exit', 0, null) })
    expect(await page.locator('[role="progressbar"]').count()).toBe(0)
    expect(await page.textContent('[role="status"]')).toContain('sample ended with exit code 0')
  })

  it('connects a later program at once, whose clock is known', async () => {
    await clear()
    await page.evaluate(() => { (globalThis as any).display.spawn('/later.wasm', [], { sha256: '0'.repeat(64) }) })
    await settle()
    expect((await seen()).filter((c) => c.call === 'connect')).toHaveLength(3)
    await page.evaluate(() => { (globalThis as any).children.at(-1).emit('exit', 0, null) })
  })

  it('gives the programs of two displays of one page X displays of their own', async () => {
    const numbers = await page.evaluate(async () => {
      const scope = globalThis as any
      const other = await scope.openDisplay({ workerUrl: './stand-in.js', parent: document.body.appendChild(document.createElement('div')) })
      other.spawn('/app.wasm', [], { sha256: '0'.repeat(64) })
      other.close()
      return scope.spawned.map((one: any) => one.env.ORIVON_X_DISPLAY)
    })
    expect(new Set(numbers).size).toBe(numbers.length)
  })

  it('starts nothing once it is closed, and lets its keys go at the time it is', async () => {
    await page.locator('textarea[aria-label="Program input"]').focus()
    await page.keyboard.down('a')
    await settle()
    await clear()
    const said = await page.evaluate(async () => {
      const { display } = globalThis as any
      const starting = display.start().then(() => 'started', (error: Error) => error.message)
      display.close()
      let thrown = 'spawned'
      try { display.spawn('/app.wasm', [], { sha256: '0'.repeat(64) }) } catch (error) { thrown = (error as Error).message }
      return [await starting, thrown]
    })
    expect(said).toEqual(['the display was closed', 'the display was closed'])
    const released = (await inputs()).find((input) => input.type === 'key' && input.down === false)
    const now = await page.evaluate(() => Math.round(performance.timeOrigin + performance.now() - (globalThis as any)[Symbol.for('orivon.shim.computer-start')].started) >>> 0)
    expect(Math.abs(now - (released?.time as number))).toBeLessThan(60_000)
    await page.keyboard.up('a')
  })
})
