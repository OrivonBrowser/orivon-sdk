// What `release github-ipns` asks of git and of GitHub's command line, `gh`. The key reaches `gh` on standard input alone.
import { spawnSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { delimiter, dirname, isAbsolute, join, sep } from 'node:path'

export const SECRET_NAME = 'ORIVON_IPNS_KEY'
export const WORKFLOW_PATH = '.github/workflows/orivon.yml'
const KEY_DRAFT = 'orivon-signing-key'
const WAIT_MS = 60_000

/**
 * The program `name` on the PATH, by its full path. A folder named relative to the working folder is passed over, and so is
 * one inside `node_modules`, which `npx` puts first: a package's own `gh` there would be handed the key.
 */
export function findProgram (name: string, env: NodeJS.ProcessEnv): string | undefined {
  const key = Object.keys(env).find((one) => one.toUpperCase() === 'PATH') ?? 'PATH'
  const file = process.platform === 'win32' ? `${name}.exe` : name
  for (const folder of (env[key] ?? '').split(delimiter)) {
    if (!isAbsolute(folder) || folder.split(sep).includes('node_modules')) continue
    const path = join(folder, file)
    try {
      const found = statSync(path)
      if (found.isFile() && (process.platform === 'win32' || (found.mode & 0o111) !== 0)) return path
    } catch {
      // Not in this folder.
    }
  }
  return undefined
}

interface Ran { ok: boolean, out: string, why: string }

function ran (program: string, argv: readonly string[], cwd: string, env: NodeJS.ProcessEnv, input?: string): Ran {
  const done = spawnSync(program, argv, { cwd, env, encoding: 'utf8', timeout: WAIT_MS, ...(input === undefined ? {} : { input }) })
  const said = done.error?.message ?? done.stderr ?? ''
  // The first line, with no control character: it is shown to the person.
  const why = (said.split('\n').find((line) => line.trim() !== '') ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, 200)
  return { ok: done.status === 0, out: done.stdout ?? '', why }
}

export const isRepository = (text: string): boolean => /^[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.\.?$)[A-Za-z0-9._-]+$/.test(text)

/** `owner/name` of a repository's address on github.com, in any form git writes it; undefined for any other address. */
export function repositoryOf (address: string): string | undefined {
  const path = /^(?:(?:https?|ssh|git):\/\/(?:[^/@]*@)?(?:ssh\.|www\.)?github\.com(?::\d+)?\/|(?:[^/@:]+@)?github\.com:)(.+?)(?:\.git)?\/?$/i.exec(address.trim())?.[1]
  return path !== undefined && isRepository(path) ? path : undefined
}

export interface Git {
  /** The root of the repository that holds the folder. */
  root: string
  /** `owner/name` of `origin`, when it is on GitHub. */
  origin: string | undefined
  /** Every `orivon.json` of the repository the workflow would count, from the root. */
  projectFiles: string[]
  ignored (path: string): boolean
}

/** The repository that holds `dir`, or why there is none to work with. */
export function gitOf (dir: string, env: NodeJS.ProcessEnv): Git | 'no-git' | 'no-repository' {
  const program = findProgram('git', env)
  if (program === undefined) return 'no-git'
  const git = (cwd: string, ...argv: string[]): Ran => ran(program, argv, cwd, env)
  const top = git(dir, 'rev-parse', '--show-toplevel')
  if (!top.ok) return 'no-repository'
  const root = top.out.trim()
  const url = git(root, 'remote', 'get-url', 'origin')
  const listed = git(root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'orivon.json', '*/orivon.json')
  return {
    root,
    origin: url.ok ? repositoryOf(url.out) : undefined,
    projectFiles: [...new Set(listed.out.split('\0').filter((path) => path !== '' && !path.includes('.well-known/')))],
    ignored: (path) => git(root, 'check-ignore', '-q', '--', path).ok
  }
}

export interface Github {
  /** Whether the repository has the secret, or why its secrets cannot be read. */
  hasSecret (repo: string): boolean | { why: string }
  /** The key files of the draft release in which the workflow keeps a key it made, undefined with no such draft, or why the releases cannot be read. */
  keyDraft (repo: string): string[] | undefined | { why: string }
  /** Sends `value` as the secret; why it was not taken, or undefined. */
  setSecret (repo: string, value: string): string | undefined
}

/** GitHub through `gh`, or why it cannot be asked. */
export function githubOf (env: NodeJS.ProcessEnv): Github | 'missing' | 'logged-out' {
  const program = findProgram('gh', env)
  if (program === undefined) return 'missing'
  // Always github.com, whatever host the person's gh talks to by default; run from the program's own folder, where no project's file is.
  const gh = (argv: string[], input?: string): Ran => ran(program, argv, dirname(program), { ...env, GH_HOST: 'github.com', GH_PROMPT_DISABLED: '1', GH_DEBUG: '' }, input)
  if (!gh(['auth', 'status', '--hostname', 'github.com']).ok) return 'logged-out'
  return {
    hasSecret (repo) {
      const listed = gh(['secret', 'list', '--repo', repo])
      return listed.ok ? listed.out.split('\n').some((line) => line.split(/\s/)[0] === SECRET_NAME) : { why: listed.why }
    },
    keyDraft (repo) {
      // Every page: the draft is as old as the first release, and a repository outgrows one page of releases.
      const found = gh(['api', '--paginate', `repos/${repo}/releases?per_page=100`, '--jq', `.[] | select(.draft and .tag_name == "${KEY_DRAFT}") | .tag_name, .assets[].name`])
      if (!found.ok) return { why: found.why }
      const lines = found.out.split('\n').filter((line) => line !== '')
      return lines.length === 0 ? undefined : lines.filter((line) => line !== KEY_DRAFT)
    },
    setSecret (repo, value) {
      const sent = gh(['secret', 'set', SECRET_NAME, '--repo', repo], value)
      return sent.ok ? undefined : sent.why.split(value).join('...')
    }
  }
}
