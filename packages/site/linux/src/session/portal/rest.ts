// org.freedesktop.portal.Inhibit keeps the screen awake; Screenshot and Print are refused.

import { DBusError } from '../bus/errors.js'
import type { Iface } from '../bus/object.js'
import type { SessionHost } from '../host.js'
import type { Service } from '../bus/bus.js'
import { Variant, type Value } from '../wire/values.js'
import { OTHER, PORTAL_PATH, SUCCESS, type Options, type Requests } from './request.js'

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

const NETWORK = 'org.freedesktop.portal.NetworkMonitor'
/** The portal's numbers: 1 the computer only, 4 the whole network. */
const LOCAL = 1
const FULL = 4

/** GLib takes a portal that is not there for no network, and programs then say they are offline. */
export function networkMonitor (service: Service, host: SessionHost): Iface {
  const online = (): boolean => host.network?.online() ?? true
  host.network?.onChange(() => { service.signal(PORTAL_PATH, NETWORK, 'changed', '', []) })
  return {
    name: NETWORK,
    properties: { version: { signature: 'u', get: () => 3 } },
    signals: { changed: '' },
    methods: {
      GetStatus: {
        in: '', out: 'a{sv}', run: () => [new Map<Value, Value>([
          ['available', new Variant('b', online())], ['metered', new Variant('b', false)], ['connectivity', new Variant('u', online() ? FULL : LOCAL)]
        ])]
      },
      GetAvailable: { in: '', out: 'b', run: () => [online()] },
      GetMetered: { in: '', out: 'b', run: () => [false] },
      GetConnectivity: { in: '', out: 'u', run: () => [online() ? FULL : LOCAL] },
      CanReach: { in: 'su', out: 'b', run: () => [online()] }
    }
  }
}

/** A tab has no printer and the program's document does not cross the bus: the program is told so in words a person reads. */
export function print (report: (line: string) => void): Iface {
  const refuse = (what: string, signature: string) => ({
    in: signature, out: 'o',
    run: () => {
      report(`portal: ${what} is refused: a program in a tab cannot print`)
      throw new DBusError('org.freedesktop.portal.Error.NotAllowed', 'printing is not possible in a browser tab: save the document as a file and print that')
    }
  })
  return {
    name: 'org.freedesktop.portal.Print',
    properties: { version: { signature: 'u', get: () => 1 } },
    methods: { PreparePrint: refuse('Print.PreparePrint', 'ssa{sv}a{sv}a{sv}'), Print: refuse('Print.Print', 'ssha{sv}') }
  }
}
