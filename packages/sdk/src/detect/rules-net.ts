// The network rules: the hosts and ports the code connects to, listens on and sends to, read from the arguments of each
// call as Node takes them (a URL, an options object, or a port and a host), with Node's own defaults (`localhost`, and 443
// for HTTPS). A server and a socket are declared under the key Orivon asks the person for when the code opens the port,
// which is the one its refusal names: `local` on a host of this device, `network` on no host or on every interface, and
// for port 0 the ports a system hands out for it. One on a host the code does not write is declared `local`, the
// narrower reach, with a warning; one on any other host is a warning alone. A value the code does not write is a warning
// that says which: the host, the port, or, in a package or built from parts, the address; for a port, it names the key of
// the host, and `network` where the host is not written either. A page's `fetch` is read for the `https:` addresses it writes
// and left alone where it cannot read one, since a page's own address is the common case. Electron's main has no page of its
// own: `net.fetch` and a session's `fetch` also read an `http:` address, as a plain connection, and warn at an address they
// cannot read.
import { serverOf } from '../rules/reach-net.ts'
import * as words from '../words.ts'
import type { ArgNote, Returned, UseNotes } from './args.ts'
import { declareEach, declareList, eachUse, membersOf, optionsOf, portOf } from './rule.ts'
import type { Answer, PermissionRule } from './rule.ts'
import type { Literal, Use } from './types.ts'

/** A host and a port as the call gives them: a value, or the note of an argument that does not fold; `plain` for an `http:` address. */
interface Target { host: string | null, port: string | null, hostNote?: ArgNote | null | undefined, portNote?: ArgNote | null | undefined, plain?: true }

const DEFAULT_HOST = 'localhost'
/** The hosts Orivon opens a port on for this device, and those it reads as every interface; it opens one on no other host. */
const THIS_DEVICE: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '::1'])
const EVERY_INTERFACE: ReadonlySet<string> = new Set(['0.0.0.0', '::', '::0', '0000:0000:0000:0000:0000:0000:0000:0000'])
/**
 * What a listen or a bind of port 0 is declared with: the ports a system hands out for one (IANA's dynamic ports). Orivon
 * binds such a call on a port inside the ranges granted, and a declaration of a listen or a bind names ports, never `*`.
 */
export const FREE_PORTS = '49152-65535'

const textOf = (value: Literal | undefined): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value.trim().toLowerCase() : undefined)

/** `host:port` as a pattern writes it, an IPv6 host in brackets. */
const pattern = (host: string, port: string): string => `${host.includes(':') && !host.startsWith('[') ? `[${host}]` : host}:${port}`

/**
 * The warning for a host or a port the code does not write, with an example of what to declare at `path`: in a package, or made
 * from parts, the address is built. A declaration of `capability` in orivon.json answers it.
 */
function unwritten (use: Use, which: 'host' | 'port', note: ArgNote | null | undefined, path: string, example: string, capability = path): Answer[] {
  if (!use.own || note?.built === true) return [{ kind: 'built-address', text: words.warnBuiltAddress(path), path: capability }]
  return [{ kind: which, text: which === 'host' ? words.warnHost(path, example) : words.warnPort(path, example), path: capability }]
}

/** What a connection to `target` asks for at `path`. */
function connection (use: Use, target: Target | undefined, path: string): Answer[] {
  if (target === undefined) return []
  if (target.host === null) return unwritten(use, 'host', target.hostNote, path, target.port === null ? 'host:port' : `*:${target.port}`)
  if (target.port === null) return unwritten(use, 'port', target.portNote, path, `${target.host}:<port>`)
  return [{ permission: path, value: pattern(target.host, target.port) }]
}

/** The host an argument names: a literal, the default when it is absent or a callback, else none. */
function hostArg (value: Literal | undefined, note: ArgNote | null | undefined, present: boolean): string | null {
  if (!present || note?.fn === true) return DEFAULT_HOST
  return textOf(value) ?? null
}

/** `connect(port[, host])`, `connect(options)` or `connect(path)` of `net` and `tls`; undefined for a socket of a path, and for no argument. */
function socketTarget (args: readonly Literal[], notes: UseNotes): Target | undefined {
  const [first, second] = args
  const options = optionsOf(first)
  if (options !== undefined) {
    if ('path' in options) return undefined
    return { host: 'host' in options ? textOf(options['host']) ?? null : DEFAULT_HOST, port: portOf(options['port']) ?? null }
  }
  if (args.length === 0 || (typeof first === 'string' && !/^\d+$/.test(first))) return undefined
  const fromOptions = optionsOf(second)
  const host = fromOptions === undefined ? hostArg(second, notes[1], args.length > 1) : textOf(fromOptions['host']) ?? DEFAULT_HOST
  return { host: first === null && host === DEFAULT_HOST && args.length < 2 ? null : host, port: portOf(first) ?? null, hostNote: notes[1] ?? notes[0], portNote: notes[0] }
}

/**
 * The server an `https:` address names, from the address or from the text a built one starts with; `null` host when it does not say.
 * With `plain` an `http:` address is read too, and a built address that starts with nothing the code writes is one whose host is not said.
 */
function addressTarget (value: Literal | undefined, note: ArgNote | null | undefined, plain = false): Target | 'other' | undefined {
  const text = typeof value === 'string' ? value : note?.head
  if (text === undefined || (text === '' && plain)) return { host: null, port: null, hostNote: note }
  const scheme = /^(https?):/i.exec(text)?.[1]?.toLowerCase()
  if (scheme === undefined || (scheme === 'http' && !plain)) return /^[a-z][a-z0-9+.-]*:/i.test(text) ? 'other' : undefined
  const whole = typeof value === 'string' ? value : new RegExp(`^${scheme}://[^/?#]+[/?#]`, 'i').exec(text)?.[0]
  const server = whole === undefined ? undefined : serverOf(whole, scheme === 'http' ? 'http' : 'https')
  if (server === undefined) return { host: null, port: null, hostNote: { built: true } }
  const split = server.name.lastIndexOf(':')
  return { host: server.name.slice(0, split), port: server.name.slice(split + 1), ...(scheme === 'http' ? { plain: true as const } : {}) }
}

/** `https.request` and `https.get`: an address, an options object, or both, the options winning. */
function requestTarget (args: readonly Literal[], notes: UseNotes): Target | undefined {
  const [first, second] = args
  const options = optionsOf(first) ?? optionsOf(second)
  const fromUrl = optionsOf(first) === undefined ? addressTarget(first, notes[0]) : undefined
  if (fromUrl === 'other' || (fromUrl === undefined && options === undefined)) return undefined
  if (options === undefined) return fromUrl
  const host = textOf(options['hostname']) ?? textOf(options['host'])
  const named = 'hostname' in options || 'host' in options
  const port = 'port' in options ? portOf(options['port']) ?? null : fromUrl?.port ?? '443'
  return { host: host ?? (named ? null : fromUrl?.host ?? DEFAULT_HOST), port }
}

/** Whose `fetch` is read: the page's, or Electron's main (`net.fetch` and a session's). */
type Side = 'page' | 'main'

/** The server an address reads as for a `fetch`: one the code writes; nothing for an address of the site's own, and for a page's `fetch` nothing for one it cannot read. */
function fetchAddress (value: Literal | undefined, note: ArgNote | null | undefined, side: Side): Target | undefined {
  const found = addressTarget(value, note, side === 'main')
  if (found === undefined || found === 'other') return undefined
  return found.host === null && note?.head === undefined && side === 'page' ? undefined : found
}

/** What each `return` of a function of the file gives a `fetch`: the address it writes, or a host the reader cannot see. */
function returnedAddress (given: Returned, side: Side): Target[] {
  if ('value' in given) {
    const found = typeof given.value === 'string' ? fetchAddress(given.value, undefined, side) : { host: null, port: null }
    return found === undefined ? [] : [found]
  }
  const note = given.note
  if (note?.returns !== undefined) return note.returns.flatMap((one) => returnedAddress(one, side))
  if (note?.head === undefined) return [{ host: null, port: null, hostNote: note }]
  const found = fetchAddress(undefined, note, side)
  return found === undefined ? [] : [found]
}

/** What a `fetch` asks of the network: each address the code writes, or a function of the file returns; nothing for an address of the site's own. */
function fetchTargets (args: readonly Literal[], notes: UseNotes, side: Side = 'page'): Target[] {
  if (args.length === 0) return []
  const note = notes[0]
  if (note?.returns !== undefined) return note.returns.flatMap((one) => returnedAddress(one, side))
  const found = fetchAddress(args[0], note, side)
  return found === undefined ? [] : [found]
}

/** Where a listen or a bind opens its port: on this device, on every interface, on a host the code does not write, or on one other host. */
type Reach = { at: 'local' | 'network' | 'unwritten' } | { at: 'one', host: string }

/** The reach of the host a listen or a bind passes: none, a callback in its place or a value that is not a string is every interface. */
function reachOf (value: Literal | undefined, note: ArgNote | null | undefined, present: boolean): Reach {
  if (!present || note?.fn === true || (value !== null && typeof value !== 'string')) return { at: 'network' }
  if (typeof value !== 'string') return { at: 'unwritten' }
  const host = value.trim().toLowerCase()
  if (host === '' || EVERY_INTERFACE.has(host)) return { at: 'network' }
  return THIS_DEVICE.has(host) ? { at: 'local' } : { at: 'one', host }
}

/** The port a listen or a bind opens: a number, the free ports for port 0, none or a callback in its place, else undefined. */
function portAsked (value: Literal | undefined, note: ArgNote | null | undefined, present: boolean): string | undefined {
  return !present || note?.fn === true || value === 0 ? FREE_PORTS : portOf(value)
}

/**
 * A server's or a socket's port and host, read as `listen` and `bind` take them (a port and a host, or an options object
 * whose host is `hostKey`), declared under the key Orivon asks for at that host. A pipe is no port, and asks for nothing.
 */
function listening (use: Use, notes: UseNotes, path: string, hostKey: string): Answer[] {
  const [first, second] = use.args
  const options = optionsOf(first)
  if (options === undefined ? typeof first === 'string' && !/^\d+$/.test(first) : 'path' in options) return []
  const port = options === undefined ? portAsked(first, notes[0], use.args.length > 0) : portAsked(options['port'], null, 'port' in options)
  const reach = options === undefined ? reachOf(second, notes[1], use.args.length > 1) : reachOf(options[hostKey], null, hostKey in options)
  if (reach.at === 'one') return [{ kind: 'network-reach', text: words.warnOneHost(reach.host, path, port ?? '<port>'), path }]
  // With no port to declare, the warning names network where the host is not written either: it covers whichever it is.
  if (port === undefined) return unwritten(use, 'port', options === undefined ? notes[0] : null, `${path}.${reach.at === 'local' ? 'local' : 'network'}`, '<port>', path)
  const row: Answer = { permission: `${path}.${reach.at === 'network' ? 'network' : 'local'}`, value: port }
  return reach.at === 'unwritten' ? [row, { kind: 'network-reach', text: words.warnNetworkReach(path, port), path }] : [row]
}

/** A datagram's destination: `send(msg, port, address)`, `send(msg, offset, length, port, address)`, or `connect(port, address)`. */
function datagramTarget (use: Use, notes: UseNotes): Target | undefined {
  if (use.member === 'Socket.connect') return socketTarget(use.args, notes)
  const long = use.args.length >= 5 || (use.args.length === 4 && use.args[3] !== null && notes[3]?.fn !== true)
  const at = long ? 3 : 1
  if (use.args.length <= at || notes[at]?.fn === true) return undefined
  const port = portOf(use.args[at]) ?? null
  return { host: hostArg(use.args[at + 1], notes[at + 1], use.args.length > at + 1), port, hostNote: notes[at + 1], portNote: notes[at] }
}

const tcpConnect = membersOf('net', 'connect', 'createConnection', 'Socket.connect')
const tlsConnect = membersOf('tls', 'connect')
const httpsRequest = membersOf('https', 'request', 'get')
const pageFetch = membersOf('web', 'fetch')
/** Main's network: `net.fetch`, and the `fetch` of the default session or of a session the scan reaches another way, which it names `session.fetch`. */
const mainFetch = membersOf('electron', 'net.fetch', 'session.fetch', 'session.defaultSession.fetch')
const SERVER_MODULES = new Set(['net', 'http', 'https', 'tls', 'http2'])

export const NET_RULES: readonly PermissionRule[] = [
  {
    permission: 'net.https.connect',
    detected: 'when-written',
    read: eachUse((use) => tlsConnect(use) || httpsRequest(use) || pageFetch(use) || mainFetch(use), (use, notes) => {
      if (pageFetch(use)) return fetchTargets(use.args, notes).flatMap((target) => connection(use, target, 'net.https.connect'))
      if (mainFetch(use)) return fetchTargets(use.args, notes, 'main').filter((target) => target.plain !== true).flatMap((target) => connection(use, target, 'net.https.connect'))
      return connection(use, tlsConnect(use) ? socketTarget(use.args, notes) : requestTarget(use.args, notes), 'net.https.connect')
    }),
    declare: declareList('net.https.connect')
  },
  {
    permission: 'net.tcp.connect',
    detected: 'when-written',
    read: eachUse((use) => tcpConnect(use) || mainFetch(use), (use, notes) => {
      if (mainFetch(use)) return fetchTargets(use.args, notes, 'main').filter((target) => target.plain === true).flatMap((target) => connection(use, target, 'net.tcp.connect'))
      return connection(use, socketTarget(use.args, notes), 'net.tcp.connect')
    }),
    declare: declareList('net.tcp.connect')
  },
  {
    permission: 'net.tcp.listen',
    detected: 'when-written',
    read: eachUse((use) => SERVER_MODULES.has(use.module) && use.member === 'Server.listen', (use, notes) => listening(use, notes, 'net.tcp.listen', 'host')),
    declare: declareEach('port')
  },
  {
    permission: 'net.udp.bind',
    detected: 'when-written',
    read: eachUse(membersOf('dgram', 'Socket.bind'), (use, notes) => listening(use, notes, 'net.udp.bind', 'address')),
    declare: declareEach('port')
  },
  {
    permission: 'net.udp.send',
    detected: 'when-written',
    read: eachUse(membersOf('dgram', 'Socket.send', 'Socket.connect'), (use, notes) => connection(use, datagramTarget(use, notes), 'net.udp.send')),
    declare: declareList('net.udp.send')
  }
]
