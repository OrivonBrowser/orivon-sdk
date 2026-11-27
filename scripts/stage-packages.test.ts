import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeTree, removeTrees } from './fixture.ts'
import { REPO_ROOT } from './lib.ts'
import { PACKAGES, SHIPPED, distPath, stagePackages, stagedManifest, storeGitignores, targetsOf } from './stage-packages.ts'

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

  it.each(PACKAGES)('%s: ships the NOTICE when it is MIT, in its own files list and in the staged one', (name) => {
    const own = source(name)
    const mit = own['license'] === 'MIT'
    expect((own['files'] as string[]).includes('NOTICE')).toBe(mit)
    expect((stagedManifest(name, own, {})['files'] as string[]).includes('NOTICE')).toBe(mit)
    expect(SHIPPED[name].includes('NOTICE')).toBe(mit)
  })

  it('keeps the command of @orivon/sdk on its plain JavaScript file, which loads dist/, and ships its templates and the skill', () => {
    const staged = stagedManifest('sdk', source('sdk'), {})
    expect(staged['bin']).toEqual({ 'orivon-sdk': './bin/orivon-sdk.js' })
    expect(staged['files']).toEqual(expect.arrayContaining(['templates', 'skills']))
    expect(stagedManifest('contracts', source('contracts'), {})['files']).not.toContain('skills')
  })

  it('keeps the runtime of @orivon/integration where it is and moves only the test host', () => {
    const exports = stagedManifest('integration', source('integration'), {})['exports']
    expect(exports).toEqual({
      '.': { types: './src/index.d.ts', default: './src/index.js' },
      './test-host': { types: './dist/src/test-host/index.d.ts', default: './dist/src/test-host/index.js' }
    })
  })

  it('keeps the runtime of @orivon/site and the five files of its visitor page where they are and moves only the testing half', () => {
    const exports = stagedManifest('site', source('site'), {})['exports']
    expect(exports).toEqual({
      '.': { types: './src/index.d.ts', default: './src/index.js' },
      './testing': { types: './dist/src/testing/index.d.ts', default: './dist/src/testing/index.js' },
      './gate/core.js': './gate/core.js',
      './gate/gate.js': './gate/gate.js',
      './gate/gate.css': './gate/gate.css',
      './gate/orivon-mark.png': './gate/orivon-mark.png',
      './gate/noscript.html': './gate/noscript.html'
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

describe('stagePackages', () => {
  /** The smallest tree a stage can lay out: each package's shipped files and a built `dist/`, the templates and the two skills. */
  const tree = (): Record<string, string> => {
    const files: Record<string, string> = { 'templates/t/a.txt': 'a', 'skills/orivon-integration/SKILL.md': '# skill\n', 'skills/orivon-web3site/SKILL.md': '# site skill\n' }
    for (const name of PACKAGES) {
      files[`packages/${name}/package.json`] = JSON.stringify({ name: `@orivon/${name}`, version: '0.0.0', license: name === 'sdk' ? 'BUSL-1.1' : 'MIT' })
      files[`dist/${name}/index.js`] = ''
      for (const entry of SHIPPED[name]) files[`packages/${name}/${entry}`] = entry
    }
    return files
  }

  it('gives @orivon/sdk both skills beside its templates, and each MIT package its NOTICE', async () => {
    const root = await makeTree(tree())
    const { folders, problems } = stagePackages(root, join(root, 'out', 'release'))
    expect(problems).toEqual([])
    expect(readFileSync(join(folders.sdk, 'skills', 'orivon-integration', 'SKILL.md'), 'utf8')).toBe('# skill\n')
    expect(readFileSync(join(folders.sdk, 'skills', 'orivon-web3site', 'SKILL.md'), 'utf8')).toBe('# site skill\n')
    expect(existsSync(join(folders.sdk, 'templates', 't', 'a.txt'))).toBe(true)
    for (const name of ['contracts', 'standards', 'integration', 'site'] as const) expect(existsSync(join(folders[name], 'NOTICE')), name).toBe(true)
    expect(existsSync(join(folders.contracts, 'skills'))).toBe(false)
  })

  it('says so when the skills it ships are missing, or a NOTICE is', async () => {
    const files = tree()
    delete files['skills/orivon-integration/SKILL.md']
    delete files['skills/orivon-web3site/SKILL.md']
    delete files['packages/standards/NOTICE']
    const root = await makeTree(files)
    expect(stagePackages(root, join(root, 'out', 'release')).problems).toEqual([
      'standards: NOTICE is shipped and does not exist in packages/standards',
      'sdk: skills/ does not exist at the root, and @orivon/sdk ships it'
    ])
  })
})
