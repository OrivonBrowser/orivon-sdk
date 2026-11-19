import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './lib.ts'
import { strayFiles, verifyPacked } from './verify-packed.ts'

describe('strayFiles', () => {
  it('names a TypeScript source, a test and a node_modules file, and nothing else', () => {
    expect(strayFiles(['package.json', 'dist/src/a.js', 'dist/src/a.d.ts', 'src/index.js', 'src/b.ts', 'dist/a.test.js', 'node_modules/x/y.js'])).toEqual(['src/b.ts', 'dist/a.test.js', 'node_modules/x/y.js'])
  })

  it("leaves a template's files alone: a project's test file is TypeScript and is meant to ship", () => {
    expect(strayFiles(['templates/name-resolution/test/resolver.test.ts', 'templates/name-resolution/_gitignore'])).toEqual([])
  })
})

describe('the four packages as published', () => {
  it('compile for a consumer under a strict NodeNext tsconfig, and the packed orivon-sdk writes, checks, tests and packs a project on its own', async () => {
    const stage = mkdtempSync(join(tmpdir(), 'orivon-sdk-stage-'))
    try {
      const result = await verifyPacked(REPO_ROOT, { stage: join(stage, 'release') })
      expect(result.problems, result.problems.join('\n')).toEqual([])
      expect(result.tarballs).toHaveLength(4)
      expect(result.steps.some((step) => step.includes('the consumer project compiles'))).toBe(true)
      expect(result.steps.some((step) => step.includes('the packed orivon-sdk wrote, checked, tested and packed'))).toBe(true)
    } finally {
      rmSync(stage, { recursive: true, force: true })
    }
  }, 180_000)
})
