import { describe, expect, it } from 'vitest'
import { smokeTemplate } from '../../scripts/smoke-templates.ts'

describe('network-node', () => {
  it('goes from init to a listing the Store reads, and keeps its frozen CID', async () => {
    const result = await smokeTemplate('network-node')
    expect(result.problems).toEqual([])
  }, 180_000)
})
