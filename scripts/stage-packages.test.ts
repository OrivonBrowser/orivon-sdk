import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeTree, removeTrees } from './fixture.ts'
import { REPO_ROOT } from './lib.ts'
import { PACKAGES, SHIPPED, distPath, stagedManifest, storeGitignores, targetsOf } from './stage-packages.ts'

afterEach(removeTrees)

const source = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(REPO_ROOT, 'packages', name, 'package.json'), 'utf8')) as Record<string, unknown>

describe('distPath', () => {
  it('moves a TypeScript source to dist/, as .js, or as .d.ts for the types condition', () => {
    expect(distPath('./index.ts', 'default')).toBe('./dist/index.js')
    expect(distPath('./generated/codes.ts', 'types')).toBe('./dist/generated/codes.d.ts')
    expect(distPath('./src/cli.ts', 'default')).toBe('./dist/src/cli.js')
  })

  it('leaves a path that is shipped as it is: JavaScript, a declaration file, JSON', () => {
    for (const path of ['./src/index.js', './src/index.d.ts', './generated/compat.json']) expect(distPath(path, 'default')).toBe(path)
  })
})

describe('stagedManifest', () => {
  it.each(PACKAGES)('%s: is public, names no TypeScript source, and keeps its name, version and dependencies', (name) => {
    const own = source(name)
    const staged = stagedManifest(name, own, {})
    expect(staged['private']).toBeUndefined()
    expect(staged['name']).toBe(own['name'])
    expect(staged['version']).toBe(own['version'])
    expect(staged['dependencies']).toEqual(own['dependencies'])
    const targets = targetsOf(staged)
    expect(targets.length).toBeGreaterThan(0)
    expect(targets.filter((path) => path.endsWith('.ts') && !path.endsWith('.d.ts'))).toEqual([])
    expect(staged['files']).toEqual(expect.arrayContaining(['dist', ...SHIPPED[name]]))
  })

  it('moves the command of @orivon/sdk to dist/ and ships its templates', () => {
    const staged = stagedManifest('sdk', source('sdk'), {})
    expect(staged['bin']).toEqual({ 'orivon-sdk': './dist/src/cli.js' })
    expect(staged['files']).toContain('templates')
  })

  it('keeps the runtime of @orivon/integration where it is and moves only the test host', () => {
    const exports = stagedManifest('integration', source('integration'), {})['exports']
    expect(exports).toEqual({
      '.': { types: './src/index.d.ts', default: './src/index.js' },
      './test-host': { types: './dist/src/test-host/index.d.ts', default: './dist/src/test-host/index.js' }
    })
  })

  it('names the repository that builds it when the build runs in GitHub Actions, and none otherwise', () => {
    expect(stagedManifest('contracts', source('contracts'), {})['repository']).toBeUndefined()
    const env = { GITHUB_REPOSITORY: 'example/sdk', GITHUB_SERVER_URL: 'https://github.com' }
    expect(stagedManifest('contracts', source('contracts'), env)['repository']).toEqual({ type: 'git', url: 'git+https://github.com/example/sdk.git', directory: 'packages/contracts' })
  })

  it('does not change the source package.json', () => {
    const own = source('sdk')
    const before = JSON.stringify(own)
    stagedManifest('sdk', own, {})
    expect(JSON.stringify(own)).toBe(before)
  })
})

describe('storeGitignores', () => {
  it('renames each .gitignore under a folder to _gitignore, at any depth, and leaves other dot files', async () => {
    const root = await makeTree({ 'a/.gitignore': 'out\n', 'a/b/.gitignore': 'x\n', 'a/.keep': '', 'c.txt': '' })
    storeGitignores(root)
    expect(existsSync(join(root, 'a', '.gitignore'))).toBe(false)
    expect(readFileSync(join(root, 'a', '_gitignore'), 'utf8')).toBe('out\n')
    expect(readFileSync(join(root, 'a', 'b', '_gitignore'), 'utf8')).toBe('x\n')
    expect(existsSync(join(root, 'a', '.keep'))).toBe(true)
  })
})
