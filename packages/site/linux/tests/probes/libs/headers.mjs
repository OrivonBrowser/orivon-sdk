// Every public header of every set, included alone with its library's pkg-config flags: by the kit's compiler,
// and where that fails by this computer's, which says whether Linux takes the header alone at all.
// usage: node headers.mjs <out.tsv> [fork|eh]   (needs ORIVON_LINUX_CACHE, ORIVON_KIT from `orivon-sdk linux env`)
import { execFile, execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { owners } from './owners.mjs'
import { envOf, pcsOf } from './sets.mjs'

const [out, kind = 'fork'] = process.argv.slice(2)
const env = envOf(kind)
const include = join(env.ORIVON_PREFIX, 'include')
const work = mkdtempSync(join(tmpdir(), 'headers-'))
const run = (cmd, args) => new Promise((done) => execFile(cmd, args, { env, timeout: 120000, maxBuffer: 1 << 24 }, (error, _o, err) => done(error ? err || String(error) : null)))
const flags = new Map()
const cflags = (names, linux) => {
  const key = `${linux}:${names.join(' ')}`
  if (!flags.has(key)) {
    const e = linux ? { ...process.env } : { ...env, PKG_CONFIG_LIBDIR: env.ORIVON_PKG_CONFIG_LIBDIR }
    const got = names.flatMap((n) => { try { return execFileSync('pkg-config', ['--static', '--cflags', n], { env: e, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split(/\s+/) } catch { return [] } })
    flags.set(key, [...new Set(got.filter(Boolean))])
  }
  return flags.get(key)
}
const have = new Set(pcsOf(env).map((p) => p.name))
const headers = readdirSync(include, { recursive: true }).filter((p) => /\.(h|hh|hxx)$/.test(p) && !/^(Qt|wasm32)/.test(p)).sort()
let next = 0
const lines = []
const worker = async () => {
  for (;;) {
    const at = next++
    if (at >= headers.length) return
    const h = headers[at]
    const { pcs, inc, extra = [] } = owners(h)
    const names = pcs.filter((n) => have.has(n))
    const cxx = /\.(hh|hxx)$/.test(h)
    const src = join(work, `h${at}.${cxx ? 'cpp' : 'c'}`)
    writeFileSync(src, `${extra.map((x) => `#include ${x}\n`).join('')}#include <${inc}>\nint main(void){return 0;}\n`)
    const got = await run(cxx ? 'orivon-c++' : 'orivon-cc', ['-c', '-o', join(work, `h${at}.o`), ...cflags(names, false), src])
    let verdict = 'PASS'
    let why = ''
    if (got !== null) {
      const linux = await new Promise((done) => execFile(cxx ? 'g++' : 'gcc', ['-fsyntax-only', ...cflags(names, true), src], { timeout: 120000 }, (error, _o, err) => done(error ? err : null)))
      why = got.split('\n').find((l) => /error:/.test(l))?.replaceAll(env.ORIVON_PREFIX, '$P') ?? got.split('\n')[0]
      if (linux === null) verdict = 'FAIL'
      else verdict = /No such file or directory/.test(linux) && !/error: '[^']+' file not found/.test(got) ? 'NOLINUX' : 'ALSOLINUX'
    }
    lines[at] = `${kind}\t${h}\t${names.join(' ')}\t${verdict}\t${why}`
  }
}
await Promise.all([worker(), worker(), worker()])
writeFileSync(out, `${lines.join('\n')}\n`)
const count = (v) => lines.filter((l) => l.split('\t')[3] === v).length
console.log(`${kind}: ${lines.length} headers, ${count('PASS')} pass, ${count('FAIL')} fail where Linux passes, ${count('ALSOLINUX')} fail on both, ${count('NOLINUX')} without a Linux copy`)
