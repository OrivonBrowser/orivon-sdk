// The display server in node, behind bridge.py: `node host.mjs <socket> [script.json]`. It prints one
// line of JSON when it is told to stop (SIGTERM): the faults said and the windows left.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { InputEvent, ToHost } from '../../src/seams.js'
import { Server, type Port } from '../../src/display/wire/index.js'
import { StandInRenderer } from './renderer.js'

const [socket = '', scriptFile] = process.argv.slice(2)
const script = scriptFile === undefined ? [] : JSON.parse(readFileSync(scriptFile, 'utf8')) as { at: number, event: InputEvent }[]
const bridge = spawn('python3', ['-I', fileURLToPath(new URL('./bridge.py', import.meta.url)), socket], { stdio: ['pipe', 'pipe', 'inherit'] })

function tell (head: object, body: Uint8Array = new Uint8Array(0)): void {
  const text = Buffer.from(JSON.stringify(head))
  const sizes = Buffer.alloc(8)
  sizes.writeUInt32LE(text.length, 0)
  sizes.writeUInt32LE(body.length, 4)
  bridge.stdin?.write(Buffer.concat([sizes, text, body]))
}

const faults: string[] = []
const renderer = new StandInRenderer()
const server = new Server({ renderer, report: text => { faults.push(text) } })
server.resize(1024, 640, 1)
server.input({ type: 'keymap', text: 'xkb_keymap { xkb_keycodes { include "evdev+aliases(qwerty)" }; xkb_types { include "complete" }; xkb_compat { include "complete" }; xkb_symbols { include "pc+us+inet(evdev)" }; };' })

/** The write ends a program passed, and the ports that stand for the pipes a program reads. */
const pipes = new Map<number, MessagePort>()
let nextPipe = 1 << 20

function wrap (port: MessagePort, pipe: number): void {
  port.onmessage = ({ data }: { data: unknown }) => {
    if (data instanceof Uint8Array) tell({ type: 'pipe', pipe, end: false }, data)
    else { tell({ type: 'pipe', pipe, end: true }); port.close() }
  }
}

const port: Port = {
  onmessage: null,
  postMessage: message => {
    const out = message as ToHost
    if (out.type === 'close') tell(out)
    // The bridge holds no memory of the program: what is read of a file is empty, and shows as zeros.
    if (out.type === 'read') queueMicrotask(() => { port.onmessage?.({ data: { type: 'bytes', file: out.file, offset: out.offset, bytes: new Uint8Array(0) } } as MessageEvent) })
    if (out.type !== 'data') return
    const extra: Uint8Array[] = []
    const files = out.files.map(file => {
      if (file.kind === 'memory') { extra.push(file.bytes); return { kind: 'memory', length: file.bytes.length } }
      const pipe = nextPipe++
      pipes.set(pipe, file.port)
      return { kind: 'pipe', pipe }
    })
    tell({ type: 'data', connection: out.connection, bytes: out.bytes.length, files }, Buffer.concat([out.bytes, ...extra]))
  },
}
server.connect(port, 1)

let buffered = Buffer.alloc(0)
let played = false
bridge.stdout?.on('data', (chunk: Buffer) => {
  buffered = Buffer.concat([buffered, chunk])
  while (buffered.length >= 8) {
    const head = buffered.readUInt32LE(0), body = buffered.readUInt32LE(4)
    if (buffered.length < 8 + head + body) break
    const message = JSON.parse(buffered.subarray(8, 8 + head).toString()) as { type: string, connection?: number, pid?: number, pipe: number, end?: boolean, files?: { file: number, kind: string, end?: string, size?: number }[] }
    const bytes = new Uint8Array(buffered.subarray(8 + head, 8 + head + body))
    buffered = buffered.subarray(8 + head + body)
    if (message.type === 'ready') process.stdout.write('ready\n')
    else if (message.type === 'pipe') {
      const to = pipes.get(message.pipe)
      to?.postMessage(message.end === true ? null : bytes)
    } else if (message.type === 'data') {
      const files = (message.files ?? []).map(file => {
        if (file.kind === 'memory') return { ...file, views: [] }
        if (file.kind !== 'pipe' || file.end !== 'write') return { file: file.file, kind: 'other' }
        const channel = new MessageChannel()
        wrap(channel.port2, file.file)
        return { ...file, port: channel.port1 }
      })
      port.onmessage?.({ data: { type: "data", connection: message.connection, bytes, files } } as MessageEvent)
    } else {
      port.onmessage?.({ data: message } as MessageEvent)
      if (message.type === 'open' && !played) {
        played = true
        for (const step of script) setTimeout(() => { server.input(step.event) }, step.at)
      }
    }
  }
})

process.on('SIGTERM', () => {
  process.stdout.write(JSON.stringify({ faults, windows: renderer.list, uploads: renderer.uploads }) + '\n')
  bridge.kill()
  process.exit(0)
})
