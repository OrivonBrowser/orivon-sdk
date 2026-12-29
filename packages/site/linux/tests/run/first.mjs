// first.mjs <program.wasm> [args...] [--files <folder>] [--env K=V]...
// The milliseconds from a program's start to its first connection to the display and to its first picture, for a first
// start in a page and for a second one, which finds the program fetched and compiled before.
import { readCli } from './lib/cli.mjs'
import { open } from './open.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Runs first in the display's Worker: when a program connected and when its first pixels came. */
function marks () {
  const seen = globalThis.marks = { connected: 0, painted: 0 }
  const clock = () => performance.timeOrigin + performance.now()
  const upload = WebGL2RenderingContext.prototype.texSubImage2D
  WebGL2RenderingContext.prototype.texSubImage2D = function (...args) { seen.painted ||= clock(); return upload.apply(this, args) }
  const port = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage')
  Object.defineProperty(MessagePort.prototype, 'onmessage', { ...port, set (run) {
    port.set.call(this, typeof run === 'function' ? (event) => { if (event.data?.type === 'open') seen.connected ||= clock(); run(event) } : run)
  } })
}

const cli = readCli('first.mjs <program.wasm> [args...] [--files <folder>] [--env K=V]... [--session] [--lazy]', { display: { type: 'string' }, worker: { type: 'string' }, session: { type: 'boolean' }, lazy: { type: 'boolean' } })
const workers = []
const rows = []
let started = 0
const result = await open({ ...cli, steps: [] }, {
  screencast: false,
  preamble: `;(${marks})();\n`,
  worker: (worker) => { if (worker.url().endsWith('/display.js')) workers.push(worker) },
  before: async () => { started = Date.now() },
  keep: async ({ page, again }) => {
    for (const round of ['first start', 'second start']) {
      if (rows.length > 0) {
        await page.evaluate(() => globalThis.harness.stop())
        await sleep(500)
        await workers[0].evaluate(() => { globalThis.marks.connected = 0; globalThis.marks.painted = 0 })
        started = Date.now()
        await again()
      }
      let seen = { painted: 0 }
      for (let i = 0; i < 600 && !seen.painted; i++) { await sleep(100); seen = await workers[0].evaluate(() => globalThis.marks) }
      rows.push(`${round}: connected after ${seen.connected ? Math.round(seen.connected - started) : '-'} ms, first picture after ${seen.painted ? Math.round(seen.painted - started) : '-'} ms`)
    }
  }
})
process.stdout.write(`${rows.join('\n')}\n${result.error === null ? '' : `error ${result.error}\n`}`)
