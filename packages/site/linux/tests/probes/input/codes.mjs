// codes.mjs <seatlog.wasm> <out>: sends every KeyboardEvent.code of codes.tsv to the tab (CDP, past the browser's own
// shortcuts) and says which evdev code the program got. The table: code, the Linux code, where the code is named.
import { readFileSync } from 'node:fs'
import { session, sleep } from './drive.mjs'

const rows = readFileSync(new URL('codes.tsv', import.meta.url), 'utf8').trim().split('\n').map((line) => line.split('\t'))

await session({ program: process.argv[2], out: process.argv[3] }, async (t) => {
  await t.page.mouse.click(400, 300)
  const keys = rows.filter(([, evdev]) => Number(evdev) > 0)
  for (const [code, evdev] of keys) {
    t.lines()
    for (const type of ['rawKeyDown', 'keyUp']) await t.cdp.send('Input.dispatchKeyEvent', { type, code, key: '' })
    let got = []
    for (let i = 0; i < 20 && !got.includes(Number(evdev)); i++) {
      await sleep(30)
      got = got.concat(t.lines().filter((l) => l.startsWith('k.key ') && l.includes(' down ')).map((l) => Number(l.split(' ')[1])))
    }
    console.log(got.includes(Number(evdev)) ? `ok code:${code}` : `not ok code:${code} evdev ${evdev} got ${got.join(',') || 'nothing'}`)
    if (t.said.exit !== null) { console.log(`note the program ended at code:${code}`); break }
  }
  console.log(`note ${keys.length} of ${rows.length} codes have a Linux code`)
})
