// `check:publish-workflow`: the copy as the script writes it passes, and one edited by hand does not.
import { describe, expect, it } from 'vitest'
import { checkPublishWorkflow } from './check-publish-workflow.ts'
import { makeTree } from './fixture.ts'
import { REPO_ROOT } from './lib.ts'
import { COPY, render } from './publish-workflow.ts'

const TEXT = 'name: Orivon\non:\n  release:\n    types: [published]\n'

const same = async (): Promise<string> => TEXT

describe('check:publish-workflow', () => {
  it('passes a copy the script wrote that is the template\'s, and this repository\'s by its hash', async () => {
    expect(await checkPublishWorkflow(await makeTree({ [COPY]: render(TEXT) }), same)).toEqual({ problems: [] })
    expect((await checkPublishWorkflow(REPO_ROOT, async () => { throw new Error('no network') })).problems).toEqual([])
  })

  it('fails on a copy the template has moved past', async () => {
    const found = await checkPublishWorkflow(await makeTree({ [COPY]: render(TEXT) }), async () => `${TEXT}# more\n`)
    expect(found.problems[0]?.what).toContain('differs from the template')
  })

  it('says that it compared nothing when the template cannot be read', async () => {
    const found = await checkPublishWorkflow(await makeTree({ [COPY]: render(TEXT) }), async () => { throw new Error('v1 could not be read') })
    expect(found).toEqual({ problems: [], uncompared: 'v1 could not be read' })
  })

  it.each([
    ['a line of the workflow changed', render(TEXT).replace('published', 'created')],
    ['code added to the module', `${render(TEXT)}export const MORE = 1\n`],
    ['a file of another shape', 'export const PUBLISH_WORKFLOW = "name: Orivon"\n']
  ])('fails on %s', async (_what, source) => {
    const found = await checkPublishWorkflow(await makeTree({ [COPY]: source }), same)
    expect(found.problems).toHaveLength(1)
    expect(found.problems[0]?.what).toContain('was edited by hand')
  })

  it('fails when there is no copy', async () => {
    expect((await checkPublishWorkflow(await makeTree({}), same)).problems[0]?.what).toContain('is missing')
  })
})
