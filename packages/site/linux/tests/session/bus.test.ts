import { describe, expect, it } from 'vitest'
import type { PassedFile } from '../../src/seams.js'
import { Bus } from '../../src/session/bus/bus.js'
import { parseRule } from '../../src/session/bus/match.js'
import { body, METHOD_CALL, serialize } from '../../src/session/wire/message.js'
import { Client } from './client.js'

const DBUS = 'org.freedesktop.DBus'
const PATH = '/org/freedesktop/DBus'
const bus = () => new Bus({ report: () => {} })
const driver = (c: Client, member: string, signature = '', values: readonly (string | number)[] = []) => c.call(DBUS, PATH, DBUS, member, signature, values)

describe('names', () => {
  it('queues, replaces and hands over, and tells both', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    expect(await driver(a, 'RequestName', 'su', ['x.y', 1])).toEqual([1])
    expect(await driver(c, 'RequestName', 'su', ['x.y', 0])).toEqual([2])
    expect(await driver(c, 'RequestName', 'su', ['x.y', 2])).toEqual([1])
    await a.until(() => a.received.find((m) => m.member === 'NameLost'))
    expect(await driver(a, 'GetNameOwner', 's', ['x.y'])).toEqual([c.unique])
    c.tell({ type: 'close', connection: c.id })
    expect(await driver(a, 'GetNameOwner', 's', ['x.y'])).toEqual([a.unique])
  })

  it('refuses names that cannot be owned', async () => {
    const a = await new Client(bus()).hello()
    await expect(driver(a, 'RequestName', 'su', [':1.5', 0])).rejects.toThrow('InvalidArgs')
    await expect(driver(a, 'RequestName', 'su', [DBUS, 0])).rejects.toThrow('InvalidArgs')
    await expect(driver(a, 'Hello')).rejects.toThrow('Failed')
  })
})

describe('the daemon\'s other methods', () => {
  it('answers them as the daemon of a machine without them does', async () => {
    const a = await new Client(bus()).hello()
    expect(await driver(a, 'ReloadConfig')).toEqual([])
    await expect(driver(a, 'GetConnectionAppArmorSecurityContext', 's', [a.unique])).rejects.toThrow('AppArmorSecurityContextUnknown')
  })
})

describe('match rules on arguments', () => {
  it('compare strings only, and paths too where the rule says path', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    await driver(c, 'AddMatch', 's', ["type='signal',member='E',arg0='/x/y'"])
    await driver(c, 'AddMatch', 's', ["type='signal',member='P',arg0path='/x/'"])
    a.send({ type: 4, path: '/o', interface: 'x.y', member: 'E' }, 'o', ['/x/y'])
    a.send({ type: 4, path: '/o', interface: 'x.y', member: 'P' }, 'o', ['/x/y'])
    expect(await c.signal('P')).toEqual(['/x/y'])
    expect(c.received.some((m) => m.member === 'E')).toBe(false)
  })
})

describe('monitoring', () => {
  it('tells a monitor of no descriptor, since it gets none', async () => {
    const b = bus()
    const [a, c, m] = [await new Client(b).hello(), await new Client(b).hello(), await new Client(b).hello()]
    await m.call(DBUS, PATH, `${DBUS}.Monitoring`, 'BecomeMonitor', 'asu', [[], 0])
    const pipe = { file: 1, kind: 'pipe' as const, end: 'write' as const, port: new MessageChannel().port1 }
    a.send({ type: METHOD_CALL, destination: c.unique, path: '/o', member: 'Fd' }, 'h', [0], [pipe])
    const seen = await m.until(() => m.received.find((r) => r.member === 'Fd'))
    expect(seen.files).toBe(0)
    pipe.port.close()
  })
})

describe('broken bodies', () => {
  it('cost the sender its connection, and the receiver is told nothing', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    const whole = serialize({ type: METHOD_CALL, flags: 1, serial: 9, destination: c.unique, path: '/o', member: 'M', files: 0, ...body('b', [true]) }).slice()
    whole[whole.length - 4] = 2
    a.write(whole)
    await a.until(() => a.closed || undefined)
    await driver(c, 'GetId')
    expect(c.received.some((m) => m.member === 'M')).toBe(false)
  })

  it('are not what a message of an unknown kind is, which is passed over', async () => {
    const a = await new Client(bus()).hello()
    const whole = serialize({ type: 9, flags: 0, serial: 9, files: 0, ...body('', []) }).slice()
    a.write(whole)
    expect((await driver(a, 'GetId'))[0]).toHaveLength(32)
    expect(a.closed).toBe(false)
  })

  it('are not arrays too long to be read, which a signal with a rule on its argument may carry', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    await driver(c, 'AddMatch', 's', ["type='signal',member='S',arg1='end'"])
    a.send({ type: 4, path: '/o', interface: 'x.y', member: 'S' }, 'aus', [new Array<number>(300_000).fill(7), 'end'])
    await c.until(() => c.received.find((m) => m.member === 'S'))
    expect(a.closed).toBe(false)
  })
})

describe('routing', () => {
  it('sends a signal to who asked for it and nobody else', async () => {
    const b = bus()
    const [a, c, d] = [await new Client(b).hello(), await new Client(b).hello(), await new Client(b).hello()]
    await driver(c, 'AddMatch', 's', ["type='signal',interface='x.y',arg0='yes'"])
    a.send({ type: 4, path: '/o', interface: 'x.y', member: 'S' }, 's', ['no'])
    a.send({ type: 4, path: '/o', interface: 'x.y', member: 'S' }, 's', ['yes'])
    expect(await c.signal('S')).toEqual(['yes'])
    await driver(d, 'GetId')
    expect(d.received.some((m) => m.member === 'S')).toBe(false)
  })

  it('answers a call to nobody, and one whose receiver leaves, at once', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    await expect(a.call('org.a11y.Bus', '/org/a11y/bus', 'org.a11y.Bus', 'GetAddress')).rejects.toThrow('ServiceUnknown')
    const serial = a.send({ type: METHOD_CALL, destination: c.unique, path: '/o', member: 'Slow' })
    await c.until(() => c.received.find((m) => m.member === 'Slow'))
    c.tell({ type: 'close', connection: c.id })
    expect((await a.reply(serial)).errorName).toBe('org.freedesktop.DBus.Error.NoReply')
  })

  it('takes a reply only from whom it was asked of', async () => {
    const b = bus()
    const [a, c, d] = [await new Client(b).hello(), await new Client(b).hello(), await new Client(b).hello()]
    const serial = a.send({ type: METHOD_CALL, destination: c.unique, path: '/o', member: 'M' })
    d.send({ type: 2, destination: a.unique, replySerial: serial }, 's', ['forged'])
    c.send({ type: 2, destination: a.unique, replySerial: serial }, 's', ['real'])
    const { bodyOf } = await import('../../src/session/wire/message.js')
    expect(bodyOf(await a.reply(serial))).toEqual(['real'])
  })

  it('ends one connection for a broken message and keeps the rest', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    a.write(new Uint8Array(64).fill(1))
    expect(a.closed).toBe(true)
    const [names] = await driver(c, 'ListNames')
    expect(names).toContain(c.unique)
    expect(names).not.toContain(a.unique)
  })

  it('ends a connection that sends before Hello', () => {
    const a = new Client(bus())
    a.write('\0AUTH EXTERNAL 30\r\nNEGOTIATE_UNIX_FD\r\nBEGIN\r\n')
    a.send({ type: METHOD_CALL, destination: DBUS, path: PATH, member: 'ListNames' })
    expect(a.closed).toBe(true)
  })

  it('ends the connections of a program that is gone', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    c.end()
    expect(await driver(a, 'NameHasOwner', 's', [c.unique])).toEqual([false])
  })
})

describe('descriptors', () => {
  const memory = (text: string): PassedFile => {
    const m = new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true })
    new Uint8Array(m.buffer).set(new TextEncoder().encode(text), 64)
    return { file: 9, kind: 'memory', size: text.length, views: [{ memory: m, address: 64, offset: 0, length: text.length }] }
  }

  it('passes a memory file on as a copy and gives the sender\'s back', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    a.send({ type: METHOD_CALL, destination: c.unique, path: '/o', member: 'Take' }, 'h', [0], [memory('shared')])
    const got = await c.until(() => c.sent.find((m) => m.type === 'data' && m.files.length > 0))
    expect(got.type === 'data' && got.files).toEqual([{ kind: 'memory', bytes: new TextEncoder().encode('shared') }])
    expect(a.sent).toContainEqual({ type: 'release', file: 9 })
  })

  it('answers the callers of a program that turns into a monitor', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    const call = a.call(c.unique, '/o', 'x.y', 'Wait')
    await c.call(DBUS, PATH, `${DBUS}.Monitoring`, 'BecomeMonitor', 'asu', [[], 0])
    await expect(call).rejects.toThrow('NoReply')
  })

  it('answers when a descriptor cannot be passed on', async () => {
    const b = bus()
    const [a, c] = [await new Client(b).hello(), await new Client(b).hello()]
    await expect(a.call(c.unique, '/o', 'x.y', 'Take', 'h', [0], [{ file: 3, kind: 'other' }])).rejects.toThrow('NotSupported')
  })

  it('ends a connection that names more descriptors than it sent', async () => {
    const a = await new Client(bus()).hello()
    a.send({ type: METHOD_CALL, destination: DBUS, path: PATH, member: 'ListNames', files: 1 })
    expect(a.closed).toBe(true)
  })
})

describe('match rules', () => {
  it('reads the quoting of the specification', () => {
    expect(parseRule("arg0='a'\\''b',type='signal'").args[0]?.value).toBe("a'b")
    expect(() => parseRule("type='nothing'")).toThrow()
    expect(() => parseRule("arg64='x'")).toThrow()
    expect(() => parseRule("path='/a',path_namespace='/a'")).toThrow()
  })
})
