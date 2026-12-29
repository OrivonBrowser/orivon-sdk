// What happens between a stream's creation and its end, to the millisecond, seen from the server: what it asked for, what
// arrived, when it started and ran dry, and how late the stand's own clock was. A gap is a stream that ran dry and then
// got more to play.
//   node timeline.ts <client> [latency ms...]      TRACE=1 prints the timeline, LOAD=n adds n busy processes
// client: linux (pacat), alsa (aplay through the PulseAudio plugin), mpv, a pacat built with the C library, or a build of
// programs/gap.c (SDL 2, SDL 3, ALSA): a .wasm file runs on the program host, a .linux file on this computer.
//   STDIN=pipe feeds pacat through its standard input instead of a file (hostrun: at its end long before it is played).
//   DAEMON=<unix or tcp address> asks a running PulseAudio daemon instead, and counts what the client says.
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, mkdirSync, chmodSync, copyFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stand } from './stand.ts'
import { wav, tone } from './wav.ts'
import { Playback, type Events } from '../../src/sound/server/playback.ts'

const [client = 'linux', ...latencies] = process.argv.slice(2)
const TRACE = process.env['TRACE'] === '1'
const SECONDS = Number(process.env['SECONDS_PLAYED'] ?? 8)
let t0 = 0, dries = 0, gaps = 0, dry = false, firstData = -1
let lines: string[] = []
const at = (what: string): void => { lines.push(`${(performance.now() - t0).toFixed(1).padStart(8)} ${what}`) }
const first = Playback.prototype.firstRequest
Playback.prototype.firstRequest = function (this: Playback) {
  t0 = performance.now()
  const ms = (bytes: number): number => Math.round(bytes / this.size / this.spec.rate * 1000)
  const events = (this as unknown as { events: Events }).events
  const { request, started, underflow } = events
  events.request = bytes => { at(`ask ${ms(bytes)} ms, holds ${ms(this.queuedBytes)}`); request(bytes) }
  events.started = () => { at(`start, holds ${ms(this.queuedBytes)}`); started() }
  events.underflow = index => { dries++; dry = true; at('DRY'); underflow(index) }
  const bytes = first.call(this)
  at(`first ask ${ms(bytes)} ms; tlength ${ms(this.attr.tlength)} prebuf ${ms(this.attr.prebuf)} minreq ${ms(this.attr.minreq)}`)
  return bytes
}
const write = Playback.prototype.write
Playback.prototype.write = function (this: Playback, data: Uint8Array) {
  if (dry) { gaps++; dry = false }
  if (firstData < 0) firstData = performance.now() - t0
  write.call(this, data)
  at(`got ${Math.round(data.length / this.size / this.spec.rate * 1000)} ms, holds ${Math.round(this.queuedBytes / this.size / this.spec.rate * 1000)}`)
}

const dir = mkdtempSync(join(tmpdir(), 'timeline-'))
chmodSync(dir, 0o755)
mkdirSync(join(dir, 'home'))
const own = client.endsWith('.linux') || client.endsWith('.wasm')
const host = !['linux', 'alsa', 'mpv'].includes(client) && !client.endsWith('.linux')
if (host) copyFileSync(client, join(dir, own ? 'gap' : 'pacat'))
const piped = process.env['STDIN'] === 'pipe'
const data = new Uint8Array(44100 * 4 * SECONDS)
writeFileSync(join(dir, 'silence.raw'), data)
writeFileSync(join(dir, 'tone.wav'), wav(tone(44100, 2, SECONDS, 1000), 44100, 2))
const port = 46000 + Math.floor(Math.random() * 1000)
const libc = process.env['ORIVON_C'] ?? join(process.env['W'] ?? '', 'b')
const daemon = process.env['DAEMON']
const mine = daemon === undefined ? await stand(host ? { tcp: port } : { socket: join(dir, 'ours') }) : undefined
const server = daemon ?? (host ? `tcp:127.0.0.1:${port}` : `unix:${join(dir, 'ours')}`)
const busy: ChildProcess[] = Array.from({ length: Number(process.env['LOAD'] ?? 0) }, () => spawn(process.execPath, ['-e', 'for(;;){}'], { stdio: 'ignore' }))

function start (latency: number): ChildProcess {
  const env = { ...process.env, PULSE_SERVER: server, HOME: join(dir, 'home'), HOSTRUN_ROOT: dir, HOSTRUN_ARGV0: 'pacat', HOSTRUN_NODE: process.execPath }
  const gap = [String(latency), String(SECONDS)]
  if (client.endsWith('.linux')) return spawn(client, gap, { env: { ...env, HOME: dir }, cwd: dir })
  if (client.endsWith('.wasm')) return spawn(join(libc, 'libc/orivon/programs/lang2/hostrun'), [join(dir, 'gap'), ...gap], { env: { ...env, HOSTRUN_ARGV0: 'gap' }, cwd: dir })
  if (client === 'alsa') return spawn('aplay', ['-D', 'pulse', `--buffer-time=${latency * 1000}`, 'tone.wav'], { env, cwd: dir })
  if (client === 'mpv') return spawn('mpv', ['--no-config', '--no-video', '--ao=pulse', `--pulse-buffer=${latency}`, '--audio-stream-silence=no', 'tone.wav'], { env: { ...env, HOME: dir }, cwd: dir })
  const args = ['--playback', '--raw', `--latency-msec=${latency}`, '-v', ...(piped ? [] : ['silence.raw'])]
  const child = host ? spawn(join(libc, 'libc/orivon/programs/lang2/hostrun'), [join(dir, 'pacat'), ...args], { env, cwd: dir }) : spawn('pacat', args, { env, cwd: dir })
  child.stdin?.end(piped ? data : undefined)
  return child
}

let failed = 0
for (const latency of latencies.length > 0 ? latencies.map(Number) : [25, 50, 100, 300]) {
  lines = []; dries = 0; gaps = 0; dry = false; firstData = -1
  let late = 0, last = performance.now()
  const beat = setInterval(() => { const now = performance.now(); late = Math.max(late, now - last - 4); last = now }, 4)
  const child = start(latency)
  const end = setTimeout(() => child.kill('SIGINT'), 90_000)
  let err = ''
  child.stderr?.on('data', (b: Buffer) => { err += b.toString() })
  child.stdout?.on('data', (b: Buffer) => { err += b.toString() })
  child.stdin?.on('error', () => {})
  const code = await new Promise<number | null>(resolve => child.on('close', resolve))
  clearTimeout(end); clearInterval(beat)
  // A daemon's side is not seen from here: what the client says before it has nothing more to give.
  const said = mine === undefined ? err.split('Got EOF')[0]!.split(/underrun/i).length - 1 : gaps
  if (said > 0 || code !== 0) failed++
  console.log(`${client.split('/').pop()} latency ${latency} ms: ${said} gap(s)${mine === undefined ? '' : `, ran dry ${dries} time(s) in all, first samples ${firstData.toFixed(0)} ms after the stream was made, stand's clock at most ${late.toFixed(0)} ms late`}, status ${code}`)
  if (TRACE) console.log(lines.slice(0, Number(process.env['LINES'] ?? 60)).join('\n'))
  if (code !== 0) console.log(err.slice(-400))
}
for (const b of busy) b.kill()
mine?.close()
rmSync(dir, { recursive: true, force: true })
process.exit(failed === 0 ? 0 : 1)
