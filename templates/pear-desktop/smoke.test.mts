import { describe, expect, it } from 'vitest'
import { smokeTemplate } from '../../scripts/smoke-templates.ts'

describe('pear-desktop', () => {
  it('goes from init through an install from its frozen lock to a built pack, and keeps its frozen hash', async () => {
    const result = await smokeTemplate('pear-desktop')
    expect(result.problems).toEqual([])
  }, 600_000)
})
