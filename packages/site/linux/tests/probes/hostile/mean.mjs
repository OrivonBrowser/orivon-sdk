// mean.mjs <built programs> <list.json> <steps.json> <out> [WxH]: the site of one run, then the run in Orivon. The list
// names the programs spawned side by side: { file, args?, after?: ms before it, kill?: ms after its start }.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('./', import.meta.url))
const [built, listFile, steps, out, size = '900x700'] = process.argv.slice(2)
const sdk = join(here, '../../../../../sdk/bin/orivon-sdk.js')
const project = resolve(out, 'site')
rmSync(project, { recursive: true, force: true })
mkdirSync(join(project, 'program'), { recursive: true })
for (const name of ['index.html', 'page.js']) cpSync(join(here, 'page', name), join(project, name))
cpSync(join(built, 'beside.wasm'), join(project, 'program/app.wasm'))
writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'mean', version: '1.0.0', private: true, type: 'module' }))
writeFileSync(join(project, 'orivon.json'), JSON.stringify({ orivonApiVersion: 0, id: 'test.orivon.ui.mean', name: 'mean', version: '1.0.0', entry: 'index.html', capabilities: {}, linux: { program: 'program/app.wasm' } }))
execFileSync(process.execPath, [sdk, 'build'], { cwd: project, stdio: 'pipe' })
const programs = JSON.parse(readFileSync(listFile, 'utf8')).map((one) => {
  const to = join(project, 'dist/orivon-linux', one.file)
  cpSync(join(built, one.file), to)
  return { ...one, sha256: createHash('sha256').update(readFileSync(to)).digest('hex') }
})
writeFileSync(join(project, 'dist/orivon-linux/run.json'), JSON.stringify({ programs, closeEarly: process.env.CLOSE_EARLY === '1' }))
const { outputDigest } = await import(join(here, '../../../../../sdk/src/bundle/build-record.ts'))
const at = join(project, '.orivon/build.json')
const record = JSON.parse(readFileSync(at, 'utf8'))
const digest = outputDigest(join(project, 'dist'))
if (record.output === record.written) record.output = digest
record.written = digest
writeFileSync(at, JSON.stringify(record))
const result = spawnSync('bash', [join(here, '../run-one.sh'), '--project', project, '--script', steps, '--size', size, '--out', out, '--timeout', process.env.TIMEOUT ?? '200'], { stdio: 'inherit' })
process.exit(result.status ?? 1)
