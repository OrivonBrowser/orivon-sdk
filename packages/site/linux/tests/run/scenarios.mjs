// scenarios.mjs <folder of programs> [--out <folder>] [--only copy,ten]: what one program alone does not show. Two programs that
// copy and paste to each other (peer.wasm); one opened and closed ten times over in one page, with the memory after each
// (shm.wasm). Prints what each found and ends with 1 when one failed.
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { memory } from './lib/processes.mjs'
import { open } from './open.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string', default: 'build/scenarios' }, only: { type: 'string', default: 'copy,ten' } } })
const folder = resolve(positionals[0] ?? '.')
const out = resolve(values.out)
mkdirSync(out, { recursive: true })

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const run = (name, args) => ({ program: join(folder, `${name}.wasm`), args, env: {}, width: 800, height: 600, limit: 240, out: join(out, name), steps: [] })
/** Another program of the same file in the same display. */
const another = (page, name, args) => page.evaluate((what) => globalThis.harness.start(what), { command: `/${name}.wasm`, args, env: {}, sha256: sha256(join(folder, `${name}.wasm`)), files: [] })
const said = (page, index, text) => page.waitForFunction(([i, t]) => globalThis.harness.all[i]?.output.includes(t), [index, text], { timeout: 30000 })
  .catch(async () => { throw new Error(`program ${index} did not say ${JSON.stringify(text)}; it said ${JSON.stringify(await page.evaluate((i) => globalThis.harness.all[i]?.output, index))}`) })
// Every client fills the page, the newest on top.
const click = async (page, index) => { await said(page, index, 'configured'); await page.mouse.click(400, 300); await said(page, index, 'focused') }
const ended = (page, index) => page.waitForFunction((i) => globalThis.harness.all[i]?.exit !== null, index, { timeout: 30000 }).then(() => page.evaluate((i) => globalThis.harness.all[i].exit.code, index))

const scenarios = {
  // a copies; b pastes and copies; c pastes. A program that starts does not take the keyboard from the one being typed in,
  // so each is clicked first, as a person does.
  copy: ['peer', ['a'], async (page) => {
    await said(page, 0, 'focused'); await page.keyboard.press('c'); await said(page, 0, 'copied')
    const b = await another(page, 'peer', ['b']); await click(page, b); await page.keyboard.press('v'); await said(page, b, 'pasted: from a')
    await page.keyboard.press('c'); await said(page, b, 'copied')
    const c = await another(page, 'peer', ['c']); await click(page, c); await page.keyboard.press('v'); await said(page, c, 'pasted: from b')
    return 'a to b and b to c'
  }],
  ten: ['shm', ['--exit'], async (page) => {
    const cdp = await page.context().newCDPSession(page)
    const sizes = []
    for (let at = 0; at < 10; at++) {
      const index = at === 0 ? 0 : await another(page, 'shm', ['--exit'])
      const code = await ended(page, index)
      if (code !== 0) throw new Error(`run ${at + 1} ended with ${code}`)
      await page.waitForTimeout(1500)
      await cdp.send('HeapProfiler.collectGarbage')
      await page.waitForTimeout(500)
      sizes.push(memory())
    }
    return `memory of the browser after each, MB: ${sizes.join(' ')}`
  }]
}

let failed = 0
for (const name of values.only.split(',')) {
  const [program, args, act] = scenarios[name]
  let found
  const result = await open(run(program, args), { keep: async ({ page }) => { found = await act(page) } })
  const line = result.error === null ? `ok ${name}: ${found}` : `FAILED ${name}: ${result.error}`
  if (result.error !== null) { failed++; writeFileSync(join(out, `${name}.console`), result.console.join('\n')) }
  process.stdout.write(`${line}\n`)
}
process.exit(failed === 0 ? 0 : 1)
