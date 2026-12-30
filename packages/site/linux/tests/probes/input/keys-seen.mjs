import { execFileSync } from 'node:child_process'
import { session, sleep, xdo } from './drive.mjs'


await session({ program: process.argv[2], out: process.argv[3], layout: process.argv[4] ?? 'it' }, async (t) => {
  await t.page.mouse.click(400, 300)
  await t.page.evaluate(() => { globalThis.seen = []; addEventListener('keydown', (e) => seen.push([e.code, e.key, e.getModifierState('Shift'), e.getModifierState('AltGraph'), e.getModifierState('Control'), e.getModifierState('Alt')]), true) })
  console.log(await t.page.evaluate(async () => [...(await navigator.keyboard.getLayoutMap())].filter(([k]) => /Digit[2-4]|KeyQ|Quote|Semicolon/.test(k))))
  for (const seq of process.argv[5] ? JSON.parse(process.argv[5]) : [['keydown', '50', 'key', '11', 'keyup', '50']]) {
    t.lines(); xdo(...seq); await sleep(600); console.log(JSON.stringify(seq), t.lines().filter((l) => /k\./.test(l)))
  }
  console.log(await t.page.evaluate(() => globalThis.seen))
})
