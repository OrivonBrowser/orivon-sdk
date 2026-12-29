#!/usr/bin/env node
// pack.mjs <set> <kind> --prefix <deps/kind> --before <list of sums.sh> [--after <list>] --out <folder> [--sources <folder of source archives>] [--recipes <folder>] [--root <folder of an earlier build>]...:
// one archive of what a set's recipes installed (the prefix now, less the list of files it held before them), with the
// licence texts of its sources, and its line in <out>/SHA256SUMS.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { archiveName, SETS } from '../../tool/sets.js'
import { licenceTexts } from './licences.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const { values, positionals } = parseArgs({ allowPositionals: true, options: { prefix: { type: 'string' }, before: { type: 'string' }, after: { type: 'string' }, out: { type: 'string' }, sources: { type: 'string' }, recipes: { type: 'string' }, root: { type: 'string', multiple: true } } })
const [name, kind] = positionals
const set = SETS[name]
const fail = (why) => { console.error(`pack.mjs: ${why}`); process.exit(1) }
if (set === undefined || !set.kinds.includes(kind) || !values.prefix || !values.out) fail('usage: pack.mjs <set> <fork|eh> --prefix <folder> --out <folder> [--before <list>] [--after <list>] [--sources <folder>] [--recipes <libs folder>] [--root <folder>]...')

/** Every file and link below a folder, by path from it. */
export function list (folder, below = '') {
  return readdirSync(join(folder, below), { withFileTypes: true }).flatMap((entry) => {
    const path = below === '' ? entry.name : `${below}/${entry.name}`
    return entry.isDirectory() ? list(folder, path) : [path]
  })
}
// A file the set wrote over an earlier one is its own too: the list holds each file's sum.
const readList = (at) => new Map(readFileSync(at, 'utf8').split('\n').filter(Boolean).map((line) => [line.slice(66).replace(/^\.\//, ''), line.slice(0, 64)]))
const before = values.before ? readList(values.before) : new Map()
const sumOf = (path) => {
  const at = join(values.prefix, path)
  return createHash('sha256').update(lstatSync(at).isSymbolicLink() ? readlinkSync(at) : readFileSync(at)).digest('hex')
}
// What a set holds is what `after` has that `before` had not, or had otherwise; the content is the prefix's own.
const after = values.after ? readList(values.after) : undefined
const changed = after === undefined ? list(values.prefix).filter((path) => before.get(path) !== sumOf(path)) : [...after.keys()].filter((path) => before.get(path) !== after.get(path))
/** A program for the web (a library's tools and tests, which no developer runs), or a link that leads nowhere in the set. */
function useless (path) {
  const at = join(values.prefix, path)
  if (lstatSync(at).isSymbolicLink()) {
    if (!existsSync(at)) return true
    // A name of a file the set leaves out (paplay of pacat) would lead nowhere where the set is unpacked.
    const to = readlinkSync(at)
    return !to.startsWith('/') && useless(join(dirname(path), to))
  }
  // Qt's specs for other boards (their placeholders look like a person's folder) and OpenSSL's script over a folder of certificates.
  if (/(^|\/)mkspecs\/devices\/|^bin\/c_rehash$/.test(path)) return true
  // Python's cache holds the time it was written at.
  if (/(^|\/)__pycache__\//.test(path)) return true
  if (!/^(bin|libexec)\//.test(path)) return false
  return readFileSync(at).subarray(0, 4).toString('latin1') === '\0asm'
}
// Build marks are the recipes' own.
const files = changed.filter((path) => !/^\.(built\/|[a-z]+$)/.test(path) && !useless(path)).sort()
if (files.length === 0) fail(`nothing new in ${values.prefix}`)

const work = mkdtempSync(join(tmpdir(), 'libs-'))
const tree = join(work, 'tree')
for (const path of files) {
  mkdirSync(dirname(join(tree, path)), { recursive: true })
  const from = join(values.prefix, path)
  if (lstatSync(from).isSymbolicLink()) symlinkSync(readlinkSync(from), join(tree, path))
  else cpSync(from, join(tree, path))
}

// A .pc file finds its own prefix and a CMake file the folder it lies in: the archive may be unpacked anywhere.
const prefix = join(values.prefix)
// A file may name the prefix it was built in, on this computer or on another that built an archive below it.
// Or the link to it beside a recipe's build tree.
const PREFIXES = /(?:\/[\w.+-]+)+\/(?:deps\/(?:fork|eh)|(?:fork|eh)\/deps)(?![\w-])/g
const BUILDERS = /(?:^|[\s"';=]|-[IL])\/(?:home|root|tmp)\/[^\s"';]*/
const wrong = []
for (const path of files) {
  const at = join(tree, path)
  if (lstatSync(at).isSymbolicLink()) { if (readlinkSync(at).startsWith('/')) wrong.push(`${path}: a link to an absolute path`); continue }
  // A script that answers where a library lies, such as sdl2-config, finds that from where it lies itself.
  if (/^bin\/[\w.+-]+-config$/.test(path)) { writeFileSync(at, readFileSync(at, 'utf8').replace(/^prefix=.*$/m, 'prefix=$(cd "$(dirname "$0")/.." && pwd)').replaceAll(prefix, () => '${prefix}').replace(PREFIXES, () => '${prefix}')); continue }
  if (!/\.(pc|cmake|la|prl|pri)$/.test(path)) continue
  const before = readFileSync(at, 'utf8')
  const from = relative(dirname(at), tree) || '.'
  const stands = path.endsWith('.pc') ? '${prefix}' : path.endsWith('.cmake') ? `\${CMAKE_CURRENT_LIST_DIR}/${from}` : path.endsWith('.prl') ? '$$[QT_INSTALL_PREFIX]' : from
  let text = path.endsWith('.pc') ? before.replace(/^prefix=.*$/m, 'prefix=${pcfiledir}/../..') : before
  text = text.replaceAll(prefix, () => stands).replace(PREFIXES, () => stands)
  const added = path.endsWith('.pc') ? set.privately?.[path.slice(path.lastIndexOf('/') + 1)] ?? [] : []
  if (added.length > 0) text = [text.trimEnd(), ...added, ''].join('\n')
  // Tools run while building: the computer's own, found on PATH, since the archive holds none that runs on it.
  if (path.endsWith('.pc')) text = text.replace(/^(glib_genmarshal|glib_mkenums|glib_compile_schemas|glib_compile_resources|gdbus_codegen)=.*$/gm, (_, name) => `${name}=${name.replaceAll('_', '-')}`)
  if (text !== before) writeFileSync(at, text)
  const machine = path.endsWith('.pc') ? text.match(BUILDERS) : null
  if (machine) wrong.push(`${path}: ${machine[0].trim()}`)
}
// What else of a text file names a folder of the build (Qt's mkspecs and CMake files) names a place of no computer's.
const folders = [[resolve(prefix, '../..'), '/usr/src/orivon-libs'], [process.env.BW_ROOT, '/usr/src/orivon-libc'], [process.env.BW_TOOLS, '/usr/src/tools'], [root.replace(/\/$/, ''), '/usr/src/orivon-ui'],
  // A prefix put together from libraries built elsewhere names that build's folders too.
  ...(values.root ?? []).map((folder) => [folder, '/usr/src/orivon-libs'])]
for (const path of files) {
  const at = join(tree, path)
  if (lstatSync(at).isSymbolicLink()) continue
  const bytes = readFileSync(at)
  let text = bytes.toString('latin1')
  // In an object the folder is a string among others, such as an assertion's file: it is written over in place, so that
  // nothing moves.
  const binary = bytes.includes(0)
  const over = (from, to) => (binary ? to.padEnd(from.length, '/').slice(0, from.length) : to)
  for (const [from, to] of folders) if (from) text = text.replaceAll(from, () => over(from, to))
  // SDL's documentation names an example home folder, which reads as a folder of a build.
  if (path.endsWith('.h')) text = text.replaceAll('/home/bob/', '~bob/')
  if (binary) text = text.replace(PREFIXES, (from) => over(from, '/usr'))
  if (text !== bytes.toString('latin1')) writeFileSync(at, text, 'latin1')
}
if (wrong.length > 0) fail(`paths of this computer:\n${wrong.join('\n')}`)

// No debugging sections are handed on: they are most of a -g library and name the folders it was built in.
const archives = files.filter((path) => path.endsWith('.a') && !lstatSync(join(tree, path)).isSymbolicLink()).map((path) => join(tree, path))
  .filter((path) => readFileSync(path).subarray(0, 8).toString() === '!<arch>\n')
// One at a time: llvm-strip cannot rewrite some objects (alsa's), and that archive is then handed on as it was built.
for (const path of archives) {
  try { execFileSync('llvm-strip', ['--strip-debug', path], { stdio: 'pipe' }) } catch { console.warn(`pack.mjs: ${relative(tree, path)} keeps its debugging sections`) }
}

// The schemas are compiled once here, so that no developer needs GLib's tools for them.
const schemas = join(tree, 'share/glib-2.0/schemas')
if (existsSync(schemas)) execFileSync('glib-compile-schemas', [join(prefix, 'share/glib-2.0/schemas'), `--targetdir=${schemas}`], { stdio: 'inherit' })

await licenceTexts(set.components, values.recipes ?? join(root, 'libs'), values.sources, join(tree, 'licenses', name))
// A set with no source of another project is this repository's own, under its licence.
if (set.components.length === 0) for (const file of ['../LICENSE', 'NOTICES.md']) cpSync(join(root, file), join(tree, 'licenses', name, basename(file)))
writeFileSync(join(tree, 'licenses', name, 'COMPONENTS.md'), ['| Source | Licence |', '|---|---|', ...set.components.map((one) => `| ${one.recipe} | ${one.licence} |`), ''].join('\n'))
writeFileSync(join(tree, `set-${name}.json`), `${JSON.stringify({ name, kind, needs: set.needs, files: files.length }, null, 1)}\n`)

mkdirSync(values.out, { recursive: true })
const archive = archiveName(name, kind)
execFileSync('tar', ['-C', tree, '--sort=name', '--owner=0', '--group=0', '--numeric-owner', '--mtime=@0', '-I', 'xz -T2 -6', '-cf', join(values.out, archive), '.'])
const sum = createHash('sha256').update(readFileSync(join(values.out, archive))).digest('hex')
const sums = join(values.out, 'SHA256SUMS')
const lines = existsSync(sums) ? readFileSync(sums, 'utf8').split('\n').filter((line) => line !== '' && !line.endsWith(`  ${archive}`)) : []
writeFileSync(sums, `${[...lines, `${sum}  ${archive}`].sort((a, b) => a.slice(66).localeCompare(b.slice(66))).join('\n')}\n`)
rmSync(work, { recursive: true, force: true })
console.log(`${archive}: ${files.length} files, ${(lstatSync(join(values.out, archive)).size / 1024 / 1024).toFixed(1)} MiB, ${sum}`)
