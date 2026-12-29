// libs/prepare-wasm.mjs: a module stays valid, loses its debug sections, and in a build with fork its arena export.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const script = fileURLToPath(new URL('../../libs/prepare-wasm.mjs', import.meta.url))
const section = (id: number, body: number[]): number[] => [id, body.length, ...body]
const text = (value: string): number[] => [value.length, ...Buffer.from(value)]

/** One function, exported under each of `names`, and a debug section. */
function module (names: string[]): Uint8Array {
  return Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0,
    ...section(1, [1, 0x60, 0, 0]), ...section(3, [1, 0]),
    ...section(7, [names.length, ...names.flatMap((name) => [...text(name), 0, 0])]),
    ...section(10, [1, 2, 0, 0x0b]), ...section(0, [...text('.debug_info'), 1, 2, 3])])
}

function prepared (names: string[]): WebAssembly.Module {
  const file = join(mkdtempSync(join(tmpdir(), 'prepare-')), 'm.wasm')
  writeFileSync(file, module(names))
  execFileSync(process.execPath, [script, file])
  return new WebAssembly.Module(readFileSync(file))
}
const names = (of: WebAssembly.Module): string[] => WebAssembly.Module.exports(of).map((one) => one.name)

describe('prepare-wasm', () => {
  it('drops the debug sections and, with fork, the export that takes shared memory at the start', () => {
    const made = prepared(['__orivon_shared', 'asyncify_start_unwind'])
    expect(names(made)).toEqual(['asyncify_start_unwind'])
    expect(WebAssembly.Module.customSections(made, '.debug_info')).toHaveLength(0)
  })

  it('keeps that export in a build without fork, which cannot take the memory later', () => {
    expect(names(prepared(['__orivon_shared', 'main']))).toEqual(['__orivon_shared', 'main'])
  })
})
