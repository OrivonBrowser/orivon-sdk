// in-page.mjs <program.wasm> <out folder> [seconds] [args...]: the program in the package's own page (openDisplay, its sound
// service started by the program's connection), with a fake microphone. Says what the program printed and what reached the
// speaker: its length, its loudest frequency and its peak. SHIM, PLAYWRIGHT and CHROMIUM as for tests/run/open.mjs.
// PROGRAM_ENV="K=V ...": the program's environment. FILES=<folder>: the files of the program's folder. PRESS=<ms>: the browser lets the page sound only after a press, which comes that long after the program started.
import { open } from '../run/open.mjs'

const [program, out, seconds = '20', ...args] = process.argv.slice(2)
if (program === undefined || out === undefined) throw new Error('usage: in-page.mjs <program.wasm> <out folder> [seconds] [args...]')

// Keeps what the sound node sends to the speaker, up to ten seconds, and counts the AudioContexts made.
const meter = `(() => {
  if (typeof AudioNode === 'undefined') return
  globalThis.__heard = []; globalThis.__contexts = 0; globalThis.__rate = 0
  const Real = AudioContext
  globalThis.AudioContext = class extends Real { constructor (o) { super(o); globalThis.__contexts++; globalThis.__rate = this.sampleRate } }
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (...a) {
    if (this instanceof AudioWorkletNode && a[0] instanceof AudioDestinationNode) {
      const tap = this.context.createScriptProcessor(1024, 2, 2)
      tap.onaudioprocess = e => { const x = e.inputBuffer.getChannelData(0); if (x.some(v => v !== 0) && globalThis.__heard.length < 480000) for (const v of x) globalThis.__heard.push(v) }
      connect.call(this, tap); connect.call(tap, a[0])
    }
    return connect.apply(this, a)
  }
})()`

const press = process.env.PRESS
let report = ''
const result = await open({
  program, args, out, files: process.env.FILES, width: 800, height: 600, limit: Number(seconds) + 30, env: Object.fromEntries((process.env.PROGRAM_ENV ?? '').split(' ').filter(Boolean).map((each) => each.split('='))), init: meter,
  flags: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--autoplay-policy=${press === undefined ? 'no-user-gesture-required' : 'document-user-activation-required'}`],
  permissions: ['microphone'],
  steps: [...(press === undefined ? [] : [{ type: 'sleep', ms: Number(press) }, { type: 'click', x: 10, y: 10 }]), { type: 'sleep', ms: Number(seconds) * 1000 }, { type: 'shot', name: 'end' }],
}, {
  keep: async ({ page }) => {
    const got = await page.evaluate(() => ({ heard: globalThis.__heard, contexts: globalThis.__contexts, rate: globalThis.__rate }))
    let peak = 0, crossings = 0, last = 0
    for (const v of got.heard) { peak = Math.max(peak, Math.abs(v)); if (v > 0 && last <= 0) crossings++; last = v }
    const length = got.heard.length / (got.rate || 48000)
    report = `contexts ${got.contexts}; ${length.toFixed(2)} s of sound, about ${(crossings / (length || 1)).toFixed(0)} Hz, peak ${peak.toFixed(2)}`
  },
})
process.stdout.write(result.output)
console.log(report)
console.log(JSON.stringify({ exit: result.exit, error: result.error }))
for (const line of result.console.filter((l) => /orivon|Sound|error|warn/i.test(l)).slice(0, 12)) console.log('console', line.slice(0, 300))
process.exit(result.error === null ? 0 : 1)
