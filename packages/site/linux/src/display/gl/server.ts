// The socket named by ORIVON_GPU: each connection says which API it speaks and hands over its ring.
import type { FromHost, PassedFile, ToHost } from '../../seams.ts'
import { Connection } from './connection.ts'
import type { Frames } from './calls-egl.ts'
import { isApi, refusal } from '../hello.ts'

/** Another API's side of a connection, given the same messages. */
export interface Other { open: (connection: number, tokenHigh: number, message: Extract<FromHost, { type: 'data' }>) => { receive: (m: FromHost) => void, close: () => void, hush?: (on: boolean) => void } }

export interface GpuServer {
  receive: (message: FromHost) => void
  /** The program is gone: every connection it had ends. */
  close: () => void
}

export interface ServerOptions {
  log?: (text: string) => void
  /** Where the high halves of frame tokens come from, when this server is one of several in a page. */
  tokenHigh?: () => number
}

/** The high halves of frame tokens: 21 bits, so that a token stays an exact number, and none given twice. */
const taken = new Set<number>()
export function tokenHigh (): number {
  let high = 0
  while (high === 0 || taken.has(high)) high = (crypto.getRandomValues(new Uint32Array(1))[0] as number) >>> 11
  taken.add(high)
  return high
}

/** What was passed and is not kept goes back at once. */
function release (files: PassedFile[], send: (message: ToHost) => void, kept?: PassedFile): void {
  for (const f of files) {
    if (f === kept) continue
    if (f.kind === 'pipe') f.port.close()
    send({ type: 'release', file: f.file })
  }
}

export function createGpuServer (send: (message: ToHost) => void, frames: Frames, others: Record<string, Other> = {}, made: ServerOptions = {}): GpuServer {
  const next = made.tokenHigh ?? tokenHigh
  const log = made.log ?? ((text: string): void => { console.warn(text) })
  const gl = new Map<number, { connection: Connection, file: number }>()
  const theirs = new Map<number, ReturnType<Other['open']>>()
  const waiting = new Set<number>()
  const unwatch = new Map<number, () => void>()
  const watch = (connection: number, high: number, told: (quiet: boolean) => void): void => {
    const stop = frames.watch?.(high, told)
    if (stop !== undefined) unwatch.set(connection, stop)
  }
  const said = new Set<string>()
  const say = (what: string): void => { if (!said.has(what)) { said.add(what); log(`orivon-gl: ${what}`) } }
  const end = (connection: number): void => {
    send({ type: 'close', connection })
    waiting.delete(connection)
    unwatch.get(connection)?.(); unwatch.delete(connection)
    const mine = gl.get(connection)
    if (mine !== undefined) { mine.connection.close(); send({ type: 'release', file: mine.file }); gl.delete(connection) }
    theirs.get(connection)?.close(); theirs.delete(connection)
  }
  return {
    close () { for (const connection of [...gl.keys(), ...theirs.keys(), ...waiting]) end(connection) },
    receive (message) {
      if (message.type === 'open') { waiting.add(message.connection); return }
      if (message.type === 'mapped') {
        for (const { connection, file } of gl.values()) { const view = message.views[0]; if (file === message.file && view !== undefined) connection.moved(view) }
        for (const t of theirs.values()) t.receive(message)
        return
      }
      if (message.type === 'resized') { for (const t of theirs.values()) t.receive(message); return }
      if (message.type === 'close') { end(message.connection); return }
      if (message.type !== 'data') return
      send({ type: 'taken', connection: message.connection, bytes: message.bytes.length })
      const other = theirs.get(message.connection)
      if (other !== undefined) { other.receive(message); return }
      // After its first message the socket only says that one side has gone.
      if (!waiting.delete(message.connection)) { release(message.files, send); return }
      const [api = '', word] = new TextDecoder().decode(message.bytes.subarray(0, 128)).trim().split(' ')
      const why = isApi(api) ? refusal(api, word) : undefined
      if (why !== undefined) {
        if (!said.has(why)) { said.add(why); log(`orivon-gpu: ${why}`) }
        release(message.files, send)
        end(message.connection)
        return
      }
      const otherApi = others[api]
      if (otherApi !== undefined) {
        release(message.files.slice(1), send)
        let opened: ReturnType<Other['open']>
        let high: number
        try { high = next(); opened = otherApi.open(message.connection, high, message) } catch (error) {
          say(`a connection is closed: ${error instanceof Error ? error.message : String(error)}`)
          release(message.files.slice(0, 1), send)
          end(message.connection)
          return
        }
        theirs.set(message.connection, opened)
        watch(message.connection, high, (quiet) => { opened.hush?.(quiet) })
        return
      }
      const file = message.files[0]
      const view = file?.kind === 'memory' ? file.views[0] : undefined
      if (api !== 'gl' || file?.kind !== 'memory' || view === undefined) { say(`a connection that says ${JSON.stringify(api)} with no ring is closed`); release(message.files, send); end(message.connection); return }
      release(message.files, send, file)
      let high: number
      try { high = next() } catch (error) { say(String(error)); send({ type: 'release', file: file.file }); end(message.connection); return }
      const connection = new Connection(high, view, frames, say)
      watch(message.connection, high, (quiet) => { connection.hush(quiet) })
      gl.set(message.connection, { connection, file: file.file })
      void connection.run().then(() => { end(message.connection) })
    },
  }
}
