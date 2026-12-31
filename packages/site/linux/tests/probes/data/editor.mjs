// editor.mjs <editor.wasm> <out>: a text editor with a window takes a file dropped from the computer, is typed in and saves with
// Ctrl+S, twice. The judge is the file as this computer reads it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { session, sleep } from '../input/drive.mjs'
import { takeSteps } from '../../run/lib/tab-steps.mjs'

const [program, out] = process.argv.slice(2)
mkdirSync(join(out, 'own'), { recursive: true }); writeFileSync(join(out, 'own/readme'), 'a site with files may save\n')
const file = resolve(out, 'letter.txt'); writeFileSync(file, 'as it was\n')
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen).slice(0, 400)}`)
await session({ program, out, files: join(out, 'own'), ready: null }, async (t) => {
  await sleep(15000)
  await takeSteps({ page: t.page, run: { out }, steps: [{ type: 'drop', x: 400, y: 300, files: [file] }], result: { copied: [] } })
  await sleep(3000); await t.page.mouse.click(400, 300); await sleep(500); await t.shot('opened')
  for (const [n, words] of [['first', 'one more line'], ['second', 'and another']]) {
    await t.page.keyboard.press('Control+End'); await t.page.keyboard.type(`${words}\n`, { delay: 40 }); await sleep(800)
    await t.page.keyboard.press('Control+s'); await sleep(3000)
    const now = readFileSync(file, 'utf8')
    check(`editor.saved-${n}`, now.startsWith('as it was\n') && now.includes(words), now)
  }
  await t.shot('saved')
})
