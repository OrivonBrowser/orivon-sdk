#!/usr/bin/env node
// small.mjs <program.wasm> [<folder>]: the program as it is best served, into the folder (served/ beside the program):
//   <name>.wasm      without debug information and names, rewritten once where SHIM names a checkout of orivon-shim, so
//                    that the browser compiles it while it arrives and keeps what it compiled
//   <name>.wasm.br   and .gz: the copies for a server, or a page, to take in its place
// A program too large for a file of a site once rewritten is left as its .gz copy alone.
// The file given is left as it is: keep it, for its names and debug information are what a developer reads a crash with.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { brotlied, carried, MOST_ASSET, strip } from '../serve/small.js'

const [from, folder] = process.argv.slice(2)
if (from === undefined) {
  console.error('usage: small.mjs <program.wasm> [<folder>]')
  process.exit(2)
}
const out = resolve(folder ?? join(dirname(from), 'served'))
if (out === resolve(dirname(from))) {
  console.error('small.mjs: the folder must be another one than the program\'s, whose file stays whole')
  process.exit(2)
}
mkdirSync(out, { recursive: true })
const to = join(out, basename(from).replace(/(\.wasm)?$/, '.wasm'))
const before = readFileSync(from)
const stripped = strip(before)
writeFileSync(to, stripped)
if (process.env.SHIM === undefined) console.error('small.mjs: SHIM is not set, so the program is not rewritten ahead: every start rewrites it')
else execFileSync(process.execPath, [join(process.env.SHIM, 'scripts/wasix-runnable.mjs'), to], { stdio: 'ignore' })
// The site build's way (serve/small.js, carried): a program too large for a file of a site is served as its gzip copy alone.
const carry = carried(new Uint8Array(readFileSync(to)), stripped, MOST_ASSET)
if (carry === undefined) {
  console.error('small.mjs: the program is larger than a site may hold, compressed too')
  process.exit(1)
}
const served = carry.bytes
const copies = { br: carry.only ? undefined : brotlied(served), gz: carry.gzip }
if (carry.only) {
  rmSync(to)
  rmSync(`${to}.br`, { force: true })
  console.error('small.mjs: rewritten ahead, the program is larger than a site may hold: only its gzip copy is served (`inPage.gzipOnly`)')
} else {
  writeFileSync(to, served)
  writeFileSync(`${to}.br`, copies.br)
}
writeFileSync(`${to}.gz`, copies.gz)
console.log(`${basename(to)}: ${before.length} bytes, served ${carry.only ? 'as its copy, ' : ''}${served.length}, br ${copies.br?.length ?? '-'}, gz ${copies.gz.length}`)
