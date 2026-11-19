import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../../scripts/lib.ts'
import { smokeTemplate } from '../../scripts/smoke-templates.ts'

describe('component-rust', () => {
  it('goes from init to a listing the Store reads with the module unbuilt, and keeps its frozen CID', async () => {
    const result = await smokeTemplate('component-rust')
    expect(result.problems).toEqual([])
  }, 180_000)

  it('carries the world the contracts package ships', () => {
    const shipped = readFileSync(join(REPO_ROOT, 'packages', 'contracts', 'wit', 'orivon-integration.wit'), 'utf8')
    expect(readFileSync(join(import.meta.dirname, 'wit', 'orivon-integration.wit'), 'utf8')).toBe(shipped)
  })
})
