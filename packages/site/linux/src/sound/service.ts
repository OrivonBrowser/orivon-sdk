// Sound as a service of `openDisplay`: nothing is made (no AudioContext, no Worker) until a program connects to the
// socket, so a program that plays nothing costs one unused port. A program built with libpulse or ALSA connects by itself.
import type { FromKernel } from './messages.ts'
import { startSound, type Sound, type SoundOptions } from './page.ts'

/** Where the package serves the built worklet and Worker. */
export const WORKLET = '/orivon-linux/worklet.js'
export const SERVER = '/orivon-linux/sound.js'

export interface SoundService {
  path: string
  connect (port: MessagePort, program: number): void
  ended (program: number): void
  close (): void
}

interface Waiting { port: MessagePort, early: FromKernel[] }

export function soundService (path: string, options: SoundOptions = { workletUrl: WORKLET, workerUrl: SERVER }, start: typeof startSound = startSound): SoundService {
  const waiting = new Map<number, Waiting>()
  let sound: Sound | undefined
  let starting = false
  let failed = false
  let closed = false

  // A program that cannot be given sound is told so: its connections are refused, not left to hang.
  const refuse = ({ port, early }: Waiting): void => {
    const turn = (message: FromKernel): void => { if (message.type === 'open') port.postMessage({ type: 'close', connection: message.connection }) }
    early.splice(0).forEach(turn)
    port.onmessage = (event: MessageEvent<FromKernel>) => { turn(event.data) }
  }
  // What the port still holds goes with it; what it has delivered goes along as `early`.
  const hand = (program: number, one: Waiting): void => {
    one.port.onmessage = null
    sound?.attach(one.port, program, one.early.splice(0))
  }
  const begin = (): void => {
    if (starting) return
    starting = true
    start(options).then(made => {
      if (closed) { void made.close(); return }
      sound = made
      for (const [program, one] of waiting) if (one.early.length > 0) { hand(program, one); waiting.delete(program) }
    }, (error: unknown) => {
      failed = true
      console.warn(`linux: the programs get no sound: ${error instanceof Error ? error.message : String(error)}`)
      for (const one of waiting.values()) refuse(one)
    })
  }

  return {
    path,
    connect (port, program) {
      const one: Waiting = { port, early: [] }
      if (failed) { refuse(one); return }
      waiting.set(program, one)
      port.onmessage = (event: MessageEvent<FromKernel>) => {
        one.early.push(event.data)
        if (failed) refuse(one)
        else if (sound !== undefined) { hand(program, one); waiting.delete(program) }
        else begin()
      }
    },
    ended (program) {
      const one = waiting.get(program)
      if (one !== undefined) { one.port.onmessage = null; one.port.close(); waiting.delete(program) }
      else sound?.ended(program)
    },
    close () {
      closed = true
      for (const { port } of waiting.values()) { port.onmessage = null; port.close() }
      waiting.clear()
      void sound?.close()
      sound = undefined
    },
  }
}
