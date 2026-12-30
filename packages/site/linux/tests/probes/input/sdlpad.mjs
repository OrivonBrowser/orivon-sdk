// sdlpad.mjs <testcontroller.wasm> <out>: SDL's own gamepad test against a browser pad (a stand-in in navigator.getGamepads).
// It draws what it reads: the pictures are compared by eye, and the program's log by the lines below.
import { takeSteps } from '../../run/lib/tab-steps.mjs'
import { session, sleep } from './drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen).slice(0, 600)}`)
await session({ program, out, files: process.env.PROBE_FILES || new URL('.', import.meta.url).pathname + 'found', size: [1000, 800], ready: null }, async (t) => {
  const result = { console: [], shots: [], after: [], copied: [] }
  const pad = (step) => takeSteps({ page: t.page, run: {}, steps: [{ type: 'pad', ...step }], result })
  await sleep(8000)
  await t.shot('none')
  await pad({ action: 'connect' })
  await sleep(2500)
  await t.shot('connected')
  console.log('note after connect', JSON.stringify(t.lines()))
  await pad({ action: 'press', index: 0 }); await pad({ action: 'press', index: 12 }); await pad({ action: 'press', index: 4 })
  await pad({ action: 'axis', index: 0, value: 1 }); await pad({ action: 'axis', index: 3, value: -1 }); await pad({ action: 'press', index: 7 })
  await sleep(1500)
  await t.shot('held')
  console.log('note held', JSON.stringify(t.lines()))
  await pad({ action: 'disconnect' })
  await sleep(1500)
  await t.shot('gone')
  console.log('note gone', JSON.stringify(t.lines()))
  check('sdl.controller.ran', !t.said.output.includes('Aborted'), t.said.output)
})
