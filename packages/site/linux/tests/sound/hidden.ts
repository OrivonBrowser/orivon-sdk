/// <reference types="node" />
// What a hidden tab costs. No driver library: one would tell the page it is in front. Run under xvfb-run.
//   node hidden.ts
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bundle, serve } from './bundle.ts'

const dir = mkdtempSync(join(tmpdir(), 'sound-hidden-'))
await bundle(dir)
const web = await serve(dir)
const chrome = spawn(process.env['CHROME'] ?? '/usr/bin/google-chrome', ['--no-sandbox', '--no-first-run', `--user-data-dir=${dir}/profile`,
  '--remote-debugging-port=0', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' })
const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
while (!existsSync(join(dir, 'profile/DevToolsActivePort'))) await wait(100)
await wait(300)
const [port, path] = readFileSync(join(dir, 'profile/DevToolsActivePort'), 'utf8').split('\n')
const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`)
await new Promise(r => { socket.onopen = r })
const waiting = new Map<number, (v: any) => void>()
let id = 0
socket.onmessage = e => {
  const m = JSON.parse(e.data as string), answered = waiting.get(m.id)
  // An event of the browser's answers nothing.
  if (typeof answered === 'function') { waiting.delete(m.id); answered(m.result) }
}
const send = (method: string, params: object = {}, sessionId?: string): Promise<any> =>
  new Promise(resolve => { waiting.set(++id, resolve); socket.send(JSON.stringify({ id, method, params, sessionId })) })

const { targetId } = await send('Target.createTarget', { url: `${web.url}#self` })
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
const value = async (expression: string): Promise<any> => (await send('Runtime.evaluate', { expression, returnByValue: true }, sessionId)).result.value

/** CPU seconds of the browser's processes. */
function cpu (): number {
  const parents = new Map<number, number>(), ticks = new Map<number, number>()
  for (const name of readdirSync('/proc').filter(n => /^\d+$/.test(n))) {
    try {
      const fields = readFileSync(`/proc/${name}/stat`, 'utf8').split(') ').at(-1)!.split(' ')
      parents.set(Number(name), Number(fields[1]))
      ticks.set(Number(name), (Number(fields[11]) + Number(fields[12])) / 100)
    } catch {}
  }
  const under = (p: number): boolean => p === chrome.pid || (p > 1 && under(parents.get(p) ?? 0))
  return [...ticks].filter(([p]) => under(p)).reduce((sum, [, t]) => sum + t, 0)
}

async function span (label: string, seconds: number): Promise<void> {
  await value('window.heard().length')
  const before = cpu(), at = await value('window.contextState().time')
  await wait(seconds * 1000)
  const used = cpu() - before
  const state = await value('JSON.stringify([document.visibilityState, window.contextState(), window.heard()])')
  const [visibility, context, heard] = JSON.parse(state) as [string, { state: string, time: number, rate: number }, number[]]
  const loud = heard.filter(x => Math.abs(x) > 0.01).length / context.rate
  console.log(`${label}: ${visibility}, context ${context.state}, advanced ${(context.time - at).toFixed(2)} s in ${seconds} s, ${loud.toFixed(2)} s of tone, browser CPU ${used.toFixed(2)} s`)
}

await wait(2000)
await span('in front, playing', 5)
await send('Target.createTarget', { url: 'about:blank' })
await wait(1000)
await span('hidden, playing', 5)
await wait(6000)
await span('hidden, after the tone', 5)
socket.close()
chrome.kill()
web.close()
await wait(500)
rmSync(dir, { recursive: true, force: true })
process.exit(0)
