import { describe, expect, it } from 'vitest'
import { applyTransforms, jsonAttributes, tsSpecifiers } from './transform.ts'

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

  it('changes nothing in a comment, a string or a statement that is not an import', () => {
    const same = [
      "// import { a } from './a.js'",
      " * export { b } from './b.js'",
      "const note = \"import x from './x.js'\"",
      "const lazy = import('./lazy.js')",
      "import './side-effect.js'",
      "export const x = 1 // from './x.js'",
      ''
    ].join('\n')
    expect(tsSpecifiers(same)).toBe(same)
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

  it('is idempotent', () => {
    const once = jsonAttributes("import data from './data.json'\n")
    expect(jsonAttributes(once)).toBe(once)
  })
})

describe('applyTransforms', () => {
  it('applies each named transform in order and none for an empty list', () => {
    const before = "import a from './a.js'\nimport d from './d.json'\n"
    expect(applyTransforms(before, [])).toBe(before)
    expect(applyTransforms(before, ['tsSpecifiers', 'jsonAttributes'])).toBe("import a from './a.ts'\nimport d from './d.json' with { type: 'json' }\n")
  })
})
