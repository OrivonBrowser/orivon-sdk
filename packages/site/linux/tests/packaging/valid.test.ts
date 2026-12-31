// The check of what is packed finds a WebAssembly object that no engine would compile inside a static library.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { check, members } from '../../libs/pack/check-valid.mjs'

const work = mkdtempSync(join(tmpdir(), 'valid-test-'))
afterAll(() => rmSync(work, { recursive: true, force: true }))

/** A module with one function of these instructions, which gives nothing back. */
function module (...code: number[]): Buffer {
  const body = [0, ...code, 0x0b]
  return Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 3, 2, 1, 0, 10, body.length + 2, 1, body.length, ...body])
}
/** A static library as llvm-ar writes one: a name over 15 letters stands in a table before the members. */
function library (files: Record<string, Buffer>): Buffer {
  const header = (name: string, size: number): Buffer => Buffer.from(`${name.padEnd(16)}${'0'.padEnd(12)}${'0'.padEnd(6)}${'0'.padEnd(6)}${'644'.padEnd(8)}${String(size).padEnd(10)}\`\n`)
  const even = (body: Buffer): Buffer => (body.length % 2 === 0 ? body : Buffer.concat([body, Buffer.from('\n')]))
  let names = ''
  const parts = Object.entries(files).flatMap(([name, body]) => {
    const at = names.length
    names += `${name}/\n`
    return [header(`/${at}`, body.length), even(body)]
  })
  const table = Buffer.from(names)
  return Buffer.concat([Buffer.from('!<arch>\n'), header('//', table.length), even(table), ...parts])
}
const good = module()
// return_call of itself, then an instruction that wants an operand nobody left.
const bad = module(0x12, 0, 0x1a, 0x1a, 0x41, 0)

describe('the objects of a library archive', () => {
  it('are read by name', () => {
    const read = [...members(library({ 'a_name_of_more_than_fifteen.cpp.o': good, 'b.o': bad }))]
    expect(read.map((one) => one.name)).toEqual(['a_name_of_more_than_fifteen.cpp.o', 'b.o'])
    expect(read[1]?.body.equals(bad)).toBe(true)
  })

  it('pass when an engine would compile each', () => {
    mkdirSync(join(work, 'good'))
    writeFileSync(join(work, 'good/libgood.a'), library({ 'one.o': good, 'two.o': good, 'notes.txt': Buffer.from('no module') }))
    expect(check(join(work, 'good'))).toEqual({ checked: 2, wrong: [] })
  })

  it('are refused by library and object when one is not valid', () => {
    mkdirSync(join(work, 'bad'))
    writeFileSync(join(work, 'bad/libbad.a'), library({ 'one.o': good, 'qloggingregistry.cpp.o': bad }))
    const { checked, wrong } = check(join(work, 'bad'))
    expect(checked).toBe(2)
    expect(wrong).toHaveLength(1)
    expect(wrong[0]).toContain('bad/libbad.a(qloggingregistry.cpp.o): ')
  })
})
