import { describe, expect, it } from 'vitest'
import { smokeTemplate } from '../../scripts/smoke-templates.ts'

describe('node', () => {
  it('is written by init (it is not built here)', async () => {
    const result = await smokeTemplate('node')
    expect(result.problems).toEqual([])
  }, 600_000)
})
