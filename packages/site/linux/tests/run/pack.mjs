// pack.mjs <folder of collect.sh> <out folder> [--only file,...]: the programs as one tree that another machine runs without
// building anything. <out>/<name>/ holds program.wasm (without debug information and names, rewritten once as a site serves
// it), files/ (what the program ships, seen at /) and steps.json; <out>/start.json says how each is started.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { strip } from '../../serve/small.js'
import { HERE } from './lib/bundle.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { only: { type: 'string' } } })
const [from, out] = positionals.map((path) => resolve(path))
if (out === undefined) { console.error('usage: pack.mjs <folder of collect.sh> <out folder> [--only file,...]'); process.exit(2) }
const only = values.only?.split(',')
const rows = JSON.parse(readFileSync(join(HERE, 'programs.json'), 'utf8')).filter((row) => only === undefined || only.includes(row.file))
const starts = []
for (const row of rows) {
  const wasm = join(from, `${row.program ?? row.file}.wasm`)
  if (!existsSync(wasm)) continue
  const to = join(out, row.file)
  rmSync(to, { recursive: true, force: true })
  mkdirSync(to, { recursive: true })
  const program = join(to, `${row.file}.wasm`)
  writeFileSync(program, strip(readFileSync(wasm)))
  // A browser refuses a larger file of a site.
  if (statSync(program).size > 64 * 1024 * 1024) throw new Error(`${row.file}: ${statSync(program).size} bytes, over the 64 MiB a file a browser takes`)
  const files = join(from, `${row.file}.files`)
  if (existsSync(files)) cpSync(files, join(to, 'files'), { recursive: true, dereference: true })
  // The translator of shaders is the display's own file, served beside the page: a Vulkan program's folder carries it.
  const translator = join(HERE, '../../build/naga.wasm')
  if (row.group === 'vulkan' && existsSync(translator)) cpSync(translator, join(to, 'naga.wasm'))
  const steps = row.steps === undefined ? [row.animated === true ? { type: 'sleep', ms: 8000 } : { type: 'still' }, { type: 'shot', name: 'first' }] : JSON.parse(readFileSync(join(HERE, row.steps), 'utf8'))
  writeFileSync(join(to, 'steps.json'), `${JSON.stringify(steps)}\n`)
  starts.push({ name: row.name, program: `${row.file}/${row.file}.wasm`, files: existsSync(files) ? `${row.file}/files` : null,
    args: row.args ?? [], env: row.env ?? {}, steps: `${row.file}/steps.json`, size: row.size ?? '800x600', animated: row.animated === true, ...(row.lazy === true ? { lazy: true } : {}), bytes: statSync(program).size })
}
// The programs are linked with the graphics libraries of one commit, whose page is the one that shows them.
const ui = execFileSync('git', ['-C', HERE, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
writeFileSync(join(out, 'start.json'), `${JSON.stringify({ ui, how: 'node tests/run/open.mjs <program> --files <files> --script <steps> --env K=V -- <args>, with --lazy where lazy is true; files are seen by the program at / and /orivon/app', programs: starts }, null, 1)}\n`)
console.log(`packed ${starts.map((each) => each.name).join(', ')}`)
