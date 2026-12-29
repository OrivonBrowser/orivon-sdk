import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeTree, removeTrees } from './fixture.ts'
import { REPO_ROOT } from './lib.ts'
import { AS_WRITTEN, PACKAGES, SHIPPED, distPath, stagePackages, stagedManifest, storeGitignores, targetsOf } from './stage-packages.ts'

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
    expect(staged['files']).toEqual(expect.arrayContaining([...(AS_WRITTEN.has(name) ? [] : ['dist']), ...SHIPPED[name]]))
  })

  it('lists the six packages, the one that is named as the command last, after everything it depends on', () => {
    expect([...PACKAGES]).toEqual(['contracts', 'standards', 'integration', 'site', 'sdk', 'orivon-sdk'])
    expect([...AS_WRITTEN]).toEqual(['orivon-sdk'])
  })

  it('ships orivon-sdk as it is written, with no dist/, and publishes exactly the files its package.json lists', () => {
    const own = source('orivon-sdk')
    const staged = stagedManifest('orivon-sdk', own, {})
    expect(staged['files']).not.toContain('dist')
    expect([...(staged['files'] as string[])].sort()).toEqual([...(own['files'] as string[])].sort())
    expect(staged['exports']).toEqual(own['exports'])
    expect(staged['bin']).toEqual({ 'orivon-sdk': './bin/orivon-sdk.js' })
  })

  it('moves the adapters orivon-cli exports to dist/, and keeps the executable it exports on its plain file', () => {
    const exports = stagedManifest('sdk', source('sdk'), {})['exports'] as Record<string, unknown>
    expect(exports['./vite']).toEqual({ types: './dist/src/adapters/vite.d.ts', default: './dist/src/adapters/vite.js' })
    expect(exports['./bin']).toBe('./bin/orivon-sdk.js')
    expect(exports['./package.json']).toBe('./package.json')
  })

  it.each(PACKAGES)('%s: ships the NOTICE when it is MIT, in its own files list and in the staged one', (name) => {
    const own = source(name)
    const mit = own['license'] === 'MIT'
    expect((own['files'] as string[]).includes('NOTICE')).toBe(mit)
    expect((stagedManifest(name, own, {})['files'] as string[]).includes('NOTICE')).toBe(mit)
    expect(SHIPPED[name].includes('NOTICE')).toBe(mit)
  })

  it('keeps the command of orivon-cli on its plain JavaScript file, which loads dist/, and ships its templates and the skill', () => {
    const staged = stagedManifest('sdk', source('sdk'), {})
    expect(staged['bin']).toEqual({ 'orivon-sdk': './bin/orivon-sdk.js' })
    expect(staged['files']).toEqual(expect.arrayContaining(['templates', 'skills']))
    expect(stagedManifest('contracts', source('contracts'), {})['files']).not.toContain('skills')
  })

  it('keeps the runtime of orivon-integration where it is and moves only the test host', () => {
    const exports = stagedManifest('integration', source('integration'), {})['exports']
    expect(exports).toEqual({
      '.': { types: './src/index.d.ts', default: './src/index.js' },
      './test-host': { types: './dist/src/test-host/index.d.ts', default: './dist/src/test-host/index.js' }
    })
  })

  it('keeps the runtime of orivon-site and the seven files of its visitor page where they are and moves only the testing half', () => {
    const exports = stagedManifest('site', source('site'), {})['exports']
    expect(exports).toEqual({
      '.': { types: './src/index.d.ts', default: './src/index.js' },
      './testing': { types: './dist/src/testing/index.d.ts', default: './dist/src/testing/index.js' },
      './linux': { types: './linux/dist/types/page/index.d.ts', default: './linux/dist/lib/index.js' },
      './linux/site.js': { types: './linux/site.d.ts', default: './linux/site.js' },
      './linux/tool.js': { types: './linux/tool.d.ts', default: './linux/tool.js' },
      './gate/core.js': './gate/core.js',
      './gate/gate.js': './gate/gate.js',
      './gate/gate.css': './gate/gate.css',
      './gate/orivon-mark.png': './gate/orivon-mark.png',
      './gate/noscript.html': './gate/noscript.html',
      './gate/default-icon.svg': './gate/default-icon.svg',
      './gate/default-background.svg': './gate/default-background.svg'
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
      files[`packages/${name}/package.json`] = JSON.stringify({ name: `orivon-${name}`, version: '0.0.0', license: name === 'sdk' ? 'BUSL-1.1' : 'MIT', ...(name === 'orivon-sdk' ? { exports: { '.': './index.js', './node/*': './node/*.js' }, bin: { 'orivon-sdk': './bin/orivon-sdk.js' } } : {}) })
      if (!AS_WRITTEN.has(name)) files[`dist/${name}/index.js`] = ''
      for (const entry of SHIPPED[name]) if (name !== 'orivon-sdk' || !['bin', 'node', 'types'].includes(entry)) files[`packages/${name}/${entry}`] = entry
    }
    for (const file of ['bin/orivon-sdk.js', 'node/fs.js', 'types/electron.d.ts']) files[`packages/orivon-sdk/${file}`] = ''
    return files
  }

  it('gives orivon-cli both skills beside its templates, and each MIT package its NOTICE', async () => {
    const root = await makeTree(tree())
    const { folders, problems } = stagePackages(root, join(root, 'out', 'release'))
    expect(problems).toEqual([])
    expect(readFileSync(join(folders.sdk, 'skills', 'orivon-integration', 'SKILL.md'), 'utf8')).toBe('# skill\n')
    expect(readFileSync(join(folders.sdk, 'skills', 'orivon-web3site', 'SKILL.md'), 'utf8')).toBe('# site skill\n')
    expect(existsSync(join(folders.sdk, 'templates', 't', 'a.txt'))).toBe(true)
    for (const name of ['contracts', 'standards', 'integration', 'site', 'orivon-sdk'] as const) expect(existsSync(join(folders[name], 'NOTICE')), name).toBe(true)
    expect(existsSync(join(folders.contracts, 'skills'))).toBe(false)
  })

  it('stages orivon-sdk with no dist/ built for it, and no complaint about that, and not a folder of the build in it', async () => {
    const root = await makeTree(tree())
    const { folders, problems } = stagePackages(root, join(root, 'out', 'release'))
    expect(problems).toEqual([])
    expect(existsSync(join(folders['orivon-sdk'], 'dist'))).toBe(false)
    expect(existsSync(join(folders['orivon-sdk'], 'bin', 'orivon-sdk.js'))).toBe(true)
    expect(existsSync(join(folders.sdk, 'dist'))).toBe(true)
  })

  it('says so when a pattern of the exports of orivon-sdk matches no file in the folder, and when a file it names is not there', async () => {
    const files = tree()
    delete files['packages/orivon-sdk/node/fs.js']
    delete files['packages/orivon-sdk/index.js']
    const root = await makeTree(files)
    expect(stagePackages(root, join(root, 'out', 'release')).problems).toEqual([
      'orivon-sdk: index.js is shipped and does not exist in packages/orivon-sdk',
      'orivon-sdk: node is shipped and does not exist in packages/orivon-sdk',
      'orivon-sdk: package.json names ./index.js, which the folder does not hold',
      'orivon-sdk: package.json names ./node/*.js, which no file of the folder matches'
    ])
  })

  it('says so when the skills it ships are missing, or a NOTICE is', async () => {
    const files = tree()
    delete files['skills/orivon-integration/SKILL.md']
    delete files['skills/orivon-web3site/SKILL.md']
    delete files['packages/standards/NOTICE']
    const root = await makeTree(files)
    expect(stagePackages(root, join(root, 'out', 'release')).problems).toEqual([
      'standards: NOTICE is shipped and does not exist in packages/standards',
      'sdk: skills/ does not exist at the root, and orivon-cli ships it'
    ])
  })
})
