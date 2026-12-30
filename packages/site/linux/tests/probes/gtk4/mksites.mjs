// mksites.mjs <wasm> <files dir|-> <out dir> <cases.json: {name: [args]}>: one built site, copied for each case with its own arguments
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
const L = process.env.L
const { makeSite } = await import(L + '/tests/orivon/lib/site.mjs')
const { outputDigest } = await import(L + '/../../sdk/src/bundle/build-record.ts')
const [wasm, files, out, casesFile] = process.argv.slice(2)
const base = resolve(out, '.base')
rmSync(resolve(out), { recursive: true, force: true })
mkdirSync(resolve(out), { recursive: true })
await makeSite({ program: resolve(wasm), files: files === '-' ? undefined : resolve(files), args: ['@CASE@'], env: {} }, base)
for (const [n, args] of Object.entries(JSON.parse(readFileSync(casesFile, 'utf8')))) {
  const p = resolve(out, n)
  execFileSync('cp', ['-al', base, p])
  const at = join(p, 'dist/orivon-linux/app.json'), app = JSON.parse(readFileSync(at, 'utf8'))
  for (const a of args.filter((x) => x.startsWith("ENV:"))) { const [k, v] = a.slice(4).split("="); app.env[k] = v }
  app.args = app.args.flatMap((a) => a === "@CASE@" ? args.filter((x) => !x.startsWith("ENV:")) : [a])
  rmSync(at); writeFileSync(at, JSON.stringify(app))
  const rec = join(p, '.orivon/build.json'), record = JSON.parse(readFileSync(rec, 'utf8'))
  const digest = outputDigest(join(p, 'dist'))
  if (record.output === record.written) record.output = digest
  record.written = digest
  rmSync(rec); writeFileSync(rec, JSON.stringify(record, null, 2) + '\n')
}
console.log('made sites in', out)
