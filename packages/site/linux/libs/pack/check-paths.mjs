#!/usr/bin/env node
// check-paths.mjs <file or folder>... [--root <folder of the build>]...: refuses what is shipped when a file names a folder of
// a computer that built it. Archives (.tgz, .tar.xz) and .gz files are opened; a --root is a folder this run built in.
import { execFileSync } from 'node:child_process'
import { lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

// The layouts a build leaves behind on any computer: its libraries' prefix, its work folder, a person's folder.
const LAYOUTS = [
  /(?:\/[\w.+-]+){1,12}\/deps\/(?:fork|eh)(?![\w-])[^\0\n"']{0,40}/,
  /\/tmp\/orivon-libs-build[^\0\n"']{0,60}/,
  /\/(?:home\/(?!web_user\b|user\b|u\b)[\w.-]+|root)\/(?:[\w.+-]+\/){2,}[^\0\n"']{0,40}/
]

/** The first folder of a build that `bytes` names, if any. */
export function named (bytes, roots = []) {
  const text = bytes.toString('latin1')
  for (const root of roots) if (text.includes(`${root}/`)) return text.slice(text.indexOf(`${root}/`)).split(/[\0\n"']/)[0]
  for (const pattern of LAYOUTS) {
    const found = text.match(pattern)
    if (found) return found[0]
  }
  return undefined
}

/** @returns {string[]} one line for each file below `at` that names one. */
export function check (at, roots = [], shown = basename(at)) {
  const stat = lstatSync(at)
  if (stat.isSymbolicLink()) return []
  if (stat.isDirectory()) return readdirSync(at).flatMap((name) => check(join(at, name), roots, `${shown}/${name}`))
  if (/\.(tgz|tar\.(gz|xz))$/.test(at)) {
    const work = mkdtempSync(join(tmpdir(), 'paths-'))
    try {
      execFileSync('tar', ['-C', work, '--no-same-owner', '-xf', at])
      return check(work, roots, shown)
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
  const bytes = readFileSync(at)
  const found = named(at.endsWith('.gz') ? gunzipSync(bytes) : bytes, roots)
  return found === undefined ? [] : [`${shown}: ${found.slice(0, 120)}`]
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const roots = []
  const given = []
  for (let i = 2; i < process.argv.length; i++) {
    if (process.argv[i] === '--root') roots.push(resolve(process.argv[++i]))
    else given.push(resolve(process.argv[i]))
  }
  const found = given.flatMap((at) => check(at, roots))
  for (const line of found) console.log(line)
  if (given.length === 0 || found.length > 0) {
    console.error(given.length === 0 ? 'usage: check-paths.mjs <file or folder>... [--root <folder>]...' : `check-paths.mjs: ${found.length} files name a folder of a build`)
    process.exit(1)
  }
}
