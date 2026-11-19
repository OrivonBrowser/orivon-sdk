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

describe('isCodeFile', () => {
  it('reads source and skips a snapshot or a WIT file', () => {
    expect(['a.ts', 'a.mjs', 'a.d.ts'].every(isCodeFile)).toBe(true)
    expect(['surface.txt', 'x.wit', 'x.json'].some(isCodeFile)).toBe(false)
  })
})
