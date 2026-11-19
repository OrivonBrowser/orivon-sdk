import { describe, expect, it } from 'vitest'
import { MANIFEST, isGlob, manifestProblems, packageOf, packageOfPath, syncedDirectories } from './manifest.ts'

describe('MANIFEST', () => {
  it('lists the contracts, their surface snapshot and the WIT file, and can be run', () => {
    expect(MANIFEST.map((entry) => [entry.from, entry.to])).toEqual([
      ['src/contracts/*.ts', 'packages/contracts/src/'],
      ['test/app-behaviours/contracts-surface.txt', 'packages/contracts/surface.txt'],
      ['resources/wit/orivon-integration.wit', 'packages/contracts/wit/orivon-integration.wit']
    ])
    expect(manifestProblems(MANIFEST)).toEqual([])
    expect(syncedDirectories()).toEqual(['packages/contracts/src/'])
  })
})

describe('packageOf', () => {
  it('reads the workspace from the destination unless the entry names one', () => {
    expect(packageOf({ to: 'packages/contracts/src/' })).toBe('contracts')
    expect(packageOf({ to: 'elsewhere/', package: 'sdk' })).toBe('sdk')
    expect(packageOf({ to: 'elsewhere/' })).toBeUndefined()
    expect(packageOfPath('packages/standards/src/a.ts')).toBe('standards')
    expect(packageOfPath('scripts/a.ts')).toBeUndefined()
  })
})

describe('manifestProblems', () => {
  it('names a glob with a file destination, an escaping path and an entry in no package', () => {
    expect(isGlob('a/*.ts')).toBe(true)
    expect(isGlob('a/b.ts')).toBe(false)
    expect(manifestProblems([
      { from: 'a/*.ts', to: 'packages/x/a.ts', transforms: [] },
      { from: '../a.ts', to: 'packages/x/', transforms: [] },
      { from: 'b.ts', to: 'loose/b.ts', transforms: [] }
    ])).toEqual([
      'entry "a/*.ts": a glob needs a directory `to` (ending with "/")',
      'entry "../a.ts": paths are relative and stay inside their tree',
      'entry "b.ts": `to` is outside packages/ and names no `package`'
    ])
  })
})
