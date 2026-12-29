// memory.mjs <program.wasm> [args...] [--size 1920x1080] [--out <folder>]
// What the page holds before a program, while its window stands, and after it ended: the proportional set size of the
// browser's processes by kind, after a collection. The same again for a second start shows what is never given back.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { readCli } from './lib/cli.mjs'
import { open } from './open.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const read = (file) => { try { return readFileSync(file, 'utf8') } catch { return '' } }

/** Megabytes by the kind of each process under this one, `renderer`, `gpu` and the rest. */
function held () {
  const parents = new Map()
  for (const entry of readdirSync('/proc')) {
    const stat = /^\d+$/.test(entry) ? read(`/proc/${entry}/stat`) : ''
    if (stat !== '') parents.set(Number(entry), Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]))
  }
  const sum = {}
  for (const pid of parents.keys()) {
    let at = parents.get(pid)
    while (at !== undefined && at > 1 && at !== process.pid) at = parents.get(at)
    if (at !== process.pid) continue
    const kind = /--type=([a-z-]+)/.exec(read(`/proc/${pid}/cmdline`))?.[1] ?? 'browser'
    const key = kind === 'renderer' ? 'renderer' : kind === 'gpu-process' ? 'gpu' : 'rest'
    sum[key] = (sum[key] ?? 0) + Number(/^Pss:\s+(\d+)/m.exec(read(`/proc/${pid}/smaps_rollup`))?.[1] ?? 0) / 1024
  }
  return Object.fromEntries(Object.entries(sum).map(([key, value]) => [key, Math.round(value)]))
}

async function collected (page) {
  const cdp = await page.context().newCDPSession(page)
  for (let i = 0; i < 2; i++) { await cdp.send('HeapProfiler.collectGarbage'); await sleep(1500) }
  await cdp.detach()
  return held()
}

const cli = readCli('memory.mjs <program.wasm> [args...] [--size WxH] [--out <folder>]', { display: { type: 'string' }, worker: { type: 'string' } })
const run = { ...cli, ...(process.argv.includes('--size') ? {} : { width: 1920, height: 1080 }), limit: cli.limit, steps: [{ type: 'sleep', ms: 3000 }] }
const rows = {}
const result = await open(run, {
  screencast: false,
  before: async ({ page }) => { rows['before'] = await collected(page) },
  keep: async ({ page, again }) => {
    rows['with its window'] = await collected(page)
    for (let time = 1; time <= 3; time++) {
      await page.evaluate(() => globalThis.harness.stop())
      rows[`after it ended, ${time}`] = await collected(page)
      if (time === 3) break
      await again()
      await sleep(3000)
    }
  }
})
mkdirSync(cli.out, { recursive: true })
writeFileSync(join(cli.out, 'memory.json'), `${JSON.stringify(rows, null, 1)}\n`)
for (const [name, row] of Object.entries(rows)) process.stdout.write(`${name}: ${Object.entries(row).map(([key, value]) => `${key} ${value} MB`).join(', ')}\n`)
if (result.error !== null) process.stdout.write(`error ${result.error}\n`)
