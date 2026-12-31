// tries.mjs <built probes> <out> [case...]: what a person does with files and the clipboard that a script of steps cannot: a dropped file
// changed, replaced or deleted by somebody else meanwhile; the site opened again; a file of 300 MB; the clipboard refused; a
// drag by finger. One line a check. The judge is the file itself, read on this computer.
import { appendFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, openSync, writeSync, closeSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { session, sleep } from '../input/drive.mjs'
import { takeSteps } from '../../run/lib/tab-steps.mjs'

const [built, out, ...only] = process.argv.slice(2)
const files = resolve(out, 'person'), own = resolve(out, 'own')
rmSync(files, { recursive: true, force: true }); mkdirSync(files, { recursive: true }); mkdirSync(own, { recursive: true }); writeFileSync(join(own, 'readme'), 'a site with files may save\n')
const check = (id, ok, seen) => console.log(ok ? `ok ${id}` : `not ok ${id} ${JSON.stringify(seen).slice(0, 700)}`)
const fnv = (bytes) => { let h = 2166136261; for (const b of bytes) h = Math.imul(h ^ b, 16777619) >>> 0; return h.toString(16).padStart(8, '0') }
const line = (l, re) => l.filter((s) => re.test(s)).at(-1) ?? ''
const wanted = (name) => only.length === 0 || only.includes(name)
const run = (name, program, scenario, more = {}) => wanted(name) ? session({ program: join(built, `${program}.wasm`), out: join(out, name), files: own, ready: `${program} ready`, ...more }, scenario) : undefined
const drop = (t, list) => takeSteps({ page: t.page, run: { out }, steps: [{ type: 'drop', x: 300, y: 300, files: list }], result: { copied: [] } })
const key = async (t, k, says) => { t.lines(); await t.page.keyboard.press(k); await t.until(says, 60000).catch(() => {}); await sleep(700); return t.lines() }

await run('changed', 'drop', async (t) => {
  const file = join(files, 'notes.trunc.txt'), other = join(files, 'plain.txt')
  writeFileSync(file, 'first\n'); writeFileSync(other, 'one\n')
  await drop(t, [file, other]); await t.until('dropped 1'); await sleep(800)
  t.lines()
  appendFileSync(other, 'somebody else wrote this\n')
  await t.page.keyboard.press('r'); await sleep(2500)
  let l = t.lines()
  check('changed.read-again-is-new', line(l, /again .*plain/).includes(`sum=${fnv(readFileSync(other))}`), l)
  writeFileSync(`${other}~`, 'a safe save by another program\n'); renameSync(`${other}~`, other)
  await t.page.keyboard.press('r'); await sleep(2500)
  l = t.lines()
  check('changed.replaced-is-new', line(l, /again .*plain/).includes(`sum=${fnv(readFileSync(other))}`), l)
  rmSync(other)
  await t.page.keyboard.press('r'); await sleep(2500)
  l = t.lines()
  check('changed.deleted-is-not-there', /No such file/.test(line(l, /again .*plain/)), l)
  writeFileSync(file, 'changed after the drop\n')
  await t.page.keyboard.press('s'); await sleep(3000)
  l = t.lines()
  check('changed.saved-over-a-change', readFileSync(file, 'utf8') === 'saved by truncating\n' && /save trunc .*ok/.test(line(l, /save trunc/)), [l, readFileSync(file, 'utf8')])
})

await run('reopen', 'drop', async (t) => {
  const file = join(files, 'recent.txt'); writeFileSync(file, 'kept in the list of recent files\n')
  await drop(t, [file]); await t.until('dropped 1'); await sleep(500)
  await t.page.keyboard.press('w'); await t.until('obs recent kept'); await sleep(1500)
  await t.page.evaluate(() => { BeforeUnloadEvent.prototype.preventDefault = () => {} })
  t.said.clear?.(); await t.page.reload(); await sleep(1000)
  await t.kit.waitFor(() => (t.said.output.match(/drop ready/g) ?? []).length > 0, 40000); await sleep(1000)
  // The person gave the file to the visit before: this one says so in the words Linux has for a file that is gone.
  check('reopen.old-path-is-not-there', /obs recent .*recent\.txt: No such file/.test(t.said.output), t.said.output.slice(-600))
  writeFileSync(file, 'given again\n'); await drop(t, [file]); await t.until('dropped 1'); await sleep(1000)
  check('reopen.given-again-is-read', t.said.output.includes(`sum=${fnv(readFileSync(file))}`), t.said.output.slice(-600))
})

await run('large', 'drop', async (t) => {
  const file = join(files, 'large.bin'); const piece = Buffer.alloc(1 << 20); const fd = openSync(file, 'w'); let h = 2166136261
  for (let i = 0; i < 300; i++) { for (let k = 0; k < piece.length; k += 4) piece.writeUInt32LE(Math.imul(k + i, 2654435761) >>> 0, k); writeSync(fd, piece); for (const b of piece) h = Math.imul(h ^ b, 16777619) }
  closeSync(fd)
  const at = Date.now()
  await drop(t, [file]); await t.until('dropped 1', 200000); await sleep(500)
  const said = line(t.lines(), /open .*large/)
  console.log(`# ${said}, ${Date.now() - at} ms`)
  check('large.300-MB-whole', said.includes(`read=${300 << 20} sum=${(h >>> 0).toString(16).padStart(8, '0')}`), said)
  rmSync(file)
})

await run('refused', 'page', async (t) => {
  await t.on.app.evaluate(({ clipboard }) => clipboard.writeText('what was there'))
  await t.page.evaluate(() => { for (const name of ['write', 'writeText']) Clipboard.prototype[name] = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError')) })
  await t.page.mouse.click(400, 300)
  await t.page.keyboard.press('Control+1'); await sleep(1000)
  await t.page.mouse.click(400, 300); await sleep(1000)
  const all = t.said.output + t.result.console.join('\n')
  check('refused.said', /could not be put on the clipboard/.test(all), t.lines())
  t.lines(); await t.page.keyboard.press('Control+v'); await sleep(1500)
  const l = t.lines()
  check('refused.the-program-goes-on', l.length > 0, l)
  console.log(`# after the refusal a paste gives: ${l.join(' | ').slice(0, 300)}`)
})

await run('finger', 'touch', async (t) => {
  const touch = (type, x, y) => t.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
  await touch('touchStart', 200, 200); await sleep(400)
  for (let i = 1; i <= 8; i++) { await touch('touchMove', 200 + i * 20, 200 + i * 5); await sleep(60) }
  await touch('touchEnd'); await sleep(2000)
  const l = t.lines()
  check('finger.drag-enters', l.includes('obs drag enter 1 types') && l.includes('obs drag moves'), l)
  check('finger.dropped', l.includes('obs drop ended=1 [carried by a finger]') || l.includes('obs drop ended=2 [carried by a finger]'), l)
  check('finger.touch-is-cancelled', l.includes('obs touch cancel 1') && !l.some((s) => s.startsWith('obs touch up')), l)
  await touch('touchStart', 300, 300); await sleep(200); await touch('touchEnd'); await sleep(1000)
  check('finger.second-tap', t.lines().some((s) => s === 'obs touch down 2'), t.said.output.slice(-400))
})

// A browser without the File System Access API hands out no handle: the program is given a copy, and its saves change that alone.
await run('copy', 'drop', async (t) => {
  await t.page.evaluate(() => { delete DataTransferItem.prototype.getAsFileSystemHandle })
  const file = join(files, 'copy.trunc.txt'); writeFileSync(file, 'the person\'s own\n')
  await drop(t, [file]); await t.until('dropped 1'); await sleep(1500)
  const l = t.lines()
  check('copy.read', line(l, /open .*copy/).includes(`sum=${fnv(Buffer.from('the person\'s own\n'))}`), l)
  check('copy.saved-in-the-copy', line(l, /after .*copy/).includes(`sum=${fnv(Buffer.from('saved by truncating\n'))}`), l)
  check('copy.the-file-is-as-it-was', readFileSync(file, 'utf8') === 'the person\'s own\n', readFileSync(file, 'utf8'))
})
