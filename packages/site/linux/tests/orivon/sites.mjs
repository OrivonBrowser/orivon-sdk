#!/usr/bin/env node
// sites.mjs <out folder> <programs folder> [name...]: makes each site of sites.json as a developer does: a project with
// a "linux" block in orivon.json, built by this checkout's orivon-sdk. <out>/<name>/dist is then the site.
// A program that is not in <programs folder> leaves its site out, and says so.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('./', import.meta.url))
const [outArg, programsArg, ...names] = process.argv.slice(2)
if (outArg === undefined || programsArg === undefined) {
  console.error('usage: sites.mjs <out folder> <programs folder> [name...]')
  process.exit(2)
}
const out = resolve(outArg)
const programs = resolve(programsArg)
// The command line of the checkout this folder is part of.
const sdk = join(here, '../../../../sdk/bin/orivon-sdk.js')
// "@own" is this computer's address on its card, which a site's manifest names like any other.
const own = Object.values(networkInterfaces()).flat().find((one) => one?.family === 'IPv4' && !one.internal)?.address ?? '127.0.0.1'
const table = JSON.parse(readFileSync(join(here, 'sites.json'), 'utf8').replaceAll('@own', own))

for (const [name, site] of Object.entries(table)) {
  if (names.length > 0 && !names.includes(name)) continue
  const source = join(programs, site.program)
  if (!existsSync(source)) { console.log(`${name}: left out, there is no ${source}`); continue }
  const project = join(out, name)
  rmSync(project, { recursive: true, force: true })
  mkdirSync(join(project, 'program'), { recursive: true })
  cpSync(source, join(project, 'program', basename(site.program)))
  // A folder named usr is served at /orivon/app/usr, which the program also sees as /usr: its compiled-in paths hold.
  const folder = site.files?.endsWith('/usr') === true ? 'usr' : 'files'
  if (site.files !== undefined) cpSync(join(programs, site.files), join(project, folder), { recursive: true })
  writeFileSync(join(project, 'package.json'), JSON.stringify({ name, version: '1.0.0', private: true, type: 'module' }))
  writeFileSync(join(project, 'orivon.json'), JSON.stringify({
    orivonApiVersion: 0, id: `test.orivon.ui.${name}`, name, version: '1.0.0', entry: 'index.html',
    capabilities: site.capabilities ?? {},
    linux: { program: `program/${basename(site.program)}`, args: site.args ?? [], ...(site.files === undefined ? {} : { files: folder }) }
  }, null, 2))
  const said = execFileSync(process.execPath, [sdk, 'build'], { cwd: project, encoding: 'utf8' })
  console.log(`${name}: built\n${said.trim().replace(/^/gm, '  ')}`)
}
