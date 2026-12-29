// supertuxkart.mjs <supertuxkart.wasm> <share folder> <out folder>: a race on the smallest track, with the keys held and the
// sound listened to; a picture of it, and the frames drawn in twenty seconds. Ends 0 when it drew, moved and was heard.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodePng } from '../lib/png.mjs'
import { open } from '../open.mjs'
import { meter } from './meter.mjs'

const [program, files, out] = process.argv.slice(2)
const said = []
const fails = []
const check = (ok, what) => { if (!ok) fails.push(what) }
const wait = (page, ms) => page.waitForTimeout(ms)
const shot = async (page, name) => { const png = await page.screenshot(); writeFileSync(join(out, `${name}.png`), png); return decodePng(png).data }
/** The part of the picture that differs by more than a little. */
const differs = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; return n / (a.length / 4) }
/** More than one colour in the middle: the track is drawn, not only what lies over it. */
const scene = (data) => { const seen = new Set(); for (let y = 150; y < 450; y += 15) for (let x = 100; x < 700; x += 25) seen.add(data.slice((y * 800 + x) * 4, (y * 800 + x) * 4 + 3).join()); return seen.size }
/** The colours `scene` counts: the loading screen, which is drawn too, has about 120, a race over 400. */
const RACE = 250
const keep = async ({ page, result }) => {
  // Loading ends when the track is on the screen.
  let start
  for (let i = 0; i < 60; i++) { await wait(page, 5000); start = await shot(page, 'start'); if (scene(start) > RACE) break }
  check(scene(start) > RACE, 'no race was drawn')
  await page.keyboard.down('ArrowUp')
  // The game's clock is slow where frames are few, and the countdown with it.
  let moved
  for (let i = 0; i < 20; i++) { await wait(page, 5000); moved = await shot(page, 'driving'); if (differs(start, moved) > 0.3) break }
  check(differs(start, moved) > 0.3, 'the picture did not change while driving')
  const from = Date.now(), before = result.frames.length
  await page.keyboard.down('ArrowLeft'); await wait(page, 1500); await page.keyboard.up('ArrowLeft')
  await wait(page, 18500)
  const rate = (result.frames.length - before) / ((Date.now() - from) / 1000)
  await shot(page, 'later')
  await page.keyboard.up('ArrowUp')
  process.stderr.write(`supertuxkart: ${rate.toFixed(1)} frames a second while driving\n`)
  check(rate > 0.5, 'no frames while driving')
  check(Math.max(0, ...said.map((line) => Number(/^audio peak ([\d.]+)/.exec(line)?.[1] ?? 0))) > 0.02, 'nothing was heard')
}
const run = {
  program, files, out, steps: [], lazy: true, width: 800, height: 600, limit: 600, flags: [], init: meter,
  args: ['--windowed', '--screensize=800x600', '--race-now', '--track=olivermath', '--laps=3', '--numkarts=2'],
  env: { SUPERTUXKART_DATADIR: '/orivon/app/games/supertuxkart', HOME: '/orivon/app/home' },
}
const result = await open(run, { keep, before: ({ page }) => { page.on('console', (message) => said.push(message.text())) } })
check(result.error === null, result.error)
process.stderr.write(`${fails.length === 0 ? 'supertuxkart: all held' : `supertuxkart: ${fails.join('; ')}`}\n`)
process.exit(fails.length === 0 ? 0 : 1)
