import { describe, expect, it } from 'vitest'
import { MANIFEST } from './manifest.ts'
import { applyTransforms, contractsPackage, jsonAttributes, policySibling, standardCodeSibling, tsSpecifiers } from './transform.ts'
import type { TransformContext } from './transform.ts'

const STANDARDS: TransformContext = { from: 'src/standards/x.ts', to: 'packages/standards/src/x.ts' }
const POLICY: TransformContext = { from: 'src/broker/policy/x.ts', to: 'packages/standards/src/x.ts' }

describe('tsSpecifiers', () => {
  it('rewrites the specifier of an import, a type import and an export from', () => {
    const before = [
      "import { a } from './a.js'",
      "import type { B } from './sub/b.js'",
      "export type { C } from './c.js'",
      "export * from './d.js'",
      'import e from "./e.js"'
    ].join('\n')
    expect(tsSpecifiers(before)).toBe([
      "import { a } from './a.ts'",
      "import type { B } from './sub/b.ts'",
      "export type { C } from './c.ts'",
      "export * from './d.ts'",
      'import e from "./e.ts"'
    ].join('\n'))
  })

  it('rewrites the closing line of a multi-line list', () => {
    const before = 'import type {\n  A,\n  B\n} from \'./handles.js\'\n'
    expect(tsSpecifiers(before)).toBe('import type {\n  A,\n  B\n} from \'./handles.ts\'\n')
  })

  it('rewrites a parent-relative specifier and leaves a package, a node: module and a .json alone', () => {
    const same = "import { x } from '@orivon/contracts'\nimport fs from 'node:fs'\nimport data from './d.json'\nimport z from './z.mjs'\n"
    expect(tsSpecifiers(same)).toBe(same)
    expect(tsSpecifiers("import { y } from '../y.js'\n")).toBe("import { y } from '../y.ts'\n")
  })

  it('rewrites a side-effect import, a dynamic import and an import type, which a shape-matching reader misses', () => {
    const before = [
      "import './side-effect.js'",
      "const lazy = import('./lazy.js')",
      "type T = typeof import('./typed.js')",
      "import x = require('./required.js')",
      ''
    ].join('\n')
    expect(tsSpecifiers(before)).toBe([
      "import './side-effect.ts'",
      "const lazy = import('./lazy.ts')",
      "type T = typeof import('./typed.ts')",
      "import x = require('./required.ts')",
      ''
    ].join('\n'))
  })

  it('changes nothing in a comment, a string, a template literal or a statement that is not an import', () => {
    const same = [
      "// import { a } from './a.js'",
      "/*",
      "import { b } from './b.js'",
      " export { c } from './c.js'",
      '*/',
      "const note = \"import x from './x.js'\"",
      "const text = `",
      "import y from './y.js'",
      "export * from './z.js'",
      '`',
      "export const x = 1 // from './x.js'",
      "const o = { from: './o.js' }",
      ''
    ].join('\n')
    expect(tsSpecifiers(same)).toBe(same)
  })

  it('reads the code after a regular expression that holds a comment opener, a quote or a bracket', () => {
    expect(tsSpecifiers("const r = /[/*]/\nimport a from './a.js'\nconst q = /['\"]/\nimport b from './b.js'\n")).toBe(
      "const r = /[/*]/\nimport a from './a.ts'\nconst q = /['\"]/\nimport b from './b.ts'\n"
    )
  })

  it('rewrites an import inside a template substitution, and keeps the quote style', () => {
    expect(tsSpecifiers("const t = `${await import('./a.js')}`\nimport \"./b.js\"\n")).toBe("const t = `${await import('./a.ts')}`\nimport \"./b.ts\"\n")
  })

  it('is idempotent and keeps every other byte, line ending and trailing space', () => {
    const before = "import { a } from './a.js'  \r\nconst x = 1 \n"
    const once = tsSpecifiers(before)
    expect(once).toBe("import { a } from './a.ts'  \r\nconst x = 1 \n")
    expect(tsSpecifiers(once)).toBe(once)
  })
})

describe('jsonAttributes', () => {
  it('adds the attribute to a JSON import with and without a semicolon', () => {
    expect(jsonAttributes("import data from './data.json'\n")).toBe("import data from './data.json' with { type: 'json' }\n")
    expect(jsonAttributes('import data from "./sub/d.json";\n')).toBe('import data from "./sub/d.json" with { type: \'json\' };\n')
  })

  it('adds it to a side-effect import and an export from', () => {
    expect(jsonAttributes("import './data.json'\n")).toBe("import './data.json' with { type: 'json' }\n")
    expect(jsonAttributes("export { default } from './d.json'\n")).toBe("export { default } from './d.json' with { type: 'json' }\n")
  })

  it('leaves an import that has the attribute, a non-JSON import and a comment alone', () => {
    const same = [
      "import a from './a.json' with { type: 'json' }",
      "import b from './b.json'  with { type: 'json' };",
      "import c from './c.ts'",
      "// import d from './d.json'",
      ''
    ].join('\n')
    expect(jsonAttributes(same)).toBe(same)
  })

  it('leaves a dynamic import, a template literal and an unstarred block comment alone', () => {
    const same = [
      "const lazy = import('./lazy.json')",
      "/*",
      "import d from './d.json'",
      '*/',
      "const t = `",
      "import e from './e.json'",
      '`',
      ''
    ].join('\n')
    expect(jsonAttributes(same)).toBe(same)
  })

  it('is idempotent', () => {
    const once = jsonAttributes("import data from './data.json'\n")
    expect(jsonAttributes(once)).toBe(once)
  })
})

describe('contractsPackage', () => {
  it('names the contracts package for the index, wherever the file sits, in imports and exports', () => {
    expect(contractsPackage([
      "import { USE_LIMITS } from '../contracts/index.js'",
      "export type { X } from '../contracts/index.js'",
      'import type { Y } from "../contracts/index.js"',
      "type Z = import('../contracts/index.js').Z",
      ''
    ].join('\n'), STANDARDS)).toBe([
      "import { USE_LIMITS } from '@orivon/contracts'",
      "export type { X } from '@orivon/contracts'",
      'import type { Y } from "@orivon/contracts"',
      "type Z = import('@orivon/contracts').Z",
      ''
    ].join('\n'))
    expect(contractsPackage("import type { Section } from '../../contracts/index.js'\n", POLICY)).toBe("import type { Section } from '@orivon/contracts'\n")
    expect(contractsPackage("import { a } from '../../contracts/index.js'\n", { from: 'src/standards/deep/x.ts', to: 'packages/standards/src/deep/x.ts' })).toBe("import { a } from '@orivon/contracts'\n")
  })

  it('maps the same file to the same package from two depths, and leaves a specifier that resolves anywhere else for the gate', () => {
    expect(contractsPackage("import { a } from '../contracts/index.js'\n", STANDARDS)).toBe("import { a } from '@orivon/contracts'\n")
    expect(contractsPackage("import { a } from '../../contracts/index.js'\n", POLICY)).toBe("import { a } from '@orivon/contracts'\n")
    const elsewhere = [
      "import { a } from '../../contracts/index.js'",
      "import { b } from '../contracts/index.js'"
    ]
    expect(contractsPackage(elsewhere[0] as string, STANDARDS)).toBe(elsewhere[0])
    expect(contractsPackage(elsewhere[1] as string, { from: 'src/standards/decoders/x.ts', to: 'packages/standards/src/decoders/x.ts' })).toBe(elsewhere[1])
    expect(contractsPackage(elsewhere[1] as string, POLICY)).toBe(elsewhere[1])
  })

  it('reaches the closing line of a multi-line list', () => {
    expect(contractsPackage("import type {\n  A,\n  B\n} from '../contracts/index.js'\n", STANDARDS)).toBe("import type {\n  A,\n  B\n} from '@orivon/contracts'\n")
  })

  it('leaves another contracts file, a sibling, a comment, a template and a string alone', () => {
    const same = [
      "import { a } from '../contracts/limits.js'",
      "import { b } from './contracts/index.js'",
      "import { c } from '../contracts/index.ts'",
      "// import { d } from '../contracts/index.js'",
      "const note = \"import x from '../contracts/index.js'\"",
      "const t = `",
      "import y from '../contracts/index.js'",
      '`',
      ''
    ].join('\n')
    expect(contractsPackage(same, STANDARDS)).toBe(same)
  })

  it('is idempotent', () => {
    const once = contractsPackage("import { a } from '../contracts/index.js'\n", STANDARDS)
    expect(contractsPackage(once, STANDARDS)).toBe(once)
  })
})

describe('standardCodeSibling', () => {
  it('turns the broker policy path into a sibling .ts, whatever else the statement lists', () => {
    expect(standardCodeSibling("import { isGroupId, parseStandardCode } from '../broker/policy/standard-code.js'\n", STANDARDS)).toBe("import { isGroupId, parseStandardCode } from './standard-code.ts'\n")
    expect(standardCodeSibling("import {\n  a,\n  b\n} from '../broker/policy/standard-code.js'\n", STANDARDS)).toBe("import {\n  a,\n  b\n} from './standard-code.ts'\n")
    expect(standardCodeSibling("export { a } from '../broker/policy/standard-code.js'\n", STANDARDS)).toBe("export { a } from './standard-code.ts'\n")
  })

  it('resolves the specifier against the file, so a file one folder deeper reaches the sibling from where it will sit', () => {
    const deeper: TransformContext = { from: 'src/standards/decoders/h.ts', to: 'packages/standards/src/decoders/h.ts' }
    expect(standardCodeSibling("import { a } from '../../broker/policy/standard-code.js'\n", deeper)).toBe("import { a } from '../standard-code.ts'\n")
  })

  it('leaves another broker file, a path that resolves elsewhere, a comment and a string alone', () => {
    const same = [
      "import { a } from '../broker/policy/address.js'",
      "import { b } from '../../broker/policy/standard-code.js'",
      "// import { c } from '../broker/policy/standard-code.js'",
      "const note = \"from '../broker/policy/standard-code.js'\"",
      ''
    ].join('\n')
    expect(standardCodeSibling(same, STANDARDS)).toBe(same)
  })
})

describe('policySibling', () => {
  const SERVE: TransformContext = { from: 'src/loader/serve/path.ts', to: 'packages/sdk/src/synced/path.ts' }

  it('turns a path into the broker policy folder into a sibling, in an import, a type import and an export from', () => {
    expect(policySibling([
      "import { canonicalAssetPath } from '../../broker/policy/canonical-path.js'",
      "import type { PinRecord } from '../../broker/policy/pin.js'",
      "export { isPinnedPath } from '../../broker/policy/pin.js'",
      ''
    ].join('\n'), SERVE)).toBe([
      "import { canonicalAssetPath } from './canonical-path.js'",
      "import type { PinRecord } from './pin.js'",
      "export { isPinnedPath } from './pin.js'",
      ''
    ].join('\n'))
  })

  it('resolves the specifier against the file, so a file of another depth and the policy folder\'s own files read it right', () => {
    expect(policySibling("import { a } from '../broker/policy/address.js'\n", { from: 'src/loader/x.ts', to: 'packages/sdk/src/synced/x.ts' })).toBe("import { a } from './address.js'\n")
    expect(policySibling("import { a } from './address.js'\n", POLICY)).toBe("import { a } from './address.js'\n")
  })

  it('leaves a file of another folder, one inside a deeper folder of the policy, a comment and a string alone', () => {
    const same = [
      "import { a } from '../../contracts/index.js'",
      "import { b } from '../../broker/policy/deeper/b.js'",
      "import { c } from '../../broker/other/c.js'",
      "// import { d } from '../../broker/policy/d.js'",
      "const note = \"from '../../broker/policy/e.js'\"",
      ''
    ].join('\n')
    expect(policySibling(same, SERVE)).toBe(same)
  })

  it('is idempotent, and with the specifier transform last reads as the .ts sibling', () => {
    const once = policySibling("import { a } from '../../broker/policy/pin.js'\n", SERVE)
    expect(policySibling(once, SERVE)).toBe(once)
    expect(applyTransforms("import { a } from '../../broker/policy/pin.js'\n", ['contractsPackage', 'policySibling', 'tsSpecifiers'], SERVE)).toBe("import { a } from './pin.ts'\n")
  })
})

describe('applyTransforms', () => {
  it('turns the specifiers of a standards file into the package spelling with the manifest\'s own order', () => {
    const entry = MANIFEST.find((candidate) => candidate.from === 'src/standards/registry.ts')!
    const before = [
      "import { satisfiesCode } from '../broker/policy/standard-code.js'",
      "import { USE_LIMITS } from '../contracts/index.js'",
      "import { a } from './floors.js'",
      "import module from './official/x.json'",
      ''
    ].join('\n')
    expect(applyTransforms(before, entry.transforms, { from: entry.from, to: 'packages/standards/src/registry.ts' })).toBe([
      "import { satisfiesCode } from './standard-code.ts'",
      "import { USE_LIMITS } from '@orivon/contracts'",
      "import { a } from './floors.ts'",
      "import module from './official/x.json' with { type: 'json' }",
      ''
    ].join('\n'))
  })

  it('applies each named transform in order and none for an empty list', () => {
    const before = "import a from './a.js'\nimport d from './d.json'\n"
    expect(applyTransforms(before, [], STANDARDS)).toBe(before)
    expect(applyTransforms(before, ['tsSpecifiers', 'jsonAttributes'], STANDARDS)).toBe("import a from './a.ts'\nimport d from './d.json' with { type: 'json' }\n")
  })
})
