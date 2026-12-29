// org.freedesktop.portal.Inhibit keeps the screen awake; Screenshot is refused: a program sees no screen but its own.

import type { Iface } from '../bus/object.js'
import type { SessionHost } from '../host.js'
import { OTHER, SUCCESS, type Options, type Requests } from './request.js'

const IDLE = 8

export function inhibit (requests: Requests, host: SessionHost): Iface {
  return {
    name: 'org.freedesktop.portal.Inhibit',
    properties: { version: { signature: 'u', get: () => 1 } },
    methods: {
      // The request stays until the program closes it, and the screen stays awake with it.
      Inhibit: {
        in: 'sua{sv}', out: 'o', run: (call) => {
          const [, flags, options] = call.args as [string, number, Options]
          return [requests.begin(call, options, (signal) => {
            if ((flags & IDLE) !== 0) signal.addEventListener('abort', host.keepAwake(), { once: true })
            return { response: SUCCESS }
          }, true)]
        }
      }
    }
  }
}

export function screenshot (requests: Requests, report: (line: string) => void): Iface {
  const refuse = (what: string) => ({
    in: 'sa{sv}', out: 'o',
    run: (call: Parameters<Iface['methods'][string]['run']>[0]) => {
      report(`portal: ${what} is refused: a program sees no screen but its own`)
      return [requests.begin(call, call.args[1] as Options, () => ({ response: OTHER }))]
    }
  })
  return {
    name: 'org.freedesktop.portal.Screenshot',
    properties: { version: { signature: 'u', get: () => 2 } },
    methods: { Screenshot: refuse('Screenshot.Screenshot'), PickColor: refuse('Screenshot.PickColor') }
  }
}

/** A page has no proxy to tell a program of: every address is reached directly. GLib asks this before it opens one. */
export function proxyResolver (): Iface {
  return {
    name: 'org.freedesktop.portal.ProxyResolver',
    properties: { version: { signature: 'u', get: () => 1 } },
    methods: { Lookup: { in: 's', out: 'as', run: () => [['direct://']] } }
  }
}
