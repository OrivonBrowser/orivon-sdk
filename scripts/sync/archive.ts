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

/** The nearest `v*` tag reachable from `commit`, or null when the checkout has none (a shallow clone has no tags to find). */
export async function nearestTag (checkout: string, commit: string): Promise<string | null> {
  const tag = await git(checkout, ['describe', '--tags', '--abbrev=0', '--match', 'v*', commit]).catch(() => '')
  return tag === '' ? null : tag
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
    const producer = spawn('git', ['-C', checkout, 'archive', '--format=tar', commit, ...paths], { stdio: ['ignore', 'pipe', 'pipe'] })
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

/** `version` of the `package.json` among archived files. */
export function orivonVersionOf (files: ReadonlyMap<string, Buffer>): string {
  const bytes = files.get('package.json')
  let version: unknown
  try {
    version = (JSON.parse(bytes?.toString('utf8') ?? '') as { version?: unknown } | null)?.version
  } catch {
    version = undefined
  }
  if (typeof version !== 'string') throw new SyncError('package.json of the commit has no "version" string')
  return version
}
