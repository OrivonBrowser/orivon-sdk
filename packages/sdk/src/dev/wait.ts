// Waiting for the address of a dev server: it is there when something accepts a connection, tried as the proxy tries it (the
// name `localhost` on the loopback of each family), and it says which address accepted. There is no deadline: it ends when the
// address answers or when it is told to, and says once, after ten seconds, that it is still waiting.
import { connect } from 'node:net'
import { reaching, targetOf } from './proxy-upstream.ts'

/** Time as a wait reads it: `after` calls `then` once in `ms` milliseconds and returns the way to cancel it. A spec fires it by hand. */
export interface Clock {
  after: (ms: number, then: () => void) => () => void
}

export const systemClock: Clock = {
  after: (ms, then) => {
    const timer = setTimeout(then, ms)
    return () => { clearTimeout(timer) }
  }
}

/** How long a dev server may take before the wait says where it waits. */
export const NOTICE_MS = 10_000
const RETRY_MS = 100
/** A connection that neither succeeds nor fails in this long is tried again. */
const ATTEMPT_MS = 3000

export interface WaitOptions {
  signal: AbortSignal
  clock?: Clock
  /** Called once, when the notice time has passed and nothing answered yet. */
  onNotice: () => void
  /** Called once with the address that accepted the connection (`127.0.0.1` or `::1` for `localhost`), when something does. */
  onFound?: (address: string) => void
}

/** One try: the address that accepted a connection at `address`, and `undefined` when nothing did or when told to stop. */
export function accepts (address: URL, signal: AbortSignal): Promise<string | undefined> {
  return new Promise((resolve) => {
    const socket = connect(reaching(targetOf(address)))
    const finish = (at: string | undefined): void => {
      signal.removeEventListener('abort', cancelled)
      socket.destroy()
      resolve(at)
    }
    const cancelled = (): void => { finish(undefined) }
    socket.setTimeout(ATTEMPT_MS)
    socket.once('connect', () => { finish(socket.remoteAddress ?? '') })
    socket.once('error', () => { finish(undefined) })
    socket.once('timeout', () => { finish(undefined) })
    signal.addEventListener('abort', cancelled, { once: true })
  })
}

function pause (ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve() }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
  })
}

export async function waitForAddress (address: URL, options: WaitOptions): Promise<'answered' | 'aborted'> {
  const { signal } = options
  const cancel = signal.aborted ? (): void => undefined : (options.clock ?? systemClock).after(NOTICE_MS, options.onNotice)
  try {
    while (!signal.aborted) {
      const at = await accepts(address, signal)
      if (at !== undefined) {
        options.onFound?.(at)
        return 'answered'
      }
      await pause(RETRY_MS, signal)
    }
    return 'aborted'
  } finally {
    cancel()
  }
}
