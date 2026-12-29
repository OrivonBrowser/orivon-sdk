// bench.mjs [<program.wasm> [args...]] [--seconds 5] [--size 1920x1080] [--out <folder>] [--display ...]
// What the page costs while a program runs: frames the display drew, its Worker's time in them, uploads into textures (calls, pixels, time), copies
// of more than 64 KiB in the display Worker, and processor time of the browser beside an empty page's. With no program,
// the stand-in's scrolling terminal, moving window and still window.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch } from './lib/browser.mjs'
import { readCli } from './lib/cli.mjs'
import { processorTime } from './lib/processes.mjs'
import { open } from './open.mjs'

/** Runs first in the display's Worker: counts what goes into textures and what is copied. */
function count () {
  const seen = globalThis.counted = { uploads: 0, uploadedPixels: 0, uploadMs: 0, copies: 0, copiedBytes: 0, frames: 0, frameMs: 0, messages: 0, messageMs: 0, posts: 0 }
  // What the Worker itself spends: in the frame callbacks and in the programs' messages. The rest of its time it sleeps.
  const timed = (run, what, spent) => function (...args) {
    const from = performance.now()
    try { return run.apply(this, args) } finally { seen[what]++; seen[spent] += performance.now() - from }
  }
  const frame = globalThis.requestAnimationFrame
  globalThis.requestAnimationFrame = (callback) => frame(timed(callback, 'frames', 'frameMs'))
  // Each message sent wakes the kernel's Worker, as each one received woke this one.
  const post = MessagePort.prototype.postMessage
  MessagePort.prototype.postMessage = function (...args) { seen.posts++; return post.apply(this, args) }
  const port = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage')
  Object.defineProperty(MessagePort.prototype, 'onmessage', { ...port, set (run) { port.set.call(this, typeof run === 'function' ? timed(run, 'messages', 'messageMs') : run) } })
  const proto = globalThis.WebGL2RenderingContext?.prototype
  if (proto === undefined) return
  for (const name of ['texImage2D', 'texSubImage2D']) {
    const real = proto[name]
    proto[name] = function (...args) {
      const from = performance.now()
      real.apply(this, args)
      seen.uploadMs += performance.now() - from
      seen.uploads++
      // The two shapes with a size hold it at the same places; a source that is a picture holds its own.
      const source = args.at(-1)
      const sized = args.length >= 9
      seen.uploadedPixels += sized ? (name === 'texImage2D' ? args[3] * args[4] : args[4] * args[5]) : (source?.width ?? 0) * (source?.height ?? 0)
    }
  }
  const array = Object.getPrototypeOf(Uint8Array.prototype)
  for (const name of ['set', 'slice']) {
    const real = array[name]
    array[name] = function (...args) {
      const made = real.apply(this, args)
      const bytes = (name === 'set' ? args[0]?.byteLength : made.byteLength) ?? 0
      if (bytes > 65536) { seen.copies++; seen.copiedBytes += bytes }
      return made
    }
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function emptyPage (seconds) {
  const browser = await launch()
  await (await browser.newPage()).goto('about:blank')
  await sleep(1000)
  const from = processorTime()
  await sleep(seconds * 1000)
  const used = processorTime() - from
  await browser.close()
  return used
}

async function measure (run, args, seconds) {
  const workers = []
  let row
  const preamble = `;(${count})();\n`
  const result = await open({ ...run, args, steps: [{ type: 'sleep', ms: 2000 }] }, {
    // Only the display's Worker is asked: a program's threads wait in Atomics.wait, where nothing else runs.
    worker: (worker) => { if (worker.url().endsWith('/display.js')) workers.push(worker) },
    screencast: false,
    preamble,
    keep: async ({ result }) => {
      const before = await totals(workers)
      const from = processorTime()
      await sleep(seconds * 1000)
      const processor = processorTime() - from
      const after = await totals(workers)
      row = { processorMs: processor }
      for (const key of Object.keys(after)) row[key] = Math.round((after[key] - (before[key] ?? 0)) * 10) / 10
      row.workerMsPerFrame = row.frames ? Math.round((row.frameMs + row.messageMs) / row.frames * 100) / 100 : 0
    }
  })
  const said = result.output.split('\n').filter((line) => line.startsWith('stats ')).at(-1)
  return { ...row, ...(said === undefined ? {} : { program: said.slice(6) }), ...(result.error === null ? {} : { error: result.error }) }
}

async function totals (workers) {
  const sum = {}
  for (const worker of workers) {
    const seen = await Promise.race([worker.evaluate(() => globalThis.counted).catch(() => undefined), sleep(5000)])
    for (const [key, value] of Object.entries(seen ?? {})) sum[key] = (sum[key] ?? 0) + value
  }
  return sum
}

const cli = readCliBench()
function readCliBench () {
  if (process.argv.slice(2).some((arg) => !arg.startsWith('--') && arg.endsWith('.wasm'))) return readCli('bench.mjs [<program.wasm> [args...]] [--seconds 5]', { seconds: { type: 'string', default: '5' }, display: { type: 'string' }, worker: { type: 'string' } })
  // With no program an empty one stands in, which the stand-in display does not run.
  mkdirSync('build', { recursive: true })
  writeFileSync('build/empty.wasm', Buffer.from('\0asm\x01\0\0\0', 'latin1'))
  process.argv.splice(2, 0, 'build/empty.wasm')
  return { ...readCli('bench.mjs [--seconds 5]', { seconds: { type: 'string', default: '5' }, display: { type: 'string', default: 'standin' }, worker: { type: 'string' } }), standIn: true }
}

const seconds = Number(cli.seconds) || 5
const size = process.argv.includes('--size') ? {} : { width: 1920, height: 1080 }
const run = { ...cli, ...size, limit: seconds + 60, out: cli.out }
const scenarios = cli.standIn ? [['still', ['--still']], ['scroll', ['--scroll']], ['animate', ['--animate']]] : [['program', cli.args]]
const table = { 'empty page': { processorMs: await emptyPage(seconds) } }
for (const [name, args] of scenarios) table[name] = await measure(run, args, seconds)
mkdirSync(cli.out, { recursive: true })
writeFileSync(join(cli.out, 'bench.json'), `${JSON.stringify({ size: `${run.width}x${run.height}`, seconds, table }, null, 1)}\n`)
process.stdout.write(`${run.width}x${run.height}, ${seconds} s\n`)
for (const [name, row] of Object.entries(table)) process.stdout.write(`${name}: ${Object.entries(row).map(([key, value]) => `${key} ${value}`).join(', ')}\n`)
