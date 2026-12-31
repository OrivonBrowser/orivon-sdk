/// <reference types="node" />
// The server in a real tab of headless Chromium, with this computer's paplay, parec and pactl as its clients.
//   xvfb-run -a node tab.ts [minutes of the drift run]      PLAYWRIGHT names the playwright module, CHROME the browser
import { createServer as net, type Socket } from 'node:net'
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bundle, serve } from './bundle.ts'
import { tone, wav, measure } from './wav.ts'

const here = import.meta.dirname
const dir = mkdtempSync(join(tmpdir(), 'sound-tab-'))
const minutes = Number(process.argv[2] ?? 0)
const playwright = await import(process.env['PLAYWRIGHT'] ?? 'playwright') as typeof import('playwright')

await bundle(dir)
const hum = join(dir, 'hum.wav')
writeFileSync(hum, wav(tone(48000, 1, 3, 660), 48000, 1))
const web = await serve(dir)
const url = web.url

let failed = 0
const check = (name: string, ok: boolean, detail: string): void => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}  ${detail}`)
}
const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))

async function tab (flags: string[], mayPlay = true) {
  const browser = await playwright.chromium.launch({
    ...(mayPlay ? {} : { ignoreDefaultArgs: ['--autoplay-policy=no-user-gesture-required'] }),
    headless: false,     // a headless tab is never hidden and may always play: run under xvfb-run
    executablePath: process.env['CHROME'] ?? '/usr/bin/google-chrome', args: ['--no-sandbox', `--autoplay-policy=${mayPlay ? 'no-user-gesture-required' : 'document-user-activation-required'}`, ...flags],
  })
  const context = await browser.newContext(mayPlay ? { permissions: ['microphone'] } : {})   // a page that may record may also play
  const page = await context.newPage()
  page.on('console', m => console.log('console:', m.text()))
  page.on('pageerror', e => console.log('page error:', e.message))
  const sockets = new Map<number, Socket>()
  await page.exposeFunction('toNode', (connection: number, data: string | null) => {
    const socket = sockets.get(connection)
    if (data === null) socket?.end()
    else socket?.write(Buffer.from(data, 'base64'))
  })
  await page.goto(url)
  await page.waitForFunction(() => window.ready !== undefined)
  await page.evaluate(() => window.ready)
  const path = join(dir, `s${Math.random().toString(36).slice(2)}`)
  let next = 0
  let chain: Promise<unknown> = Promise.resolve()
  const tell = (connection: number, kind: 'open' | 'data' | 'close', data?: string): void => {
    chain = chain.then(() => page.evaluate(([c, k, d]) => { window.fromNode(c as number, k as 'data', d as string | undefined) }, [connection, kind, data] as const)).catch(() => {})
  }
  const server = net(socket => {
    const connection = next++
    sockets.set(connection, socket)
    tell(connection, 'open')
    socket.on('data', b => { tell(connection, 'data', b.toString('base64')) })
    socket.on('error', () => {})
    socket.on('close', () => { sockets.delete(connection); tell(connection, 'close') })
  })
  await new Promise<void>(r => server.listen(path, r))
  const client = (program: string, args: string[], input?: Uint8Array, seconds = 30) => new Promise<{ code: number | null, out: Buffer, err: string, seconds: number }>(resolve => {
    const start = performance.now()
    const child = spawn(program, args, { env: { ...process.env, PULSE_SERVER: `unix:${path}`, HOME: dir } })
    const out: Buffer[] = []
    let err = ''
    child.stdout.on('data', (b: Buffer) => out.push(b))
    child.stderr.on('data', (b: Buffer) => { err += b.toString() })
    const end = setTimeout(() => child.kill('SIGINT'), seconds * 1000)
    child.on('close', code => { clearTimeout(end); resolve({ code, out: Buffer.concat(out), err, seconds: (performance.now() - start) / 1000 }) })
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
  return { browser, page, client, close: async () => { server.close(); for (const s of sockets.values()) s.destroy(); await browser.close() } }
}

/** CPU seconds the browser's processes have used. */
function cpu (pid: number): number {
  let total = 0
  const parents = new Map<number, number>()
  const ticks = new Map<number, number>()
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue
    try {
      const fields = readFileSync(`/proc/${name}/stat`, 'utf8').split(') ').at(-1)!.split(' ')
      parents.set(Number(name), Number(fields[1]))
      ticks.set(Number(name), (Number(fields[11]) + Number(fields[12])) / 100)
    } catch {}
  }
  const under = (p: number): boolean => p === pid || (p > 1 && under(parents.get(p) ?? 0))
  for (const [p, t] of ticks) if (under(p)) total += t
  return total
}

const file = join(dir, 'tone.wav')
writeFileSync(file, wav(tone(44100, 2, 3, 1000), 44100, 2))
const MIC = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${hum}`]

// Before the first press: silent, at the right speed; with the press, sound.
{
  const t = await tab([], false)
  const before = await t.page.evaluate(() => window.contextState())
  const silent = await t.client('paplay', [file])
  check('before a press the context waits', before.state === 'suspended', before.state)
  check('before a press a 3 s file still takes 3 s', silent.code === 0 && silent.seconds > 2.8 && silent.seconds < 4, `${silent.seconds.toFixed(2)} s`)
  const playing = t.client('paplay', [file])
  await wait(1000)
  await t.page.mouse.click(10, 10)
  await playing
  const m = measure(Float32Array.from(await t.page.evaluate(() => window.heard())), before.rate)
  check('a press in the middle starts the sound', Math.abs(m.hz - 1000) < 5 && m.seconds > 1.5 && m.seconds < 2.4, `${m.seconds.toFixed(2)} s heard at ${m.hz.toFixed(1)} Hz`)
  await t.close()
}

{
  const t = await tab(MIC)
  const rate = (await t.page.evaluate(() => window.contextState())).rate
  const info = await t.client('pactl', ['info'])
  check('pactl info', info.code === 0, `${info.seconds.toFixed(2)} s`)
  const sleeping = await (async () => { await wait(5500); return t.page.evaluate(() => window.contextState()) })()
  check('nothing playing, the context sleeps', sleeping.state === 'suspended', sleeping.state)

  await t.page.evaluate(() => window.heard())
  const played = await t.client('paplay', [file])
  await wait(300)
  const m = measure(Float32Array.from(await t.page.evaluate(() => window.heard())), rate)
  check('paplay reaches the speaker', played.code === 0 && Math.abs(m.hz - 1000) < 3 && Math.abs(m.peak - 0.5) < 0.03 && Math.abs(m.seconds - 3) < 0.1,
    `took ${played.seconds.toFixed(2)} s; ${m.seconds.toFixed(3)} s at ${m.hz.toFixed(1)} Hz, peak ${m.peak.toFixed(3)}, context ${rate} Hz`)

  const other = join(dir, 'other.wav')
  writeFileSync(other, wav(tone(32000, 1, 2, 250, 0.25), 32000, 1))
  // Another frequency for the second, so that where the two start does not decide what their sum peaks at.
  const third = join(dir, 'third.wav')
  writeFileSync(third, wav(tone(32000, 1, 2, 310, 0.25), 32000, 1))
  await Promise.all([t.client('paplay', [other]), t.client('paplay', [third])])
  await wait(300)
  const two = measure(Float32Array.from(await t.page.evaluate(() => window.heard())), rate)
  check('two streams are mixed', two.peak > 0.3 && two.peak <= 0.52, `peak ${two.peak.toFixed(3)} from two of 0.25`)

  const heard = await t.client('parec', ['--raw', '--rate=48000', '--channels=1', '--latency-msec=50'], undefined, 3)
  const samples = Float32Array.from({ length: heard.out.length >> 1 }, (_, i) => heard.out.readInt16LE(i * 2) / 32768)
  const r = measure(samples, 48000)
  check('parec records the microphone', Math.abs(r.hz - 660) < 15 && r.peak > 0.2, `${(samples.length / 48000).toFixed(2)} s, ${r.hz.toFixed(1)} Hz, peak ${r.peak.toFixed(2)}`)

  await wait(1500)
  const idle0 = cpu(process.pid)
  await wait(5000)
  console.log(`idle: ${(cpu(process.pid) - idle0).toFixed(2)} CPU s in 5 s (test and browser together)`)

  if (minutes > 0) {
    // Lip sync: the position a client is told, against the wall clock, for the whole run.
    const silence = new Uint8Array(44100 * 4 * Math.ceil(minutes * 60 + 5))
    const run = await t.client('pacat', ['--playback', '--raw', '--latency-msec=100', '-v'], silence, minutes * 60)
    const points = [...run.err.matchAll(/Time: ([\d.]+) sec; Latency: +(-?\d+) usec/g)].map(x => [Number(x[1]), Number(x[2])] as const)
    const wall = run.seconds
    const last = points.at(-1)![0]
    const underruns = run.err.split('Got signal')[0]!.match(/underrun/gi)?.length ?? 0
    const latencies = points.slice(20).map(p => p[1] / 1000)
    check(`drift over ${minutes} min`, Math.abs(wall - last) < 0.5 && underruns === 0,
      `client time ${last.toFixed(2)} s after ${wall.toFixed(2)} s of wall clock, ${underruns} underruns, latency ${Math.min(...latencies).toFixed(0)}..${Math.max(...latencies).toFixed(0)} ms`)
  }
  await t.close()
}
web.close()
rmSync(dir, { recursive: true, force: true })
console.log(failed === 0 ? 'all passed' : `${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
