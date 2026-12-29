/// <reference types="node" />
// programs/tone.c (ALSA's default device and libpulse-simple, playback and capture) against a real daemon and against
// this server; on Linux also programs/sdl.c, through SDL's PulseAudio driver.
//   node programs.ts linux            built by this computer's compiler, with its alsa-lib and libpulse
//   node programs.ts host <deps>      built with the C library against the recipe's libraries, run on the program host
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stand } from './stand.ts'

const [side = 'linux', deps] = process.argv.slice(2)
const dir = mkdtempSync(join(tmpdir(), 'tone-'))
chmodSync(dir, 0o755)
mkdirSync(join(dir, 'home'))
const source = join(import.meta.dirname, 'programs/tone.c')
const program = join(dir, 'tone')
const libc = process.env['ORIVON_C'] ?? join(process.env['W'] ?? '', 'b')

if (side === 'linux') execFileSync('cc', ['-O1', source, '-o', program, '-lasound', '-lpulse-simple', '-lpulse', '-lm'])
else {
  const flags = execFileSync('pkg-config', ['--static', '--cflags', '--libs', 'alsa', 'libpulse-simple'],
    { env: { ...process.env, PKG_CONFIG_LIBDIR: join(deps!, 'lib/pkgconfig') } }).toString().trim().split(/\s+/)
  execFileSync('wasixcc', ['-O1', source, '-o', program, ...flags], {
    stdio: 'inherit',
    env: { ...process.env, WASIXCC_WASM_EXCEPTIONS: 'no', WASIXCC_PIC: 'no', WASIXCC_RUN_WASM_OPT: 'yes', WASIXCC_SYSROOT_PREFIX: join(libc, 'build/sysroots') },
  })
}

function run (server: string): Promise<{ code: number | null, out: string, err: string }> {
  return new Promise(resolve => {
    const [command, args] = side === 'linux' ? [program, []] : [join(libc, 'libc/orivon/programs/lang2/hostrun'), [program]]
    const child = spawn(command, args, {
      cwd: dir,
      env: { ...process.env, PULSE_SERVER: server, HOME: side === 'linux' ? dir : join(dir, 'home'), HOSTRUN_ROOT: dir, HOSTRUN_NODE: process.execPath },
    })
    let out = '', err = ''
    child.stdout.on('data', (b: Buffer) => { out += b.toString() })
    child.stderr.on('data', (b: Buffer) => { err += b.toString() })
    const end = setTimeout(() => child.kill(), 60_000)
    child.on('close', code => { clearTimeout(end); resolve({ code, out, err }) })
  })
}

const port = 46000 + Math.floor(Math.random() * 1000)
const real = join(dir, 'real')
writeFileSync(join(dir, 'real.pa'), `load-module module-null-sink sink_name=null\nload-module module-native-protocol-unix socket=${real} auth-anonymous=1\n` +
  `load-module module-native-protocol-tcp port=${port + 1} listen=127.0.0.1 auth-anonymous=1\n`)
const daemon = spawn('pulseaudio', ['-n', '-F', join(dir, 'real.pa'), '--exit-idle-time=-1', '--use-pid-file=no', '--log-level=error'],
  { env: { ...process.env, HOME: dir, XDG_RUNTIME_DIR: dir }, stdio: 'ignore' })
for (let i = 0; i < 100 && !existsSync(real); i++) await new Promise(r => setTimeout(r, 100))
const expected = await run(side === 'linux' ? `unix:${real}` : `tcp:127.0.0.1:${port + 1}`)
daemon.kill()

const ours = await stand(side === 'linux' ? { socket: join(dir, 'ours') } : { tcp: port })
const got = await run(side === 'linux' ? `unix:${join(dir, 'ours')}` : `tcp:127.0.0.1:${port}`)
// SDL's own driver, against the server only: its capture stalls on a daemon that delivers as fast (SDL 2.30).
let sdl = ''
if (side === 'linux') {
  const flags = execFileSync('pkg-config', ['--cflags', '--libs', 'sdl2']).toString().trim().split(/\s+/)
  execFileSync('cc', ['-O1', join(import.meta.dirname, 'programs/sdl.c'), '-o', join(dir, 'sdl'), ...flags, '-lm'])
  sdl = await new Promise<string>(resolve => {
    let out = ''
    const child = spawn(join(dir, 'sdl'), [], { env: { ...process.env, HOME: dir, SDL_AUDIODRIVER: 'pulseaudio', PULSE_SERVER: `unix:${join(dir, 'ours')}` } })
    child.stdout.on('data', (b: Buffer) => { out += b.toString() })
    const end = setTimeout(() => child.kill(), 30_000)
    child.on('close', () => { clearTimeout(end); resolve(out) })
  })
  console.log(`SDL on the server:\n${sdl}`)
}
ours.close()

console.log(`daemon (status ${expected.code}):\n${expected.out}server (status ${got.code}):\n${got.out}`)
for (const line of got.err.split('\n').filter(Boolean).slice(0, 10)) console.log('stderr:', line)
for (const warning of ours.warnings) console.log('warned:', warning)
const shape = (out: string): string => out.replace(/took [\d.]+ s/g, 'took')
const same = (side !== 'linux' || (sdl.includes('played all, about a second yes') && sdl.includes('recorded all'))) && got.code === 0 && expected.code === 0 && expected.out !== '' && shape(got.out) === shape(expected.out)
console.log(same ? 'all passed' : 'FAILED')
rmSync(dir, { recursive: true, force: true })
process.exit(same ? 0 : 1)
