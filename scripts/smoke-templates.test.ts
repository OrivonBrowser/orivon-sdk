import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cidProblem, expectedCheckProblem, smokeTemplate, templateNames } from './smoke-templates.ts'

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

  it('holds an expected check to exactly the one problem that names the missing file', () => {
    const one = 'problem .well-known/orivon.json: integrations[0].module names "logic/names.wasm", which is not a file in the site folder\n1 integrations · 1 problems, 0 warnings'
    expect(expectedCheckProblem(1, one, 'logic/names.wasm')).toBeUndefined()
    expect(expectedCheckProblem(0, '0 problems', 'logic/names.wasm')).toContain('exit 0')
    expect(expectedCheckProblem(1, `${one}\nproblem a: b`, 'logic/names.wasm')).toContain('gave 2')
    expect(expectedCheckProblem(1, 'problem a: something else', 'logic/names.wasm')).toContain('does not name logic/names.wasm')
    expect(expectedCheckProblem(1, 'no problem line at all', 'logic/names.wasm')).toContain('gave 0')
    expect(expectedCheckProblem(null, '', 'logic/names.wasm')).toContain('no exit code')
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
