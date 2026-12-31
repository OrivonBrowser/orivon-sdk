// ibus.mjs <seatlog.wasm> <out>: a real input method of this computer (IBus with Hangul, Ubuntu's ibus-hangul and ibus-gtk3) in Orivon: the
// keys of a Korean keyboard typed on the X server's, put together to syllables and ended with a space, for a program with text-input-v3 and one
// without. Orivon is started with GTK_IM_MODULE=ibus.
import { execFileSync, spawn } from 'node:child_process'
import { session, sleep, xdo } from './drive.mjs'

const [program, out] = process.argv.slice(2)
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen).slice(0, 600)}`)
const typed = (l) => Buffer.from(l.filter((s) => /k\.key \d+ down/.test(s)).flatMap((s) => (s.split(' utf8')[1] ?? '').trim().split(' ').filter(Boolean)).map((h) => parseInt(h, 16))).toString('utf8')
Object.assign(process.env, { GTK_IM_MODULE: 'ibus', XMODIFIERS: '@im=ibus', QT_IM_MODULE: 'ibus' })
const daemon = spawn('ibus-daemon', ['--xim', '--panel=disable', '--replace'], { stdio: 'ignore' })
await sleep(3000)
for (const [name, args] of [['text-input', ['--text']], ['keys', []]]) await session({ program, out: `${out}/${name}`, args }, async (t) => {
  execFileSync('ibus', ['engine', 'hangul']); await sleep(1500)
  const at = await t.screenAt(); xdo('mousemove', String(at.x + 300), String(at.y + 200), 'click', '1'); await sleep(800)
  // The engine starts with Latin letters; its own key changes that.
  xdo('key', 'Hangul'); await sleep(700)
  t.lines()
  // g k s r m f on this keyboard are the letters of the word for the script itself.
  for (const key of ['g', 'k', 's', 'r', 'm', 'f']) { xdo('key', key); await sleep(150) }
  await sleep(500); const l1 = t.lines()
  xdo('key', 'space'); await sleep(900)
  const l = l1.concat(t.lines())
  if (name === 'text-input') {
    check('ibus.preedit', l.some((s) => /x\.preedit \[하\]/.test(s)), l)
    check('ibus.commit', l.filter((s) => /x\.commit/.test(s)).map((s) => /\[(.*)\]/.exec(s)?.[1] ?? '').join('').trim() === '한글', l)
  } else check('ibus.typed-on-keys', typed(l).trim() === '한글', [typed(l), l])
  // A field of the browser's own, which says whose a failure is.
  await t.page.evaluate(() => { const f = document.createElement('textarea'); f.id = 'plain'; f.style.cssText = 'position:fixed;left:0;top:0;z-index:9;width:200px;height:60px'; document.body.append(f); f.focus() })
  for (const key of ['g', 'k', 's', 'space']) { xdo('key', key); await sleep(150) }
  await sleep(600); console.log(`# engine ${execFileSync('ibus', ['engine'], { encoding: 'utf8' }).trim()}, a plain field holds: ${await t.page.evaluate(() => document.querySelector('#plain').value)}`)
  await t.shot('after')
})
daemon.kill(); process.exit(0)
