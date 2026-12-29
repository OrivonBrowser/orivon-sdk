// The Linux half of a run, inside the sandbox of the C library's libc/test.sh: a Weston of its own, the program in it, the
// steps as input events. Started by linux.mjs as `node linux-inside.mjs <config.json>`; everything it leaves is in the
// config's folder. Input needs an X server under Weston (Weston's headless backend takes none), so it runs on Xvfb.
import { spawn, spawnSync } from 'node:child_process'
import { closeSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const config = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const { folder, width, height, steps } = config
const result = { exit: null, error: null, copied: [], shots: [], after: [], unjudged: [] }
const running = []
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const run = (command, args, options = {}) => {
  const done = spawnSync(command, args, { timeout: 15000, encoding: 'utf8', ...options })
  if (done.status !== 0) throw new Error(`${command} ${args.join(' ')}: ${done.error?.message ?? done.stderr?.trim() ?? done.status}`)
  return done.stdout
}
const start = (command, args, options) => {
  const child = spawn(command, args, options)
  child.on('error', (error) => { result.error ??= `${command}: ${error.message}` })
  running.push(child)
  return child
}
async function until (what, test, limit = 15000) {
  for (const from = Date.now(); Date.now() - from < limit; await sleep(50)) { const found = test(); if (found) return found }
  throw new Error(`${what} did not come within ${limit} ms`)
}
const log = (name) => openSync(join(folder, name), 'w')
const reads = (name) => { try { return readFileSync(join(folder, name), 'utf8') } catch { return '' } }

const runtime = join(folder, 'runtime')
mkdirSync(runtime, { mode: 0o700, recursive: true })
const env = { ...process.env, XDG_RUNTIME_DIR: runtime, XKB_DEFAULT_LAYOUT: 'us' }

async function compositor () {
  const x = start('Xvfb', ['-displayfd', '3', '-screen', '0', `${width + 200}x${height}x24`, '-nolisten', 'tcp'], { env, stdio: ['ignore', 'ignore', log('xvfb.log'), 'pipe'] })
  let number = ''
  x.stdio[3].on('data', (data) => { number += data })
  await until('Xvfb', () => number.includes('\n'))
  env.DISPLAY = `:${number.trim()}`
  start('weston', ['--backend=x11', '--renderer=pixman', `--width=${width}`, `--height=${height}`, '--shell=kiosk', '--socket=wayland-judge', '--debug', '--idle-time=0', '--no-config', ...(config.xwayland ? ['--xwayland'] : [])],
    { env, cwd: folder, stdio: ['ignore', 'ignore', log('weston.err')] })
  env.WAYLAND_DISPLAY = 'wayland-judge'
  await until('Weston', () => readdirSync(runtime).includes('wayland-judge'))
  // Weston listens for X clients itself and starts Xwayland at the first one; it says which display it took.
  if (config.xwayland) env.X_DISPLAY = `:${await until('Weston\'s X display', () => /listening on display :(\d+)/i.exec(reads('weston.err'))?.[1])}`
  // The pointer starts beside the output, as a tab's does before the first event; keys go to Weston's window.
  run('xdotool', ['mousemove', String(width + 100), '10'], { env })
  const window = await until('the window of Weston', () => /window id (\d+)/.exec(reads('weston.err'))?.[1])
  run('xdotool', ['windowfocus', window], { env })
}

/** The compositor's own picture of the output. */
function picture () {
  const into = join(folder, 'taking')
  mkdirSync(into, { recursive: true })
  run('weston-screenshooter', [], { env, cwd: into, env: { ...env, XDG_PICTURES_DIR: into } })
  const [file] = readdirSync(into)
  if (file === undefined) throw new Error('weston-screenshooter wrote nothing')
  const path = join(folder, 'last.png')
  renameSync(join(into, file), path)
  return readFileSync(path)
}
async function still ({ quiet = 500, limit = 15000 }) {
  const from = Date.now()
  let last = picture()
  let since = Date.now()
  while (Date.now() - from < limit) {
    await sleep(100)
    const next = picture()
    if (!next.equals(last)) { last = next; since = Date.now() } else if (Date.now() - since >= quiet) return
  }
  throw new Error(`the picture did not stay still within ${limit} ms`)
}

const KEYS = { Control: 'ctrl', Shift: 'shift', Alt: 'alt', Meta: 'super', Enter: 'Return', Backspace: 'BackSpace', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', PageUp: 'Prior', PageDown: 'Next', ' ': 'space' }
const keysym = (key) => key.split('+').map((part) => KEYS[part] ?? (/^[A-Za-z0-9]$|^.{2,}$/.test(part) ? part : `0x${part.codePointAt(0).toString(16)}`)).join('+')
const input = (...args) => run('xdotool', args.map(String), { env })

async function take (step) {
  switch (step.type) {
    case 'move': input('mousemove', step.x, step.y); break
    case 'click': input('mousemove', step.x, step.y); input('click', step.button ?? 1); break
    case 'down': input('mousedown', step.button ?? 1); break
    case 'up': input('mouseup', step.button ?? 1); break
    case 'wheel': {
      input('mousemove', step.x, step.y)
      if (step.dy !== 0) input('click', '--repeat', Math.abs(step.dy), step.dy > 0 ? 5 : 4)
      if (step.dx) input('click', '--repeat', Math.abs(step.dx), step.dx > 0 ? 7 : 6)
      break
    }
    case 'key': input('key', keysym(step.key)); break
    case 'type': input('type', '--delay', 10, '--', step.text); break
    // Weston's outputs cannot change size under a program, so what comes after is not held against the tab.
    case 'resize': result.resized = true; break
    case 'still': await still(step); break
    case 'sleep': await sleep(step.ms); break
    case 'shot': {
      writeFileSync(join(folder, `${step.name}.png`), picture())
      ;(result.resized ? result.unjudged : result.shots).push(step.name)
      if (result.exit !== null) result.after.push(step.name)
      break
    }
    case 'expect': await until(`the program's ${JSON.stringify(step.text)}`, () => reads('output.txt').includes(step.text), step.limit ?? 15000); break
    case 'ended': await until('the end of the program', () => result.exit !== null, step.limit ?? 15000); break
    case 'copy': result.copied.push(run('wl-paste', ['--no-newline'], { env })); break
    case 'paste': start('wl-copy', ['--foreground', '--', step.text], { env, stdio: 'ignore' }); await sleep(300); input('key', 'ctrl+v'); break
  }
}

try {
  await compositor()
  const out = log('output.txt')
  const program = start(config.program, config.args, { cwd: join(folder, 'app'), env: { ...env, ...(env.X_DISPLAY === undefined ? {} : { DISPLAY: env.X_DISPLAY }), ...config.env, WAYLAND_DEBUG: '1' }, stdio: ['ignore', out, log('protocol.log')] })
  closeSync(out)
  program.on('exit', (code, signal) => { result.exit ??= { code, signal } })
  for (const step of steps) {
    await take(step)
    if (result.error !== null) break
  }
  // What ends by itself has had its time; what is left is ended here and has no exit of its own.
  await sleep(100)
  if (result.exit === null) { result.exit = 'running'; program.kill('SIGTERM') }
  if (result.exit === 'running') result.exit = null
} catch (error) {
  result.error ??= error.message.split('\n')[0]
}
for (const child of running.reverse()) child.kill('SIGKILL')
writeFileSync(join(folder, 'result.json'), `${JSON.stringify(result, null, 1)}\n`)
process.exit(result.error === null ? 0 : 1)
