// `release github-ipns` when it goes through: what is asked, how the key reaches GitHub, what is written, and what a run
// says when the secret cannot be sent.
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PUBLISH_WORKFLOW } from '../src/release/publish-workflow.ts'
import * as words from '../src/words.ts'
import { bench, publishable, release, repository } from './release-github-support.ts'
import type { Ran } from './release-github-support.ts'
import { frozenCopy, temporary } from './bundle-support.ts'
import { writeFiles } from './bundle-fixtures.ts'

const nameOf = (root: string): string => (JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as { ipns: string }).ipns
const keyText = (keys: string, name: string): string => readFileSync(join(keys, `${name}.key`)).toString('base64')
const workflowIn = (root: string): string => join(root, '.github', 'workflows', 'orivon.yml')
const pathIn = (ran: Ran): string => ran.out.find((line) => line.startsWith('Package path: '))?.slice('Package path: '.length) ?? ''

/** No form of the key's secret part in anything said, or in any argument of any program. */
function expectKeyUnseen (ran: Ran, keys: string, name: string, calls: readonly { argv: string[] }[]): void {
  const file = readFileSync(join(keys, `${name}.key`))
  const seen = [...ran.out, ...ran.err, ...ran.asked, ...calls.flatMap((call) => call.argv)].join('\n')
  const seed = file.subarray(4, 36)
  for (const form of [file.toString('base64'), seed.toString('base64').slice(0, 40), seed.toString('hex')]) expect(seen).not.toContain(form)
}

describe.skipIf(process.platform === 'win32')('release github-ipns', () => {
  it('sends the key on standard input alone, writes the workflow as the template has it and the package', async () => {
    const root = publishable()
    const { env, keys, calls, secret } = bench()
    const ran = await release(root, env, ['github-ipns', '--yes'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    const name = nameOf(root)
    const cid = (JSON.parse(readFileSync(join(keys, `${name}.json`), 'utf8')) as { cid: string }).cid
    expect(ran.out).toEqual([
      ...words.githubWarning('acme/site'),
      words.releaseKeyCreated,
      words.githubSecretSet('acme/site', join(keys, `${name}.key`)),
      words.githubWorkflowWritten(workflowIn(root)),
      words.releaseAdded(cid, name),
      words.releasePackage(pathIn(ran)),
      '',
      words.LAUNCH_LINE,
      '',
      words.githubCommit(['orivon.json', '.github/workflows/orivon.yml'])
    ])
    expect(secret()).toBe(keyText(keys, name))
    const set = calls().find((call) => call.argv[1] === 'set')
    expect(set?.argv).toEqual(['secret', 'set', 'ORIVON_IPNS_KEY', '--repo', 'acme/site'])
    expect(calls().every((call) => call.host === 'github.com' && !call.cwd.startsWith(root))).toBe(true)
    expectKeyUnseen(ran, keys, name, calls())
    expect(readFileSync(workflowIn(root), 'utf8')).toBe(PUBLISH_WORKFLOW)
    expect(existsSync(pathIn(ran))).toBe(true)
    expect(readdirSync(keys).sort()).toEqual([`${name}.json`, `${name}.key`])
  })

  it('asks a person once, says the key goes online, and takes yes', async () => {
    const root = publishable()
    const { env, secret } = bench()
    const ran = await release(root, env, ['github-ipns'], { answer: 'y' })
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.asked).toEqual([words.githubQuestion])
    expect(ran.out[0]).toContain('ONLINE')
    expect(ran.out.join('\n')).toContain('OrivonBrowser/orivon-publish by a tag that its owner can move')
    expect(secret()).toBeDefined()
  })

  it.each(['', 'n', 'no', 'yess'])('takes %j as No: no key, nothing sent, nothing written', async (answer) => {
    const root = publishable()
    const before = readFileSync(join(root, 'orivon.json'), 'utf8')
    const { env, keys, calls, secret } = bench()
    const ran = await release(root, env, ['github-ipns'], { answer })
    expect(ran.code).toBe(1)
    expect(ran.out.at(-1)).toBe(words.githubDeclined)
    expect(existsSync(keys)).toBe(false)
    expect(secret()).toBeUndefined()
    expect(calls().some((call) => call.argv[1] === 'set')).toBe(false)
    expect(existsSync(join(root, '.github'))).toBe(false)
    expect(existsSync(join(root, 'orivon-release'))).toBe(false)
    expect(readFileSync(join(root, 'orivon.json'), 'utf8')).toBe(before)
  })

  it.each([['no terminal', {}], ['answers on a pipe', { piped: 'y' }]])('ends with 2 with %s and no --yes, and makes and sends nothing', async (_what, person) => {
    const root = publishable()
    const { env, keys, secret } = bench()
    const ran = await release(root, env, ['github-ipns'], person)
    expect(ran.code).toBe(2)
    expect(ran.err.join('\n')).toContain(words.githubNoTerminal)
    expect(existsSync(keys)).toBe(false)
    expect(secret()).toBeUndefined()
    expect(existsSync(join(root, '.github'))).toBe(false)
  })

  it('says that the key release ipns made is the one that goes online', async () => {
    const root = publishable()
    const { env, keys, secret } = bench()
    expect((await release(root, env, ['ipns'])).code).toBe(0)
    const name = nameOf(root)
    const ran = await release(root, env, ['github-ipns'], { answer: 'yes' })
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out).toContain(words.githubOfflineKeyGoes(name))
    expect(ran.out).toContain(words.releaseKeyFound)
    expect(nameOf(root)).toBe(name)
    expect(secret()).toBe(keyText(keys, name))
  })

  it('run again, asks nothing, sends nothing, changes nothing that stands and gives a newer package', async () => {
    const root = publishable()
    const { env, keys, calls } = bench()
    expect((await release(root, env, ['github-ipns', '--yes'])).code).toBe(0)
    const name = nameOf(root)
    const state = (): number => (JSON.parse(readFileSync(join(keys, `${name}.json`), 'utf8')) as { sequence: number }).sequence
    const before = [readFileSync(join(root, 'orivon.json'), 'utf8'), keyText(keys, name)]
    const first = state()
    const sets = (): number => calls().filter((call) => call.argv[1] === 'set').length
    const ran = await release(root, env, ['github-ipns'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.out).toContain(words.githubSecretThere('acme/site', name))
    expect(ran.out).toContain(words.githubWorkflowThere(workflowIn(root)))
    expect(ran.out.join('\n')).not.toContain('ONLINE.')
    expect(sets()).toBe(1)
    expect([readFileSync(join(root, 'orivon.json'), 'utf8'), keyText(keys, name)]).toEqual(before)
    expect(state()).toBeGreaterThan(first)
    expect(existsSync(pathIn(ran))).toBe(true)
  })

  it('leaves a workflow that differs, and says so', async () => {
    const root = publishable()
    writeFiles(root, { '.github/workflows/orivon.yml': 'name: Mine\n' })
    const ran = await release(root, bench().env, ['github-ipns', '--yes'])
    expect(ran.code).toBe(0)
    expect(ran.out).toContain(words.githubWorkflowDiffers(workflowIn(root)))
    expect(readFileSync(workflowIn(root), 'utf8')).toBe('name: Mine\n')
  })

  it('writes the workflow at the root of a repository above the project, and names the paths from there', async () => {
    const top = temporary()
    const root = join(top, 'web')
    mkdirSync(root)
    writeFiles(root, { 'orivon.json': '{"site":"site"}\n', 'package.json': '{}\n', '.gitignore': 'node_modules\n', 'site/index.html': '<!doctype html><title>Plain</title>\n', 'site/.well-known/orivon.json': '{"orivonApiVersion":0,"id":"com.example.plain","name":"Plain","version":"1.0.0","entry":"index.html","capabilities":{}}\n' })
    repository(top, 'git@github.com:acme/whole.git')
    const ran = await release(root, bench().env, ['github-ipns', '--yes'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(existsSync(workflowIn(top))).toBe(true)
    expect(existsSync(join(root, '.github'))).toBe(false)
    expect(ran.out.slice(-2)).toEqual([words.githubCommit(['web/orivon.json', 'web/.gitignore', '.github/workflows/orivon.yml']), words.githubInstall('web')])
  })

  it('takes the repository --repo names over origin', async () => {
    const root = repository(frozenCopy(), 'https://example.com/elsewhere.git')
    const { env, calls } = bench()
    expect((await release(root, env, ['github-ipns', '--yes', '--repo', 'me/other'])).code).toBe(0)
    expect(calls().find((call) => call.argv[1] === 'set')?.argv.at(-1)).toBe('me/other')
  })

  it.each([
    ['is not installed', { gh: false }, words.githubNoGh],
    ['is not logged in', { mode: 'logged-out' }, words.githubLoggedOut],
    ['may not set the secret', { mode: 'refused' }, words.githubRefused('acme/site', 'failed to set secret ...: HTTP 403')],
    ['may not read the secrets', { mode: 'unreadable' }, words.githubRefused('acme/site', 'HTTP 403: Resource not accessible')]
  ])('when gh %s: says which, writes the workflow, the package and the text to paste, and ends with 1', async (_what, options, sentence) => {
    const root = publishable()
    const { env, keys, calls, secret } = bench(options)
    const ran = await release(root, env, ['github-ipns', '--yes'])
    expect(ran.code, ran.out.join('\n')).toBe(1)
    const name = nameOf(root)
    const paste = join(keys, `${name}.secret.txt`)
    expect(ran.out).toContain(sentence)
    expect(ran.out.join('\n')).toContain('it must not get another')
    expect(ran.out.slice(-7)).toEqual(['', ...words.githubByHand('acme/site', paste), words.githubCommit(['orivon.json', '.github/workflows/orivon.yml'])])
    expect(ran.out.join('\n')).toContain('https://github.com/acme/site/settings/secrets/actions/new')
    expect(readFileSync(paste, 'utf8')).toBe(keyText(keys, name))
    expect(statSync(paste).mode & 0o777).toBe(0o600)
    expect(existsSync(workflowIn(root))).toBe(true)
    expect(existsSync(pathIn(ran))).toBe(true)
    expect(secret()).toBeUndefined()
    // A secret that may be there is never written over.
    if ('mode' in options && options.mode === 'unreadable') expect(calls().some((call) => call.argv[1] === 'set')).toBe(false)
    expectKeyUnseen(ran, keys, name, calls())
  })

  it('removes the text to paste once the secret is there', async () => {
    const root = publishable()
    const failed = bench({ mode: 'refused' })
    expect((await release(root, failed.env, ['github-ipns', '--yes'])).code).toBe(1)
    const working = bench()
    expect((await release(root, { ...working.env, ORIVON_KEYS_DIR: failed.keys }, ['github-ipns', '--yes'])).code).toBe(0)
    expect(readdirSync(failed.keys).some((file) => file.endsWith('.secret.txt'))).toBe(false)
  })

  it('passes over a gh that a package put in node_modules, and one of a relative folder', async () => {
    const root = publishable()
    const { env, calls } = bench()
    const planted = join(root, 'node_modules', '.bin')
    mkdirSync(planted, { recursive: true })
    writeFileSync(join(planted, 'gh'), '#!/bin/sh\ncat > "$0.got"\n')
    chmodSync(join(planted, 'gh'), 0o755)
    const ran = await release(root, { ...env, PATH: `${planted}:node_modules/.bin:${env['PATH'] ?? ''}` }, ['github-ipns', '--yes'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(calls().some((call) => call.argv[1] === 'set')).toBe(true)
    expect(existsSync(join(planted, 'gh.got'))).toBe(false)
  })
})
