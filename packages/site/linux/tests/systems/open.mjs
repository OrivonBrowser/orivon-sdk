// open.mjs <sites> <out> [site...]
// Opens the sites make.mjs made in Orivon (ORIVON: a built checkout of the browser; ORIVON_APP: a released program) and
// judges each: see verdict.mjs.
// Each pass draws one way and writes <out>/<pass>/<site>/; <out>/verdict.md says them all. Exit code 1 where the pass
// that stands for a person's computer has a site that fails.
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { takeAsBuiltHere } from './local.mjs'
import { builtAt, SITES } from './sites.mjs'
import { seenIn, tookIn, wrongWith } from './verdict.mjs'

// A released package where ORIVON_APP names its program, else the built checkout ORIVON names.
const RUNNER = fileURLToPath(new URL(process.env.ORIVON_APP === undefined ? '../orivon/open.mjs' : './released.mjs', import.meta.url))
const card = { ORIVON_LINUX_CARD: '1' }
// An Apple silicon Mac draws with its own graphics, at the scale of one of its screens too. A hosted runner of another
// kind has no graphics card, so Chromium's software drawing stands in for one.
const software = { name: 'software', env: {}, flags: [], judged: true }
const machine = { name: 'machine', env: card, flags: [], judged: true }
const PASSES = process.platform !== 'darwin'
  ? [software]
  : [machine, { ...machine, name: 'scale2', flags: ['--flag=--force-device-scale-factor=2'] }, { ...software, judged: false }]

const [sites, out, ...only] = process.argv.slice(2)
if (out === undefined) {
  process.stderr.write('usage: open.mjs <sites> <out> [site...]\n')
  process.exit(64)
}
const chosen = SITES.filter((each) => only.length === 0 || only.includes(each.name))
const rows = []
let failed = false
await takeAsBuiltHere(sites, chosen.filter((site) => builtAt(join(sites, site.name)) !== undefined).map((site) => site.name))

for (const pass of PASSES) {
  const folder = resolve(out, pass.name)
  mkdirSync(folder, { recursive: true })
  const made = chosen.filter((site) => builtAt(join(sites, site.name)) !== undefined)
  const list = join(folder, 'runs.json')
  writeFileSync(list, JSON.stringify(made.map((site) => ({ project: resolve(sites, site.name), steps: site.steps, size: '800x600', timeout: site.seconds ?? 180, out: join(folder, site.name) })), null, 1))
  // One browser for them all; a run that breaks it gets a new one.
  spawnSync(process.execPath, [RUNNER, '--many', list, ...pass.flags], { env: { ...process.env, ...pass.env }, stdio: 'inherit', timeout: made.reduce((sum, site) => sum + ((site.seconds ?? 180) + 60) * 1000, 0) })
  for (const site of chosen) {
    const wrong = made.includes(site) ? wrongWith(site, join(folder, site.name)) : ['the site was not made']
    rows.push({ pass: pass.name, judged: pass.judged, site: site.name, wrong, took: tookIn(join(folder, site.name)), seen: seenIn(join(folder, site.name)) })
    if (wrong.length > 0 && pass.judged) failed = true
  }
}

const lines = ['| pass | site | verdict | waited for | seen |', '|---|---|---|---|---|', ...rows.map((row) => `| ${row.pass}${row.judged ? '' : ' (for comparison)'} | ${row.site} | ${row.wrong.length === 0 ? 'ok' : row.wrong.join('; ').replaceAll('|', '/').replaceAll('\n', ' ')} | ${Object.entries(row.took).map(([name, ms]) => `${name} ${(ms / 1000).toFixed(1)} s`).join(', ')} | ${row.seen.replaceAll('|', '/').replaceAll('\n', ' ')} |`)]
writeFileSync(join(resolve(out), 'verdict.json'), `${JSON.stringify(rows, null, 1)}\n`)
writeFileSync(join(resolve(out), 'verdict.md'), `${lines.join('\n')}\n`)
process.stdout.write(`${lines.join('\n')}\n`)
process.exit(failed ? 1 : 0)
