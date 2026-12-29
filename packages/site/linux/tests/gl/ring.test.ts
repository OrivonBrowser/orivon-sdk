// What a program writes is checked before it is used: a bad ring ends that connection, never the display.
import { expect, test } from 'vitest'
import { Connection } from '../../src/display/gl/connection.ts'
import { RING } from '../../src/display/gl/layout.ts'

const ADDRESS = 65536, SIZE = 1 << 20

function ring (): { words: Int32Array, bytes: DataView, said: string[], start: () => Promise<void> } {
  const memory = new WebAssembly.Memory({ initial: 32, maximum: 32, shared: true })
  const words = new Int32Array(memory.buffer, ADDRESS, RING.HEADER_BYTES / 4), said: string[] = []
  words[RING.MAGIC / 4] = RING.MAGIC_VALUE; words[RING.VERSION / 4] = RING.VERSION_VALUE; words[RING.BYTES / 4] = SIZE; words[RING.SELF / 4] = ADDRESS
  const connection = new Connection(1, { memory, address: ADDRESS, offset: 0, length: RING.DATA_AT + SIZE }, { set: () => {} }, what => said.push(what))
  return { words, said, bytes: new DataView(memory.buffer, ADDRESS + RING.DATA_AT), start: async () => { await connection.run() } }
}

async function ended (r: ReturnType<typeof ring>): Promise<string> {
  const running = r.start()
  await Promise.race([running, new Promise((_, no) => setTimeout(() => { no(new Error('the connection did not end')) }, 2000))])
  expect(Atomics.load(r.words, RING.STATE / 4)).toBe(RING.DEAD)
  return r.said.join(' ')
}

function record (r: ReturnType<typeof ring>, op: number, bytes: number, head = bytes): void {
  r.bytes.setUint16(0, op, true); r.bytes.setUint32(4, bytes, true)
  r.words[RING.HEAD / 4] = head
}

test('a ring of another version', async () => {
  const r = ring()
  r.words[RING.VERSION / 4] = 9
  expect(await ended(r)).toContain('version')
})

test('a ring whose size is not a power of two', async () => {
  const r = ring()
  r.words[RING.BYTES / 4] = 1000
  expect(await ended(r)).toContain('size')
})

test('a ring larger than the memory', async () => {
  const r = ring()
  r.words[RING.BYTES / 4] = 1 << 24
  expect(await ended(r)).toContain('size')
})

for (const [name, bytes, head] of [['shorter than its header', 4, 16], ['not a multiple of 8', 12, 16], ['longer than what was written', 64, 16], ['past the end of the ring', SIZE * 2, SIZE * 2]] as const)
  test(`a record ${name}`, async () => {
    const r = ring()
    record(r, 1, bytes, head)
    expect(await ended(r)).toContain('record')
  })

test('an operation there is none of', async () => {
  const r = ring()
  record(r, 60000, 8)
  expect(await ended(r)).toContain('no operation')
})

test('an operation with too few arguments', async () => {
  const { OP } = await import('../../src/display/gl/gen/ops.ts')
  const r = ring()
  record(r, OP.CreateContext, 8)
  expect(await ended(r)).toContain('too short')
})

test('a record of padding is passed over, and a full connection waits', async () => {
  const r = ring()
  record(r, RING.OP_PAD, 64)
  void r.start()
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(Atomics.load(r.words, RING.TAIL / 4)).toBe(64)
  expect(Atomics.load(r.words, RING.STATE / 4)).toBe(RING.READY)
})
