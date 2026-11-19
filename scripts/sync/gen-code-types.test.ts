import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { StandardModule } from '../../packages/standards/src/module-format.ts'
import type { TypeSpec } from '../../packages/standards/src/type-spec.ts'
import { REPO_ROOT } from '../lib.ts'
import { generateCodeTypes, OFFICIAL_DIR, parseModule, quote, renderCodeMeta, renderCodeType, renderType } from './gen-code-types.ts'
import { MODULE_NAMES, MODULE_STREAM } from './orivon-fixture.ts'
import { SyncError } from './sync-error.ts'

const render = (spec: TypeSpec): string => renderType(spec, 0, 'T')

function failureOf (run: () => unknown): string {
  try {
    run()
  } catch (error) {
    if (error instanceof SyncError) return error.message
    throw error
  }
  return 'no failure'
}

describe('renderType', () => {
  it('names the TypeScript each kind stands for', () => {
    expect(render({ kind: 'boolean' })).toBe('boolean')
    expect(render({ kind: 'number' })).toBe('number')
    expect(render({ kind: 'integer', min: 0, max: 5 })).toBe('number')
    expect(render({ kind: 'string', maxLength: 5 })).toBe('string')
    expect(render({ kind: 'string', maxLength: 66, format: 'quantity' })).toBe('string')
    expect(render({ kind: 'bytes', maxBytes: 5 })).toBe('Uint8Array')
    expect(render({ kind: 'enum', values: ['a', 'b'] })).toBe("'a' | 'b'")
    expect(render({ kind: 'nullable', of: { kind: 'string', maxLength: 5 } })).toBe('string | null')
  })

  it('writes an enum value as a single-quoted literal that escapes what would end it', () => {
    expect(quote("it's")).toBe("'it\\'s'")
    expect(quote('a\\b')).toBe("'a\\\\b'")
    expect(quote('say "x"')).toBe("'say \"x\"'")
    expect(quote('a\nb')).toBe("'a\\nb'")
    expect(render({ kind: 'enum', values: ["it's"] })).toBe("'it\\'s'")
  })

  it('writes an array as readonly, in parentheses when its items are a union or another array', () => {
    const string: TypeSpec = { kind: 'string', maxLength: 5 }
    expect(render({ kind: 'array', items: string, maxItems: 2 })).toBe('readonly string[]')
    expect(render({ kind: 'array', items: { kind: 'array', items: string, maxItems: 2 }, maxItems: 2 })).toBe('readonly (readonly string[])[]')
    expect(render({ kind: 'array', items: { kind: 'nullable', of: string }, maxItems: 2 })).toBe('readonly (string | null)[]')
    expect(render({ kind: 'array', items: { kind: 'enum', values: ['a', 'b'] }, maxItems: 2 })).toBe("readonly ('a' | 'b')[]")
    expect(render({ kind: 'nullable', of: { kind: 'array', items: string, maxItems: 2 } })).toBe('readonly string[] | null')
  })

  it('marks the optional fields of an object with a question mark, keeping the order of the fields', () => {
    const spec: TypeSpec = { kind: 'object', fields: { b: { kind: 'boolean' }, a: { kind: 'number' } }, optional: ['b'] }
    expect(render(spec)).toBe('{ b?: boolean, a: number }')
  })

  it('breaks an object over one line a field at a time, and keeps an array of objects readable', () => {
    const long: TypeSpec = { kind: 'object', fields: Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`field${String(index)}`, { kind: 'string', maxLength: 5 }])) }
    expect(render(long)).toBe(`{\n${Array.from({ length: 12 }, (_, index) => `  field${String(index)}: string`).join('\n')}\n}`)
    const nested: TypeSpec = { kind: 'object', fields: { items: { kind: 'array', items: long, maxItems: 2 } } }
    expect(render(nested).split('\n').slice(0, 3)).toEqual(['{', '  items: readonly {', '    field0: string'])
  })

  it('refuses a kind it does not know, naming where in which module', () => {
    const odd = { kind: 'object', fields: { x: { kind: 'decimal' } } } as unknown as TypeSpec
    expect(failureOf(() => renderType(odd, 0, 'NAMES_0_3.resolve.result'))).toBe(
      'NAMES_0_3.resolve.result.fields.x: unknown type kind "decimal": the generator in scripts/sync/ has to learn it'
    )
  })
})

describe('renderCodeType and renderCodeMeta', () => {
  it('writes a function with its arguments as a labelled tuple, an optional one marked, and its result', () => {
    expect(renderCodeType(MODULE_NAMES)).toBe([
      '  NAMES_0_1: {',
      '    resolve: {',
      '      args: [name: string]',
      '      result: { owner: string | null, kind: \'ipfs\' | \'https\', note?: string }',
      '    }',
      '  }'
    ].join('\n'))
  })

  it('writes a function that streams with `stream` holding item and final, and no `result`', () => {
    expect(renderCodeType(MODULE_STREAM)).toBe([
      '  ASK_0_1: {',
      '    ask: {',
      '      args: [question: string, limit?: number]',
      '      stream: { item: string, final: { done: boolean } }',
      '    }',
      '  }'
    ].join('\n'))
  })

  it('writes the metadata of each function on one line, in the module\'s order', () => {
    expect(renderCodeMeta(MODULE_NAMES)).toBe([
      '  NAMES_0_1: {',
      "    kind: 'name-resolution',",
      '    functions: {',
      "      resolve: { group: 'resolve', deadlineMs: 30000, coreAnswered: false, browserOnly: false, stream: false }",
      '    }',
      '  }'
    ].join('\n'))
    expect(renderCodeMeta(MODULE_STREAM)).toContain('stream: true }')
  })

  it('says a function is coreAnswered or browserOnly when its group or its whole code says so', () => {
    const grouped = { ...MODULE_NAMES, groups: { resolve: { ...MODULE_NAMES.groups['resolve']!, coreAnswered: true } } } as StandardModule
    expect(renderCodeMeta(grouped)).toContain('coreAnswered: true, browserOnly: false')
    const whole = { ...MODULE_NAMES, browserOnly: true } as StandardModule
    expect(renderCodeMeta(whole)).toContain('coreAnswered: false, browserOnly: true')
    const code = { ...MODULE_NAMES, coreAnswered: true } as StandardModule
    expect(renderCodeMeta(code)).toContain('coreAnswered: true, browserOnly: false')
  })
})

describe('generateCodeTypes', () => {
  const text = generateCodeTypes([MODULE_NAMES, MODULE_STREAM])

  it('opens with a line naming the generator and saying not to edit, then Codes and CODE_META with the codes sorted', () => {
    expect(text.split('\n')[0]).toBe('// Generated by scripts/sync/gen-code-types.ts from packages/standards/src/official/*.json. Do not edit: run npm run sync.')
    expect(text.indexOf('export interface Codes {')).toBeLessThan(text.indexOf('export const CODE_META = {'))
    expect(text.indexOf('  ASK_0_1: {')).toBeLessThan(text.indexOf('  NAMES_0_1: {'))
    expect(text.lastIndexOf('  ASK_0_1: {')).toBeLessThan(text.lastIndexOf('  NAMES_0_1: {'))
    expect(text.endsWith('} as const\n')).toBe(true)
  })

  it('is the same bytes for the same modules, whatever order they come in', () => {
    expect(generateCodeTypes([MODULE_STREAM, MODULE_NAMES])).toBe(text)
    expect(generateCodeTypes([MODULE_NAMES, MODULE_STREAM])).toBe(text)
  })

  it('refuses two modules for one code', () => {
    expect(failureOf(() => generateCodeTypes([MODULE_NAMES, MODULE_NAMES]))).toBe('two official modules define NAMES_0_1')
  })
})

describe('parseModule', () => {
  it('reads a module, and says what is wrong with a file that is not one', () => {
    expect(parseModule(JSON.stringify(MODULE_NAMES), 'a.json').code).toBe('NAMES_0_1')
    expect(failureOf(() => parseModule('{', 'a.json'))).toBe('a.json is not valid JSON')
    expect(failureOf(() => parseModule(JSON.stringify({ ...MODULE_NAMES, format: 'orivon-standard/2' }), 'a.json'))).toContain('a.json is not an orivon-standard/1 module')
    expect(failureOf(() => parseModule('[]', 'a.json'))).toContain('a.json is not an orivon-standard/1 module')
    expect(failureOf(() => parseModule(JSON.stringify({ ...MODULE_NAMES, functions: [] }), 'a.json'))).toContain('a.json is not an orivon-standard/1 module')
  })
})

// Each snippet is the types written for one real official code, kept as it was reviewed. A sync that changes a
// module changes its snippet's source, so this fails then: read the new types, and if they are right, write the
// file again with `node scripts/sync/gen-code-types.ts --print <CODE>`.
describe('the types of the official codes, frozen', () => {
  const FILES: Record<string, string> = { NAMES_0_3: 'names-0-3.json', ETH_NET_0_1: 'eth-net-0-1.json', LLM_0_1: 'llm-0-1.json' }

  it.each(Object.entries(FILES))('%s', async (code, file) => {
    const module = parseModule(await readFile(join(REPO_ROOT, OFFICIAL_DIR, file), 'utf8'), file)
    const expected = await readFile(join(REPO_ROOT, 'scripts/sync/tests/frozen', `${code}.txt`), 'utf8')
    const rewrite = `the generated types of ${code} changed: review them, then rewrite scripts/sync/tests/frozen/${code}.txt with node scripts/sync/gen-code-types.ts --print ${code}`
    expect(`${renderCodeType(module)}\n${renderCodeMeta(module)}\n`, rewrite).toBe(expected)
  })

  it('covers an object with a nullable and an enum, a byte string and an integer, and a stream', async () => {
    const [names, eth, llm] = await Promise.all(['NAMES_0_3', 'ETH_NET_0_1', 'LLM_0_1'].map((code) => readFile(join(REPO_ROOT, 'scripts/sync/tests/frozen', `${code}.txt`), 'utf8')))
    expect(names).toContain('ownerDefault: { type: string, value: string } | null')
    expect(names).toContain("type: 'contentHash' | 'ipfs'")
    expect(eth).toContain('result: Uint8Array')
    expect(eth).toContain('chainId: {\n      args: []\n      result: number')
    expect(eth).toContain('reward: readonly (readonly string[])[] | null')
    expect(llm).toContain('stream: {\n        item: {')
    expect(llm).toContain("stopReason: 'end' | 'tool' | 'length' | 'refused' | 'cancelled'")
  })
})
