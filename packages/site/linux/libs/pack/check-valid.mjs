#!/usr/bin/env node
// check-valid.mjs <file or folder>...: refuses library archives that hold a WebAssembly object no engine would compile, which
// a program that links it then is too: it never starts, and nothing says why. Archives (.tar.xz) are opened.
import { execFileSync } from 'node:child_process'
import { lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setFlagsFromString } from 'node:v8'

// Node 24 reads the exceptions these objects throw only when asked; a browser does by itself.
setFlagsFromString('--experimental-wasm-exnref')

const MAGIC = Buffer.from('\0asm', 'latin1')
const isModule = (bytes) => bytes.subarray(0, 4).equals(MAGIC)

/** The members of a static library (GNU's layout): each one's name and bytes, without its tables of names. */
export function * members (bytes) {
  if (bytes.subarray(0, 8).toString('latin1') !== '!<arch>\n') return
  let long = ''
  for (let at = 8; at + 60 <= bytes.length;) {
    const named = bytes.toString('latin1', at, at + 16).trimEnd()
    const size = Number(bytes.toString('latin1', at + 48, at + 58).trim())
    if (!Number.isInteger(size)) throw new Error(`a header at ${at} gives no size`)
    const body = bytes.subarray(at + 60, at + 60 + size)
    at += 60 + size + size % 2
    if (named === '//') long = body.toString('latin1')
    else if (named !== '/' && named !== '/SYM64/') yield { name: /^\/\d+$/.test(named) ? long.slice(Number(named.slice(1))).split(/\/?\n/)[0] : named.replace(/\/$/, ''), body }
  }
}

/** @returns {{ checked: number, wrong: string[] }} how many modules are below `at`, and a line for each that is not valid. */
export function check (at, shown = basename(at)) {
  const stat = lstatSync(at)
  const all = { checked: 0, wrong: [] }
  const add = (one) => { all.checked += one.checked; all.wrong.push(...one.wrong) }
  if (stat.isDirectory()) for (const name of readdirSync(at)) add(check(join(at, name), `${shown}/${name}`))
  else if (stat.isFile() && at.endsWith('.tar.xz')) {
    const work = mkdtempSync(join(tmpdir(), 'valid-'))
    try {
      execFileSync('tar', ['-C', work, '--no-same-owner', '-xf', at])
      add(check(work, shown))
    } finally { rmSync(work, { recursive: true, force: true }) }
  } else if (stat.isFile()) {
    const bytes = readFileSync(at)
    for (const { name, body } of isModule(bytes) ? [{ name: '', body: bytes }] : members(bytes)) {
      if (!isModule(body)) continue
      all.checked++
      if (!WebAssembly.validate(body)) all.wrong.push(`${shown}${name && `(${name})`}: ${why(body)}`)
    }
  }
  return all
}
function why (body) {
  try { return new WebAssembly.Module(body) && 'not valid' } catch (error) { return error.message.replace(/^WebAssembly\.Module\(\): /, '') }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const given = process.argv.slice(2)
  if (given.length === 0) { console.error('usage: check-valid.mjs <file or folder>...'); process.exit(64) }
  let red = false
  for (const at of given) {
    const { checked, wrong } = check(at)
    console.log(`${basename(at)}: ${checked} modules, ${wrong.length} not valid`)
    for (const line of wrong.slice(0, 20)) console.log(`  ${line}`)
    red ||= wrong.length > 0
  }
  if (red) { console.error('check-valid.mjs: no program that links these would start'); process.exit(1) }
}
