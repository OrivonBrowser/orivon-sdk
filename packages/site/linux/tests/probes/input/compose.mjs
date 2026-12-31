// compose.mjs <seatlog.wasm> <out>: the compose key (right Alt, as setxkbmap -option compose:ralt sets it) and a dead key, typed on the X
// server's keyboard as a person types them. On Linux Compose ' e is e with an acute accent.
import { execFileSync } from 'node:child_process'
import { session, sleep, xdo } from './drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen).slice(0, 500)}`)
const typed = (l) => Buffer.from(l.filter((s) => /k\.key \d+ down/.test(s)).flatMap((s) => (s.split(' utf8')[1] ?? '').trim().split(' ').filter(Boolean)).map((h) => parseInt(h, 16))).toString('utf8')
await session({ program, out, layout: 'us' }, async (t) => {
  execFileSync('setxkbmap', ['-layout', 'us', '-option', 'compose:ralt'])
  await sleep(1000)
  const at = await t.screenAt(); xdo('mousemove', String(at.x + 300), String(at.y + 200), 'click', '1'); await sleep(500)
  for (const [name, keys, wanted] of [['acute', ['Multi_key', 'apostrophe', 'e'], 'é'], ['sharp-s', ['Multi_key', 's', 's'], 'ß'], ['euro', ['Multi_key', 'equal', 'e'], '€'], ['plain-after', ['a'], 'a']]) {
    t.lines(); for (const key of keys) { xdo('key', key); await sleep(120) } await sleep(700)
    const l = t.lines(); check(`compose.${name}`, typed(l) === wanted, [typed(l), l])
  }
})
