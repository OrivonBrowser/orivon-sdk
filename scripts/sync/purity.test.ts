import { describe, expect, it } from 'vitest'
import { describeViolation, isCodeFile, purityViolations, specifiersOf, whyNotAllowed } from './purity.ts'

describe('specifiersOf', () => {
  it('finds from clauses, side-effect imports, dynamic imports and require, with their lines', () => {
    const text = [
      "import type { A } from './a.ts'",
      'export {',
      '  b',
      "} from './b.ts'",
      "import './side.ts'",
      "const lazy = import('./lazy.ts')",
      "const old = require('fs')",
      'const computed = import(name)'
    ].join('\n')
    expect(specifiersOf(text)).toEqual([
      { specifier: './a.ts', line: 1 },
      { specifier: './b.ts', line: 4 },
      { specifier: './side.ts', line: 5 },
      { specifier: './lazy.ts', line: 6 },
      { specifier: 'fs', line: 7 },
      { specifier: '<computed>', line: 8 }
    ])
  })

  it('finds an import inside a template substitution, an import type and the forms a shape-matching reader misses', () => {
    const text = [
      "import {",
      '  a',
      "} from './multi.ts'",
      "import './side.ts'",
      "const lazy = import('./lazy.ts')",
      "const t = `${await import('node:fs')}`",
      "import x = require('./required.ts')",
      "type T = typeof import('./typed.ts')",
      "export * as ns from './ns.ts'",
      "import type { B } from './b.ts'",
      'const r = require(`./tpl.ts`)'
    ].join('\n')
    expect(specifiersOf(text)).toEqual([
      { specifier: './multi.ts', line: 3 },
      { specifier: './side.ts', line: 4 },
      { specifier: './lazy.ts', line: 5 },
      { specifier: 'node:fs', line: 6 },
      { specifier: './required.ts', line: 7 },
      { specifier: './typed.ts', line: 8 },
      { specifier: './ns.ts', line: 9 },
      { specifier: './b.ts', line: 10 },
      { specifier: './tpl.ts', line: 11 }
    ])
  })

  it('reads the code after a regular expression that holds a comment opener', () => {
    expect(specifiersOf("const r = /[/*]/\nconst lazy = import('node:fs')\n")).toEqual([{ specifier: 'node:fs', line: 2 }])
    expect(specifiersOf("const r = /[/*]/\nimport x from 'electron'\n")).toEqual([{ specifier: 'electron', line: 2 }])
  })

  it('finds the path and types directives of a triple-slash reference, and not lib or one below the first statement', () => {
    const text = [
      '/// <reference path="../../x" />',
      '/// <reference path="sibling.d.ts" />',
      '/// <reference types="node" />',
      '/// <reference lib="dom" />',
      "import a from './a.ts'",
      '/// <reference path="../late" />',
      ''
    ].join('\n')
    expect(specifiersOf(text)).toEqual([
      { specifier: '../../x', line: 1 },
      { specifier: './sibling.d.ts', line: 2 },
      { specifier: 'node', line: 3 },
      { specifier: './a.ts', line: 5 }
    ])
  })

  it('ignores an unstarred block comment, a template literal and a string that quote an import', () => {
    const text = [
      '/*',
      "import x from 'node:fs'",
      "export { y } from 'electron'",
      '*/',
      'const t = `',
      "import z from 'node:os'",
      "const w = require('node:net')",
      '`',
      "const s = 'import q from \"node:dns\"'"
    ].join('\n')
    expect(specifiersOf(text)).toEqual([])
  })

  it('ignores a comment, a string that quotes an import, import.meta and a property named from', () => {
    const text = [
      "// import x from 'node:fs'",
      "/* export { y } from 'electron' */",
      "const note = \"import z from 'node:os'\"",
      'const here = import.meta.url',
      "const o = { from: 'x', import: 'y' }",
      "const re = /['\"]/",
      "export const ok = 1"
    ].join('\n')
    expect(specifiersOf(text)).toEqual([])
  })

  it('keeps line numbers across a block comment, a template literal and a quote inside a regular expression', () => {
    const text = "/* one\ntwo */\nconst t = `a\nb`\nconst re = /['\"]/\nimport x from './x.ts'\n"
    expect(specifiersOf(text)).toEqual([{ specifier: './x.ts', line: 6 }])
  })
})

describe('whyNotAllowed', () => {
  it('allows a sibling .ts or .json and a file below the same package', () => {
    expect(whyNotAllowed('packages/contracts/src/a.ts', './b.ts', 'contracts')).toBeUndefined()
    expect(whyNotAllowed('packages/standards/src/official/index.ts', './floors.json', 'standards')).toBeUndefined()
    expect(whyNotAllowed('packages/standards/src/decoders/h.ts', '../canonical-json.ts', 'standards')).toBeUndefined()
  })

  it('allows @orivon/contracts everywhere but inside contracts', () => {
    expect(whyNotAllowed('packages/standards/src/a.ts', '@orivon/contracts', 'standards')).toBeUndefined()
    expect(whyNotAllowed('packages/contracts/src/a.ts', '@orivon/contracts', 'contracts')).toContain('the package itself')
  })

  it('lets a plain JavaScript file import the .js files beside it, and nothing else', () => {
    const file = 'packages/sdk/src/synced-store/listing-schema.js'
    expect(whyNotAllowed(file, './address.js', 'sdk')).toBeUndefined()
    expect(whyNotAllowed(file, '../synced-store/rules.js', 'sdk')).toBeUndefined()
    expect(whyNotAllowed(file, '../synced/bytes.ts', 'sdk')).toBe('is not a .js file beside the importing one')
    expect(whyNotAllowed(file, './address.ts', 'sdk')).toBe('is not a .js file beside the importing one')
    expect(whyNotAllowed(file, './data.json', 'sdk')).toBe('is not a .js file beside the importing one')
    expect(whyNotAllowed(file, '../../../standards/src/a.js', 'sdk')).toBe('leaves packages/sdk/')
    expect(whyNotAllowed(file, '@orivon/contracts', 'sdk')).toContain('outside the package')
    expect(whyNotAllowed(file, 'node:fs', 'sdk')).toContain('outside the package')
    expect(whyNotAllowed('packages/sdk/src/a.ts', '@orivon/contracts', 'sdk')).toBeUndefined()
    expect(purityViolations(file, "import { a } from './address.js'\nimport { b } from '../other/b.js'\n", 'sdk').map((violation) => violation.line)).toEqual([2])
  })

  it('refuses a path out of the package, a wrong extension and every other module', () => {
    expect(whyNotAllowed('packages/standards/src/a.ts', '../../contracts/src/index.ts', 'standards')).toBe('leaves packages/standards/')
    expect(whyNotAllowed('packages/contracts/src/a.ts', './b.js', 'contracts')).toBe('is not a .ts or .json file')
    expect(whyNotAllowed('packages/contracts/src/a.ts', 'node:fs', 'contracts')).toContain('outside the package')
    expect(whyNotAllowed('packages/contracts/src/a.ts', 'electron', 'contracts')).toContain('outside the package')
    expect(whyNotAllowed('packages/standards/src/a.ts', '@orivon/standards', 'standards')).toContain('outside the package')
    expect(whyNotAllowed('packages/standards/src/a.ts', '@orivon/contracts/src/x.ts', 'standards')).toContain('outside the package')
    expect(whyNotAllowed('packages/contracts/src/a.ts', '<computed>', 'contracts')).toBe('is a computed module name')
  })
})

describe('purityViolations', () => {
  it('is empty for a file of siblings and names file, line and specifier for each breach', () => {
    expect(purityViolations('packages/contracts/src/a.ts', "import type { B } from './b.ts'\n", 'contracts')).toEqual([])
    const found = purityViolations('packages/contracts/src/a.ts', "import type { B } from './b.ts'\nimport fs from 'node:fs'\n", 'contracts')
    expect(found).toHaveLength(1)
    expect(describeViolation(found[0]!)).toBe(
      'packages/contracts/src/a.ts:2: imports "node:fs", which is a module outside the package (a node: module, a third-party package or another @orivon package)'
    )
  })
})

describe('purityViolations: what the parser sees that a text reader does not', () => {
  const pkg = 'contracts'
  const file = 'packages/contracts/src/a.ts'

  it('names a triple-slash reference that leaves the package, and one that names a package', () => {
    expect(purityViolations(file, '/// <reference path="../../x" />\n', pkg).map((found) => found.why)).toEqual(['leaves packages/contracts/'])
    expect(purityViolations(file, '/// <reference types="node" />\n', pkg)).toEqual([expect.objectContaining({ specifier: 'node', line: 1 })])
    expect(purityViolations(file, '/// <reference path="./b.d.ts" />\n', pkg)).toEqual([])
  })

  it('names a dynamic import that follows a regular expression holding a comment opener', () => {
    expect(purityViolations(file, "const r = /[/*]/\nconst lazy = import('node:fs')\n", pkg)).toEqual([expect.objectContaining({ specifier: 'node:fs', line: 2 })])
  })

  it('names a computed import and an import inside a template substitution', () => {
    const found = purityViolations(file, "const t = `${require('node:fs')}`\nconst x = import(name)\n", pkg)
    expect(found.map((violation) => violation.specifier)).toEqual(['node:fs', '<computed>'])
  })
})

describe('isCodeFile', () => {
  it('reads source and skips a snapshot or a WIT file', () => {
    expect(['a.ts', 'a.mjs', 'a.d.ts'].every(isCodeFile)).toBe(true)
    expect(['surface.txt', 'x.wit', 'x.json'].some(isCodeFile)).toBe(false)
  })
})
