// What runs of a plugin, so that each way it can fail ends in a line that names it: an error it throws later, a promise it
// leaves rejected, and a call that never answers, which is named after a while and waited for.
import { AsyncLocalStorage } from 'node:async_hooks'
import { problem } from '../findings.ts'
import * as words from '../words.ts'

const SAID_AFTER_MS = 60_000

/** The call of one plugin that is running, whose failure may come from outside it. */
interface Running { name: string, fail?: (error: unknown) => void }

const running = new AsyncLocalStorage<Running>()

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** An error no call of a plugin holds any more: said by the plugin's name, and the command ends. Any other is left to Node. */
function escaped (error: unknown, event: 'uncaughtException' | 'unhandledRejection'): void {
  const own = running.getStore()
  if (own?.fail !== undefined) {
    own.fail(error)
    return
  }
  if (own !== undefined) {
    console.error(words.findingLine(problem(own.name, words.pluginThrew(reasonOf(error)))))
    process.exit(1)
  }
  if (process.listenerCount(event) > 1) return
  process.off('uncaughtException', onException)
  process.off('unhandledRejection', onRejection)
  setImmediate(() => { throw error })
}

const onException = (error: unknown): void => { escaped(error, 'uncaughtException') }
const onRejection = (error: unknown): void => { escaped(error, 'unhandledRejection') }

function hearFailures (): void {
  if (!process.listeners('uncaughtException').includes(onException)) process.on('uncaughtException', onException)
  if (!process.listeners('unhandledRejection').includes(onRejection)) process.on('unhandledRejection', onRejection)
}

/** The answer of `call`, a call into the plugin `name`; throws what the call throws, and what its own code throws or leaves rejected while it runs. */
export async function inPlugin<T> (name: string, call: () => T | Promise<T>): Promise<T> {
  hearFailures()
  const own: Running = { name }
  // The timer is also what keeps Node alive for a call that never answers.
  let said = false
  const waiting = setInterval(() => {
    if (!said) console.warn(words.pluginWaited(name))
    said = true
  }, SAID_AFTER_MS)
  try {
    return await new Promise<T>((resolve, reject) => {
      own.fail = reject
      running.run(own, () => {
        void (async () => await call())().then(
          // A rejection the call left behind is told by the time the next turn starts.
          (value) => { setImmediate(() => { resolve(value) }) },
          reject)
      })
    })
  } finally {
    delete own.fail
    clearInterval(waiting)
  }
}
