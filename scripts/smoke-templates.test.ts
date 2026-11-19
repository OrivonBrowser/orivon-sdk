import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cidProblem, smokeTemplate, templateNames } from './smoke-templates.ts'

describe('smoke templates', () => {
  it('lists the folders that hold a template.json, in order', () => {
    const root = mkdtempSync(join(tmpdir(), 'smoke-names-'))
    try {
      for (const name of ['zeta', 'alpha']) {
        mkdirSync(join(root, name))
        writeFileSync(join(root, name, 'template.json'), '{}')
      }
      mkdirSync(join(root, 'not-a-template'))
      expect(templateNames(root)).toEqual(['alpha', 'zeta'])
      expect(templateNames(join(root, 'missing'))).toEqual([])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('accepts the frozen CID and names the two ways it can be wrong', () => {
    expect(cidProblem('names', 'bafy1', 'bafy1')).toBeUndefined()
    expect(cidProblem('names', 'bafy1', 'bafy2')).toContain('freezes bafy1')
    expect(cidProblem('names', undefined, 'bafy2')).toContain('freeze bafy2')
  })

  it('fails, and keeps the project, when a step of the path fails', async () => {
    const result = await smokeTemplate('no-such-template')
    try {
      expect(result.problems).toHaveLength(1)
      expect(result.problems[0]).toMatch(/orivon-sdk init project --template no-such-template ended with exit 2/)
      expect(result.cid).toBeUndefined()
      expect(result.kept).toBeDefined()
    } finally {
      if (result.kept !== undefined) rmSync(result.kept, { recursive: true, force: true })
    }
  })
})
