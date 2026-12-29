// Every .pc file of every set: `orivon-sdk linux pkg-config --cflags --libs <name>` links a program, with each library the
// file itself names taken in whole (-Wl,--whole-archive), so that a requirement it leaves out shows as an undefined symbol.
// The link is the eh build's for either set: symbols are what is asked, and a fork link spends minutes rewriting.
// usage: node pcs.mjs <out.tsv> [fork|eh]
import { execFile, execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { envOf, pcsOf, SDK } from './sets.mjs'

const [out, kind = 'fork'] = process.argv.slice(2)
const env = { ...envOf(kind), WASIXCC_RUN_WASM_OPT: 'no' }
const work = mkdtempSync(join(tmpdir(), 'pcs-'))
writeFileSync(join(work, 'm.c'), 'int main(void){return 0;}\n')
const run = (cmd, args) => new Promise((done) => execFile(cmd, args, { env, timeout: 300000, maxBuffer: 1 << 24 }, (error, stdout, err) => done({ error, stdout, err })))
const pcs = pcsOf(env)
let next = 0
const lines = []
const worker = async () => {
  for (;;) {
    const at = next++
    if (at >= pcs.length) return
    const { name, file } = pcs[at]
    const put = (verdict, why = '') => { lines[at] = `${kind}\t${name}\t${verdict}\t${why.replaceAll(env.ORIVON_PREFIX, '$P').slice(0, 300)}`; appendFileSync(`${out}.partial`, `${lines[at]}\n`) }
    const flags = await run(process.execPath, [SDK, 'linux', 'pkg-config', '--cflags', '--libs', name])
    if (flags.error) { put('FAIL', `pkg-config: ${flags.err.split('\n')[0]}`); continue }
    const all = flags.stdout.trim().split(/\s+/).filter(Boolean)
    const own = [...(/^Libs:(.*)$/m.exec(readFileSync(file, 'utf8'))?.[1] ?? '').matchAll(/-l([\w.+-]+)/g)].map((m) => join(env.ORIVON_PREFIX, 'lib', `lib${m[1]}.a`)).filter(existsSync)
    const whole = own.length ? ['-Wl,--error-limit=0', '-Wl,--whole-archive', ...own, '-Wl,--no-whole-archive'] : []
    const rest = all.filter((a) => !own.some((o) => a === `-l${o.slice(o.lastIndexOf('/lib') + 4, -2)}`))
    const got = await run('orivon-cc', ['--orivon-build=eh', join(work, 'm.c'), '-o', join(work, `p${at}.wasm`), ...whole, ...rest])
    // What only the fork build's C library has is not a fault of the .pc file.
    const wrong = got.error ? got.err.split('\n').filter((l) => /error/.test(l) && !/undefined symbol: (v?fork|setjmp|longjmp|_setjmp|_longjmp|siglongjmp|sigsetjmp)$/.test(l)) : []
    if (wrong.length) put('FAIL', wrong.slice(0, 4).join(' | '))
    else put('PASS', own.map((o) => o.slice(o.lastIndexOf('/') + 1)).join(' '))
    execFileSync('rm', ['-f', join(work, `p${at}.wasm`)])
  }
}
await Promise.all([worker(), worker()])
writeFileSync(out, `${lines.join('\n')}\n`)
console.log(`${kind}: ${lines.length} .pc files, ${lines.filter((l) => l.split('\t')[2] === 'PASS').length} link`)
