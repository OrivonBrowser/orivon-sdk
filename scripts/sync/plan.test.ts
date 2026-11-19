import { describe, expect, it } from 'vitest'
import { archivePaths, buildPlan, planViolations } from './plan.ts'
import type { SyncEntry } from './manifest.ts'
import { sha256 } from './source-file.ts'
import { SyncError } from './sync-error.ts'

const bytes = (text: string): Buffer => Buffer.from(text)

const FILES = new Map<string, Buffer>([
  ['src/contracts/a.ts', bytes("import type { B } from './b.js'\nexport type A = B\n")],
  ['src/contracts/b.ts', bytes('export type B = string\n')],
  ['src/contracts/README.md', bytes('docs\n')],
  ['src/contracts/tests/a.test.ts', bytes("import x from 'vitest'\n")],
  ['notes/surface.txt', bytes('== a.ts\n')]
])

const ENTRIES: readonly SyncEntry[] = [
  { from: 'src/contracts/*.ts', to: 'packages/contracts/src/', transforms: ['tsSpecifiers'] },
  { from: 'notes/surface.txt', to: 'packages/contracts/surface.txt', transforms: [] }
]

describe('buildPlan', () => {
  it('expands a glob to the files directly in its directory, transformed, with both hashes', () => {
    const plan = buildPlan(FILES, ENTRIES)
    expect(plan.map((file) => [file.from, file.to])).toEqual([
      ['src/contracts/a.ts', 'packages/contracts/src/a.ts'],
      ['src/contracts/b.ts', 'packages/contracts/src/b.ts'],
      ['notes/surface.txt', 'packages/contracts/surface.txt']
    ])
    const a = plan[0]!
    expect(a.here.toString()).toBe("import type { B } from './b.ts'\nexport type A = B\n")
    expect(a.upstreamHash).toBe(sha256(FILES.get('src/contracts/a.ts')!))
    expect(a.hereHash).toBe(sha256(a.here))
    expect(a.package).toBe('contracts')
    expect(plan[2]!.here).toBe(FILES.get('notes/surface.txt'))
  })

  it('puts a plain file under a directory target by its own name and honours an explicit package', () => {
    const plan = buildPlan(FILES, [{ from: 'notes/surface.txt', to: 'out-of-tree/', transforms: [], package: 'sdk' }])
    expect(plan.map((file) => [file.to, file.package])).toEqual([['out-of-tree/surface.txt', 'sdk']])
  })

  it('refuses a source that is missing, a glob that matches nothing and two sources for one destination', () => {
    expect(() => buildPlan(FILES, [{ from: 'src/missing.ts', to: 'packages/contracts/m.ts', transforms: [] }])).toThrow(/not in the Orivon commit/)
    expect(() => buildPlan(FILES, [{ from: 'src/contracts/*.json', to: 'packages/contracts/src/', transforms: [] }])).toThrow(/matches no file/)
    expect(() => buildPlan(FILES, [...ENTRIES, { from: 'notes/surface.txt', to: 'packages/contracts/src/a.ts', transforms: [] }])).toThrow(/both land on/)
  })

  it('refuses a carriage return and text that is not UTF-8 when a transform has to read it', () => {
    const crlf = new Map([['src/a.ts', bytes('export {}\r\n')]])
    expect(() => buildPlan(crlf, [{ from: 'src/a.ts', to: 'packages/x/a.ts', transforms: [] }])).toThrow(/carriage return/)
    const binary = new Map([['src/a.ts', Buffer.from([0xff, 0xfe, 0x41])]])
    expect(() => buildPlan(binary, [{ from: 'src/a.ts', to: 'packages/x/a.ts', transforms: ['tsSpecifiers'] }])).toThrow(SyncError)
  })
})

describe('buildPlan: a recorded input', () => {
  const entry: SyncEntry = { from: 'src/main/plan.ts', to: 'scripts/sync/records/', transforms: [], recordedInput: true }
  const files = new Map([['src/main/plan.ts', bytes("import { a } from '../a.js'\n")]])

  it('lands in a directory named for the short commit, as it is, belonging to no package', () => {
    const [file] = buildPlan(files, [entry], 'abcdef0123456789abcdef0123456789abcdef01')
    expect(file).toMatchObject({ from: 'src/main/plan.ts', to: 'scripts/sync/records/abcdef012/plan.ts', package: undefined })
    expect(file?.here.toString()).toBe("import { a } from '../a.js'\n")
  })

  it('is never read for purity, whatever it imports', () => {
    expect(planViolations(buildPlan(files, [entry], 'abcdef0123456789abcdef0123456789abcdef01'))).toEqual([])
  })

  it('needs the commit to name its directory', () => {
    expect(() => buildPlan(files, [entry])).toThrow(/needs the commit/)
  })
})

describe('archivePaths', () => {
  it('names the directory of a glob and the file of a plain entry, once each', () => {
    expect(archivePaths([...ENTRIES, { from: 'src/contracts/*.json', to: 'packages/contracts/data/', transforms: [] }])).toEqual(['src/contracts', 'notes/surface.txt'])
  })
})

describe('a manifest with two sources', () => {
  const STORE: SyncEntry = { source: 'store', from: 'apps/store/site/rules.js', to: 'packages/sdk/src/synced-store/', transforms: [] }
  const STORE_FILES = new Map([['apps/store/site/rules.js', bytes('export const A = 1\n')]])

  it('asks each checkout only for the paths of its own entries', () => {
    expect(archivePaths([...ENTRIES, STORE])).toEqual(['src/contracts', 'notes/surface.txt'])
    expect(archivePaths([...ENTRIES, STORE], 'store')).toEqual(['apps/store/site/rules.js'])
  })

  it('plans the files of one source from the files of that checkout, and names the checkout a missing file is not in', () => {
    expect(buildPlan(STORE_FILES, [...ENTRIES, STORE], 'abcdef0123456789abcdef0123456789abcdef01', 'store').map((file) => file.to)).toEqual(['packages/sdk/src/synced-store/rules.js'])
    expect(buildPlan(FILES, [...ENTRIES, STORE]).map((file) => file.to)).toEqual(buildPlan(FILES, ENTRIES).map((file) => file.to))
    expect(() => buildPlan(FILES, [STORE], undefined, 'store')).toThrow('"apps/store/site/rules.js" is not in the Store site commit')
    expect(() => buildPlan(FILES, [{ ...ENTRIES[0]!, from: 'src/missing.ts' }])).toThrow('is not in the Orivon commit')
  })

  it('refuses an import of a copied JavaScript file that leaves its folder', () => {
    const escaping = new Map([['apps/store/site/rules.js', bytes("import { x } from '../elsewhere.js'\n")]])
    expect(planViolations(buildPlan(escaping, [STORE], undefined, 'store')).map((violation) => [violation.from, violation.specifier])).toEqual([['apps/store/site/rules.js', '../elsewhere.js']])
  })
})

describe('planViolations', () => {
  it('names the written file, its source, the line and the specifier of each breach', () => {
    const files = new Map([['src/contracts/a.ts', bytes("import type { B } from './b.js'\nimport fs from 'node:fs'\n")]])
    const violations = planViolations(buildPlan(files, [ENTRIES[0]!]))
    expect(violations).toEqual([
      { file: 'packages/contracts/src/a.ts', from: 'src/contracts/a.ts', line: 2, specifier: 'node:fs', why: expect.stringContaining('outside the package') }
    ])
  })

  it('is empty for siblings, and a file that is not source is not read', () => {
    expect(planViolations(buildPlan(FILES, ENTRIES))).toEqual([])
    const text = new Map([['a.txt', bytes("import fs from 'node:fs'\n")]])
    expect(planViolations(buildPlan(text, [{ from: 'a.txt', to: 'packages/contracts/a.txt', transforms: [] }]))).toEqual([])
  })
})
