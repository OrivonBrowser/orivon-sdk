// layouts.mjs <seatlog.wasm> <out> [layout[:variant]]...: types every printing key, plain, with Shift, AltGr and both, on an
// X server set to each layout, and says what the program's own xkbcommon made of it, against judge.py on the same layout.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { session, sleep, xdo } from './drive.mjs'

const [program, out, ...wanted] = process.argv.slice(2)
const layouts = wanted.length > 0 ? wanted : ['us', 'it', 'de', 'fr', 'es', 'ch', 'gr', 'ru', 'il', 'us:dvorak', 'jp']
const judge = fileURLToPath(new URL('judge.py', import.meta.url))

const hex = (words) => Buffer.from(words.map((w) => parseInt(w, 16))).toString('utf8')

for (const name of layouts) {
  const parts = name.split(':')
  const expected = JSON.parse(execFileSync('python3', ['-I', judge, ...parts], { encoding: 'utf8' }))

  await session({ program, out: join(out, name.replace(':', '-')), layout: name }, async (t) => {
    await t.page.mouse.click(400, 300)
    const wrong = []
    for (const cell of expected) {
      const shift = cell.level % 2 === 1, altgr = cell.level >= 2
      const down = [...(shift ? ['keydown', '50'] : []), ...(altgr ? ['keydown', '108'] : [])]
      const up = [...(altgr ? ['keyup', '108'] : []), ...(shift ? ['keyup', '50'] : [])]
      t.lines()
      xdo(...down, 'key', String(cell.code + 8), ...up, ...(cell.dead ? ['key', '65'] : []))
      let got = '', quiet = 0
      for (let i = 0; i < 30 && quiet < 2; i++) {
        await sleep(30)
        const fresh = t.lines().filter((l) => l.startsWith('k.key ') && l.includes(' down '))
        got += hex(fresh.flatMap((l) => l.split(' utf8')[1].trim().split(' ').filter((w) => w !== '')))
        quiet = fresh.length === 0 && i > 1 ? quiet + 1 : 0
      }
      // Control characters are no text: Tab, Return and the rest are not in this table.
      if (got !== cell.text) wrong.push({ ...cell, got })
    }
    const id = `layout:${name}`
    console.log(wrong.length === 0 ? `ok ${id} ${expected.length} cells` : `not ok ${id} ${wrong.length} of ${expected.length}: ` +
      wrong.map((w) => `${w.code}/${w.level}:${w.sym} want ${JSON.stringify(w.text)} got ${JSON.stringify(w.got)}`).join('; '))
  })
}

