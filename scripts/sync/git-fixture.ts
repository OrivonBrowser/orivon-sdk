// A throwaway git checkout standing in for Orivon's, for the sync tests.
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { devNull } from 'node:os'
import { dirname, join } from 'node:path'
import { makeTree } from '../fixture.ts'

const ENV = { ...process.env, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_SYSTEM: devNull }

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

/** A git checkout with one commit holding `files`; `commit` is its sha. */
export async function makeCheckout (files: Record<string, string>): Promise<{ root: string, commit: string }> {
  const root = await makeTree({})
  git(root, 'init', '-q')
  return { root, commit: await commitFiles(root, files) }
}
