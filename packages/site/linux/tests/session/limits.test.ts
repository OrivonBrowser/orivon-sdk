import { describe, expect, it } from 'vitest'
import { Bus, MAX_OF_PROGRAM } from '../../src/session/bus/bus.js'
import { Client } from './client.js'
import { MAX_CHECKED, validate, Writer } from '../../src/session/wire/values.js'
import { parseSignature } from '../../src/session/wire/signature.js'

// A program and what it forks share one port: the limit of a program is the limit of them together.
function fill (bus: Bus, count: number): Client[] {
  const first = new Client(bus)
  const all = [first]
  for (let i = 1; i < count; i++) all.push(first.another())
  return all
}

describe('connections', () => {
  it('takes 64 of one program and 256 in all', () => {
    const bus = new Bus({ report: () => {} })
    for (let program = 0; program < 4; program++) {
      const clients = fill(bus, MAX_OF_PROGRAM + 1)
      expect(clients.slice(0, MAX_OF_PROGRAM).filter((c) => c.closed)).toHaveLength(0)
      expect(clients.at(-1)?.closed).toBe(true)
    }
    expect(new Client(bus).closed).toBe(true)
  })

  it('gives a place back when a connection ends', () => {
    const bus = new Bus({ report: () => {} })
    const clients = fill(bus, MAX_OF_PROGRAM)
    clients[1]?.tell({ type: 'close', connection: clients[1].id })
    expect(clients[0]?.another().closed).toBe(false)
  })
})

describe('a message of very many small values', () => {
  it('is refused while it is checked, however small its bytes are', () => {
    const body = (count: number): Uint8Array => {
      const writer = new Writer()
      writer.value(parseSignature('ab')[0] as never, Array.from({ length: count }, () => true))
      return writer.take()
    }
    expect(() => { validate('ab', body(1000), true) }).not.toThrow()
    expect(() => { validate('ab', body(MAX_CHECKED + 1), true) }).toThrow('too many values')
  })
})

describe('a message of a kind the bus does not know', () => {
  it('takes its descriptors with it', async () => {
    const client = await new Client(new Bus({ report: () => {} })).hello()
    const memory = new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true })
    client.send({ type: 5 }, '', [], [{ file: 9, kind: 'memory', size: 4, views: [{ memory, address: 0, offset: 0, length: 4 }] }])
    expect(client.sent.filter((m) => m.type === 'release')).toEqual([{ type: 'release', file: 9 }])
  })
})
