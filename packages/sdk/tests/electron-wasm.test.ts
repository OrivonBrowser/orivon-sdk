// A `.wasm` a package of an Electron app imports, bundled with the real bundler and the real shim, and run.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import * as words from '../src/words.ts'
import { app, projectWith, run } from './electron-imports-support.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { partsOf, said } from './electron-parts-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

/** `(module (import "./kit_bg.js" "base" (func (result i32))) (func (export "addBase") (param i32) (result i32) call 0 local.get 0 i32.add))` */
const WASM = Buffer.from([
  0, 97, 115, 109, 1, 0, 0, 0,
  1, 10, 2, 96, 0, 1, 127, 96, 1, 127, 1, 127,
  2, 20, 1, 11, ...Buffer.from('./kit_bg.js'), 4, ...Buffer.from('base'), 0, 0,
  3, 2, 1, 1,
  7, 11, 1, 7, ...Buffer.from('addBase'), 0, 1,
  10, 9, 1, 7, 0, 16, 0, 32, 0, 106, 11
])

/** A package as wasm-bindgen writes it for a bundler: the entry imports the module, and the module imports the glue. */
const KIT: Record<string, string> = {
  'node_modules/kit/package.json': JSON.stringify({ name: 'kit', version: '1.0.0', type: 'module', main: 'kit.js' }),
  'node_modules/kit/kit.js': 'import * as wasm from "./kit_bg.wasm";\nexport * from "./kit_bg.js";\nimport { set } from "./kit_bg.js";\nset(wasm);\n',
  'node_modules/kit/kit_bg.js': 'let wasm;\nexport function set (one) { wasm = one }\nexport function base () { return 40 }\nexport function sum (n) { return wasm.addBase(n) }\n'
}

describe.skipIf(!SHIM_BOOTS)('a .wasm a package imports', () => {
  it('is placed beside the part under its hash, and instantiated before the code that imports it runs', async () => {
    const made = await partsOf(projectWith(app("import { sum } from 'kit'\nglobalThis.__result = sum(2)\n", KIT), { 'node_modules/kit/kit_bg.wasm': WASM }))
    expect(said(made.findings, 'problem')).toEqual([])
    expect(made.parts?.main.format).toBe('esm')
    const [file] = made.parts?.wasm ?? []
    expect(file).toMatch(/^orivon-electron\/wasm-kit_bg\.[0-9a-f]{8}\.wasm$/)
    expect(readFileSync(join(made.outDir, file as string))).toEqual(WASM)
    expect(run(made)).toBe(42)
  })

  it('reached by an import() inside a CommonJS package, as a package that loads it late does, runs when asked', async () => {
    const files = app("require('late').go(1).then((n) => { globalThis.__result = n })\n", {
      ...KIT,
      'node_modules/late/package.json': JSON.stringify({ name: 'late', version: '1.0.0', main: 'index.js' }),
      'node_modules/late/index.js': "exports.go = async (n) => (await import('kit')).sum(n)\n"
    })
    const made = await partsOf(projectWith(files, { 'node_modules/kit/kit_bg.wasm': WASM }))
    expect(said(made.findings, 'problem')).toEqual([])
    expect(run(made)).toBe(41)
  })

  it('that is no WebAssembly is a warning, and what imports it throws when it runs', async () => {
    const files = app("import('kit').catch((error) => { globalThis.__result = error.message })\n", KIT)
    const made = await partsOf(projectWith(files, { 'node_modules/kit/kit_bg.wasm': Buffer.from('no') }))
    expect(said(made.findings, 'problem')).toEqual([])
    expect(said(made.findings, 'warning')[0]?.file).toBe('node_modules/kit/kit_bg.wasm:1')
    expect(run(made)).toBe(words.electronWasmThrows('node_modules/kit/kit_bg.wasm'))
  })
})
