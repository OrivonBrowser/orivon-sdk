// The window manager against this machine's Xwayland, with Weston (headless) as its compositor and real X programs as
// clients. The display's side is a recorder; what the windows are told is read back with the X programs' own tools.
// Run by run.sh.
import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { connect, createServer } from 'node:net'
import { promisify } from 'node:util'
import type { ClipboardLink } from '../../src/seams.js'
import { WindowManager } from '../../src/display/xwm/manager.js'
import type { XWindowState, XwmShell } from '../../src/display/xwm/shell.js'
import { EventMask, Requests } from '../../src/display/xwm/x11/requests.js'
import { XStream } from '../../src/display/xwm/x11/stream.js'

const run = promisify(execFile)
const DISPLAY = ':77'
const env = { ...process.env, DISPLAY, WAYLAND_DISPLAY: 'wayland-x11' }
const canvas = { width: 800, height: 600 }
const shown = new Map<number, XWindowState>()
const activated: number[] = []
const children: ChildProcess[] = []
let failures = 0

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))
async function until<T> (what: string, find: () => T | undefined, ms = 10000): Promise<T | undefined> {
  const end = Date.now() + ms
  for (;;) {
    const found = find()
    if (found !== undefined) return found
    if (Date.now() > end) { check(false, `timed out: ${what}`); return undefined }
    await sleep(50)
  }
}
function check (ok: boolean, what: string): void {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) failures++
}
const start = (command: string, args: string[]): ChildProcess => {
  const child = spawn(command, args, { env, stdio: 'ignore' })
  children.push(child)
  return child
}
const titled = (title: string): XWindowState | undefined => [...shown.values()].find(w => w.title === title)

const clipboard: ClipboardLink & { types: string[], read?: (type: string) => Promise<Uint8Array> } = {
  types: [],
  offered (types, read) { this.types = types; this.read = read },
  outside: undefined,
}
const shell: XwmShell = {
  canvas: () => canvas,
  show: window => { shown.set(window.id, window) },
  hide: id => { shown.delete(id) },
  iconify: () => {},
  retitle: () => {},
  activate: id => { activated.push(id) },
  raise: () => {},
  fullscreen: () => {},
  grab: () => {},
  report: text => { console.log(`report: ${text}`) },
  clipboard,
}

/** A client of our own, for what no program at hand does on request. */
async function client (): Promise<{ x: XStream, requests: Requests, root: number }> {
  const socket = connect(`/tmp/.X11-unix/X${DISPLAY.slice(1)}`)
  const x = new XStream({ send: bytes => { socket.write(bytes) }, close: () => { socket.destroy() } })
  socket.on('data', chunk => { x.receive(chunk) })
  const setup = await x.open()
  return { x, requests: new Requests(x), root: setup.screen.root }
}

async function main (): Promise<void> {
  start('weston', ['--backend=headless', '--socket=wayland-x11', '--idle-time=0'])
  await sleep(1500)
  const xwayland = spawn('Xwayland', [DISPLAY, '-rootless', '-wm', '3', '-nolisten', 'tcp', '-terminate', '60'], { env, stdio: ['ignore', 'ignore', 'inherit', 'pipe'] })
  children.push(xwayland)
  const pipe = xwayland.stdio[3] as import('node:net').Socket
  const wm = new WindowManager({ send: bytes => { pipe.write(bytes) }, close: () => { pipe.destroy() } }, shell)
  pipe.on('data', chunk => { wm.receive(chunk) })
  await wm.start()
  console.log('the window manager runs')

  start('xterm', ['-T', 'first', '-e', 'sleep', '60'])
  const first = await until('xterm', () => titled('first'))
  check(first?.maximized === true && first.rect.width === 800 && first.rect.height === 600 && !first.decorated, `the first window fills the canvas (${JSON.stringify(first?.rect)})`)
  check(first?.role === 'toplevel' && first.appId === 'XTerm', `its role and class (${first?.role}, ${first?.appId})`)
  check('serial' in (first?.surface ?? {}) || 'objectId' in (first?.surface ?? {}), `Xwayland named its surface (${JSON.stringify(first?.surface, (_, v) => typeof v === 'bigint' ? String(v) : v)})`)

  const eyes = start('xeyes', ['-geometry', '200x150', '-title', 'eyes'])
  const second = await until('xeyes', () => titled('eyes'))
  check(second !== undefined && !second.maximized && second.decorated, 'a second window floats with a title bar')
  check(second !== undefined && second.rect.width === 200 && second.rect.height === 150 && second.rect.y >= 30, `at its own size, below the bar (${JSON.stringify(second?.rect)})`)
  const info = (await run('xwininfo', ['-name', 'eyes'], { env })).stdout
  check(info.includes('Width: 200') && info.includes(`Absolute upper-left X:  ${second?.rect.x}`), 'the program is where the window manager says')
  const ewmh = (await run('xprop', ['-root', '_NET_ACTIVE_WINDOW', '_NET_SUPPORTING_WM_CHECK'], { env })).stdout
  // xeyes says it takes no input (WM_HINTS), so the terminal stays the active one.
  check(ewmh.includes(`0x${first?.id.toString(16)}`), `a window that takes no input does not become the active one (${ewmh.split('\n')[0]})`)

  // A dialog, and a menu that maps by itself.
  const own = await client()
  const dialog = own.x.newId()
  own.requests.createWindow(dialog, own.root, 0, 0, 100, 80)
  own.requests.changeProperty(dialog, 68 /* WM_TRANSIENT_FOR */, 33, 32, [second?.id ?? 0])
  own.requests.changeProperty(dialog, 39, 31, 8, new TextEncoder().encode('dialog'))
  own.requests.map(dialog)
  const box = await until('the dialog', () => titled('dialog'))
  check(box?.parent === second?.id && Math.abs((box?.rect.x ?? 0) - ((second?.rect.x ?? 0) + 50)) <= 1, `a dialog is centred on its parent (${JSON.stringify(box?.rect)})`)
  const menu = own.x.newId()
  own.requests.createWindow(menu, own.root, 300, 200, 60, 40, EventMask.structureNotify, true)
  own.requests.changeProperty(menu, 39, 31, 8, new TextEncoder().encode('menu'))
  own.requests.map(menu)
  const popup = await until('the menu', () => titled('menu'))
  check(popup?.role === 'popup' && popup.rect.x === 300 && popup.rect.y === 200 && !popup.decorated, `a menu is a popup where the program put it (${JSON.stringify(popup?.rect)})`)
  own.requests.unmap(menu)
  await until('the menu gone', () => titled('menu') === undefined ? true : undefined)

  // A title that changes, a close button.
  own.requests.changeProperty(dialog, 39, 31, 8, new TextEncoder().encode('renamed'))
  check(await until('the new title', () => titled('renamed')) !== undefined, 'a title that changes is told')
  own.requests.destroyWindow(dialog)
  wm.close(second?.id ?? 0)
  const code = await new Promise<number | string | null>(resolve => { eyes.on('exit', (c, s) => { resolve(c ?? s) }) })
  check(await until('eyes gone', () => titled('eyes') === undefined ? true : undefined) === true, `the close button ends the program (${String(code)})`)

  // Maximize as a program asks it.
  start('xclock', ['-title', 'clock', '-geometry', '120x120'])
  const clock = await until('xclock', () => titled('clock'))
  if (clock !== undefined) wm.maximize(clock.id, true)
  await until('maximized', () => titled('clock')?.maximized === true ? true : undefined)
  check((await run('xwininfo', ['-name', 'clock'], { env })).stdout.includes('Width: 800'), 'a maximized window is as large as the canvas')

  // The clipboard, both ways.
  const owner = spawn('sh', ['-c', 'printf "from X \\303\\251" | xclip -selection clipboard -i -quiet -loops 10'], { env, stdio: 'ignore' })
  children.push(owner)
  await until('the offer', () => clipboard.read === undefined ? undefined : true)
  const text = new TextDecoder().decode(await clipboard.read?.('text/plain;charset=utf-8') ?? new Uint8Array())
  check(text === 'from X \u00e9', `what an X program copies is read (${clipboard.types.join(' ')}: ${JSON.stringify(text)})`)
  const long = 'x'.repeat(300000)
  clipboard.outside = { types: ['text/plain;charset=utf-8'], read: async () => new TextEncoder().encode('from the page \u00fc') }
  wm.outsideChanged()
  await sleep(200)
  const pasted = (await run('xclip', ['-selection', 'clipboard', '-o'], { env })).stdout
  check(pasted === 'from the page \u00fc', `what was copied elsewhere is pasted (${JSON.stringify(pasted)})`)
  clipboard.outside = { types: ['text/plain;charset=utf-8'], read: async () => new TextEncoder().encode(long) }
  wm.outsideChanged()
  await sleep(200)
  const big = (await run('xclip', ['-selection', 'clipboard', '-o'], { env, maxBuffer: 1 << 24 })).stdout
  check(big === long, `300 kB goes in parts (${big.length})`)
  await session()
}

/** xsession: the server starts at the first connection, and the program's end is the session's. */
async function session (): Promise<void> {
  const path = `${process.env['XDG_RUNTIME_DIR']}/xwm`
  shown.clear()
  let managers = 0
  const server = createServer(socket => {
    managers++
    const wm = new WindowManager({ send: bytes => { socket.write(bytes) }, close: () => { socket.destroy() } }, shell)
    socket.on('data', chunk => { wm.receive(chunk) })
    socket.on('error', () => {})
    socket.on('close', () => { wm.end() })
    void wm.start()
  })
  await new Promise<void>(resolve => { server.listen(path, resolve) })
  const child = spawn(process.env['XSESSION'] ?? 'xsession', ['sh', '-c', 'sleep 1; test ! -e /tmp/.X78-none && xterm -T inside -e sleep 2; exit 7'],
    { env: { ...env, ORIVON_X_DISPLAY: '78', ORIVON_XWM: path }, stdio: ['ignore', 'ignore', 'inherit'] })
  children.push(child)
  await sleep(500)
  check(managers === 0, 'no server runs before a program connects')
  const inside = await until('the program in the session', () => titled('inside'), 20000)
  check(inside?.maximized === true && managers === 1, 'the server starts at the first connection')
  const code = await new Promise<number | null>(resolve => { child.on('exit', resolve) })
  check(code === 7, `the session ends as its program did (${String(code)})`)
  await until('its windows gone', () => titled('inside') === undefined ? true : undefined)
  server.close()
}

process.on('SIGTERM', () => { for (const child of children) child.kill('SIGTERM'); process.exit(1) })
main().then(() => {
  console.log(`RESULT ${failures === 0 ? 'PASS' : 'FAIL'}: ${failures} failed`)
}, error => { console.log(`RESULT FAIL: ${String(error)}`); failures++ }).finally(() => {
  for (const child of children.reverse()) child.kill('SIGTERM')
  process.exit(failures === 0 ? 0 : 1)
})
