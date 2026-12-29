// The sound server's Worker.
import { SoundServer } from './server/server.ts'
import type { PageToServer, ToWorklet } from './messages.ts'

const scope = globalThis as unknown as { postMessage (m: unknown): void, onmessage: ((e: MessageEvent<PageToServer>) => void) | null }

let worklet: MessagePort | undefined
const early: ToWorklet[] = []
const server = new SoundServer({
  page: message => { scope.postMessage(message) },
  worklet: message => { if (worklet === undefined) early.push(message); else worklet.postMessage(message) },
  warn: text => { console.warn(text) },
})

scope.onmessage = event => {
  const message = event.data
  if (message.type === 'connect') server.connect(message.port, message.program, message.early)
  else if (message.type === 'ended') server.ended(message.program)
  else if (message.type === 'context') server.context(message.rate, message.latency, message.state)
  else if (message.type === 'microphone') server.microphone(message.granted, message.latency, message.missing)
  else {
    worklet = message.port
    for (const m of early.splice(0)) worklet.postMessage(m)
  }
}
