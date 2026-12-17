// A throwaway git checkout standing in for Orivon's, for the sync tests.
import { execFileSync } from 'node:child_process'
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { makeTree } from '../fixture.ts'

/** No configuration but the commands' own: git reads `/dev/null` as an empty file on every system, where Git for Windows cannot open `os.devNull`. */
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' }

export function git (cwd: string, ...args: string[]): string {
  const identity = ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false']
  return execFileSync('git', [...identity, ...args], { cwd, env: ENV, encoding: 'utf8' }).trim()
}

/** Commits `files` on top of what the checkout holds and returns the new commit's sha. */
export async function commitFiles (root: string, files: Record<string, string>): Promise<string> {
  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true })
    await writeFile(join(root, file), content)
  }
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '-m', 'test commit')
  return git(root, 'rev-parse', 'HEAD')
}

export interface CheckoutOptions {
  /** Whether the commit is reachable from the public remote's main; true by default. */
  published?: boolean
  /** A release tag to put on the commit. */
  tag?: string
}

/** Makes `commit` reachable from, or leaves it out of, the remote branch a checkout would fetch the public main into. */
export function setPublic (root: string, commit: string, remote = 'origin'): void {
  git(root, 'update-ref', `refs/remotes/${remote}/main`, commit)
}

/** A git checkout with one commit holding `files`; `commit` is its sha. */
export async function makeCheckout (files: Record<string, string>, options: CheckoutOptions = {}): Promise<{ root: string, commit: string }> {
  const root = await makeTree({})
  git(root, 'init', '-q')
  const commit = await commitFiles(root, files)
  if (options.published !== false) setPublic(root, commit)
  if (options.tag !== undefined) git(root, 'tag', options.tag)
  return { root, commit }
}

/**
 * A git repository holding `files`, all tracked but `.private-words.json`, which a real checkout ignores: what a guard
 * that reads `git ls-files` sees. The files are staged, not committed.
 */
export async function makeRepository (files: Record<string, string | Uint8Array>): Promise<string> {
  const root = await makeTree(files)
  git(root, 'init', '-q')
  await appendFile(join(root, '.git', 'info', 'exclude'), '.private-words.json\n')
  git(root, 'add', '-A')
  return root
}
