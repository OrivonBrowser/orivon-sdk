// Waiting for the address of a dev server: it is there when something accepts a connection, tried as the proxy tries it (the
// name `localhost` on the loopback of each family). There is no deadline: it ends when the address answers or when it is told to,
// and says once, after ten seconds, where it is waiting.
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
}

/** One try: whether something accepts a connection at the address, and false when told to stop. */
export function accepts (address: URL, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(reaching(targetOf(address)))
    const finish = (answered: boolean): void => {
      signal.removeEventListener('abort', cancelled)
      socket.destroy()
      resolve(answered)
    }
    const cancelled = (): void => { finish(false) }
    socket.setTimeout(ATTEMPT_MS)
    socket.once('connect', () => { finish(true) })
    socket.once('error', () => { finish(false) })
    socket.once('timeout', () => { finish(false) })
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
      if (await accepts(address, signal)) return 'answered'
      await pause(RETRY_MS, signal)
    }
    return 'aborted'
  } finally {
    cancel()
  }
}
