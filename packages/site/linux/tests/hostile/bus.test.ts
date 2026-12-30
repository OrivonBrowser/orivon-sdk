// The session bus against a broken or hostile program: it ends that program's connection, and goes on for
// every other.
import { describe, expect, it } from 'vitest'
import { Bus, MAX_OF_PROGRAM } from '../../src/session/bus/bus.js'
import { MAX_RULES_OF_PROGRAM } from '../../src/session/bus/driver.js'
import { Auth } from '../../src/session/wire/auth.js'
import { METHOD_CALL, parseMessage, serialize, body } from '../../src/session/wire/message.js'
import { MAX_ELEMENTS, unmarshal } from '../../src/session/wire/values.js'
import { MessageStream } from '../../src/session/bus/stream.js'
import type { FromHost, ToHost } from '../../src/seams.js'
import { Client } from '../session/client.js'
import { grown, held } from './held.js'
import { Random, seeds } from './random.js'

const SEEDS = seeds(8)
// The browser's own objects, and the listeners told of a connection's end.
const KEPT = /services|gone/
const DBUS = 'org.freedesktop.DBus'
const PATH = '/org/freedesktop/DBus'
const bus = (): Bus => new Bus({ report: () => {} })
const ping = async (c: Client): Promise<unknown> => await c.call(DBUS, PATH, `${DBUS}.Peer`, 'Ping')

const CALLS: readonly [string, string, string, string, string][] = [
  [DBUS, PATH, DBUS, 'RequestName', 'su'], [DBUS, PATH, DBUS, 'ReleaseName', 's'], [DBUS, PATH, DBUS, 'AddMatch', 's'], [DBUS, PATH, DBUS, 'RemoveMatch', 's'],
  [DBUS, PATH, DBUS, 'ListQueuedOwners', 's'], [DBUS, PATH, DBUS, 'GetConnectionCredentials', 's'], [DBUS, PATH, `${DBUS}.Monitoring`, 'BecomeMonitor', 'asu'],
  [DBUS, PATH, `${DBUS}.Introspectable`, 'Introspect', ''], [DBUS, '/a/b', `${DBUS}.Properties`, 'GetAll', 's'], ['a.b', '/a', 'a.b', 'M', 'a{sv}'], [':1.0', '/', 'a.b', 'M', 'h'],
]

/** Bytes of a real call with some of them changed. */
function mangled (random: Random, serial: number): Uint8Array {
  const [destination, path, iface, member, signature] = random.pick(CALLS)
  const values = signature === 'su' ? ['a.b', random.word()] : signature === 's' ? [random.pick(['a.b', "type='signal',arg0='x'", '', ':1.1', "'"])]
    : signature === 'asu' ? [["type='signal'"], 0] : signature === 'a{sv}' ? [new Map()] : signature === 'h' ? [0] : []
  const bytes = serialize({ type: random.chance(90) ? METHOD_CALL : 1 + random.below(4), flags: random.below(4), serial, destination, path, interface: iface, member, files: random.chance(95) ? 0 : random.below(20), ...body(signature, values) }).slice()
  for (let i = random.chance(60) ? 0 : random.below(4); i >= 0 && random.chance(60); i--) bytes[random.below(bytes.length)] = random.below(256)
  return bytes
}

describe('random bytes', () => {
  it('end connections, and never the bus', { timeout: 600000 }, async () => {
    for (const seed of SEEDS) {
      const random = new Random(seed)
      const b = bus()
      const bystander = await new Client(b).hello()
      const before = held(b, KEPT)
      const all: Client[] = []
      let fuzzer = await new Client(b).hello()
      all.push(fuzzer)
      for (let round = 0; round < 600; round++) {
        if (fuzzer.closed) all.push(fuzzer = await new Client(b).hello())
        const bytes = mangled(random, round + 1)
        const cut = random.chance(30) ? random.below(bytes.length) : bytes.length
        fuzzer.write(bytes.subarray(0, cut))
        if (cut < bytes.length && random.chance(90)) fuzzer.write(bytes.subarray(cut))
        if (random.chance(3)) { fuzzer.tell({ type: 'close', connection: fuzzer.id }); fuzzer.closed = true }
      }
      expect(await ping(bystander), `seed ${seed}`).toEqual([])
      for (const one of all) one.tell({ type: 'close', connection: one.id })
      await ping(bystander)
      expect(grown(before, held(b, KEPT)), `seed ${seed} leaves`).toEqual([])
    }
  })

  it('before authentication end only that connection', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const random = new Random(seed)
      const auth = new Auth('0', true)
      try {
        auth.feed(new Uint8Array(1))
        for (let i = 0; i < 100; i++) auth.feed(new TextEncoder().encode(random.pick(['AUTH', ' EXTERNAL', ' ', '31', '\r\n', '\r', '\n', 'BEGIN', 'DATA', 'CANCEL', '\0', 'x'.repeat(5000)])))
      } catch (error) { expect((error as Error).constructor.name).toBe('AuthError') }
    }
  })
})

describe('a program that asks for too much', () => {
  it(`has ${MAX_OF_PROGRAM} connections, and leaves room for the next program`, async () => {
    const b = bus()
    const port = { sent: [] as ToHost[], onmessage: null as ((e: { data: FromHost }) => void) | null, postMessage (m: ToHost) { this.sent.push(m) } }
    b.serve(port)
    for (let connection = 1; connection <= 300; connection++) port.onmessage?.({ data: { type: 'open', connection, pid: 2 } })
    expect(port.sent).toHaveLength(300 - MAX_OF_PROGRAM)
    expect(await ping(await new Client(b).hello())).toEqual([])
  })

  it('has a limit of match rules over all its connections', async () => {
    const c = await new Client(bus()).hello()
    for (let i = 0; i < 512; i++) await c.call(DBUS, PATH, DBUS, 'AddMatch', 's', ["type='signal'"])
    await expect(c.call(DBUS, PATH, DBUS, 'AddMatch', 's', ["type='signal'"])).rejects.toThrow('LimitsExceeded')
    expect(MAX_RULES_OF_PROGRAM).toBeGreaterThanOrEqual(512)
  })

  it('cannot close another by sending it more than the host holds', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    await expect(a.call(c.unique, '/o', 'a.b', 'M', 'ay', [new Uint8Array(9 << 20)])).rejects.toThrow('LimitsExceeded')
    expect(c.received.filter(m => m.member === 'M')).toEqual([])
  })

  it('cannot have a huge memory file copied', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    await expect(a.call(c.unique, '/o', 'a.b', 'M', 'h', [0], [{ file: 1, kind: 'memory', size: 2 ** 40, views: [] }])).rejects.toThrow('LimitsExceeded')
    expect(a.sent).toContainEqual({ type: 'release', file: 1 })
  })

  it('cannot make millions of values from one message', () => {
    const many = body('au', [new Array(MAX_ELEMENTS + 1).fill(0)])
    expect(() => unmarshal(many.signature, many.body, true)).toThrow('too many elements')
  })

  it('may send a message a byte at a time without the bus slowing down', () => {
    const stream = new MessageStream()
    const bytes = serialize({ type: METHOD_CALL, flags: 0, serial: 1, path: '/', member: 'M', files: 0, ...body('ay', [new Uint8Array(100000)]) })
    const started = performance.now()
    for (let at = 0; at < bytes.length; at++) stream.push(bytes.subarray(at, at + 1))
    expect(parseMessage(stream.next() as Uint8Array).member).toBe('M')
    expect(performance.now() - started).toBeLessThan(2000)
  })

  it('shows short notifications, however long it wrote them', async () => {
    const shown: { title: string, body: string, actions: unknown[] }[] = []
    const { createSession } = await import('../../src/session/session.js')
    const host = {
      openFiles: async () => undefined, saveFile: async () => undefined, saveFiles: async () => undefined, openUri: async () => false,
      notify: (notice: (typeof shown)[number]) => { shown.push(notice) }, closeNotification: () => {}, keepAwake: () => () => {},
      settings: () => ({ colorScheme: 0 as const, highContrast: false, reducedMotion: false, font: 'a', monospaceFont: 'b', textScale: 1 }), onSettings: () => {},
    }
    const c = await new Client(createSession(host, { report: () => {} })).hello()
    const actions = Array.from({ length: 30 }, (_, i) => `${i}`)
    await c.call('org.freedesktop.Notifications', '/org/freedesktop/Notifications', 'org.freedesktop.Notifications', 'Notify', 'susssasa{sv}i',
      ['app', 0, '', 't'.repeat(100000), 'b'.repeat(100000), actions, new Map(), 0])
    expect(shown[0]?.title).toHaveLength(256)
    expect(shown[0]?.body).toHaveLength(4096)
    expect(shown[0]?.actions).toHaveLength(8)
  })
})
