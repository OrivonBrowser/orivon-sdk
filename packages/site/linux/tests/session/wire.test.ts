import { describe, expect, it } from 'vitest'
import { Auth, AuthError } from '../../src/session/wire/auth.js'
import { body, bodyOf, METHOD_CALL, messageLength, parseMessage, serialize } from '../../src/session/wire/message.js'
import { marshal, unmarshal, Variant, type Value } from '../../src/session/wire/values.js'
import { parseSignature, WireError } from '../../src/session/wire/signature.js'
import { MessageStream } from '../../src/session/bus/stream.js'

const call = () => ({ type: METHOD_CALL, flags: 0, serial: 7, path: '/a/b', member: 'M', interface: 'a.b', files: 0 })

describe('values', () => {
  it('writes and reads every type', () => {
    const values: Value[] = [1, true, -2, 3, -4, 5, -6n, 7n, 1.5, 'héllo', '/a', 'a{sv}', 0,
      new Uint8Array([1, 2]), new Map([['k', new Variant('(ii)', [1, 2])]]), [['x', [1n]]], []]
    const signature = 'ybnqiuxtdsogh' + 'aya{sv}a(sax)a(t)'
    expect(unmarshal(signature, marshal(signature, values), true)).toEqual(values)
  })

  it('aligns as the specification does', () => {
    expect([...marshal('yu', [1, 2])]).toEqual([1, 0, 0, 0, 2, 0, 0, 0])
    expect([...marshal('a(y)', [[]])]).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
  })

  it('refuses what is not valid', () => {
    const bad = (signature: string, bytes: number[]) => expect(() => unmarshal(signature, new Uint8Array(bytes), true)).toThrow(WireError)
    bad('b', [2, 0, 0, 0])
    bad('s', [1, 0, 0, 0, 0xff, 0])
    bad('s', [1, 0, 0, 0, 65, 1])
    bad('o', [1, 0, 0, 0, 65, 0])
    bad('au', [3, 0, 0, 0, 1, 2, 3])
    bad('au', [0xff, 0xff, 0xff, 0xff])
    bad('yu', [1, 9, 0, 0, 2, 0, 0, 0])
    bad('v', [2, 117, 117, 0, 0, 0, 0, 0])
    expect(() => parseSignature('a{vs}')).toThrow(WireError)
    expect(() => parseSignature('()')).toThrow(WireError)
    expect(() => parseSignature('a'.repeat(33) + 'y')).toThrow(WireError)
  })

  it('refuses variants nested without end', () => {
    const bytes: number[] = []
    for (let i = 0; i < 100; i++) bytes.push(1, 118, 0)
    expect(() => unmarshal('v', new Uint8Array(bytes), true)).toThrow(/too deep/)
  })
})

describe('messages', () => {
  it('goes there and back', () => {
    const bytes = serialize({ ...call(), ...body('su', ['a', 1]) })
    expect(messageLength(bytes)).toBe(bytes.length)
    const parsed = parseMessage(bytes.slice())
    expect(parsed).toMatchObject(call())
    expect(bodyOf(parsed)).toEqual(['a', 1])
  })

  it('refuses a message with no path, no serial or an unknown order', () => {
    const { path, ...rest } = call()
    expect(() => parseMessage(serialize({ ...rest, ...body('', []) }).slice())).toThrow(WireError)
    expect(() => parseMessage(serialize({ ...call(), serial: 0, ...body('', []) }).slice())).toThrow(WireError)
    expect(() => messageLength(new Uint8Array(16))).toThrow(WireError)
  })

  it('refuses a length past the limit before the message arrives', () => {
    const head = new Uint8Array([108, 1, 0, 1, 255, 255, 255, 127, 1, 0, 0, 0, 0, 0, 0, 0])
    expect(() => messageLength(head)).toThrow(/too long/)
  })

  it('cuts a stream into messages however it arrives', () => {
    const one = serialize({ ...call(), ...body('s', ['x'.repeat(100)]) }).slice()
    const stream = new MessageStream()
    const out: number[] = []
    const all = new Uint8Array([...one, ...one])
    for (let at = 0; at < all.length; at += 7) {
      stream.push(all.subarray(at, at + 7))
      for (let next = stream.next(); next !== undefined; next = stream.next()) out.push(next.length)
    }
    expect(out).toEqual([one.length, one.length])
  })
})

describe('authentication', () => {
  const text = (s: string) => new TextEncoder().encode(s)

  it('takes EXTERNAL with or without the uid, as libdbus and GDBus send it', () => {
    expect(new Auth('g', true).feed(text('\0AUTH EXTERNAL 30\r\nNEGOTIATE_UNIX_FD\r\nBEGIN\r\nrest'))).toMatchObject({ done: true, reply: 'OK g\r\nAGREE_UNIX_FD\r\n' })
    const auth = new Auth('g', false)
    expect(auth.feed(text('\0AUTH\r\n'))).toEqual({ done: false, reply: 'REJECTED EXTERNAL\r\n' })
    expect(auth.feed(text('AUTH EXTERNAL\r\nDATA\r\nNEGOTIATE_UNIX_FD\r\n')).reply).toBe('DATA\r\nOK g\r\nERROR "this socket passes no descriptors"\r\n')
  })

  it('ends a connection that skips it', () => {
    expect(() => new Auth('g', true).feed(text('AUTH\r\n'))).toThrow(AuthError)
    expect(() => new Auth('g', true).feed(text('\0BEGIN\r\n'))).toThrow(AuthError)
    expect(() => new Auth('g', true).feed(text(`\0${'x'.repeat(20000)}`))).toThrow(AuthError)
  })
})
