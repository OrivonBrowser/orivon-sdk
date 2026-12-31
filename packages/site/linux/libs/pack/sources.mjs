#!/usr/bin/env node
// sources.mjs <out> <set>... [--dl <folder of downloads>]: orivon-linux-sources-<set>.tar, for each set that holds a
// component under the LGPL or GPL: the released source of each, as the recipe pins it, with our patches and the recipe
// that builds it, so that whoever takes the library can take its source from the same place. A set with none gets none.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { sourcesOf } from './licences.mjs'
import { SETS } from '../../tool/sets.js'

const libs = fileURLToPath(new URL('../../libs', import.meta.url))
const { values, positionals } = parseArgs({ allowPositionals: true, options: { dl: { type: 'string' } } })
const [out, ...names] = positionals
if (!out || names.length === 0 || names.some((name) => SETS[name] === undefined)) {
  console.error('usage: sources.mjs <out> <set>... [--dl <folder of downloads>]')
  process.exit(64)
}
mkdirSync(out, { recursive: true })

const sumOf = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

/** The source of one recipe, from the downloads folder or else fetched; checked against the pinned sum. */
async function source (one, into) {
  let at = values.dl ? join(resolve(values.dl), one.file) : undefined
  if (at === undefined || !existsSync(at)) {
    const answer = await fetch(one.url)
    if (!answer.ok) throw new Error(`${one.url}: ${answer.status}`)
    at = join(into, one.file)
    writeFileSync(at, Buffer.from(await answer.arrayBuffer()))
  }
  if (sumOf(at) !== one.sum) throw new Error(`${at} is not the pinned source of ${one.recipe}`)
  if (at !== join(into, one.file)) cpSync(at, join(into, one.file))
}

/** The patch folders a recipe applies: its own, and that of each source it names (pulse.sh holds alsa-lib's). */
function patches (recipe, sources) {
  const names = new Set([recipe, ...sources.map((one) => one.recipe.slice(recipe.length + 1)).filter(Boolean)])
  return [...names].filter((name) => existsSync(join(libs, 'patches', name)))
}

for (const set of names) {
  const under = SETS[set].components.filter((one) => /GPL/.test(one.licence))
  if (under.length === 0) { console.log(`${set}: no component is under the LGPL or GPL, so it has no sources archive`); continue }
  const work = mkdtempSync(join(tmpdir(), 'sources-'))
  const top = join(work, `orivon-linux-sources-${set}`)
  mkdirSync(top, { recursive: true })
  const rows = [`# Sources of the LGPL and GPL components of the set "${set}"`, '', 'Each folder holds the released source as pinned, our patches to it, and the recipe that builds it. `common.sh`', 'and `source.sh` are what every recipe is read with.', '', '| Component | Came from | Licence |', '|---|---|---|']
  for (const read of ['common.sh', 'source.sh']) cpSync(join(libs, read), join(top, read))
  // And what some of them run or read beside it.
  for (const part of ['scanner', 'exports', 'crate-licences.py', '../tests/gtk/suites.sh']) cpSync(join(libs, part), join(top, basename(part)), { recursive: true })
  // Qt's recipes are read with a file of their own, and take the mkspec and the scripts beside it.
  if (under.some((one) => one.recipe.startsWith('qt'))) {
    cpSync(join(libs, 'qt-common.sh'), join(top, 'qt-common.sh'))
    cpSync(join(libs, 'qt'), join(top, 'qt'), { recursive: true })
  }
  for (const { recipe, licence } of under) {
    const all = sourcesOf(join(libs, `${recipe}.sh`), recipe)
    const dir = join(top, recipe)
    mkdirSync(dir, { recursive: true })
    cpSync(join(libs, `${recipe}.sh`), join(dir, `${recipe}.sh`))
    for (const one of all) {
      await source(one, dir)
      rows.push(`| ${one.recipe} | ${one.url} (SHA-256 \`${one.sum}\`) | ${licence} |`)
    }
    for (const name of patches(recipe, all)) cpSync(join(libs, 'patches', name), join(dir, 'patches', name), { recursive: true })
  }
  writeFileSync(join(top, 'COMPONENTS.md'), `${rows.join('\n')}\n`)
  execFileSync('chmod', ['-R', 'u+rwX,go=rX', top])
  const archive = `orivon-linux-sources-${set}.tar`
  execFileSync('tar', ['-C', work, '--sort=name', '--owner=0', '--group=0', '--numeric-owner', '--mtime=@0', '--format=gnu', '-cf', resolve(out, archive), `orivon-linux-sources-${set}`])
  execFileSync('sh', ['-c', 'touch SHA256SUMS && flock .sums sh -c \'sed -i "/  $1\\$/d" SHA256SUMS; sha256sum "$1" >> SHA256SUMS; sort -k2 -o SHA256SUMS SHA256SUMS\' sh "$1"', 'sh', archive], { cwd: resolve(out) })
  rmSync(work, { recursive: true, force: true })
  console.log(`${archive}: ${under.length} components, ${(readFileSync(resolve(out, archive)).length / 1024 / 1024).toFixed(1)} MiB`)
}
