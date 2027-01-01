// What stops `release github-ipns` before a key is made or sent, and `--pull-request`, which makes none.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryOf } from '../src/release/github.ts'
import { PUBLISH_WORKFLOW } from '../src/release/publish-workflow.ts'
import * as words from '../src/words.ts'
import { builtCopy, projectFile } from './build-support.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { frozenCopy, temporary } from './bundle-support.ts'
import { bench, publishable, release, repository } from './release-github-support.ts'
import type { Bench, Ran } from './release-github-support.ts'

const NAME = 'k51qzi5uqu5dh9ihj4p2v5sl3hxvv27ryx2w0xrsv6jmmqi91t9xp8p9kaipc2'
const workflowIn = (root: string): string => join(root, '.github', 'workflows', 'orivon.yml')
const projectText = (root: string, more: Record<string, unknown>): void => {
  const path = join(root, 'orivon.json')
  writeFileSync(path, `${JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf8')) as object, ...more }, null, 2)}\n`)
}

function expectNothingMade (root: string, { keys, secret, calls }: Bench, ran: Ran): void {
  expect(existsSync(keys)).toBe(false)
  expect(secret()).toBeUndefined()
  expect(calls().some((call) => call.argv[1] === 'set')).toBe(false)
  expect(existsSync(join(root, '.github'))).toBe(false)
  expect(existsSync(join(root, 'orivon-release'))).toBe(false)
  expect(ran.asked).toEqual([])
}

interface Case {
  project: () => string
  options?: Parameters<typeof bench>[0]
  says: string
}

const REFUSALS: Record<string, Case> = {
  'a folder in no git repository': { project: frozenCopy, says: words.githubNotRepository },
  'no git': { project: publishable, options: { git: false }, says: words.githubNoGit },
  'a repository with no origin': { project: () => repository(frozenCopy(), null), says: words.githubNoRemote },
  'an origin that is not on GitHub': { project: () => repository(frozenCopy(), 'https://gitlab.com/acme/site.git'), says: words.githubNoRemote },
  'a second orivon.json in the repository': {
    project: () => { const root = publishable(); writeFiles(root, { 'other/orivon.json': '{}\n' }); return root },
    says: words.githubManyProjects(['orivon.json', 'other/orivon.json'])
  },
  'an orivon.json that git ignores': {
    project: () => { const root = publishable(); writeFiles(root, { '.gitignore': 'orivon.json\n' }); return root },
    says: words.githubIgnored
  },
  'what release ipns refuses': {
    project: () => { const root = repository(builtCopy()); projectFile(root, { version: undefined, capabilities: { nonsense: true } }); return root },
    says: 'nonsense'
  },
  'a name whose key is not here': {
    project: () => { const root = publishable(); projectText(root, { ipns: NAME }); return root },
    says: 'this computer holds no key for it'
  },
  'a secret for a name orivon.json does not say': { project: publishable, options: {}, says: words.githubSecretUnnamed('acme/site') },
  'a key the workflow made itself': { project: publishable, options: { mode: 'draft' }, says: words.githubDraftKey('acme/site') },
  'releases that cannot be read': { project: publishable, options: { mode: 'releases-unreadable' }, says: words.githubReleasesUnread('acme/site', 'HTTP 502: Bad Gateway') }
}

describe.skipIf(process.platform === 'win32')('release github-ipns, refusing', () => {
  it.each(Object.entries(REFUSALS))('%s: says so, and makes and sends nothing, even with --yes', async (what, { project, options, says }) => {
    const root = project()
    const made = bench(options)
    if (what.startsWith('a secret')) writeFileSync(made.env['STAND_IN_SECRET'] as string, 'held')
    const ran = await release(root, made.env, ['github-ipns', '--yes'], { answer: 'y' })
    expect(ran.code, ran.out.join('\n')).toBe(1)
    expect(ran.out.join('\n')).toContain(says)
    if (what.startsWith('a secret')) {
      expect(existsSync(made.keys)).toBe(false)
      expect(made.secret()).toBe('held')
    } else expectNothingMade(root, made, ran)
  })

  it('sends no key of its own to a repository whose workflow keeps another, and sends the one it keeps', async () => {
    const root = publishable()
    const own = bench()
    expect((await release(root, own.env, ['ipns'])).code).toBe(0)
    const name = (JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as { ipns: string }).ipns
    const other = bench({ mode: 'draft' })
    const refused = await release(root, { ...other.env, ORIVON_KEYS_DIR: own.keys }, ['github-ipns', '--yes'])
    expect(refused.code).toBe(1)
    expect(refused.out.join('\n')).toContain(words.githubDraftOther('acme/site', name))
    expect(other.secret()).toBeUndefined()
    const kept = bench({ mode: `draft:${name}` })
    expect((await release(root, { ...kept.env, ORIVON_KEYS_DIR: own.keys }, ['github-ipns', '--yes'])).code).toBe(0)
    expect(kept.secret()).toBeDefined()
  })

  it('takes owner/name in --repo and nothing else', async () => {
    const root = publishable()
    const made = bench()
    const ran = await release(root, made.env, ['github-ipns', '--yes', '--repo', 'https://github.com/a/b'])
    expect(ran.code).toBe(2)
    expectNothingMade(root, made, ran)
  })

  it('leaves the options of github-ipns unknown to release ipns', async () => {
    for (const argv of [['ipns', '--yes'], ['ipns', '--pull-request'], ['ipns', '--repo', 'a/b']]) {
      const made = bench()
      const ran = await release(publishable(), made.env, argv)
      expect(ran.code).toBe(2)
      expect(existsSync(made.keys)).toBe(false)
    }
  })

  it('reads owner/name from each way git writes an address on GitHub, and from no other host', () => {
    for (const address of ['https://github.com/acme/site.git', 'https://github.com/acme/site', 'https://x-access-token:abc@github.com/acme/site.git', 'git@github.com:acme/site.git', 'github.com:acme/site', 'ssh://git@github.com/acme/site.git', 'ssh://git@ssh.github.com:443/acme/site.git']) expect(repositoryOf(address), address).toBe('acme/site')
    for (const address of ['https://gitlab.com/acme/site', 'https://github.com.example.org/acme/site', 'https://example.org/github.com/acme/site', 'git@github.example:acme/site', '/srv/site.git', 'https://github.com/acme']) expect(repositoryOf(address), address).toBeUndefined()
  })
})

describe('release github-ipns --pull-request', () => {
  it.skipIf(process.platform === 'win32')('writes the workflow alone: no question, no key, no name, no package, no word to GitHub', async () => {
    const root = publishable()
    const before = readFileSync(join(root, 'orivon.json'), 'utf8')
    const made = bench()
    const ran = await release(root, made.env, ['github-ipns', '--pull-request'], { answer: 'y' })
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out).toEqual([
      words.githubWorkflowWritten(workflowIn(root)),
      ...words.githubPullRequest,
      '',
      words.githubPullRequestCommit(['orivon.json', '.github/workflows/orivon.yml'])
    ])
    expect(ran.out.join('\n')).toContain('kept ONLINE, in that repository, by GitHub')
    expect(readFileSync(workflowIn(root), 'utf8')).toBe(PUBLISH_WORKFLOW)
    expect(readFileSync(join(root, 'orivon.json'), 'utf8')).toBe(before)
    expect(made.calls()).toEqual([])
    expect(existsSync(made.keys)).toBe(false)
    expect(existsSync(join(root, 'orivon-release'))).toBe(false)
    expect(ran.asked).toEqual([])
  })

  it.skipIf(process.platform === 'win32')('refuses a name of one\'s own, a project with no orivon.json, and --repo', async () => {
    const named = publishable()
    projectText(named, { ipns: NAME })
    const first = await release(named, bench().env, ['github-ipns', '--pull-request'])
    expect(first.code).toBe(1)
    expect(first.out.join('\n')).toContain(words.githubPullRequestName(NAME))
    const bare = temporary()
    repository(bare)
    const second = await release(bare, bench().env, ['github-ipns', '--pull-request'])
    expect(second.code).toBe(1)
    expect(second.out.join('\n')).toContain(words.githubNoProjectFile)
    const third = await release(publishable(), bench().env, ['github-ipns', '--pull-request', '--repo', 'a/b'])
    expect(third.code).toBe(2)
    for (const root of [named, bare]) expect(existsSync(join(root, '.github'))).toBe(false)
  })
})
