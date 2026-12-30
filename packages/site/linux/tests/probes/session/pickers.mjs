// node pickers.mjs: chooser.c in Orivon; each question the page shows is answered and the browser's picker is told what
// the person picked. PROGRAMS holds chooser.wasm, OUT what the run leaves (not under /dev/shm or a system folder).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHROME } from '../../orivon/lib/browser.mjs'
import { check, note, OUT, press, run } from '../gpulife/lib.mjs'

/** What the browser's own dialogs answer from now on. */
async function picks (app, answers) {
  await app.evaluate(({ dialog }, given) => {
    dialog.showOpenDialog = async () => given.open === undefined ? { canceled: true, filePaths: [] } : { canceled: false, filePaths: given.open }
    dialog.showSaveDialog = async () => given.save === undefined ? { canceled: true, filePath: '' } : { canceled: false, filePath: given.save }
    dialog.showMessageBox = async () => ({ response: 2, checkboxChecked: false })
  }, answers)
}

const x = (...args) => execFileSync('xdotool', args, { encoding: 'utf8' }).trim()
async function save (b, path) {
  await b.delay(3000)
  const found = x('search', '--onlyvisible', '--name', '.').split('\n').map((id) => `${id} ${x('getwindowname', id)}`)
  note(`windows ${found.join(' / ')}`)
  const dialog = found.find((one) => /save|file/i.test(one))?.split(' ')[0]
  if (dialog !== undefined) x('windowfocus', '--sync', dialog)
  if (path !== null) { x('key', 'ctrl+a'); x('type', '--delay', '5', path) }
  // With no window manager Return may not reach the dialog: its buttons are clicked, at its lower right.
  const [, w, h] = /Geometry: (\d+)x(\d+)/.exec(x('getwindowgeometry', dialog))
  const open = () => x('search', '--onlyvisible', '--name', '.').split('\n').includes(dialog)
  // Its first click may only give the dialog the pointer.
  for (let again = 0; again < 4 && open(); again++) {
    x('mousemove', '--window', dialog, String(Number(w) - (path === null ? 140 : 50)), String(Number(h) - 24), 'click', '1')
    await b.delay(1000)
  }
}

await run(import.meta.url, {
  async pickers ({ browser, site }) {
    const scratch = join(OUT, 'files')
    rmSync(scratch, { recursive: true, force: true })
    for (const dir of ['folder', 'saved']) mkdirSync(join(scratch, dir), { recursive: true })
    for (const [name, text] of [['one.txt', 'the first'], ['two é.txt', 'the second'], ['folder/in.txt', 'inside']]) writeFileSync(join(scratch, name), `${text}\n`)
    const s = await site('chooser', [], { capabilities: '{"fs":{}}' })
    const b = await browser()
    b.allowAll()
    const popups = []
    b.on.app.context().on('page', (p) => popups.push(p))
    await b.open(s.url)
    await b.delay(8000)
    const at = (name) => join(scratch, name)
    // A grant loads the tab again and starts the program again: only the last document's lines count.
    const now = () => b.text(s.url).split('__orivon_document').at(-1)
    const heard = async (pattern, ms) => await b.wait(() => pattern.test(now()), ms)
    const steps = {
      'open-one': { open: [at('one.txt')] },
      'open-many': { open: [at('one.txt'), at('two é.txt')] },
      'open-dir': { open: [at('folder')] },
      'open-cancel': {},
      'open-refused': 'Cancel',
      'save-one': { type: at('saved/report.txt') },
      'save-again': { type: at('saved/again.txt') },
      'save-cancel': { type: null },
      'save-many': { open: [at('saved')] },
      'open-closed': 'none',
      'open-after': { open: [at('one.txt')] },
      'uri-web': 'Open',
      'uri-long': 'Cancel',
      mail: 'Open'
    }
    for (const [step, what] of Object.entries(steps)) {
      if (!(await heard(new RegExp(`^asked ${step}$`, 'm'), 60_000))) { note(`never asked ${step}`); break }
      if (what === 'none') continue
      if (typeof what === 'object') await picks(b.on.app, what)
      const label = typeof what === 'string' ? what : 'Choose'
      // An address that was opened took the front: the program's tab is the first.
      await press(b.on.app, CHROME, '1', ['control'])
      await b.delay(500)
      const button = b.page(s.url).getByRole('button', { name: label, exact: true })
      const seen = await button.waitFor({ timeout: 8000 }).then(() => true, () => false)
      if (seen) { await b.shot(b.page(s.url), `q-${step}`).catch(() => {}); await button.click({ timeout: 8000 }).catch(() => note(`the ${label} button went away at ${step}`)) } else note(`no ${label} button at ${step}`)
      // The save picker is Chromium's own window on the X display, not Electron's dialog: it is typed into.
      if (seen && what.type !== undefined) await save(b, what.type)
      await heard(new RegExp(`^answer ${step} `, 'm'), 20_000)
    }
    await heard(/^done$/m, 30_000)
    const said = now()
    writeFileSync(join(OUT, 'console.txt'), b.text(s.url))
    for (const line of said.split('\n')) if (/^(net|asked|answer|closed|done|portal|pageerror)/.test(line)) note(line)
    note(`tabs ${b.on.app.context().pages().map((p) => p.url()).filter((u) => !u.startsWith('app:') && !u.startsWith('file:')).join(' ')}`)
    note(`on the computer: ${readdirSync(at('saved')).map((f) => `${f}=${readFileSync(join(at('saved'), f), 'utf8').trim()}`).join(', ')}`)
    const has = (id, pattern) => check(id, pattern.test(said), (said.split('\n').find((l) => l.startsWith(`answer ${id}`)) ?? 'nothing said'))
    for (const [method, value] of [['GetAvailable', 'b 1'], ['GetMetered', 'b 0'], ['GetConnectivity', 'u 4'], ['CanReach', 'b 1']]) check(`net-${method}`, said.includes(`net ${method} ${value} `), '')
    check('net-GetStatus', said.includes('net GetStatus a{sv} 0 '))
    has('open-one', /^answer open-one 0 file:\S+one\.txt \[the first\]/m)
    has('open-many', /^answer open-many 0 file:\S+ \[the first\] file:\S+ \[the second\]/m)
    has('open-dir', /^answer open-dir 0 file:\S+/m)
    has('open-cancel', /^answer open-cancel 1$/m)
    has('open-refused', /^answer open-refused 1$/m)
    has('save-one', /^answer save-one 0 file:\S+report\.txt \[wrote 0\]/m)
    has('save-again', /^answer save-again 0 file:\S+again\.txt \[wrote 0\]/m)
    has('save-cancel', /^answer save-cancel 1$/m)
    has('save-many', /^answer save-many 0 file:\S+first\.bin \[wrote 0\] file:\S+two%20words\.bin \[wrote 0\]/m)
    has('save-bad', /^answer save-bad error \S+InvalidArgs/m)
    check('open-closed', /^closed open-closed $/m.test(said))
    has('open-after', /^answer open-after 0 file:\S+one\.txt/m)
    has('bad-token', /^answer bad-token error \S+InvalidArgs/m)
    has('bad-option', /^answer bad-option error \S+InvalidArgs/m)
    has('uri-web', /^answer uri-web 0/m)
    has('uri-file', /^answer uri-file 2/m)
    has('uri-long', /^answer uri-long 1/m)
    has('mail', /^answer mail 0/m)
    check('saved-on-computer', existsSync(at('saved/report.txt')) && readFileSync(at('saved/report.txt'), 'utf8') === 'written by save-one\n')
  }
})
