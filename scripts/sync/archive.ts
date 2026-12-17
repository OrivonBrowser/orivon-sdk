// Reads Orivon's files at one commit with `git archive` piped through `tar`,
// never from a working tree, so a copy is of a commit that can be named again.
import { execFile, spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { walk } from '../lib.ts'
import { SyncError } from './sync-error.ts'

const execGit = promisify(execFile)
const NO_SKIP = /(?!)/

/** The name a checkout gives the public Orivon repository's remote unless told otherwise. */
export const PUBLIC_REMOTE = 'origin'

async function git (checkout: string, args: readonly string[]): Promise<string> {
  try {
    return (await execGit('git', ['-C', checkout, ...args], { encoding: 'utf8' })).stdout.trim()
  } catch (error) {
    const failed = error as { stderr?: string, message: string }
    throw new SyncError(`git ${args.join(' ')} failed in ${checkout}: ${(failed.stderr ?? failed.message).trim()}`)
  }
}

/**
 * The 40-hex commit to copy from. `commit` is a sha (a branch or tag name moves,
 * so the record could not be checked again). Without it the checkout's HEAD is
 * used, and only when no tracked file has uncommitted changes: the copy would
 * miss them.
 */
export async function resolveCommit (checkout: string, commit?: string): Promise<string> {
  await git(checkout, ['rev-parse', '--git-dir'])
  if (commit !== undefined) {
    if (!/^[0-9a-f]{7,40}$/i.test(commit)) {
      throw new SyncError(`--commit takes a commit sha, never a branch or tag name (got "${commit}"): the record must name the same bytes tomorrow`)
    }
    return git(checkout, ['rev-parse', '--verify', '--quiet', `${commit}^{commit}`]).catch(() => {
      throw new SyncError(`commit ${commit} is not in ${checkout}: fetch it there first`)
    })
  }
  if ((await git(checkout, ['status', '--porcelain', '--untracked-files=no'])) !== '') {
    throw new SyncError(`${checkout} has uncommitted changes to tracked files: commit them, or pass --commit <sha> to copy a commit as it is`)
  }
  return git(checkout, ['rev-parse', 'HEAD'])
}

const RELEASE_TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

/**
 * The version of the release the commit is: the `v<semver>` tag that points at exactly this commit, with the `v`
 * dropped; null for a commit no release tag names. Only tags the checkout has fetched count, so a shallow or
 * tag-less clone answers null for a release. Two release tags on one commit are refused, never chosen between.
 */
export async function orivonVersionOf (checkout: string, commit: string): Promise<string | null> {
  const tags = (await git(checkout, ['tag', '--points-at', commit, '--list', 'v*'])).split('\n')
  const versions = tags.map((tag) => RELEASE_TAG.exec(tag)?.[1]).filter((version): version is string => version !== undefined)
  if (versions.length > 1) throw new SyncError(`${commit} carries more than one release tag (${versions.map((version) => `v${version}`).join(', ')}): the record must name one version`)
  return versions[0] ?? null
}

/**
 * Whether `commit` is reachable from the public repository's main, as `remote` last fetched it into the checkout.
 * A checkout with no such remote branch cannot show it, and answers false.
 */
export async function isPublished (checkout: string, commit: string, remote: string): Promise<boolean> {
  const branch = `refs/remotes/${remote}/main`
  const known = await git(checkout, ['rev-parse', '--verify', '--quiet', branch]).then(() => true, () => false)
  if (!known) return false
  const run = await execGit('git', ['-C', checkout, 'merge-base', '--is-ancestor', commit, branch]).then(() => 0, (error: { code?: number }) => error.code ?? -1)
  if (run === 0) return true
  if (run === 1) return false
  throw new SyncError(`git merge-base --is-ancestor failed in ${checkout} for ${commit} against ${branch}`)
}

function finished (child: ChildProcess, name: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
    child.on('error', () => { reject(new SyncError(`cannot run ${name}: is it installed and on the PATH?`)) })
    child.on('close', (code) => {
      if (code === 0) resolve(stderr)
      else reject(new SyncError(`${name} failed (exit ${String(code)}): ${stderr.trim()}`))
    })
  })
}

/** Every regular file under `paths` (files or directories) at `commit`, by path from the checkout's root. */
export async function archiveFiles (checkout: string, commit: string, paths: readonly string[]): Promise<Map<string, Buffer>> {
  const into = await mkdtemp(join(tmpdir(), 'orivon-sdk-archive-'))
  try {
    // The commit's own line ends: git writes an archive's text files as it would check them out, CRLF by Git for Windows' defaults.
    const producer = spawn('git', ['-c', 'core.autocrlf=false', '-c', 'core.eol=lf', '-C', checkout, 'archive', '--format=tar', commit, ...paths], { stdio: ['ignore', 'pipe', 'pipe'] })
    const consumer = spawn('tar', ['-x', '-C', into, '-f', '-'], { stdio: ['pipe', 'ignore', 'pipe'] })
    consumer.stdin?.on('error', () => undefined)
    producer.stdout?.pipe(consumer.stdin as NodeJS.WritableStream)
    // git's own message first: when it fails, tar only complains about the empty stream.
    const ended = await Promise.allSettled([finished(producer, 'git archive'), finished(consumer, 'tar')])
    for (const result of ended) if (result.status === 'rejected') throw result.reason as Error
    const files = new Map<string, Buffer>()
    for (const file of await walk(into, { skip: NO_SKIP })) files.set(file, await readFile(join(into, file)))
    return files
  } finally {
    await rm(into, { recursive: true, force: true })
  }
}
