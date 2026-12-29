// The same clients and the same questions against a real PulseAudio daemon with a null sink and against this server.
//   node judge.ts linux            pactl, paplay, pacat, parec of this computer, against both
//   node judge.ts host <build>     the same programs built with the C library, run on the program host, over TCP
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, chmodSync, copyFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stand, RATE, type Stand } from './stand.ts'
import { tone, wav, measure } from './wav.ts'

const [side = 'linux', build] = process.argv.slice(2)
const dir = mkdtempSync(join(tmpdir(), 'sound-'))
chmodSync(dir, 0o755)
mkdirSync(join(dir, 'home'))
const TCP = 45000 + Math.floor(Math.random() * 1000)
const libc = process.env['ORIVON_C'] ?? join(process.env['W'] ?? '', 'b')
if (side === 'host') for (const name of ['pacat', 'pactl']) copyFileSync(join(build!, 'pulse-wasm/build/src/utils', name), join(dir, name))

interface Result { code: number | null, out: Buffer, err: string, seconds: number }

function run (server: string, program: string, args: string[], options: { seconds?: number, input?: Uint8Array } = {}): Promise<Result> {
  return new Promise(resolve => {
    const start = performance.now()
    const [command, rest] = side === 'linux' ? [program, args] : [join(libc, 'libc/orivon/programs/lang2/hostrun'), [join(dir, program === 'pactl' ? 'pactl' : 'pacat'), ...args]]
    const env = { ...process.env, PULSE_SERVER: server, HOME: side === 'linux' ? dir : join(dir, 'home'), HOSTRUN_ROOT: dir, HOSTRUN_ARGV0: program, HOSTRUN_NODE: process.execPath }
    const child = spawn(command, rest, { env, cwd: dir })
    const out: Buffer[] = []
    let err = ''
    child.stdout.on('data', (b: Buffer) => out.push(b))
    child.stderr.on('data', (b: Buffer) => { err += b.toString() })
    const end = setTimeout(() => child.kill('SIGINT'), (options.seconds ?? 20) * 1000)
    child.on('close', code => {
      clearTimeout(end)
      resolve({ code, out: Buffer.concat(out), err, seconds: (performance.now() - start) / 1000 })
    })
    child.stdin.on('error', () => {})
    child.stdin.end(options.input)
  })
}

async function daemon (): Promise<{ server: string, close: () => void }> {
  const socket = join(dir, 'real')
  const script = join(dir, 'real.pa')
  writeFileSync(script, `load-module module-null-sink sink_name=null\nload-module module-native-protocol-unix socket=${socket} auth-anonymous=1\n` +
    `load-module module-native-protocol-tcp port=${TCP + 1} listen=127.0.0.1 auth-anonymous=1\n`)
  const child = spawn('pulseaudio', ['-n', '-F', script, '--exit-idle-time=-1', '--use-pid-file=no', '--log-level=error'],
    { env: { ...process.env, HOME: dir, XDG_RUNTIME_DIR: dir }, stdio: 'ignore' })
  for (let i = 0; i < 100 && !existsSync(socket); i++) await new Promise(r => setTimeout(r, 100))
  return { server: side === 'linux' ? `unix:${socket}` : `tcp:127.0.0.1:${TCP + 1}`, close: () => { child.kill() } }
}

let failed = 0
const check = (name: string, ok: boolean, detail: string): void => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}  ${detail}`)
}

/** One field of `pactl info`, or the names of the fields it prints. */
const field = (text: string, name: string): string => new RegExp(`^${name}: (.*)$`, 'm').exec(text)?.[1] ?? ''
const keys = (text: string): string => text.split('\n').map(l => l.split(':')[0]).filter(Boolean).join(',')

async function questions (name: string, server: string, mine: Stand | undefined): Promise<Record<string, string>> {
  const said: Record<string, string> = {}
  const info = await run(server, 'pactl', ['info'])
  check(`${name} pactl info`, info.code === 0, `${info.seconds.toFixed(2)} s ${info.err.trim()}`)
  said['info fields'] = keys(info.out.toString())
  said['protocol'] = field(info.out.toString(), 'Server Protocol Version')
  for (const what of ['sinks', 'sources', 'clients', 'sink-inputs', 'source-outputs', 'modules', 'samples', 'cards']) {
    const r = await run(server, 'pactl', ['list', 'short', what])
    check(`${name} pactl list short ${what}`, r.code === 0, r.err.trim())
  }

  // What starting a program costs: nothing to speak of here, the compiling of it on the program host.
  const start = (await run(server, 'pacat', ['--playback', '--raw'], { input: new Uint8Array(400) })).seconds
  for (const [format, rate, channels, seconds] of [['s16le', 44100, 2, 2], ['float32le', 48000, 1, 1], ['u8', 8000, 1, 1], ['s24le', 96000, 2, 1], ['s32le', 48000, 6, 1]] as const) {
    const bytes = { s16le: 2, float32le: 4, u8: 1, s24le: 3, s32le: 4 }[format] * channels * rate * seconds
    const r = await run(server, 'pacat', ['--playback', '--raw', `--format=${format}`, `--rate=${rate}`, `--channels=${channels}`], { input: new Uint8Array(bytes).fill(format === 'u8' ? 128 : 0) })
    said[`plays ${format} ${rate} ${channels}ch`] = r.code === 0 ? 'ends' : `status ${r.code} ${r.err.trim()}`
    check(`${name} pacat ${format} ${rate}x${channels} ${seconds} s`, r.code === 0 && r.seconds > seconds - 0.15 && (mine === undefined || r.seconds < seconds + start + 0.8), `took ${r.seconds.toFixed(2)} s, ${start.toFixed(2)} s of it starting`)
  }

  const file = join(dir, 'tone.wav')
  writeFileSync(file, wav(tone(44100, 2, 2, 1000), 44100, 2))
  const before = mine?.played.length ?? 0
  const played = await run(server, 'paplay', [file])
  check(`${name} paplay a 2 s file`, played.code === 0 && played.seconds > 1.85 && (mine === undefined || played.seconds < 2.8 + start), `took ${played.seconds.toFixed(2)} s ${played.err.trim()}`)
  if (mine !== undefined) {
    const blocks = mine.played.slice(before)
    const all = new Float32Array(blocks.length * 128)
    blocks.forEach((b, i) => { all.set(b, i * 128) })
    const m = measure(all, RATE)
    check(`${name} what was mixed`, Math.abs(m.hz - 1000) < 3 && Math.abs(m.peak - 0.5) < 0.02 && Math.abs(m.seconds - 2) < 0.05,
      `${m.hz.toFixed(1)} Hz, peak ${m.peak.toFixed(3)}, ${m.seconds.toFixed(3)} s of sound (an underrun would lengthen it)`)
  }

  const long = run(server, 'pacat', ['--playback', '--raw', '--latency-msec=100', '--stream-name=judged', '-v'], { input: new Uint8Array(44100 * 4 * 2 * (side === 'host' ? 8 : 1)), seconds: 25 })
  await new Promise(r => setTimeout(r, 800 + start * 1000))
  const inputs = (await run(server, 'pactl', ['list', 'sink-inputs'])).out.toString()
  const index = /Sink Input #(\d+)/.exec(inputs)?.[1] ?? 'none'
  said['sink input'] = `named ${/media.name = "judged"/.test(inputs)}, corked ${/Corked: (\w+)/.exec(inputs)?.[1]}`
  const set = await run(server, 'pactl', ['set-sink-input-volume', index, '50%'])
  const after = (await run(server, 'pactl', ['list', 'sink-inputs'])).out.toString()
  said['volume of a stream'] = `${set.code} ${/Volume: front-left: (\d+)/.exec(after)?.[1]}`
  await run(server, 'pactl', ['set-sink-volume', '@DEFAULT_SINK@', '25%'])
  said['volume of the sink'] = /Volume: front-left: (\d+)/.exec((await run(server, 'pactl', ['list', 'sinks'])).out.toString())?.[1] ?? ''
  await run(server, 'pactl', ['set-sink-volume', '@DEFAULT_SINK@', '100%'])
  const verbose = await long
  const early = verbose.err.split('Got EOF')[0]!.replaceAll('\r', '\n').split('\n').filter(l => !l.startsWith('Time')).slice(-6).join(' / ')
  if (/underrun/i.test(early)) console.log('before the end:', early)
  check(`${name} a stream with 100 ms of latency runs without underrun`, !/underrun/i.test(verbose.err.split('Got EOF')[0]!), /Buffer metrics: [^\n]*/.exec(verbose.err)?.[0] ?? '')

  const recorded = await run(server, 'parec', ['--raw', '--rate=16000', '--channels=1', '--latency-msec=50'], { seconds: 4 + start })
  const samples = Int16Array.from({ length: recorded.out.length >> 1 }, (_, i) => recorded.out.readInt16LE(i * 2))
  const heard = measure(Float32Array.from(samples, s => s / 32768), 16000)
  check(`${name} parec for 4 s at 16 kHz`, samples.length > 16000 * 1.4 && samples.length < 16000 * (4.3 + start), `${samples.length} samples, ${heard.hz.toFixed(0)} Hz peak ${heard.peak.toFixed(2)}`)
  if (mine !== undefined) check(`${name} parec hears the microphone`, Math.abs(heard.hz - 440) < 8 && Math.abs(heard.peak - 0.5) < 0.05, `${heard.hz.toFixed(1)} Hz`)

  const watch = run(server, 'pactl', ['subscribe'], { seconds: 6 + 2 * start })
  await new Promise(r => setTimeout(r, 500 + start * 1000))
  await run(server, 'pacat', ['--playback', '--raw'], { input: new Uint8Array(4410 * 4) })
  const events = (await watch).out.toString()
  said['events of a stream'] = ['new', 'remove'].filter(e => events.includes(`'${e}' on sink-input`)).join(',')
  return said
}

const real = await daemon()
const expected = await questions('daemon', real.server, undefined)
real.close()
const socket = join(dir, 'ours')
const ours = await stand({ keep: true, ...(side === 'linux' ? { socket } : { tcp: TCP }) })
const got = await questions('server', side === 'linux' ? `unix:${socket}` : `tcp:127.0.0.1:${TCP}`, ours)
ours.close()
for (const [key, value] of Object.entries(expected)) check(`same as the daemon: ${key}`, got[key] === value, `daemon "${value}" server "${got[key]}"`)
for (const warning of ours.warnings) console.log('warned:', warning)
rmSync(dir, { recursive: true, force: true })
console.log(failed === 0 ? 'all passed' : `${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
