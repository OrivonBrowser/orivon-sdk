// sites.mjs <program.wasm> <files> <list.json> <out>: one site of the program, then a copy of it for every run of the
// list with that run's arguments and environment, so that the program is rewritten once. Writes <out>/many.json.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { makeSite } from '../../orivon/lib/site.mjs'
import { outputDigest } from '../../../../../sdk/src/bundle/build-record.ts'

const [program, files, list, out] = process.argv.slice(2).map((each) => resolve(each))
const runs = JSON.parse(readFileSync(list, 'utf8'))
const size = process.env.SIZE ?? '800x600'
const base = join(out, 'base')
mkdirSync(out, { recursive: true })
await makeSite({ program, files, args: [], env: {} }, base)
const many = runs.map((run) => {
  const project = join(out, 'sites', run.name)
  rmSync(project, { recursive: true, force: true })
  cpSync(base, project, { recursive: true })
  const at = join(project, 'dist/orivon-linux/app.json')
  const app = JSON.parse(readFileSync(at, 'utf8'))
  app.args = [...run.args]
  Object.assign(app.env, run.env ?? {})
  writeFileSync(at, JSON.stringify(app))
  const recordAt = join(project, '.orivon/build.json')
  const record = JSON.parse(readFileSync(recordAt, 'utf8'))
  const digest = outputDigest(join(project, 'dist'))
  if (record.output === record.written) record.output = digest
  record.written = digest
  writeFileSync(recordAt, JSON.stringify(record, null, 2) + '\n')
  return { name: run.name, project, steps: run.steps, size, timeout: run.timeout ?? 90, out: join(out, 'orivon', run.name) }
})
writeFileSync(join(out, 'many.json'), JSON.stringify(many))
