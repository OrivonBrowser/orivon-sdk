// matrix.mjs --programs <folder> [--native <folder>] [--only name|group,...] [--jobs 2] [--size 800x600] [--out <folder>] [--table]
// Each program of programs.json, as far as it comes: built, runs on Linux, starts in the tab, shows a window, takes input, looks
// as on Linux, ends. --programs holds <file>.wasm (and <file>.files/ where it needs files), --native the Linux builds (else PATH).
// Each row runs in a process of its own, so that its processor time is its own, and leaves <out>/<file>/row.json; the table of
// docs/programs.md is made of those. --table only writes the table again.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { compareFiles } from './compare.mjs'
import { HERE, ROOT } from './lib/bundle.mjs'
import { checkSteps } from './lib/steps.mjs'
import { linux } from './linux.mjs'
import { drawn, open } from './open.mjs'

const { values } = parseArgs({ options: { judges: { type: 'string', default: HERE }, programs: { type: 'string' }, native: { type: 'string' }, only: { type: 'string' }, size: { type: 'string', default: '800x600' }, out: { type: 'string', default: 'build/matrix' }, jobs: { type: 'string', default: '1' }, table: { type: 'boolean' }, row: { type: 'string' }, display: { type: 'string' }, worker: { type: 'string' } } })
const [width, height] = values.size.split('x').map(Number)
const outOf = (row) => join(resolve(values.out), row.file)

function find (file) {
  const places = [...(values.native === undefined ? [] : [values.native]), ...(process.env.PATH ?? '').split(delimiter)]
  return places.map((place) => join(place, file)).find((path) => existsSync(path))
}

function stepsOf (row) {
  if (row.steps !== undefined) return checkSteps(JSON.parse(readFileSync(join(HERE, row.steps), 'utf8')))
  return [row.animated === true ? { type: 'sleep', ms: 4000 } : { type: 'still' }, { type: 'shot', name: 'first' }]
}

/** A program with a judge of its own: `<judge> <program.wasm> <files> <out>` ends 0 when it drew, took the keys and was heard. */
async function ownJudge (row, cell) {
  const script = join(resolve(values.judges), row.judge)
  if (cell.built === 'no' || !existsSync(script)) return cell
  const out = join(outOf(row), 'tab')
  mkdirSync(out, { recursive: true })
  const args = [script, join(resolve(values.programs), `${row.file}.wasm`), join(resolve(values.programs), `${row.file}.files`), out]
  let said = ''
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'ignore', 'pipe'] })
  child.stderr.on('data', (data) => { said = `${said}${data}`.slice(-2000) })
  const limit = setTimeout(() => child.kill('SIGKILL'), 590000)
  const code = await new Promise((done) => child.on('close', done))
  clearTimeout(limit)
  cell.tab = cell.window = cell.input = code === 0 ? 'yes' : 'no'
  cell.note = said.trim().split('\n').join('; ')
  return cell
}

async function judge (row) {
  const cell = { built: 'no', linux: '-', tab: '-', window: '-', input: '-', same: '-', ends: '-', size: '-', first: '-', idle: '-', note: '' }
  const file = row.program ?? row.file
  const wasm = values.programs === undefined ? undefined : join(resolve(values.programs), `${file}.wasm`)
  const native = find(row.linuxProgram ?? row.file)
  const files = values.programs === undefined ? undefined : join(resolve(values.programs), `${row.file}.files`)
  // A program whose window has a least size larger than the usual one names the size of its output.
  const [wide, high] = (row.size ?? values.size).split('x').map(Number)
  const common = { width: wide, height: high, limit: row.limit ?? 120, files: files !== undefined && existsSync(files) ? files : undefined, args: row.args ?? [], env: row.env ?? {} }
  const out = outOf(row)
  const steps = stepsOf(row)
  const shots = steps.filter((step) => step.type === 'shot').map((step) => step.name)
  const ends = steps.some((step) => step.type === 'ended')
  cell.built = wasm !== undefined && existsSync(wasm) ? 'yes' : 'no'
  if (cell.built === 'yes') cell.size = (statSync(wasm).size / 1024 / 1024).toFixed(1)
  if (row.judge !== undefined) return ownJudge(row, cell)
  if (native !== undefined) {
    const run = await linux({ ...common, program: native, args: row.linuxArgs ?? common.args, env: row.linuxEnv ?? {}, xwayland: row.xwayland, out: join(out, 'linux'), steps })
    const notEnded = run.error?.startsWith('the end of the program') === true
    // A run whose pictures are one colour each showed nothing, whatever its steps said.
    const showed = shots.some((shot) => { const path = join(out, 'linux', `${shot}.png`); return existsSync(path) && drawn(readFileSync(path)) })
    cell.linux = (run.error === null || notEnded) && showed ? 'yes' : 'no'
    if (cell.linux === 'no') cell.note = `Linux: ${run.error ?? 'drew nothing'}`
  }
  if (cell.built === 'no') return cell
  const run = await open({ ...common, program: wasm, out: join(out, 'tab'), steps, display: values.display, worker: values.worker, measure: true })
  const notEnded = run.error?.startsWith('the program did not end') === true
  const failed = (notEnded ? null : run.error) ?? (run.exit !== null && run.exit.code !== 0 ? `ended with ${run.exit.code ?? run.exit.signal}` : null)
  const taken = run.shots.map((shot) => join(out, 'tab', `${shot}.png`))
  // A program that ended on its own has no window: the line the page writes about its end is not one.
  cell.window = (run.exit === null || ends) && taken.some((path) => drawn(readFileSync(path))) ? 'yes' : 'no'
  // A program that is still running and has shown nothing has not started, as far as a person can tell.
  cell.tab = failed === null && cell.window === 'yes' ? 'yes' : 'no'
  // The time to a first picture and the time at rest say nothing of a program that drew none.
  if (run.firstWindowMs !== undefined && cell.window === 'yes') cell.first = (run.firstWindowMs / 1000).toFixed(1)
  if (run.idleCpu !== undefined && row.animated !== true && cell.window === 'yes') cell.idle = String(run.idleCpu)
  if (ends) cell.ends = !notEnded && failed === null && run.exit !== null ? 'yes' : 'no'
  // What the steps typed or clicked changed the picture: one digit of a display counts, so the areas looked for are small.
  if (row.input !== undefined) {
    const [before, after] = row.input.map((shot) => join(out, 'tab', `${shot}.png`))
    cell.input = existsSync(before) && existsSync(after) ? (compareFiles(before, after, { blob: 6 }).same ? 'no' : 'yes') : 'no'
  }
  if (failed !== null) { cell.note = `tab: ${failed}`; return cell }
  if (cell.window !== 'yes') { cell.note = 'tab: nothing was drawn'; return cell }
  if (cell.linux !== 'yes') return cell
  // What moves shows another moment on each side.
  if (row.animated === true) { cell.note = row.note ?? 'it moves: the two pictures are for the eye'; return cell }
  const both = shots.filter((shot) => existsSync(join(out, 'linux', `${shot}.png`)) && existsSync(join(out, 'tab', `${shot}.png`)))
  const differences = both.map((shot) => ({ shot, found: compareFiles(join(out, 'linux', `${shot}.png`), join(out, 'tab', `${shot}.png`), { diff: join(out, `${shot}.diff.png`) }) })).filter(({ found }) => !found.same)
  cell.same = both.length === 0 ? '-' : differences.length === 0 ? 'yes' : 'no'
  if (differences.length > 0) cell.note = differences.map(({ shot, found }) => `${shot}: ${found.why}`).join('; ')
  if (row.note !== undefined && differences.length > 0) cell.note = `${row.note} (${cell.note})`
  return cell
}

const only = values.only?.split(',')
const every = JSON.parse(readFileSync(join(HERE, 'programs.json'), 'utf8'))
const rows = every.filter((row) => only === undefined || only.includes(row.name) || only.includes(row.group) || only.includes(row.file))

if (values.row !== undefined) {
  const row = every.find((each) => each.file === values.row)
  rmSync(outOf(row), { recursive: true, force: true })
  mkdirSync(outOf(row), { recursive: true })
  const cell = await judge(row).catch((error) => ({ built: '-', note: String(error.message).split('\n')[0] }))
  writeFileSync(join(outOf(row), 'row.json'), `${JSON.stringify(cell)}\n`)
  process.exit(0)
}

const line = (row) => {
  const path = join(outOf(row), 'row.json')
  const c = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { note: 'not run' }
  const cells = ['built', 'linux', 'tab', 'window', 'input', 'same', 'ends', 'size', 'first', 'idle'].map((key) => c[key] ?? '-')
  return `| ${row.group} | ${row.name} | ${cells.join(' | ')} | ${(c.note ?? '').replaceAll('|', '/').slice(0, 200)} |`
}

if (values.table !== true) {
  const waiting = [...rows]
  const worker = async () => {
    for (let row = waiting.shift(); row !== undefined; row = waiting.shift()) {
      const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), '--row', row.file], { stdio: ['ignore', 'ignore', 'inherit'] })
      const limit = setTimeout(() => child.kill('SIGKILL'), 600000)
      await new Promise((done) => child.on('close', done))
      clearTimeout(limit)
      process.stdout.write(`${line(row)}\n`)
    }
  }
  await Promise.all(Array.from({ length: Math.min(2, Number(values.jobs) || 1) }, worker))
}
const table = `# How far each program comes

Written by \`node tests/run/matrix.mjs\`, which says what its columns are asked from. "-" is not asked: nothing to run it with.
Built from the recipes by \`tests/run/build-all.sh\` and \`collect.sh\`. Sizes are of the program's WebAssembly, the first window is
from the start of the program, the processor time is the whole browser's while nothing is asked of the program, in percent of one
core; a busy machine makes all three larger.

| Group | Program | Built | Linux | Starts in a tab | Window | Takes input | As on Linux | Ends | MB | First window s | Idle % | What differs or stops it |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
${every.map(line).join('\n')}
`
mkdirSync(join(ROOT, 'docs'), { recursive: true })
// What people wrote under the table, from the first heading of its own, stays.
const page = join(ROOT, 'docs/programs.md')
const written = existsSync(page) ? readFileSync(page, 'utf8') : ''
const after = written.indexOf('\n## ')
writeFileSync(page, `${table}${after < 0 ? '' : written.slice(after)}`)
// The verdict: every row asked for started, showed a window, took its input and, where no difference is written down for it,
// looked as on Linux. A row that was not run fails.
const short = rows.filter((row) => {
  const path = join(outOf(row), 'row.json')
  const cell = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}
  return cell.tab !== 'yes' || cell.window !== 'yes' || cell.input === 'no' || cell.ends === 'no' || (cell.same === 'no' && row.note === undefined)
})
if (short.length > 0 || rows.length === 0) process.stderr.write(`FAIL ${short.length} of ${rows.length} programs: ${short.map((row) => row.name).join(', ')}\n`)
process.exitCode = short.length > 0 || rows.length === 0 ? 1 : 0
