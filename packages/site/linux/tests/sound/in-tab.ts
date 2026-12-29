/// <reference types="node" />
// The whole chain in a tab: a program built with the C library, on the program host, over `inPage` sockets, to this server
// and the AudioWorklet, and the microphone back. SHIM names a checkout of orivon-shim that serves those sockets.
//   node in-tab.ts <program.wasm> [args]          PLAYWRIGHT, CHROME as for tab.ts
// Says too how long the program's first samples take to the speaker, and what its playing costs the processor.
// PROGRAM_ENV="K=V ...": added to the program's environment.
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, copyFileSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild-wasm'
import { serve } from './bundle.ts'
import { tone, wav, measure } from './wav.ts'

const [program, ...args] = process.argv.slice(2)
const shim = process.env['SHIM']
if (program === undefined || shim === undefined) throw new Error('usage: SHIM=<checkout> node in-tab.ts <program.wasm> [args]')
const here = import.meta.dirname
const dir = mkdtempSync(join(tmpdir(), 'sound-host-'))
mkdirSync(join(dir, 'programs'))
copyFileSync(program, join(dir, 'program.wasm'))
const hum = join(dir, 'hum.wav')
writeFileSync(hum, wav(tone(48000, 1, 3, 660), 48000, 1))

const { buildGuest } = await import(join(shim, 'src/shim/wasix/tests/support/guest-bundle.mjs')) as { buildGuest (e: unknown): Promise<string> }
const esbuild = await import('esbuild-wasm')
const common = { bundle: true, format: 'esm' as const, logLevel: 'error' as const, absWorkingDir: shim,
  alias: { 'path/posix': join(shim, 'src/shim/polyfills/path.ts') }, nodePaths: [join(shim, 'node_modules')] }
await build({ entryPoints: { worklet: join(here, '../../src/sound/web/worklet.ts'), worker: join(here, '../../src/sound/worker.ts') }, outdir: dir, bundle: true, format: 'esm', logLevel: 'error' })
await build({
  ...common, outfile: join(dir, 'page.js'), define: { GUEST: JSON.stringify(await buildGuest(esbuild)), 'process.env.NODE_ENV': '"production"' },
  stdin: {
    resolveDir: shim, loader: 'ts', contents: `
import { startSound } from ${JSON.stringify(join(here, '../../src/sound/page.ts'))}
import { useLinkFs } from './src/shim/fs/link-store.js'
import { refresh } from './src/shim/fs/links.js'
import { InputQueue } from './src/shim/wasix/kernel/input.js'
import { createKernel } from './src/shim/wasix/kernel/kernel.js'
import { programOf } from './src/shim/wasix/kernel/programs/index.js'
import { memoryFs, put } from './scripts/wasix-tab/memory-fs.js'
declare const GUEST: string
window.run = async (argv, env) => {
  const heard = []
  const connect = AudioNode.prototype.connect
  // When the first sample left the sound node, on the context's clock: a tap that runs on the audio thread.
  let firstOut, context
  const tapUrl = URL.createObjectURL(new Blob([
    "registerProcessor('first', class extends AudioWorkletProcessor { process (i) { if (!this.said && i[0][0]?.some(v => v !== 0)) { this.said = true; this.port.postMessage(currentTime) } return true } })",
  ], { type: 'text/javascript' }))
  AudioNode.prototype.connect = function (...a) {
    if (this instanceof AudioWorkletNode && a[0] instanceof AudioDestinationNode) {
      const meter = this.context.createScriptProcessor(1024, 2, 2)
      meter.onaudioprocess = e => { if (heard.length < 48000 * 10) for (const x of e.inputBuffer.getChannelData(0)) heard.push(x) }
      connect.call(this, meter); connect.call(meter, a[0])
      context = this.context
      const tap = new AudioWorkletNode(this.context, 'first', { outputChannelCount: [1] })
      tap.port.onmessage = e => { firstOut = e.data }
      connect.call(this, tap); connect.call(tap, a[0])
    }
    return connect.apply(this, a)
  }
  const own = new AudioContext({ latencyHint: 'interactive' })
  await own.audioWorklet.addModule(tapUrl)
  const sound = await startSound({ workletUrl: 'worklet.js', workerUrl: 'worker.js', context: own })
  // The port between kernel and server, watched for the program's first samples.
  let firstData
  const server = sound.connect(), relay = new MessageChannel()
  relay.port1.onmessage = e => {
    if (firstData === undefined && e.data.type === 'data' && e.data.bytes.length > 1000) firstData = performance.now()
    server.postMessage(e.data, (e.data.files ?? []).map(f => f.port).filter(Boolean))
  }
  server.onmessage = e => { relay.port1.postMessage(e.data) }
  put('program.wasm', new Uint8Array(await (await fetch('program.wasm')).arrayBuffer()))
  put('home/.keep', new Uint8Array(0))
  useLinkFs(memoryFs)
  await refresh()
  let output = ''
  const decoder = new TextDecoder()
  const say = data => { output += decoder.decode(data.slice(), { stream: true }) }
  const input = new InputQueue()
  input.end()
  const script = URL.createObjectURL(new Blob([GUEST], { type: 'text/javascript' }))
  const kernel = createKernel({
    sockets: [{ path: '/run/user/1000/pulse/native', port: relay.port2 }],
    fs: memoryFs, input, createWorker: () => new Worker(script), fetchFile: async () => undefined,
    packagedFile: async () => undefined, output: say, errors: say, pid: 1, wasm: WebAssembly,
  })
  const started = performance.now()
  const bytes = await memoryFs.readFile('program.wasm')
  kernel.run(await programOf(kernel, '/program.wasm', bytes), argv, env, '/')
  let toSpeaker, outputLatency
  const watch = setInterval(() => {
    if (toSpeaker !== undefined || firstOut === undefined || firstData === undefined) return
    const at = context.getOutputTimestamp()
    if (!at.performanceTime) return
    toSpeaker = at.performanceTime + (firstOut - at.contextTime) * 1000 - firstData
    outputLatency = { base: context.baseLatency, output: context.outputLatency }
  }, 50)
  const status = await kernel.ended
  clearInterval(watch)
  await new Promise(r => setTimeout(r, 300))
  return { toSpeaker, outputLatency, started: firstData && (firstData - started) / 1000, output, status: status.code, seconds: (performance.now() - started) / 1000, rate: sound.context.sampleRate, heard }
}
`,
  },
})
writeFileSync(join(dir, 'index.html'), '<!doctype html><title>sound</title><script type="module" src="page.js"></script>')

const playwright = await import(process.env['PLAYWRIGHT'] ?? 'playwright') as typeof import('playwright')
const web = await serve(dir)
const browser = await playwright.chromium.launch({ executablePath: process.env['CHROME'] ?? '/usr/bin/google-chrome', args: [
  '--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${hum}`] })
const page = await (await browser.newContext({ permissions: ['microphone'] })).newPage()
page.on('console', m => console.log('console:', m.text()))
page.on('pageerror', e => console.log('page error:', e.message))
page.on('crash', () => console.log('the tab crashed'))
page.on('framenavigated', f => console.log('navigated', f.url()))
await page.goto(web.url)
await page.waitForFunction(() => 'run' in window)
type Answer = { toSpeaker?: number, outputLatency?: { base: number, output: number }, started?: number, output: string, status: number, seconds: number, rate: number, heard: number[] }
const env = ['PULSE_SERVER=unix:/run/user/1000/pulse/native', 'HOME=/home', 'XDG_RUNTIME_DIR=/run/user/1000', 'PULSE_COOKIE=/home/cookie', ...(process.env['PROGRAM_ENV'] ?? '').split(' ').filter(Boolean)]
/** CPU seconds of the browser's processes, by the kind of process. */
function cpu (): Map<string, number> {
  const all = new Map<number, { parent: number, ticks: number, kind: string }>()
  for (const name of readdirSync('/proc').filter(n => /^\d+$/.test(n))) {
    try {
      const fields = readFileSync(`/proc/${name}/stat`, 'utf8').split(') ').at(-1)!.split(' ')
      const kind = /--type=([a-z-]+)/.exec(readFileSync(`/proc/${name}/cmdline`, 'utf8'))?.[1] ?? 'browser'
      all.set(Number(name), { parent: Number(fields[1]), ticks: (Number(fields[11]) + Number(fields[12])) / 100, kind })
    } catch {}
  }
  const under = (p: number): boolean => p === process.pid || (p > 1 && under(all.get(p)?.parent ?? 0))
  const sum = new Map<string, number>()
  for (const [p, v] of all) if (p !== process.pid && under(p)) sum.set(v.kind, (sum.get(v.kind) ?? 0) + v.ticks)
  return sum
}
// Sampled while the program runs: the processor time between 2 s and 6 s of it.
let before: Map<string, number> | undefined, spent = ''
setTimeout(() => { before = cpu() }, 2000)
setTimeout(() => { if (before !== undefined) spent = [...cpu()].map(([k, v]) => `${k} ${(v - (before!.get(k) ?? 0)).toFixed(2)}`).join(', ') }, 6000)
const result = await page.evaluate(([argv, e]) => (window as unknown as { run (a: string[], b: string[]): Promise<Answer> }).run(argv!, e!), [['program', ...args], env])
process.stdout.write(result.output)
const m = measure(Float32Array.from(result.heard), result.rate)
console.log(`status ${result.status} after ${result.seconds.toFixed(2)} s; ${m.seconds.toFixed(2)} s of sound at ${m.hz.toFixed(0)} Hz, peak ${m.peak.toFixed(2)}`)
console.log(`first samples ${result.started?.toFixed(2)} s after the start; from them to the speaker ${result.toSpeaker?.toFixed(0)} ms (context base ${((result.outputLatency?.base ?? 0) * 1000).toFixed(1)} ms, output ${((result.outputLatency?.output ?? 0) * 1000).toFixed(1)} ms)`)
console.log(`processor over 4 s of playing, CPU s by process: ${spent}`)
await browser.close()
web.close()
rmSync(dir, { recursive: true, force: true })
process.exit(result.status)
