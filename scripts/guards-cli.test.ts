// The guards as `npm run check` runs them: a real process, a real exit code.
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanFiles, lines, makeTree, removeTrees, syncedFiles } from './fixture.ts'
import { REPO_ROOT } from './lib.ts'
import { makeRepository } from './sync/git-fixture.ts'

afterEach(removeTrees)

const run = promisify(execFile)

async function exitOf (guard: string, root: string): Promise<{ code: number, out: string }> {
  try {
    const { stdout } = await run(process.execPath, [join(REPO_ROOT, 'scripts', `${guard}.ts`), root], { env: { ...process.env, ORIVON_SDK_PRIVATE_WORDS: '' } })
    return { code: 0, out: stdout }
  } catch (error) {
    const failed = error as { code?: number, stderr?: string }
    return { code: failed.code ?? -1, out: failed.stderr ?? '' }
  }
}

const BAD: readonly (readonly [string, Record<string, string>, string])[] = [
  ['check-size', { 'a.ts': lines(501) }, 'a.ts'],
  ['check-comments', { 'a.ts': `${lines(26, '// why')}export {}\n` }, 'a.ts'],
  ['check-no-secrets', { 'a.txt': `PRIVATE_KEY=0x${'ef'.repeat(32)}` }, 'a.txt:1'],
  ['check-public-words', { 'README.md': 'a hidden-thing\n' }, 'README.md:1'],
  ['check-version', { 'packages/sdk/package.json': JSON.stringify({ version: '9.9.9' }) }, 'packages/sdk/package.json'],
  ['check-licence-files', { 'packages/contracts/LICENSE': 'changed\n' }, 'packages/contracts/LICENSE'],
  ['check-synced', { 'packages/contracts/src/capability-api.ts': 'export {}\n' }, 'packages/contracts/src/capability-api.ts'],
  ['check-published', { 'SOURCE.json': syncedFiles(false)['SOURCE.json'] as string }, 'records published: false'],
  ['check-pure', { 'packages/contracts/src/capability-api.ts': "import fs from 'node:fs'\n" }, 'packages/contracts/src/capability-api.ts:1'],
  ['check-docs-links', { 'docs/a.md': '# A\n\n[b](gone.md)\n' }, 'docs/a.md:3'],
  ['check-lock', { 'package-lock.json': JSON.stringify({ lockfileVersion: 3, packages: { '': {}, 'node_modules/a': { dependencies: { gone: '^1.0.0' } } } }, null, 2) }, 'package-lock.json:'],
  ['check-ambient', { 'packages/contracts/globals.d.ts': "import type { Orivon } from './src/index.ts'\nexport type { Orivon }\n" }, 'packages/contracts/globals.d.ts'],
  ['check-templates', { 'templates/x/template.json': JSON.stringify({ name: 'x', kind: 'web3site', lang: 'ts' }), 'templates/x/a.ts': 'export const a: number = 1\n' }, 'templates/x-js']
]

// check-public-words reads the files git tracks, so its tree is a repository.
const treeFor = (guard: string, files: Record<string, string>): Promise<string> => (guard === 'check-public-words' ? makeRepository(files) : makeTree(files))

describe.each(BAD)('%s', (guard, bad, where) => {
  it('exits 0 on a clean tree', async () => {
    const result = await exitOf(guard, await treeFor(guard, cleanFiles()))
    expect(result).toEqual({ code: 0, out: `${guard.replace('check-', 'check:')}: ok\n` })
  })

  it('exits 1 and names the missing package.json when the root is not a repository, never ok', async () => {
    const root = await makeTree({})
    const result = await exitOf(guard, join(root, 'nonexistent'))
    expect(result.code).toBe(1)
    expect(result.out).toContain(join(root, 'nonexistent', 'package.json'))
  })

  it('exits 1 and names the violation on a bad tree', async () => {
    const result = await exitOf(guard, await treeFor(guard, { ...cleanFiles(), ...bad }))
    expect(result.code).toBe(1)
    expect(result.out).toContain(where)
  })
})

describe('check-public-words without its list', () => {
  it('exits 1 and says where to provide the list', async () => {
    const files = cleanFiles()
    delete files['.private-words.json']
    const result = await exitOf('check-public-words', await makeTree(files))
    expect(result.code).toBe(1)
    expect(result.out).toContain('.private-words.json')
    expect(result.out).toContain('ORIVON_SDK_PRIVATE_WORDS')
  })

  it('has its list kept out of the tree and written by CI before the guard', async () => {
    const ignore = await readFile(join(REPO_ROOT, '.gitignore'), 'utf8')
    expect(ignore.split('\n')).toContain('.private-words.json')
    const workflow = await readFile(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
    const writes = workflow.indexOf('> .private-words.json')
    expect(writes).toBeGreaterThan(-1)
    expect(writes).toBeLessThan(workflow.indexOf('npm run check:public-words'))
    expect(workflow).toContain('secrets.PRIVATE_WORDS')
  })
})

// Guards that belong to a release, not to every change: development syncs from a commit the public repository does not
// hold yet on purpose, so these run first in the release workflow and nowhere else.
const RELEASE_ONLY = ['check:published']

async function everyDayGuards (): Promise<{ scripts: Record<string, string>, names: string[] }> {
  const scripts = (JSON.parse(await readFile(join(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts
  return { scripts, names: Object.keys(scripts).filter((name) => name.startsWith('check:') && !RELEASE_ONLY.includes(name)) }
}

describe('npm run check', () => {
  it('chains every check:* script of package.json but the release-only ones, in file order', async () => {
    const { scripts, names } = await everyDayGuards()
    expect(names.length + RELEASE_ONLY.length).toBeGreaterThanOrEqual(BAD.length)
    expect(scripts['check']?.split(' && ')).toEqual(names.map((name) => `npm run ${name}`))
    for (const name of RELEASE_ONLY) expect(scripts[name], name).toBeDefined()
  })

  it('has a step of its own in CI for each of those, and none for a release-only guard', async () => {
    const { names } = await everyDayGuards()
    const workflow = await readFile(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
    const steps = [...workflow.matchAll(/^\s*- run: npm run (check:[\w-]+)\s*$/gm)].map((match) => match[1])
    expect(steps).toEqual(names)
  })
})
