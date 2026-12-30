// pads.mjs <padlog.wasm> <out>: four pads of the browser (stand-ins in navigator.getGamepads: none can be plugged in here),
// every button and axis of the standard mapping, one unplugged while held, rumble. The judge is the kernel's xpad: the
// codes, ranges, fuzz and flat of an Xbox 360 pad.
import { takeSteps } from '../../run/lib/tab-steps.mjs'
import { session, sleep } from './drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen).slice(0, 400)}`)
const only = (lines, re) => lines.filter((l) => re.test(l))

// A program with no files of its own cannot see /dev at all (found/devstat.c), so this one is given a folder.
await session({ program, out, files: new URL('.', import.meta.url).pathname + 'found' }, async (t) => {
  const result = { console: [], shots: [], after: [], copied: [] }
  const pad = async (step) => { await takeSteps({ page: t.page, run: {}, steps: [{ type: 'pad', ...step }], result }) }
  const step = async (work, ms = 500) => { t.lines(); await work(); await sleep(ms); return t.lines() }
  let l = await step(() => pad({ action: 'connect' }), 1500)
  check('pad.added-while-running', only(l, /^opened \/dev\/input\/(event0|js0)/).length === 2, l)
  check('pad.describe', l.includes('event0 name [Microsoft X-Box 360 pad] bus 0003 vendor 045e product 028e version 0114'), l)
  check('pad.keys', l.includes('event0 keys 130 131 133 134 136 137 13a 13b 13c 13d 13e'), l)
  check('pad.abs', ['0 -32768 32767 fuzz 16 flat 128', '1 -32768 32767 fuzz 16 flat 128', '2 0 255', '3 -32768 32767 fuzz 16 flat 128', '4 -32768 32767 fuzz 16 flat 128', '5 0 255', '10 -1 1', '11 -1 1'].every((a) => l.some((s) => s.startsWith(`event0 abs ${a}`))), only(l, / abs /))
  check('pad.ff', l.includes('event0 ff rumble 1'), l)
  check('pad.js.describe', l.includes('js0 axes 8 buttons 11 name [Microsoft X-Box 360 pad]'), only(l, /^js0/))
  // index in the standard mapping -> what xpad reports
  const keys = { 0: '130', 1: '131', 2: '133', 3: '134', 4: '136', 5: '137', 8: '13a', 9: '13b', 10: '13d', 11: '13e', 16: '13c' }
  for (const [index, code] of Object.entries(keys)) {
    l = await step(async () => { await pad({ action: 'press', index: Number(index) }); await sleep(150); await pad({ action: 'release', index: Number(index) }) }, 400)
    check(`pad.button.${index}`, l.includes(`event0 1 ${code} 1`) && l.includes(`event0 1 ${code} 0`) && only(l, /^js0 1 /).length === 2, l)
    if (index === '0') check('pad.rumble.play', l.some((s) => s.startsWith('rumble upload 0 id')) && t.said.output.includes('dual-rumble 300 1.00 0.50'), l)
    if (index === '1') check('pad.rumble.stop', l.includes('rumble stop 1') && t.said.output.includes('rumble reset'), l)
  }
  for (const [index, code, value] of [[6, '2', 255], [7, '5', 255], [12, '11', -1], [13, '11', 1], [14, '10', -1], [15, '10', 1]]) {
    l = await step(async () => { await pad({ action: 'press', index }); await sleep(150); await pad({ action: 'release', index }) }, 400)
    check(`pad.button.${index}`, l.includes(`event0 3 ${code} ${value}`) && l.includes(`event0 3 ${code} 0`), l)
  }
  for (const [index, code] of [[0, '0'], [1, '1'], [2, '3'], [3, '4']]) {
    l = await step(async () => { await pad({ action: 'axis', index, value: -1 }); await sleep(150); await pad({ action: 'axis', index, value: 1 }); await sleep(150); await pad({ action: 'axis', index, value: 0 }) }, 400)
    check(`pad.axis.${index}`, ['-32768', '32767', '0'].every((v) => l.includes(`event0 3 ${code} ${v}`)), l)
  }
  l = await step(async () => { for (const player of [1, 2, 3]) await pad({ action: 'connect', player }); await sleep(600); await pad({ action: 'press', player: 3, index: 0 }); await sleep(200); await pad({ action: 'release', player: 3, index: 0 }) }, 1500)
  check('pad.four', only(l, /^event[123] name/).length === 3 && l.includes('event3 1 130 1') && !l.includes('event0 1 130 1'), l)
  l = await step(async () => { await pad({ action: 'press', index: 2 }); await sleep(300); await pad({ action: 'disconnect' }) }, 1200)
  check('pad.unplugged-while-held', l.includes('event0 1 133 0') && l.includes('gone 0 errno ENODEV') && l.includes('gone 4 errno ENODEV'), l)
  console.log('note unplug', JSON.stringify(only(l, /^event0|^js0|gone/)))
  l = await step(async () => { await pad({ action: 'release', index: 2 }); await pad({ action: 'connect' }) }, 1500)
  check('pad.plugged-again', l.includes('opened /dev/input/event0'), l)
  l = await step(async () => { await t.press(t.origin, 'T', ['control']); await sleep(500); await pad({ action: 'press', index: 3 }).catch(() => {}) }, 800)
  console.log('note hidden', JSON.stringify(l))
  await t.press('/newtab/', 'W', ['control']); await sleep(700)
  l = await step(async () => { await pad({ action: 'release', index: 3 }) }, 800)
  console.log('note back', JSON.stringify(l))
})
