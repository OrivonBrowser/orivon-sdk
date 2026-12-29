/// <reference types="node" />
// Sound that goes on in a hidden tab and stays in time for a video that comes back. video-page.ts plays; the tab is put
// behind another for some seconds and brought back. No driver library: one would tell the page it is in front.
//   xvfb-run -a node sync.ts [seconds hidden]      CHROME names the browser
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bundle, serve } from './bundle.ts'

const hide = Number(process.argv[2] ?? 30)
const dir = mkdtempSync(join(tmpdir(), 'sound-sync-'))
await bundle(dir)
const web = await serve(dir)
const chrome = spawn(process.env['CHROME'] ?? '/usr/bin/google-chrome', ['--no-sandbox', '--no-first-run', `--user-data-dir=${dir}/profile`,
  '--remote-debugging-port=0', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' })
const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
for (let i = 0; i < 300 && !existsSync(join(dir, 'profile/DevToolsActivePort')); i++) await wait(100)
await wait(300)
const [port, path] = readFileSync(join(dir, 'profile/DevToolsActivePort'), 'utf8').split('\n')
const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`)
await new Promise(r => { socket.onopen = r })
const waiting = new Map<number, (v: unknown) => void>()
let id = 0
socket.onmessage = e => {
  const m = JSON.parse(e.data as string) as { id: number, result: unknown }, answered = waiting.get(m.id)
  // An event of the browser's answers nothing.
  if (typeof answered === 'function') { waiting.delete(m.id); answered(m.result) }
}
const send = <T>(method: string, params: object = {}, sessionId?: string): Promise<T> =>
  new Promise(resolve => { waiting.set(++id, resolve as (v: unknown) => void); socket.send(JSON.stringify({ id, method, params, sessionId })) })

const { targetId } = await send<{ targetId: string }>('Target.createTarget', { url: `${web.url}video.html` })
const { sessionId } = await send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true })
await wait(5000)
const other = await send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })
await wait(hide * 1000)
await send('Target.closeTarget', { targetId: other.targetId })
await send('Target.activateTarget', { targetId })
await wait(4000)
const { result } = await send<{ result: { value: string } }>('Runtime.evaluate', { returnByValue: true, expression: 'JSON.stringify([player.at, player.wall, player.hidden, player.underflows, player.state()])' }, sessionId)
const [at, wall, hidden, underflows, state] = JSON.parse(result.value) as [number[], number[], boolean[], number, string]
socket.close()
chrome.kill()
web.close()
await wait(500)
rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })

// Behind the wall clock by the time it took to start; how far that moves is the drift.
const behind = at.map((heard, i) => (wall[i]! - heard) * 1000)
const part = (name: string, pick: (i: number) => boolean): number | undefined => {
  const some = behind.filter((_, i) => pick(i)).sort((a, b) => a - b)
  if (some.length === 0) return undefined
  console.log(`${name}: ${some.length} answers, behind the wall clock by ${some[0]!.toFixed(0)}..${some.at(-1)!.toFixed(0)} ms, median ${some[some.length >> 1]!.toFixed(0)}`)
  return some[some.length >> 1]
}
const first = hidden.indexOf(true), last = hidden.lastIndexOf(true)
const before = part('in front', i => i > 2 && i < first)
part('hidden', i => i >= first && i <= last)
const after = part('back in front', i => i > last)
const moved = before !== undefined && after !== undefined ? after - before : undefined
const ok = first > 0 && moved !== undefined && Math.abs(moved) < 45 && underflows === 0 && state === 'running'
console.log(`${ok ? 'ok  ' : 'FAIL'} hidden ${hide} s: ${underflows} underruns, context ${state}, the sound's place moved ${moved?.toFixed(0)} ms against the clock`)
process.exit(ok ? 0 : 1)
