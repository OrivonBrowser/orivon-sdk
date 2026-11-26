import { describe, expect, it } from 'vitest'
import { smokeTemplate } from '../../scripts/smoke-templates.ts'

describe('site', () => {
  it('goes from init to a packed bundle, and keeps its frozen CID', async () => {
    const result = await smokeTemplate('site')
    expect(result.problems).toEqual([])
  }, 180_000)
})
