// coverage.mjs <coverage files...> [--of <path below the linux folder>] [--missing]
// Merges what open.mjs --coverage wrote and says, a source file a line, how much of it ran (`ran/all`); --missing adds
// each place that never ran as file:line function (kind). The places are read from the sources as they are now: count
// runs of the same sources.
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { coverageMap } from '../../build/coverage.js'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { of: { type: 'string' }, missing: { type: 'boolean' } } })
if (positionals.length === 0) {
  process.stderr.write('usage: coverage.mjs <coverage files...> [--of src/display/wire] [--missing]\n')
  process.exit(64)
}
const ran = new Set(positionals.flatMap((file) => JSON.parse(readFileSync(file, 'utf8')).ids))
const files = new Map()
for (const [id, place] of Object.entries(coverageMap())) {
  if (values.of !== undefined && !place.file.startsWith(values.of.replace(/\/$/, ''))) continue
  const at = files.get(place.file) ?? { all: 0, ran: 0, missing: [] }
  at.all++
  if (ran.has(Number(id))) at.ran++
  else at.missing.push(place)
  files.set(place.file, at)
}
let all = 0
let done = 0
for (const [file, at] of [...files].sort(([a], [b]) => a < b ? -1 : 1)) {
  all += at.all
  done += at.ran
  console.log(`${String(at.ran).padStart(4)}/${String(at.all).padEnd(4)} ${file}`)
  if (values.missing === true) for (const place of at.missing) console.log(`        ${file}:${place.line} ${place.name} (${place.kind})`)
}
console.log(`${done}/${all} places ran`)
