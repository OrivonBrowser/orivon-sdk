import { describe, expect, it } from 'vitest'
import { smokeTemplate } from '../../scripts/smoke-templates.ts'

describe('web3site-next', () => {
  it('goes from init in a folder that holds only orivon-sdk to a built and packed site, keeps its frozen CID, and takes the first example of the docs', async () => {
    const result = await smokeTemplate('web3site-next')
    expect(result.problems).toEqual([])
  }, 600_000)
})
