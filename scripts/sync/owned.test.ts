import { describe, expect, it } from 'vitest'
import { FIXTURE_COMMIT, syncedFiles } from '../fixture.ts'
import { GENERATED_FILES } from './generate.ts'
import { manifestYields } from './manifest.ts'
import { isSyncOwned } from './owned.ts'
import { REPO_ROOT } from '../lib.ts'
import { parseSourceFile, readSourceText } from './source-file.ts'

describe('isSyncOwned', () => {
  it('holds for every path a real sync records and every generated file: the manifest and the plan agree', () => {
    const parsed = parseSourceFile(syncedFiles()['SOURCE.json'] as string)
    if (!('source' in parsed)) throw new Error(parsed.problem)
    const recorded = Object.keys(parsed.source.files)
    expect(recorded.length).toBeGreaterThan(20)
    for (const path of recorded) expect(manifestYields(path, FIXTURE_COMMIT), path).toBe(true)
    for (const path of [...recorded, ...GENERATED_FILES]) expect(isSyncOwned(path), path).toBe(true)
  })

  it('holds for every path this repository\'s own SOURCE.json records', async () => {
    const parsed = parseSourceFile(await readSourceText(REPO_ROOT) ?? '')
    if (!('source' in parsed)) throw new Error(parsed.problem)
    for (const path of Object.keys(parsed.source.files)) expect(manifestYields(path, parsed.source.commit), path).toBe(true)
  })

  it('does not hold for a hand-written file, whatever a record says about it', () => {
    for (const path of ['scripts/ok.ts', 'packages/contracts/globals.d.ts', 'packages/sdk/src/index.ts', 'packages/contracts/src/deep/x.ts', 'SOURCE.json']) {
      expect(isSyncOwned(path), path).toBe(false)
    }
  })
})
