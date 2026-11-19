import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createOfficialRegistry, OFFICIAL_MODULE_SHA256, OFFICIAL_MODULES, parseStandardCode, satisfiesCode
} from '@orivon/standards'
import { CODE_META } from '@orivon/standards/codes'
import compat from '@orivon/standards/compat' with { type: 'json' }
import { hostingsOf } from './consumer/compat.ts'
import { runVectors } from './consumer/conformance.ts'
import { resolve } from './consumer/codes.ts'
import { readModule } from './consumer/validate.ts'

const NAMES = join(import.meta.dirname, '..', 'src', 'official', 'names-0-3.json')

describe('the official modules', () => {
  it('are all taken by the registry, which validates each, and pinned by hash', () => {
    const registry = createOfficialRegistry()
    expect(OFFICIAL_MODULES.length).toBeGreaterThanOrEqual(33)
    expect(registry.list().map((module) => module.code).sort()).toEqual(OFFICIAL_MODULES.map((module) => module.code).sort())
    expect(Object.keys(OFFICIAL_MODULE_SHA256).sort()).toEqual(OFFICIAL_MODULES.map((module) => module.code).sort())
  })

  it('agree with the generated metadata on every function, group flag and stream', () => {
    const registry = createOfficialRegistry()
    expect(Object.keys(CODE_META).sort()).toEqual(OFFICIAL_MODULES.map((module) => module.code).sort())
    for (const module of OFFICIAL_MODULES) {
      const meta = CODE_META[module.code as keyof typeof CODE_META]
      expect(meta.kind, module.code).toBe(module.kind)
      expect(Object.keys(meta.functions), module.code).toEqual(Object.keys(module.functions))
      for (const [name, spec] of Object.entries(module.functions)) {
        const fn = (meta.functions as Record<string, { group: string, deadlineMs: number, coreAnswered: boolean, browserOnly: boolean, stream: boolean }>)[name]
        expect(fn, `${module.code}.${name}`).toEqual({
          group: spec.group,
          deadlineMs: spec.deadlineMs,
          coreAnswered: registry.isCoreAnswered(module.code, spec.group),
          browserOnly: registry.isBrowserOnly(module.code, spec.group),
          stream: spec.result.kind === 'stream'
        })
      }
    }
  })

  it('are the codes the newest compatibility entry lists', () => {
    const newest = compat.entries.at(-1)
    expect(newest?.officialCodes).toEqual(OFFICIAL_MODULES.map((module) => module.code).sort())
    expect(newest?.runnable['name-resolution']).toEqual(['page', 'component'])
  })

  it('answer which hostings a type runs, and none for a type Orivon does not know', () => {
    expect(hostingsOf('name-resolution')).toEqual(['page', 'component'])
    expect(hostingsOf('web3-score')).toEqual(['data'])
    expect(hostingsOf('telepathy')).toEqual([])
  })
})

describe('the grammar of codes', () => {
  it('is the browser\'s own: a code parses, and a provided code serves the one it names', () => {
    expect(parseStandardCode('NAMES_0_3')).toEqual({ name: 'NAMES', major: 0, minor: 3 })
    expect(satisfiesCode('NAMES_0_3', 'NAMES_0_3')).toBe(true)
    expect(satisfiesCode('NAMES_0_3', 'NAMES_0_2')).toBe(false)
  })
})

describe('what the README shows', () => {
  it('is, in each example, the file under tests/consumer/ that typecheck compiles', async () => {
    const readme = await readFile(join(import.meta.dirname, '..', 'README.md'), 'utf8')
    const examples = [...readme.matchAll(/```ts\n([\s\S]*?)```/g)].map((match) => match[1])
    const files = await Promise.all(['validate.ts', 'conformance.ts', 'codes.ts'].map((name) => readFile(join(import.meta.dirname, 'consumer', name), 'utf8')))
    expect(examples).toEqual(files.map((file) => file.replace(/\n\/\/ @ts-expect-error[\s\S]*$/, '')))
  })

  it('validates a module, and names where a broken one is wrong', async () => {
    const text = await readFile(NAMES, 'utf8')
    expect(readModule(text)).toMatchObject({ code: 'NAMES_0_3', kind: 'name-resolution' })
    const broken = JSON.parse(text) as { functions: { resolve: { deadlineMs: number } } }
    broken.functions.resolve.deadlineMs = 9_999_999
    const problems = readModule(JSON.stringify(broken))
    expect(Array.isArray(problems)).toBe(true)
    expect((problems as readonly string[]).join('\n')).toContain('resolve')
  })

  it('runs the official vectors of a code against an implementation, leaving the live ones out', async () => {
    const refuse = (name: string): Promise<never> => Promise.reject(Object.assign(new Error(`${name} is not a name`), { code: 'invalid' }))
    const report = await runVectors('NAMES_0_3', { resolve: (name) => (typeof name === 'string' && /^[a-z0-9.-]+$/.test(name) ? resolve(name) : refuse(String(name))) })
    expect(report).toEqual({ passed: 1, answered: 0, ran: 1, skipped: 1, failed: [] })
    expect(await runVectors('NOT_A_CODE_0_1', {})).toBeUndefined()
  })

  it('reports a failure when the implementation answers what the standard refuses', async () => {
    const report = await runVectors('NAMES_0_3', { resolve: () => resolve('x') })
    expect(report?.passed).toBe(0)
    expect(report?.failed).toEqual([{ fn: 'resolve', reason: expect.any(String) }])
  })
})
