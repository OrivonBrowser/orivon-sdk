// The window manager's XDND against GTK 3 as an X11 program, on an X server of this computer. Run by dnd.sh.
import { spawn, type ChildProcess } from 'node:child_process'
import { connect } from 'node:net'
import { WindowManager } from '../../src/display/xwm/manager.js'
import type { XwmShell } from '../../src/display/xwm/shell.js'

const DISPLAY = ':78'
const env = { ...process.env, DISPLAY, GDK_BACKEND: 'x11' }
const children: ChildProcess[] = []
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))
let failures = 0
function check (ok: boolean, what: string): void {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) failures++
}
const quiet = (): void => {}
const shell: XwmShell = {
  canvas: () => ({ width: 800, height: 600 }), show: quiet, hide: quiet, iconify: quiet, retitle: quiet,
  activate: quiet, raise: quiet, fullscreen: quiet, grab: quiet, report: text => { console.log(`report: ${text}`) }, clipboard: undefined,
}

async function until (find: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !find(); i++) await sleep(50)
}

async function target (title: string, args: string[]): Promise<{ id: number, said: () => string }> {
  let said = ''
  const child = spawn(process.env.TARGET ?? '', [title, ...args], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  child.stdout?.on('data', data => { said += String(data) })
  children.push(child)
  await until(() => said.includes('window '))
  await sleep(500)
  return { id: Number(/window (\d+)/.exec(said)?.[1]), said: () => said.replace(/window \d+\n/, '') }
}

async function main (): Promise<void> {
  children.push(spawn('Xvfb', [DISPLAY, '-screen', '0', '800x600x24', '-nolisten', 'tcp'], { stdio: 'ignore' }))
  await sleep(1500)
  const socket = connect(`/tmp/.X11-unix/X${DISPLAY.slice(1)}`)
  const wm = new WindowManager({ send: bytes => { socket.write(bytes) }, close: () => { socket.destroy() } }, shell)
  socket.on('data', chunk => { wm.receive(chunk) })
  await wm.start()

  const files = await target('files', [])
  const uris = 'file:///orivon/picked/a/my%20note.txt\r\nfile:///orivon/picked/b\r\n'
  wm.drop(files.id, new Map([['text/uri-list', uris], ['text/plain', 'x']]), { x: 40, y: 50 })
  await until(() => files.said() !== '')
  check(files.said().includes('file:///orivon/picked/a/my%20note.txt file:///orivon/picked/b'), `files reach a GTK window (${files.said().trim()})`)

  const text = await target('text', ['text'])
  const many = ['text/plain;charset=utf-8', 'text/plain', 'UTF8_STRING', 'STRING', 'TEXT'].map(type => [type, 'dragged words'] as const)
  for (let drop = 1; drop <= 2; drop++) {
    wm.drop(text.id, new Map(many), { x: 40, y: 50 })
    await until(() => text.said().split('dragged words').length > drop)
  }
  check(text.said().split('dragged words').length === 3, `text reaches it, and again (${text.said().trim()})`)
  wm.drop(files.id, new Map([['image/x-none', 'x']]), { x: 40, y: 50 })
  await sleep(500)
  check(files.said().split('got ').length === 2, 'a kind the window does not take is not dropped')
}

main().catch((error: unknown) => { check(false, String(error)) }).finally(() => {
  for (const child of children) child.kill()
  process.exit(failures === 0 ? 0 : 1)
})
