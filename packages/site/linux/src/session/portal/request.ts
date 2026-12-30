// A portal request: the call answers at once with a path, and the outcome comes later as a signal on it.

import { DBusError, invalidArgs, limitsExceeded } from '../bus/errors.js'
import type { Call } from '../bus/object.js'
import type { Service } from '../bus/bus.js'
import { Variant, type Value } from '../wire/values.js'

export const PORTAL_PATH = '/org/freedesktop/portal/desktop'
export const REQUEST_IFACE = 'org.freedesktop.portal.Request'
/** The signal's codes. */
export const SUCCESS = 0
export const CANCELLED = 1
export const OTHER = 2

const MAX_OPEN = 32

export interface Outcome { response: number, results?: Map<Value, Value> }

export type Options = ReadonlyMap<Value, Value>

export function option (options: Options, key: string, signature: string): Value | undefined {
  const variant = options.get(key)
  if (variant === undefined) return undefined
  if (!(variant instanceof Variant) || variant.signature !== signature) throw invalidArgs(`the option ${key} is not a "${signature}"`)
  return variant.value
}

export class Requests {
  private readonly open = new Map<string, { sender: string, abort: AbortController }>()
  private counter = 0

  private readonly service: Service
  private readonly report: (line: string) => void
  constructor (service: Service, report: (line: string) => void) {
    this.service = service
    this.report = report
  }

  /**
   * Starts `run` and answers the request's path. `run` is given the signal that ends it: on `Close`, or with the caller.
   * `held` says the request stays until it is closed, after its answer. `always` are results every answer carries, a
   * refusal and a failure too.
   */
  begin (call: Call, options: Options, run: (signal: AbortSignal) => Promise<Outcome> | Outcome, held = false, always: ReadonlyMap<Value, Value> = new Map()): string {
    const token = option(options, 'handle_token', 's') as string | undefined ?? `t${++this.counter}`
    if (!/^[A-Za-z0-9_]{1,255}$/.test(token)) throw invalidArgs('handle_token is not a path element')
    const path = `${PORTAL_PATH}/request/${call.sender.slice(1).replaceAll('.', '_')}/${token}`
    if (this.open.has(path)) throw new DBusError('org.freedesktop.portal.Error.Exists', 'a request with this handle is open')
    let mine = 0
    for (const request of this.open.values()) if (request.sender === call.sender) mine++
    if (mine >= MAX_OPEN) throw limitsExceeded('too many requests are open')
    const abort = new AbortController()
    this.open.set(path, { sender: call.sender, abort })
    this.service.objects.add(path, {
      name: REQUEST_IFACE,
      methods: {
        Close: {
          in: '', out: '', run: (close) => {
            if (close.sender !== call.sender) throw new DBusError('AccessDenied', 'not your request')
            this.end(path)
            return []
          }
        }
      },
      signals: { Response: 'ua{sv}' }
    })
    const answer = (outcome: Outcome): void => {
      if (abort.signal.aborted) return
      // After the method's reply, which the caller reads first.
      this.service.signal(path, REQUEST_IFACE, 'Response', 'ua{sv}', [outcome.response, new Map([...always, ...(outcome.results ?? [])])], call.sender)
      if (!held) this.end(path)
    }
    const failed = (error: unknown): void => {
      this.report(`portal: ${call.message.member} failed: ${error instanceof Error ? error.message : String(error)}`)
      answer({ response: OTHER })
    }
    queueMicrotask(() => {
      if (abort.signal.aborted) return
      try {
        const outcome = run(abort.signal)
        if (outcome instanceof Promise) outcome.then(answer, failed)
        else answer(outcome)
      } catch (error) { failed(error) }
    })
    return path
  }

  private end (path: string): void {
    const request = this.open.get(path)
    if (request === undefined) return
    this.open.delete(path)
    this.service.objects.remove(path)
    request.abort.abort()
  }

  drop (sender: string): void {
    for (const [path, request] of this.open) if (request.sender === sender) this.end(path)
  }
}
