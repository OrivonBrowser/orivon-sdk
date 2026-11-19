// Copies the files Orivon owns from one of its commits, as scripts/sync/manifest.ts
// lists them, and records what it copied in SOURCE.json.
//
//   npm run sync -- <orivon checkout> [--commit <sha>] [--dry-run]
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { isInvokedDirectly, REPO_ROOT } from './lib.ts'
import { archiveFiles, orivonVersionOf, resolveCommit } from './sync/archive.ts'
import { addSyncedLine, syncedLine } from './sync/changelog.ts'
import { MANIFEST, manifestProblems } from './sync/manifest.ts'
import type { SyncEntry } from './sync/manifest.ts'
import { archivePaths, buildPlan, planViolations } from './sync/plan.ts'
import { COMPAT_PAGES, compatLine, withCompatLine } from './sync/readme-line.ts'
import { parseSourceFile, readSourceText, REPOSITORY, serializeSourceFile, shortSha, SOURCE_FILE } from './sync/source-file.ts'
import type { SourceFile } from './sync/source-file.ts'
import { PURITY_ADVICE, describeViolation } from './sync/purity.ts'
import { SyncError } from './sync/sync-error.ts'

export interface SyncOptions {
  checkout: string
  commit?: string
  dryRun?: boolean
  /** The repository to write into; this one by default. */
  root?: string
  manifest?: readonly SyncEntry[]
  compatPages?: readonly string[]
  now?: () => Date
}

export interface SyncResult {
  commit: string
  orivonVersion: string
  files: { to: string, status: 'new' | 'changed' | 'same' }[]
  removed: string[]
  dryRun: boolean
}

const USAGE = 'usage: npm run sync -- <orivon checkout> [--commit <sha>] [--dry-run]'

export function parseArgs (args: readonly string[]): SyncOptions {
  let checkout: string | undefined
  let commit: string | undefined
  let dryRun = false
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at] as string
    if (arg === '--dry-run') {
      dryRun = true
    } else if (arg === '--commit') {
      commit = args[at + 1]
      if (commit === undefined || commit.startsWith('--')) throw new SyncError(`--commit needs a sha\n${USAGE}`)
      at += 1
    } else if (arg.startsWith('--')) {
      throw new SyncError(`unknown flag ${arg}\n${USAGE}`)
    } else if (checkout === undefined) {
      checkout = arg
    } else {
      throw new SyncError(`one checkout only\n${USAGE}`)
    }
  }
  if (checkout === undefined) throw new SyncError(USAGE)
  return { checkout: resolve(checkout), ...(commit === undefined ? {} : { commit }), dryRun }
}

async function readBytes (path: string): Promise<Buffer | undefined> {
  return readFile(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
}

function inside (root: string, path: string): string {
  const full = resolve(root, path)
  if (!full.startsWith(`${resolve(root)}${sep}`)) throw new SyncError(`${path} is outside the repository`)
  return full
}

async function previousSource (root: string): Promise<SourceFile | undefined> {
  const text = await readSourceText(root)
  if (text === undefined) return undefined
  const parsed = parseSourceFile(text)
  if ('problem' in parsed) throw new SyncError(`${SOURCE_FILE} ${parsed.problem}: restore it from git, then sync again`)
  return parsed.source
}

async function updateText (path: string, change: (text: string) => string | undefined): Promise<void> {
  const text = await readFile(path, 'utf8').catch(() => undefined)
  if (text === undefined) return
  const changed = change(text)
  if (changed !== undefined && changed !== text) await writeFile(path, changed)
}

export async function runSync (options: SyncOptions): Promise<SyncResult> {
  const root = options.root ?? REPO_ROOT
  const manifest = options.manifest ?? MANIFEST
  const dryRun = options.dryRun ?? false
  const shapeProblems = manifestProblems(manifest)
  if (shapeProblems.length > 0) throw new SyncError(`scripts/sync/manifest.ts cannot be run:\n  ${shapeProblems.join('\n  ')}`)

  const commit = await resolveCommit(options.checkout, options.commit)
  const archived = await archiveFiles(options.checkout, commit, [...archivePaths(manifest), 'package.json'])
  const orivonVersion = orivonVersionOf(archived)
  const planned = buildPlan(archived, manifest)

  const violations = planViolations(planned)
  if (violations.length > 0) {
    const rows = violations.map((violation) => `  ${describeViolation(violation)} (Orivon: ${violation.from})`)
    throw new SyncError(`${String(violations.length)} import(s) break the purity rule, so nothing was written:\n${rows.join('\n')}\nThe ${PURITY_ADVICE}.`)
  }

  const before = await previousSource(root)
  const files: SyncResult['files'] = []
  for (const file of planned) {
    const current = await readBytes(inside(root, file.to))
    files.push({ to: file.to, status: current === undefined ? 'new' : current.equals(file.here) ? 'same' : 'changed' })
  }
  const kept = new Set(planned.map((file) => file.to))
  const removed = Object.keys(before?.files ?? {}).filter((path) => !kept.has(path)).sort()
  const result: SyncResult = { commit, orivonVersion, files, removed, dryRun }
  if (dryRun) return result

  for (const [index, file] of planned.entries()) {
    const target = inside(root, file.to)
    await mkdir(dirname(target), { recursive: true })
    if (files[index]?.status !== 'same') await writeFile(target, file.here)
  }
  for (const path of removed) await rm(inside(root, path), { force: true })

  const source: SourceFile = {
    repository: REPOSITORY,
    commit,
    orivonVersion,
    syncedAt: (options.now?.() ?? new Date()).toISOString(),
    files: Object.fromEntries(planned.map((file) => [file.to, { from: file.from, upstream: file.upstreamHash, here: file.hereHash }])),
    generated: before?.generated ?? {}
  }
  // The time moves only with the content, so syncing twice leaves one diff.
  const unchanged = before !== undefined && serializeSourceFile({ ...source, syncedAt: before.syncedAt }) === serializeSourceFile(before)
  if (unchanged) source.syncedAt = before.syncedAt
  await writeFile(join(root, SOURCE_FILE), serializeSourceFile(source))

  const line = compatLine(orivonVersion, commit)
  for (const page of options.compatPages ?? COMPAT_PAGES) await updateText(inside(root, page), (text) => withCompatLine(text, line))
  if (removed.length > 0 || files.some((entry) => entry.status !== 'same')) {
    await updateText(join(root, 'CHANGELOG.md'), (text) => addSyncedLine(text, syncedLine(commit, orivonVersion)))
  }
  return result
}

export function summarize (result: SyncResult): string {
  const count = (status: string): number => result.files.filter((entry) => entry.status === status).length
  const head = `${result.dryRun ? 'Dry run, nothing written: would sync' : 'Synced'} ${String(result.files.length)} files from Orivon ${shortSha(result.commit)} (${result.orivonVersion}): ` +
    `${String(count('new'))} new, ${String(count('changed'))} changed, ${String(count('same'))} unchanged, ${String(result.removed.length)} removed`
  const rows = [
    ...result.files.filter((entry) => entry.status !== 'same').map((entry) => `  ${entry.status}: ${entry.to}`),
    ...result.removed.map((path) => `  removed: ${path}`)
  ]
  return [head, ...rows].join('\n')
}

if (isInvokedDirectly(import.meta.url)) {
  try {
    process.stdout.write(`${summarize(await runSync(parseArgs(process.argv.slice(2))))}\n`)
  } catch (error) {
    if (!(error instanceof SyncError)) throw error
    process.stderr.write(`sync: ${error.message}\n`)
    process.exitCode = 1
  }
}
