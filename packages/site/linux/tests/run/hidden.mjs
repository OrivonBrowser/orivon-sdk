// hidden.mjs <program.wasm> [args...]: what a program costs while its tab is seen, while another tab is in front of it and
// while its page is scrolled away, in a headed Chromium under Xvfb, and how long the first picture takes when it is seen again.
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { launchSeen } from './lib/browser.mjs'
import { readCli } from './lib/cli.mjs'
import { open } from './open.mjs'
import { processorTime } from './lib/processes.mjs'

const SPAN = 10000, SETTLE = 4000
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** In the display Worker: what the renderer (the context that keeps its drawing buffer) reads and draws, and all frames taken. */
function counting () {
  const count = globalThis.__count = { uploads: 0, draws: 0, bitmaps: 0, first: 0 }
  const renderer = new WeakMap()
  const its = (gl) => { let is = renderer.get(gl); if (is === undefined) renderer.set(gl, is = gl.getContextAttributes()?.preserveDrawingBuffer === true); return is }
  for (const [name, key] of [['texSubImage2D', 'uploads'], ['drawArrays', 'draws']]) {
    const real = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...args) {
      if (its(this)) { count[key]++; if (key === 'draws' && count.first === 0) count.first = performance.timeOrigin + performance.now() }
      return real.apply(this, args)
    }
  }
  const take = OffscreenCanvas.prototype.transferToImageBitmap
  OffscreenCanvas.prototype.transferToImageBitmap = function () { count.bitmaps++; return take.call(this) }
}

async function measure (worker, page, state) {
  const read = () => worker.evaluate(() => ({ ...globalThis.__count }))
  await wait(SETTLE)
  const before = await read(), used = processorTime()
  await wait(SPAN)
  const after = await read()
  return { state, visibility: await page.evaluate(() => document.visibilityState), cpuMs: processorTime() - used, scrolled: await page.evaluate(() => window.scrollY), uploads: after.uploads - before.uploads, draws: after.draws - before.draws, frames: after.bitmaps - before.bitmaps }
}

/** Milliseconds from the moment `back` shows the program again to the renderer's first drawing. */
async function again (worker, page, back) {
  await worker.evaluate(() => { globalThis.__count.first = 0 })
  const from = Date.now()
  await back()
  for (let i = 0; i < 300; i++) {
    const first = await worker.evaluate(() => globalThis.__count.first)
    if (first > 0) return Math.round(first - from)
    await wait(10)
  }
  return null
}

async function main () {
  const run = readCli('hidden.mjs <program.wasm> [args...] [--files <folder>] [--env K=V] [--size WxH] [--out <folder>] [--timeout s]')
  run.limit = Math.max(run.limit, 240)
  run.steps = [{ type: 'sleep', ms: 8000 }]
  const display = `:${90 + (process.pid % 8)}`
  const x = spawn('Xvfb', [display, '-screen', '0', '1280x1024x24', '-nolisten', 'tcp'], { stdio: 'ignore', detached: true })
  process.env.DISPLAY = display
  await wait(1000)
  let displayWorker
  const rows = []
  const keep = async ({ page }) => {
    rows.push(await measure(displayWorker, page, 'seen'))
    // A tab of the same window, as a person opens one.
    const session = await page.context().newCDPSession(page)
    const { targetInfo } = await session.send('Target.getTargetInfo')
    const added = page.context().waitForEvent('page')
    await session.send('Target.createTarget', { url: 'about:blank', newWindow: false, background: false, ...(targetInfo.browserContextId === undefined ? {} : { browserContextId: targetInfo.browserContextId }) })
    const other = await added
    await other.bringToFront()
    rows.push(await measure(displayWorker, page, 'another tab'))
    rows.at(-1).backMs = await again(displayWorker, page, () => page.bringToFront())
    await other.close()
    await page.evaluate(() => {
      const below = document.body.appendChild(document.createElement('div'))
      below.style.height = '3000px'
      document.documentElement.style.overflow = 'auto'
      document.body.style.overflow = 'visible'
      window.scrollTo(0, 3000)
    })
    rows.push(await measure(displayWorker, page, 'scrolled away'))
    rows.at(-1).backMs = await again(displayWorker, page, () => page.evaluate(() => { window.scrollTo(0, 0) }))
  }
  try {
    const result = await open(run, { keep, browser: launchSeen, worker: (worker) => { if (worker.url().endsWith('display.js')) { displayWorker = worker; void worker.evaluate(counting) } } })
    for (const row of rows) console.log(JSON.stringify(row))
    if (result.error !== null) console.log(result.error)
    console.log(result.output.slice(-600))
  } finally {
    process.kill(-x.pid)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
