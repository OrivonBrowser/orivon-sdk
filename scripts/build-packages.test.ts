import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { relocateReferences, rewriteSpecifiers } from './build-packages.ts'
import { makeTree, removeTrees } from './fixture.ts'

afterEach(removeTrees)

describe('rewriteSpecifiers', () => {
  it('spells every relative .ts specifier of a declaration file as .js, in each form the compiler writes', () => {
    const text = [
      "export * from './src/index.ts';",
      "export { a } from '../a/b.ts';",
      "import { type Json } from './validate-support.ts';",
      "import './effects.ts';",
      'type T = import("./x.ts").T;',
      "type U = typeof import('./y.ts');"
    ].join('\n')
    expect(rewriteSpecifiers(text).split('\n')).toEqual([
      "export * from './src/index.js';",
      "export { a } from '../a/b.js';",
      "import { type Json } from './validate-support.js';",
      "import './effects.js';",
      'type T = import("./x.js").T;',
      "type U = typeof import('./y.js');"
    ])
  })

  it('leaves a bare specifier, a .js specifier, a .d.ts specifier and a string that is not an import as it is', () => {
    const text = [
      "import type { A } from '@orivon/contracts';",
      "import { b } from './b.js';",
      "export * from './globals.d.ts';",
      "export declare const note = 'see ./readme.ts for more';"
    ].join('\n')
    expect(rewriteSpecifiers(text)).toBe(text)
  })

  it('is its own fixed point', () => {
    const once = rewriteSpecifiers("export * from './a.ts'; export * from './b.ts';")
    expect(rewriteSpecifiers(once)).toBe(once)
  })
})

describe('relocateReferences', () => {
  it('copies the target of a kept reference beside the declaration file and points the reference at the copy', async () => {
    const root = await makeTree({ 'packages/p/globals.d.ts': 'declare const g: 1\n' })
    mkdirSync(join(root, 'dist', 'p'), { recursive: true })
    const file = join(root, 'dist', 'p', 'index.d.ts')
    const text = '/// <reference path="../../packages/p/globals.d.ts" preserve="true" />\nexport {};\n'
    writeFileSync(file, text)
    expect(relocateReferences(file, text)).toBe('/// <reference path="./globals.d.ts" preserve="true" />\nexport {};\n')
    expect(readFileSync(join(root, 'dist', 'p', 'globals.d.ts'), 'utf8')).toBe('declare const g: 1\n')
  })

  it('leaves a reference whose target does not exist, and one that was not marked to be kept', async () => {
    const root = await makeTree({})
    const file = join(root, 'index.d.ts')
    const missing = '/// <reference path="./nowhere.d.ts" preserve="true" />\n'
    expect(relocateReferences(file, missing)).toBe(missing)
    const plain = '/// <reference path="./globals.d.ts" />\n'
    expect(relocateReferences(file, plain)).toBe(plain)
  })
})
