// make.mjs <out> [site...]
// Makes each site with this checkout's `orivon-sdk`, as a developer makes one, and leaves in <out>/<site>/ what
// `orivon-sdk preview` serves it from. One site that does not build leaves the others; the exit code is 1.
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addPlugin, express } from './node.mjs'
import { PROJECTS } from './projects.mjs'
import { SITES } from './sites.mjs'

const SDK = fileURLToPath(new URL('../../../../sdk/bin/orivon-sdk.js', import.meta.url))
// What the site is served from: the project's sources stay behind, with the build's own folder.
const KEPT = ['orivon.json', 'package.json', 'program', 'dist', 'dist-orivon', '.orivon']

const [out, ...only] = process.argv.slice(2)
if (out === undefined) {
  process.stderr.write('usage: make.mjs <out> [site...]\n')
  process.exit(64)
}
const work = mkdtempSync(join(tmpdir(), 'orivon-sites-'))
const made = []

for (const site of SITES.filter((each) => only.length === 0 || only.includes(each.name))) {
  const dir = join(work, site.name)
  const from = Date.now()
  const sdk = (args, env = {}, cwd = dir) => execFileSync(process.execPath, [SDK, ...args], { cwd, env: { ...process.env, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 })
  const entry = { name: site.name, built: false, seconds: 0 }
  made.push(entry)
  process.stdout.write(`== ${site.name}\n`)
  try {
    if (site.template === true) {
      // `init` writes the project, then installs the SDK from npm, which does not hold a version that is still being
      // made: only an `init` that wrote no project is a failure here.
      try {
        sdk(['init', site.name, '--template', site.name], {}, work)
      } catch (error) {
        if (!existsSync(join(dir, 'orivon.json'))) throw error
      }
      // The project's Makefile runs `npx orivon-sdk`: it is given the checkout's, in place of what `init` installed.
      for (const left of ['node_modules', 'package-lock.json']) rmSync(join(dir, left), { recursive: true, force: true })
      mkdirSync(join(dir, 'node_modules/.bin'), { recursive: true })
      writeFileSync(join(dir, 'node_modules/.bin/orivon-sdk'), `#!/bin/sh\nexec '${process.execPath}' '${SDK}' "$@"\n`, { mode: 0o755 })
      if (site.node === true) await addPlugin(dir, join(work, 'downloads/node'))
    } else {
      mkdirSync(dir)
      await { ...PROJECTS, 'express-sh': express }[site.name]({ dir, downloads: join(work, 'downloads', site.node === true ? 'node' : site.name), sdk: (args, env) => sdk(args, env) })
    }
    const built = spawnSync(process.execPath, [SDK, 'build'], { cwd: dir, stdio: 'inherit' })
    if (built.status !== 0) throw new Error(`orivon-sdk build ended with ${built.status ?? built.signal}`)
    const to = join(resolve(out), site.name)
    rmSync(to, { recursive: true, force: true })
    mkdirSync(to, { recursive: true })
    for (const name of KEPT) if (existsSync(join(dir, name))) cpSync(join(dir, name), join(to, name), { recursive: true, dereference: true })
    // The plugin says where the site stands and how it is served.
    if (site.node === true) cpSync(join(dir, 'node_modules/orivon-node-wasm'), join(to, 'node_modules/orivon-node-wasm'), { recursive: true })
    entry.built = true
  } catch (error) {
    entry.error = String(error.message ?? error).slice(0, 2000)
    process.stderr.write(`${site.name} did not build: ${entry.error}\n`)
  }
  entry.seconds = Math.round((Date.now() - from) / 1000)
}

mkdirSync(resolve(out), { recursive: true })
writeFileSync(join(resolve(out), 'made.json'), `${JSON.stringify(made, null, 1)}\n`)
for (const one of made) process.stdout.write(`${one.built ? 'built' : 'FAILED'} ${one.name} in ${one.seconds} s\n`)
process.exit(made.every((one) => one.built) ? 0 : 1)
