// Starts a checked X server again and again with the display's window manager and a program: run by checked.sh.
import { spawn } from 'node:child_process'
import type { Socket } from 'node:net'
import { WindowManager } from '../../src/display/xwm/manager.js'
import type { XwmShell } from '../../src/display/xwm/shell.js'

const [,, times = '20', server = 'Xwayland', program = 'xeyes', ...args] = process.argv
const DISPLAY = process.env.X_DISPLAY ?? ':78'
const env = { ...process.env, DISPLAY, ASAN_OPTIONS: 'detect_leaks=0' }
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))
const nothing = (): void => {}
const shell: XwmShell = {
  canvas: () => ({ width: 800, height: 600 }),
  show: nothing, hide: nothing, iconify: nothing, retitle: nothing, activate: nothing, raise: nothing, fullscreen: nothing, grab: nothing, report: nothing,
  clipboard: { offered: nothing, outside: undefined },
}

/** Answers what was wrong, or an empty text. */
async function start (): Promise<string> {
  const x = spawn(server, [DISPLAY, '-rootless', '-wm', '3', '-nolisten', 'tcp', '-nolock'], { env, stdio: ['ignore', 'ignore', 'pipe', 'pipe'] })
  let said = ''
  let ended: string | undefined
  x.stderr?.on('data', (text: Buffer) => { said += text.toString() })
  x.on('exit', (code, signal) => { ended = String(code ?? signal) })
  const pipe = x.stdio[3] as Socket
  pipe.on('error', nothing)
  const manager = new WindowManager({ send: bytes => { if (!pipe.destroyed) pipe.write(bytes) }, close: () => { pipe.destroy() } }, shell)
  pipe.on('data', (bytes: Buffer) => { manager.receive(bytes) })
  // A server that ends at once never answers: that is told below.
  manager.start().catch(nothing)
  await sleep(Math.random() * 500)
  const client = spawn(program, args, { env, stdio: 'ignore' })
  client.on('error', error => { said += `ERROR: ${error.message}` })
  await sleep(500 + Math.random() * 2000)
  const early = ended
  // Half of the time the program goes first and the server lives on without it.
  if (Math.random() < 0.5) { client.kill('SIGKILL'); await sleep(300) }
  x.kill('SIGTERM')
  await sleep(200)
  client.kill('SIGKILL')
  x.kill('SIGKILL')
  if (early !== undefined) return `the server ended by itself (${early})\n${said}`
  return said.includes('ERROR: ') ? said : ''
}

let wrong = 0
for (let i = 0; i < Number(times); i++) {
  const what = await start()
  if (what === '') continue
  wrong++
  console.log(`not ok start ${i}: ${what.slice(0, 4000)}`)
}
if (wrong === 0) console.log(`ok ${times} starts of the checked X server`)
process.exit(wrong === 0 ? 0 : 1)
