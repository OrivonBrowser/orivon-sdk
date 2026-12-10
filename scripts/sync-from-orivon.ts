// Copies the files Orivon owns from one of its commits, with --store the Store site's listing reader from one of
// its commits, and with --docs the documentation pages the conformance tests read from one of its commits, as
// scripts/sync/manifest.ts lists them, and records what it copied in SOURCE.json.
//
//   npm run sync -- <orivon checkout> [--commit <sha>] [--store <store checkout> [--store-commit <sha>]]
//                   [--docs <docs checkout> [--docs-commit <sha>]] [--dry-run] [--allow-unpublished] [--public-remote <name>]
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { isInvokedDirectly, REPO_ROOT, walk } from './lib.ts'
import { archiveFiles, isPublished, orivonVersionOf, PUBLIC_REMOTE, resolveCommit } from './sync/archive.ts'
import { addSyncedLine, docsSyncedLine, storeSyncedLine, syncedLine } from './sync/changelog.ts'
import { COMPAT_FILE, DEVELOPER_MODE_DIR } from './sync/gen-compat.ts'
import { generate, publicSuffixPackage } from './sync/generate.ts'
import type { GeneratedFile } from './sync/generate.ts'
import { MANIFEST, manifestProblems } from './sync/manifest.ts'
import { LINK_PAGES, pinOrivonLinks } from './sync/orivon-links.ts'
import { hasDirectory, pinnedVersion } from './sync/orivon-tree.ts'
import type { SyncEntry } from './sync/manifest.ts'
import { archivePaths, buildPlan, planViolations } from './sync/plan.ts'
import type { PlannedFile } from './sync/plan.ts'
import { COMPAT_PAGES, compatLine, withCompatLine } from './sync/readme-line.ts'
import { parseSourceFile, readSourceText, REPOSITORY, serializeSourceFile, sha256, shortSha, SOURCE_FILE } from './sync/source-file.ts'
import type { PinnedSource, SourceFile } from './sync/source-file.ts'
import { PURITY_ADVICE, describeViolation } from './sync/purity.ts'
import { planDocs, planStore } from './sync/pinned-source.ts'
import { SyncError } from './sync/sync-error.ts'

export interface SyncOptions {
  checkout: string
  commit?: string
  dryRun?: boolean
  /** Copy a commit the public repository does not hold yet (the Store commit too), and record it as unpublished. */
  allowUnpublished?: boolean
  /** The checkout's remote that is the public Orivon repository; `origin` by default. The Store checkout is asked the same remote. */
  publicRemote?: string
  /** A checkout of the Store site, to copy its listing reader from. Without it the copy and the record of it stay as they are. */
  store?: string
  /** The Store commit to copy; the Store checkout's HEAD, which must be clean, by default. */
  storeCommit?: string
  /** A checkout of the documentation, to copy the pages the conformance tests read from. Without it the copy and the record of it stay as they are. */
  docs?: string
  /** The docs commit to copy; the docs checkout's HEAD, which must be clean, by default. */
  docsCommit?: string
  /** The repository to write into; this one by default. */
  root?: string
  manifest?: readonly SyncEntry[]
  compatPages?: readonly string[]
  /** Write the generated files too. On by default; a test of the copying alone turns it off. */
  generated?: boolean
  now?: () => Date
}

export interface SyncResult {
  commit: string
  orivonVersion: string | null
  published: boolean
  files: { to: string, status: 'new' | 'changed' | 'same' }[]
  /** The copies of the Store site's listing reader, when `store` was given. */
  storeFiles: { to: string, status: 'new' | 'changed' | 'same' }[]
  /** The Store commit, when `store` was given. */
  storeCommit?: string
  storePublished?: boolean
  /** The copies of the documentation pages, when `docs` was given. */
  docsFiles: { to: string, status: 'new' | 'changed' | 'same' }[]
  /** The docs commit, when `docs` was given. */
  docsCommit?: string
  docsPublished?: boolean
  generated: { to: string, status: 'new' | 'changed' | 'same' }[]
  removed: string[]
  dryRun: boolean
}

const USAGE = 'usage: npm run sync -- <orivon checkout> [--commit <sha>] [--store <store checkout> [--store-commit <sha>]] [--docs <docs checkout> [--docs-commit <sha>]] [--dry-run] [--allow-unpublished] [--public-remote <name>]'

export function parseArgs (args: readonly string[]): SyncOptions {
  let checkout: string | undefined
  let commit: string | undefined
  let store: string | undefined
  let storeCommit: string | undefined
  let docs: string | undefined
  let docsCommit: string | undefined
  let publicRemote: string | undefined
  let dryRun = false
  let allowUnpublished = false
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at] as string
    if (arg === '--dry-run') {
      dryRun = true
    } else if (arg === '--allow-unpublished') {
      allowUnpublished = true
    } else if (arg === '--public-remote') {
      publicRemote = args[at + 1]
      if (publicRemote === undefined || publicRemote.startsWith('--')) throw new SyncError(`--public-remote needs a remote name\n${USAGE}`)
      at += 1
    } else if (arg === '--commit') {
      commit = args[at + 1]
      if (commit === undefined || commit.startsWith('--')) throw new SyncError(`--commit needs a sha\n${USAGE}`)
      at += 1
    } else if (arg === '--store') {
      store = args[at + 1]
      if (store === undefined || store.startsWith('--')) throw new SyncError(`--store needs a checkout of the Store site\n${USAGE}`)
      at += 1
    } else if (arg === '--store-commit') {
      storeCommit = args[at + 1]
      if (storeCommit === undefined || storeCommit.startsWith('--')) throw new SyncError(`--store-commit needs a sha\n${USAGE}`)
      at += 1
    } else if (arg === '--docs') {
      docs = args[at + 1]
      if (docs === undefined || docs.startsWith('--')) throw new SyncError(`--docs needs a checkout of the documentation\n${USAGE}`)
      at += 1
    } else if (arg === '--docs-commit') {
      docsCommit = args[at + 1]
      if (docsCommit === undefined || docsCommit.startsWith('--')) throw new SyncError(`--docs-commit needs a sha\n${USAGE}`)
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
  if (storeCommit !== undefined && store === undefined) throw new SyncError(`--store-commit needs --store, the checkout it is a commit of\n${USAGE}`)
  if (docsCommit !== undefined && docs === undefined) throw new SyncError(`--docs-commit needs --docs, the checkout it is a commit of\n${USAGE}`)
  return {
    checkout: resolve(checkout),
    ...(commit === undefined ? {} : { commit }),
    ...(store === undefined ? {} : { store: resolve(store) }),
    ...(storeCommit === undefined ? {} : { storeCommit }),
    ...(docs === undefined ? {} : { docs: resolve(docs) }),
    ...(docsCommit === undefined ? {} : { docsCommit }),
    ...(publicRemote === undefined ? {} : { publicRemote }),
    dryRun,
    allowUnpublished
  }
}

async function readBytes (path: string): Promise<Buffer | undefined> {
  return readFile(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
}

function statusOf (current: Buffer | undefined, wanted: Buffer): 'new' | 'changed' | 'same' {
  return current === undefined ? 'new' : current.equals(wanted) ? 'same' : 'changed'
}

function inside (root: string, path: string): string {
  const full = resolve(root, path)
  if (!full.startsWith(`${resolve(root)}${sep}`)) throw new SyncError(`${path} is outside the repository`)
  return full
}

async function previousSource (root: string): Promise<SourceFile | undefined> {
  const text = await readSourceText(root)
  if (text === undefined) return undefined
  const parsed = parseSourceFile(text, { assumeUnpublished: true })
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
  const remote = options.publicRemote ?? PUBLIC_REMOTE
  const published = await isPublished(options.checkout, commit, remote)
  if (!published && options.allowUnpublished !== true) {
    throw new SyncError(
      `${commit} is not reachable from ${remote}/main of ${options.checkout}, so no release could carry what it yields: fetch the public repository there ` +
      `(or name its remote with --public-remote), or pass --allow-unpublished to record the copy as unpublished`
    )
  }
  const archived = await archiveFiles(options.checkout, commit, archivePaths(manifest))
  const orivonVersion = await orivonVersionOf(options.checkout, commit)
  const planned = buildPlan(archived, manifest, commit)

  const violations = planViolations(planned)
  if (violations.length > 0) {
    const rows = violations.map((violation) => `  ${describeViolation(violation)} (Orivon: ${violation.from})`)
    throw new SyncError(`${String(violations.length)} import(s) break the purity rule, so nothing was written:\n${rows.join('\n')}\nThe ${PURITY_ADVICE}.`)
  }
  const store = options.store === undefined
    ? undefined
    : await planStore({ checkout: options.store, manifest, remote, allowUnpublished: options.allowUnpublished === true, ...(options.storeCommit === undefined ? {} : { commit: options.storeCommit }) })

  const docs = options.docs === undefined
    ? undefined
    : await planDocs({ checkout: options.docs, manifest, remote, allowUnpublished: options.allowUnpublished === true, ...(options.docsCommit === undefined ? {} : { commit: options.docsCommit }) })

  const before = await previousSource(root)
  const statusesOf = async (plan: readonly PlannedFile[]): Promise<SyncResult['files']> => {
    const statuses: SyncResult['files'] = []
    for (const file of plan) statuses.push({ to: file.to, status: statusOf(await readBytes(inside(root, file.to)), file.here) })
    return statuses
  }
  const files = await statusesOf(planned)
  const storeFiles = await statusesOf(store?.planned ?? [])
  const docsFiles = await statusesOf(docs?.planned ?? [])
  const kept = new Set([...planned, ...(store?.planned ?? []), ...(docs?.planned ?? [])].map((file) => file.to))
  const removed = [
    ...Object.keys(before?.files ?? {}),
    ...(store === undefined ? [] : Object.keys(before?.store?.files ?? {})),
    ...(docs === undefined ? [] : Object.keys(before?.docs?.files ?? {}))
  ].filter((path) => !kept.has(path)).sort()

  const previousCompat = options.generated === false ? undefined : (await readBytes(inside(root, COMPAT_FILE)))?.toString('utf8')
  const developerMode = options.generated === false ? false : await hasDirectory(options.checkout, commit, DEVELOPER_MODE_DIR)
  const plannedFiles = new Map(planned.map((file) => [file.to, file.here]))
  const publicSuffixVersion = options.generated === false ? undefined : await pinnedVersion(options.checkout, commit, publicSuffixPackage(plannedFiles, commit))
  const generatedFor = (syncedAt: string): GeneratedFile[] => (options.generated === false
    ? []
    : generate(plannedFiles, { commit, orivonVersion, published, syncedAt, developerMode, ...(publicSuffixVersion === undefined ? {} : { publicSuffixVersion }) }, previousCompat))
  const entriesOfPlan = (plan: readonly PlannedFile[]): SourceFile['files'] => Object.fromEntries(plan.map((file) => [file.to, { from: file.from, upstream: file.upstreamHash, here: file.hereHash }]))
  const recordOf = (plan: { commit: string, published: boolean, planned: readonly PlannedFile[] } | undefined, earlier: PinnedSource | undefined): PinnedSource | undefined => (plan === undefined
    ? earlier
    : { repository: earlier?.repository ?? null, commit: plan.commit, published: plan.published, files: entriesOfPlan(plan.planned) })
  const storeRecord = recordOf(store, before?.store)
  const docsRecord = recordOf(docs, before?.docs)
  const sourceFor = (syncedAt: string, generated: readonly GeneratedFile[]): SourceFile => ({
    repository: REPOSITORY,
    commit,
    orivonVersion,
    published,
    syncedAt,
    files: entriesOfPlan(planned),
    generated: Object.fromEntries(generated.map((file) => [file.path, sha256(file.text)])),
    ...(storeRecord === undefined ? {} : { store: storeRecord }),
    ...(docsRecord === undefined ? {} : { docs: docsRecord })
  })

  // The time moves only with the content of Orivon's copies, so syncing twice leaves one diff, and a sync that only
  // moves the Store site's or the docs checkout's copies leaves the compat entry alone. The compat entry holds the time too, so the content
  // is tried with the earlier time first.
  const now = (options.now?.() ?? new Date()).toISOString()
  const orivonPart = (file: SourceFile): string => {
    const { store: _store, docs: _docs, ...rest } = file
    return serializeSourceFile(rest)
  }
  let generated = generatedFor(now)
  let source = sourceFor(now, generated)
  if (before !== undefined) {
    const held = generatedFor(before.syncedAt)
    const earlier = sourceFor(before.syncedAt, held)
    if (orivonPart(earlier) === orivonPart(before)) {
      generated = held
      source = earlier
    }
  }
  const generatedStatus: SyncResult['generated'] = []
  for (const file of generated) {
    const current = await readBytes(inside(root, file.path))
    generatedStatus.push({ to: file.path, status: statusOf(current, Buffer.from(file.text)) })
  }
  const result: SyncResult = {
    commit, orivonVersion, published, files, storeFiles, docsFiles, generated: generatedStatus, removed, dryRun,
    ...(store === undefined ? {} : { storeCommit: store.commit, storePublished: store.published }),
    ...(docs === undefined ? {} : { docsCommit: docs.commit, docsPublished: docs.published })
  }
  if (dryRun) return result

  const copies = [
    ...planned.map((file, index) => ({ file, status: files[index]?.status })),
    ...(store?.planned ?? []).map((file, index) => ({ file, status: storeFiles[index]?.status })),
    ...(docs?.planned ?? []).map((file, index) => ({ file, status: docsFiles[index]?.status }))
  ]
  for (const { file, status } of copies) {
    const target = inside(root, file.to)
    await mkdir(dirname(target), { recursive: true })
    if (status !== 'same') await writeFile(target, file.here)
  }
  for (const path of removed) await rm(inside(root, path), { force: true })
  for (const [index, file] of generated.entries()) {
    const target = inside(root, file.path)
    await mkdir(dirname(target), { recursive: true })
    if (generatedStatus[index]?.status !== 'same') await writeFile(target, file.text)
  }
  await writeFile(join(root, SOURCE_FILE), serializeSourceFile(source))

  const line = compatLine(orivonVersion, commit)
  for (const page of options.compatPages ?? COMPAT_PAGES) await updateText(inside(root, page), (text) => withCompatLine(text, line))
  for (const page of (await walk(root)).filter((file) => LINK_PAGES.test(file))) await updateText(inside(root, page), (text) => pinOrivonLinks(text, commit))
  const changed = (entries: SyncResult['files']): boolean => entries.some((entry) => entry.status !== 'same')
  if (removed.length > 0 || changed(files)) await updateText(join(root, 'CHANGELOG.md'), (text) => addSyncedLine(text, syncedLine(commit, orivonVersion)))
  if (store !== undefined && changed(storeFiles)) await updateText(join(root, 'CHANGELOG.md'), (text) => addSyncedLine(text, storeSyncedLine(store.commit)))
  if (docs !== undefined && changed(docsFiles)) await updateText(join(root, 'CHANGELOG.md'), (text) => addSyncedLine(text, docsSyncedLine(docs.commit)))
  return result
}

export function summarize (result: SyncResult): string {
  const count = (status: string): number => result.files.filter((entry) => entry.status === status).length
  const storeHead = result.storeCommit === undefined
    ? ''
    : `; ${String(result.storeFiles.length)} files from the Store site ${shortSha(result.storeCommit)} (${result.storePublished === true ? 'published' : 'unpublished'}), ` +
      `${String(result.storeFiles.filter((entry) => entry.status !== 'same').length)} of them written`
  const docsHead = result.docsCommit === undefined
    ? ''
    : `; ${String(result.docsFiles.length)} files from the docs checkout ${shortSha(result.docsCommit)} (${result.docsPublished === true ? 'published' : 'unpublished'}), ` +
      `${String(result.docsFiles.filter((entry) => entry.status !== 'same').length)} of them written`
  const head = `${result.dryRun ? 'Dry run, nothing written: would sync' : 'Synced'} ${String(result.files.length)} files from Orivon ${shortSha(result.commit)} (${result.orivonVersion ?? 'no release'}, ${result.published ? 'published' : 'unpublished'}): ` +
    `${String(count('new'))} new, ${String(count('changed'))} changed, ${String(count('same'))} unchanged, ${String(result.removed.length)} removed; ` +
    `${String(result.generated.filter((entry) => entry.status !== 'same').length)} of ${String(result.generated.length)} generated files rewritten${storeHead}${docsHead}`
  const rows = [
    ...result.files.filter((entry) => entry.status !== 'same').map((entry) => `  ${entry.status}: ${entry.to}`),
    ...result.storeFiles.filter((entry) => entry.status !== 'same').map((entry) => `  ${entry.status}: ${entry.to}`),
    ...result.docsFiles.filter((entry) => entry.status !== 'same').map((entry) => `  ${entry.status}: ${entry.to}`),
    ...result.generated.filter((entry) => entry.status !== 'same').map((entry) => `  generated ${entry.status}: ${entry.to}`),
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
