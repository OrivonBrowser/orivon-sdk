import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './lib.ts'
import { PACKAGES } from './stage-packages.ts'
import { SKILL_FILES, strayFiles, verifyPacked, wantedFiles } from './verify-packed.ts'

const { version } = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { version: string }

describe('strayFiles', () => {
  it('names a TypeScript source, a test and a node_modules file, and nothing else', () => {
    expect(strayFiles(['package.json', 'dist/src/a.js', 'dist/src/a.d.ts', 'src/index.js', 'src/b.ts', 'dist/a.test.js', 'node_modules/x/y.js'])).toEqual(['src/b.ts', 'dist/a.test.js', 'node_modules/x/y.js'])
  })

  it("leaves a template's files alone: a project's test file is TypeScript and is meant to ship", () => {
    expect(strayFiles(['templates/name-resolution/test/resolver.test.ts', 'templates/name-resolution/_gitignore'])).toEqual([])
  })
})

describe('wantedFiles', () => {
  it('asks every tarball for its manifest, licence and README, an MIT one for the NOTICE, and the sdk one for both skills', () => {
    expect(wantedFiles('contracts', 'MIT')).toEqual(['package.json', 'LICENSE', 'README.md', 'NOTICE'])
    expect(wantedFiles('integration', 'MIT')).toContain('NOTICE')
    expect(wantedFiles('sdk', 'BUSL-1.1')).toEqual(['package.json', 'LICENSE', 'README.md', ...SKILL_FILES])
    expect(wantedFiles('orivon-sdk', 'MIT')).toEqual(['package.json', 'LICENSE', 'README.md', 'NOTICE', 'bin/orivon-sdk.js', 'index.js', 'index.d.ts', 'globals.d.ts', 'types/electron.d.ts'])
    expect(SKILL_FILES).toEqual(['skills/orivon-integration/SKILL.md', 'skills/orivon-web3site/SKILL.md'])
    for (const file of SKILL_FILES) expect(file.endsWith('/SKILL.md')).toBe(true)
  })
})

describe('the six packages as published', () => {
  it('compile for a consumer under a strict NodeNext tsconfig, and the packed orivon-sdk writes, checks, tests and packs a project on its own', async () => {
    const stage = mkdtempSync(join(tmpdir(), 'orivon-sdk-stage-'))
    try {
      const result = await verifyPacked(REPO_ROOT, { stage: join(stage, 'release') })
      expect(result.problems, result.problems.join('\n')).toEqual([])
      expect(result.tarballs).toHaveLength(6)
      expect(result.tarballs.map((tarball) => basename(tarball))).toEqual(PACKAGES.map((name) => `${name}-${version}.tgz`))
      expect(result.steps.some((step) => step.includes('the consumer project compiles'))).toBe(true)
      expect(result.steps.some((step) => step.includes('the packed orivon-sdk wrote, checked, tested and packed'))).toBe(true)
      expect(result.steps.some((step) => step.includes('the packed orivon-sdk answers --version and --help'))).toBe(true)
    } finally {
      rmSync(stage, { recursive: true, force: true })
    }
  }, 180_000)
})
