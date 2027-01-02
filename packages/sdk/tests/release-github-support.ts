// What the specs of `release github-ipns` share: a PATH that holds node, git and a stand-in for GitHub's command line that
// records what it was given, a project in a repository of its own, and one run with or without a person to answer. The PATH
// holds nothing else, so the real program of that name is never reached.
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { main } from '../src/main.ts'
import { frozenCopy, temporary } from './bundle-support.ts'

/** `gh`, as far as the command asks it: signed in unless the mode says otherwise, and one repository's secrets in a file. */
const STAND_IN = `#!${process.execPath}
const fs = require('node:fs')
const argv = process.argv.slice(2)
const { STAND_IN_LOG: log, STAND_IN_SECRET: secret, STAND_IN_MODE: mode } = process.env
const stdin = argv[1] === 'set' ? fs.readFileSync(0, 'utf8') : ''
fs.appendFileSync(log, JSON.stringify({ argv, stdin, host: process.env.GH_HOST, cwd: process.cwd() }) + '\\n')
const fail = (why) => { process.stderr.write(why + '\\n'); process.exit(1) }
if (argv[0] === 'auth' && mode === 'logged-out') fail('You are not logged into any GitHub hosts.')
if (argv[1] === 'list') {
  if (mode === 'unreadable') fail('HTTP 403: Resource not accessible')
  if (fs.existsSync(secret)) process.stdout.write('ORIVON_IPNS_KEY\\t2027-01-01T00:00:00Z\\n')
}
if (argv[1] === 'set') {
  if (mode === 'refused') fail('failed to set secret ' + stdin + ': HTTP 403')
  fs.writeFileSync(secret, stdin)
}
if (argv[0] === 'api' && mode === 'releases-unreadable') fail('HTTP 502: Bad Gateway')
// The draft is the oldest release: only a reader of every page meets it.
if (argv[0] === 'api' && mode.startsWith('draft') && argv.includes('--paginate')) process.stdout.write('orivon-signing-key\\n' + (mode.split(':')[1] ?? 'k51other') + '.key\\n')
`

const found = (name: string): string => {
  for (const folder of (process.env['PATH'] ?? '').split(delimiter)) if (existsSync(join(folder, name))) return join(folder, name)
  throw new Error(`no ${name} on the PATH`)
}

export interface Call { argv: string[], stdin: string, host: string, cwd: string }

export interface Bench {
  env: NodeJS.ProcessEnv
  keys: string
  /** What the stand-in was asked, in order. */
  calls (): Call[]
  /** The value the stand-in holds as the secret, or undefined. */
  secret (): string | undefined
}

/** A PATH and a keys folder of the test's own; `gh: false` leaves the stand-in out. */
export function bench (options: { gh?: boolean, git?: boolean, mode?: string } = {}): Bench {
  const root = temporary()
  const bin = join(root, 'bin')
  mkdirSync(bin)
  symlinkSync(process.execPath, join(bin, 'node'))
  if (options.git !== false) symlinkSync(found('git'), join(bin, 'git'))
  if (options.gh !== false) {
    writeFileSync(join(bin, 'gh'), STAND_IN)
    chmodSync(join(bin, 'gh'), 0o755)
  }
  const log = join(root, 'calls')
  const secret = join(root, 'secret')
  const keys = join(root, 'keys')
  return {
    env: { PATH: bin, ORIVON_KEYS_DIR: keys, STAND_IN_LOG: log, STAND_IN_SECRET: secret, STAND_IN_MODE: options.mode ?? '' },
    keys,
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Call) : []),
    secret: () => (existsSync(secret) ? readFileSync(secret, 'utf8') : undefined)
  }
}

export function git (cwd: string, ...argv: string[]): void {
  const done = spawnSync('git', argv, { cwd, encoding: 'utf8' })
  if (done.status !== 0) throw new Error(`git ${argv.join(' ')}: ${done.stderr}`)
}

/** `root` made a repository whose `origin` is `remote`; none when `remote` is null. */
export function repository (root: string, remote: string | null = 'https://github.com/acme/site.git'): string {
  git(root, 'init', '--quiet')
  if (remote !== null) git(root, 'remote', 'add', 'origin', remote)
  return root
}

/** The frozen project in a repository on GitHub. */
export const publishable = (): string => repository(frozenCopy())

export interface Ran { code: number, out: string[], err: string[], asked: string[] }

/** One run; `answer` is what a person at a terminal says, `piped` what a script wrote ahead, neither is no terminal. */
export async function release (cwd: string, env: NodeJS.ProcessEnv, argv: readonly string[], person: { answer?: string, piped?: string } = {}): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const asked: string[] = []
  const reply = person.answer ?? person.piped
  const ask = reply === undefined ? {} : { ask: async (question: string) => { asked.push(question); return reply }, scripted: person.piped !== undefined }
  const code = await main(['release', ...argv], { cwd, env, out: (line) => out.push(line), err: (line) => err.push(line), ...ask })
  return { code, out, err, asked }
}
