// The network rules: the hosts and ports the code connects to, listens on and sends to, read from the arguments of each
// call as Node takes them (a URL, an options object, or a port and a host), with Node's own defaults (`localhost`, and 443
// for HTTPS). A server and a socket are always declared under `local`; one that listens on another host is a warning. A
// value the code does not write is a warning that says which: the host, the port, or, in a package or built from parts,
// the address.
import { serverOf } from '../rules/reach-net.ts'
import * as words from '../words.ts'
import type { ArgNote, UseNotes } from './args.ts'
import { declareList, eachUse, membersOf, optionsOf, portOf } from './rule.ts'
import type { Answer, PermissionRule } from './rule.ts'
import type { Literal, Use } from './types.ts'

/** A host and a port as the call gives them: a value, or the note of an argument that does not fold. */
interface Target { host: string | null, port: string | null, hostNote?: ArgNote | null | undefined, portNote?: ArgNote | null | undefined }

const LOOPBACK = /^(?:localhost|127(?:\.\d{1,3}){3}|::1|\[::1\])$/i
const DEFAULT_HOST = 'localhost'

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

/** The server an `https:` address names, from the address or from the text a built one starts with; `null` host when it does not say. */
function addressTarget (value: Literal | undefined, note: ArgNote | null | undefined): Target | 'other' | undefined {
  const text = typeof value === 'string' ? value : note?.head
  if (text === undefined) return { host: null, port: null, hostNote: note }
  if (!/^https:/i.test(text)) return /^[a-z][a-z0-9+.-]*:/i.test(text) ? 'other' : undefined
  const whole = typeof value === 'string' ? value : /^https:\/\/[^/?#]+[/?#]/i.exec(text)?.[0]
  const server = whole === undefined ? undefined : serverOf(whole)
  if (server === undefined) return { host: null, port: null, hostNote: { built: true } }
  const split = server.name.lastIndexOf(':')
  return { host: server.name.slice(0, split), port: server.name.slice(split + 1) }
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

/** What the page's `fetch` asks of the network: an `https:` address the code writes; nothing for an address of the site's own. */
function fetchTarget (args: readonly Literal[], notes: UseNotes): Target | undefined {
  if (args.length === 0) return undefined
  const found = addressTarget(args[0], notes[0])
  if (found === undefined || found === 'other') return undefined
  return found.host === null && notes[0]?.head === undefined ? undefined : found
}

/** A server's or a socket's port, read as `listen` and `bind` take it, and a warning when it listens on a host of the network. */
function listening (use: Use, notes: UseNotes, path: string, hostKey: string): Answer[] {
  const [first, second] = use.args
  const options = optionsOf(first)
  const port = portOf(options === undefined ? first : options['port'])
  const host = textOf(options === undefined ? second : options[hostKey])
  if (port === undefined) return unwritten(use, 'port', options === undefined ? notes[0] : null, `${path}.local`, '<port>', path)
  const found: Answer[] = [{ permission: `${path}.local`, value: port }]
  if (host !== undefined && !LOOPBACK.test(host)) found.push({ kind: 'network-reach', text: words.warnNetworkReach(host, path, port), path })
  return found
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
const SERVER_MODULES = new Set(['net', 'http', 'https', 'tls', 'http2'])

export const NET_RULES: readonly PermissionRule[] = [
  {
    permission: 'net.https.connect',
    detected: 'when-written',
    read: eachUse((use) => tlsConnect(use) || httpsRequest(use) || pageFetch(use), (use, notes) => {
      const target = tlsConnect(use) ? socketTarget(use.args, notes) : httpsRequest(use) ? requestTarget(use.args, notes) : fetchTarget(use.args, notes)
      return connection(use, target, 'net.https.connect')
    }),
    declare: declareList('net.https.connect')
  },
  {
    permission: 'net.tcp.connect',
    detected: 'when-written',
    read: eachUse(tcpConnect, (use, notes) => connection(use, socketTarget(use.args, notes), 'net.tcp.connect')),
    declare: declareList('net.tcp.connect')
  },
  {
    permission: 'net.tcp.listen',
    detected: 'when-written',
    read: eachUse((use) => SERVER_MODULES.has(use.module) && use.member === 'Server.listen', (use, notes) => listening(use, notes, 'net.tcp.listen', 'host')),
    declare: declareList('net.tcp.listen.local', 'number')
  },
  {
    permission: 'net.udp.bind',
    detected: 'when-written',
    read: eachUse(membersOf('dgram', 'Socket.bind'), (use, notes) => listening(use, notes, 'net.udp.bind', 'address')),
    declare: declareList('net.udp.bind.local', 'number')
  },
  {
    permission: 'net.udp.send',
    detected: 'when-written',
    read: eachUse(membersOf('dgram', 'Socket.send', 'Socket.connect'), (use, notes) => connection(use, datagramTarget(use, notes), 'net.udp.send')),
    declare: declareList('net.udp.send')
  }
]
