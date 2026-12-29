// scummvm.mjs <scummvm.wasm> <share folder> <out folder>: Beneath a Steel Sky added, started from the launcher, saved from the
// global menu, ScummVM quit from that menu, started again and the game loaded from the launcher. Ends 0 when all of it held.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { open } from '../open.mjs'
import { meter } from './meter.mjs'

const [program, files, out] = process.argv.slice(2)
const said = []
const fails = []
const check = (ok, what) => { if (!ok) fails.push(what) }
const wait = (page, ms) => page.waitForTimeout(ms)
const shot = async (page, name) => writeFileSync(join(out, `${name}.png`), await page.screenshot())
const key = async (page, name) => { await page.keyboard.down(name); await wait(page, 80); await page.keyboard.up(name); await wait(page, 700) }
const menu = async (page) => { await page.keyboard.down('Control'); await wait(page, 100); await key(page, 'F5'); await page.keyboard.up('Control'); await wait(page, 1500) }
const click = async (page, x, y) => { await page.mouse.click(x, y); await wait(page, 1500) }
const exit = (page) => page.evaluate(() => globalThis.harness.said.exit)
const saved = (page) => page.evaluate(() => globalThis.orivon.fs.stat('.local/share/scummvm/saves/SKY-VM.001').then((s) => s.size, () => 0))

const base = ['--themepath=/orivon/app/scummvm', '--extrapath=/orivon/app/scummvm']
// The home is among the site's files, as the plugin sets it, so that what is saved is there at the next start.
const run = { program, files, out, steps: [], args: [...base, '--path=/orivon/app/scummvm/beneath-a-steel-sky', '--add'], width: 800, height: 600, env: { HOME: '/orivon/app' }, limit: 250, flags: [], init: meter }
const keep = async ({ page, again }) => {
  for (let i = 0; i < 30 && (await exit(page)) === null; i++) await wait(page, 1000)
  check((await exit(page))?.code === 0, 'the game was not added')
  run.args = base
  await again(); await wait(page, 10000); await shot(page, '1-launcher')
  await click(page, 160, 207); await click(page, 708, 212); await wait(page, 7000)
  await key(page, 'Escape'); await wait(page, 10000); await shot(page, '2-game')
  // The menu's buttons by their letters: the pointer is the game's own here.
  await menu(page); await key(page, 's'); await wait(page, 1500); await key(page, 'ArrowDown'); await key(page, 'ArrowDown')
  await page.keyboard.type('one', { delay: 80 }); await shot(page, '3-save'); await key(page, 'Enter'); await wait(page, 3000)
  check((await saved(page)) > 1000, 'no saved game was written')
  check(said.some((line) => Number(/^audio peak ([\d.]+)/.exec(line)?.[1] ?? 0) > 0.05), 'nothing was heard')
  await menu(page); await key(page, 'q'); await wait(page, 5000)
  check((await exit(page))?.code === 0, 'it did not end from its menu')
  await again(); await wait(page, 10000); await click(page, 160, 207); await click(page, 708, 245); await shot(page, '4-load')
  await click(page, 60, 110); await click(page, 710, 512); await wait(page, 10000); await shot(page, '5-loaded')
}
const result = await open(run, { keep, before: ({ page }) => { page.on('console', (message) => said.push(message.text())) } })
check(result.error === null, result.error)
process.stderr.write(`${fails.length === 0 ? 'scummvm: all held' : `scummvm: ${fails.join('; ')}`}\n`)
process.exit(fails.length === 0 ? 0 : 1)
