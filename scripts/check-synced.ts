// A copy of an Orivon file (or of a file of the Store site, or a documentation page) is never edited here, so every one must hash to what
// SOURCE.json recorded when the sync wrote it, and nothing may sit among them
// that the sync did not write; the generated files are rebuilt from the copies
// and compared byte for byte. With `--against <orivon checkout>` the copies are
// also rebuilt from the commit SOURCE.json names, with `--against-store <store checkout>` the Store site's
// from its commit, and with `--against-docs <docs checkout>` the pages': the local release checklist, since CI has no checkout of any.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isInvokedDirectly, report, rootFromArgv, walkTree } from './lib.ts'
import type { Problem } from './lib.ts'
import { archiveFiles, isPublished, orivonVersionOf, PUBLIC_REMOTE } from './sync/archive.ts'
import { generatedAgainst, generatedProblems } from './sync/check-generated.ts'
import { DEVELOPER_MODE_DIR } from './sync/gen-compat.ts'
import { MANIFEST, manifestYields, plainTargets, syncedDirectories } from './sync/manifest.ts'
import type { SyncEntry } from './sync/manifest.ts'
import { publicSuffixPackage } from './sync/generate.ts'
import { hasDirectory, pinnedVersion } from './sync/orivon-tree.ts'
import { archivePaths, buildPlan } from './sync/plan.ts'
import type { PlannedFile } from './sync/plan.ts'
import { SOURCE_FILE, parseSourceFile, readSourceText, sha256 } from './sync/source-file.ts'
import type { PinnedSource, SourceFile } from './sync/source-file.ts'
import type { SyncSource } from './sync/manifest.ts'
import { SyncError } from './sync/sync-error.ts'

export interface SyncedOptions {
  /** The directories the sync owns outright, as the manifest gives them. */
  directories?: readonly string[]
  manifest?: readonly SyncEntry[]
  /** The Orivon checkout's remote that is the public repository, for `--against`; `origin` by default. The Store checkout is asked the same. */
  publicRemote?: string
  /** A checkout of the Store site, for `--against-store`. */
  storeCheckout?: string
  /** A checkout of the documentation, for `--against-docs`. */
  docsCheckout?: string
}

const RESYNC = 'run npm run sync -- <orivon checkout> --commit <sha>'

async function readSource (root: string): Promise<{ source: SourceFile } | { problems: Problem[] }> {
  const text = await readSourceText(root)
  if (text === undefined) return { problems: [{ file: SOURCE_FILE, what: `is missing: ${RESYNC}` }] }
  const parsed = parseSourceFile(text)
  return 'problem' in parsed ? { problems: [{ file: SOURCE_FILE, what: parsed.problem }] } : parsed
}

function isSafePath (path: string): boolean {
  return !path.startsWith('/') && !path.split('/').includes('..')
}

export async function checkSynced (root: string, options: SyncedOptions = {}): Promise<Problem[]> {
  const read = await readSource(root)
  if ('problems' in read) return read.problems
  const { source } = read
  const problems: Problem[] = []
  if (!/^[0-9a-f]{40}$/.test(source.commit)) {
    problems.push({ file: SOURCE_FILE, what: `commit "${source.commit}" is not a 40-hex sha: a branch name moves, a sha does not` })
  }
  const manifest = options.manifest ?? MANIFEST
  const knownCommit = /^[0-9a-f]{40}$/.test(source.commit)
  if (source.store !== undefined && !/^[0-9a-f]{40}$/.test(source.store.commit)) {
    problems.push({ file: SOURCE_FILE, what: `store commit "${source.store.commit}" is not a 40-hex sha: a branch name moves, a sha does not` })
  }
  if (source.docs !== undefined && !/^[0-9a-f]{40}$/.test(source.docs.commit)) {
    problems.push({ file: SOURCE_FILE, what: `docs commit "${source.docs.commit}" is not a 40-hex sha: a branch name moves, a sha does not` })
  }
  const copies = { ...source.files, ...(source.store?.files ?? {}), ...(source.docs?.files ?? {}) }
  const unrecorded = new Set<string>()
  for (const path of knownCommit ? plainTargets(source.commit, manifest) : []) {
    if (copies[path] !== undefined) continue
    unrecorded.add(path)
    problems.push({ file: path, what: `is copied by the manifest but has no entry in ${SOURCE_FILE}: ${RESYNC}` })
  }
  for (const [path, entry] of Object.entries(copies)) {
    if (knownCommit && isSafePath(path) && !manifestYields(path, source.commit, manifest)) {
      problems.push({ file: path, what: `is listed in ${SOURCE_FILE} but the manifest yields no such file: remove the entry, or ${RESYNC}` })
    }
    if (!isSafePath(path)) {
      problems.push({ file: SOURCE_FILE, what: `lists "${path}", which is not a path inside the repository` })
      continue
    }
    const bytes = await readFile(join(root, path)).catch(() => undefined)
    if (bytes === undefined) problems.push({ file: path, what: `is listed in ${SOURCE_FILE} but missing: restore it from git, or ${RESYNC}` })
    else if (sha256(bytes) !== entry.here) problems.push({ file: path, what: `differs from ${SOURCE_FILE}: a synced file is never edited by hand; restore it from git, or ${RESYNC}` })
  }
  for (const directory of options.directories ?? syncedDirectories(manifest)) {
    const { files, symlinks } = await walkTree(join(root, directory))
    for (const file of files) {
      if (copies[`${directory}${file}`] === undefined && !unrecorded.has(`${directory}${file}`)) {
        problems.push({ file: `${directory}${file}`, what: `is in a synced directory but not in ${SOURCE_FILE}: a synced directory holds only what the sync wrote; move it elsewhere or delete it` })
      }
    }
    for (const link of symlinks) problems.push({ file: `${directory}${link}`, what: 'is a symbolic link in a synced directory, which holds regular files only: delete it' })
  }
  if (/^[0-9a-f]{40}$/.test(source.commit)) problems.push(...await generatedProblems(root, source))
  return problems
}

async function rebuild (checkout: string, commit: string, manifest: readonly SyncEntry[], from: SyncSource): Promise<{ plan: PlannedFile[] } | Problem> {
  try {
    const archived = await archiveFiles(checkout, commit, archivePaths(manifest, from))
    return { plan: buildPlan(archived, manifest, commit, from) }
  } catch (error) {
    if (!(error instanceof SyncError)) throw error
    return { file: SOURCE_FILE, what: `cannot be checked against ${commit}: ${error.message}` }
  }
}

/** The differences between what `plan` yields and what SOURCE.json and the disk hold for those copies. */
async function planProblems (root: string, plan: readonly PlannedFile[], recorded: SourceFile['files'], commit: string, label: string): Promise<Problem[]> {
  const problems: Problem[] = []
  const left = new Set(Object.keys(recorded))
  for (const file of plan) {
    left.delete(file.to)
    const entry = recorded[file.to]
    if (entry === undefined) {
      problems.push({ file: file.to, what: `is copied from ${file.from} at ${commit} but not in ${SOURCE_FILE}` })
      continue
    }
    if (entry.from !== file.from || entry.upstream !== file.upstreamHash || entry.here !== file.hereHash) {
      problems.push({ file: file.to, what: `is recorded differently from ${file.from} at ${commit}: ${RESYNC}` })
    }
    const bytes = await readFile(join(root, file.to)).catch(() => undefined)
    if (bytes === undefined || !bytes.equals(file.here)) problems.push({ file: file.to, what: `is not byte for byte what ${file.from} at ${commit} becomes: ${RESYNC}` })
  }
  for (const path of left) problems.push({ file: path, what: `is in ${SOURCE_FILE} but ${commit} of the ${label} no longer yields it: ${RESYNC}` })
  return problems
}

interface PinnedNames {
  /** The key of the record in SOURCE.json. */
  key: 'store' | 'docs'
  /** The checkout, as the sentences call it. */
  site: string
  /** The flag that names the checkout. */
  flag: string
  /** What the flag's value is a checkout of. */
  what: string
  checkout: string | undefined
}

/** The copies of a source other than Orivon rebuilt from the commit SOURCE.json records for it, and its published flag looked up again. */
async function pinnedAgainst (root: string, record: PinnedSource | undefined, names: PinnedNames, options: SyncedOptions): Promise<Problem[]> {
  if (record === undefined) return []
  if (names.checkout === undefined) return [{ file: SOURCE_FILE, what: `records ${names.site} at ${record.commit}: pass ${names.flag} <${names.what}> so its copies are rebuilt too` }]
  const rebuilt = await rebuild(names.checkout, record.commit, options.manifest ?? MANIFEST, names.key)
  if ('what' in rebuilt) return [rebuilt]
  const published = await isPublished(names.checkout, record.commit, options.publicRemote ?? PUBLIC_REMOTE)
  const problems = await planProblems(root, rebuilt.plan, record.files, record.commit, names.site.replace(/^the /, ''))
  if (published !== record.published) {
    problems.unshift({ file: SOURCE_FILE, what: `${names.key} published is ${String(record.published)} but the checkout says ${record.commit} ${published ? 'is' : 'is not'} reachable from the public main: ${RESYNC}` })
  }
  return problems
}

/** Rebuilds the copies from the commit `SOURCE.json` records and reports every difference from what is here. */
export async function checkAgainst (root: string, checkout: string, options: SyncedOptions = {}): Promise<Problem[]> {
  const read = await readSource(root)
  if ('problems' in read) return read.problems
  const { source } = read
  const rebuilt = await rebuild(checkout, source.commit, options.manifest ?? MANIFEST, 'orivon')
  if ('what' in rebuilt) return [rebuilt]
  const { plan } = rebuilt
  const planned = new Map(plan.map((file) => [file.to, file.here]))
  let publicSuffixVersion: string
  try {
    publicSuffixVersion = await pinnedVersion(checkout, source.commit, publicSuffixPackage(planned, source.commit))
  } catch (error) {
    if (!(error instanceof SyncError)) throw error
    return [{ file: SOURCE_FILE, what: `cannot be checked against ${source.commit}: ${error.message}` }]
  }
  const found = {
    version: await orivonVersionOf(checkout, source.commit),
    published: await isPublished(checkout, source.commit, options.publicRemote ?? PUBLIC_REMOTE),
    developerMode: await hasDirectory(checkout, source.commit, DEVELOPER_MODE_DIR),
    publicSuffixVersion
  }
  const problems: Problem[] = []
  if (found.version !== source.orivonVersion) {
    problems.push({ file: SOURCE_FILE, what: `orivonVersion is ${String(source.orivonVersion)} but the release tags of the checkout give ${String(found.version)} for ${source.commit}: ${RESYNC}` })
  }
  if (found.published !== source.published) {
    problems.push({ file: SOURCE_FILE, what: `published is ${String(source.published)} but the checkout says ${source.commit} ${found.published ? 'is' : 'is not'} reachable from the public main: ${RESYNC}` })
  }
  problems.push(...await planProblems(root, plan, source.files, source.commit, 'Orivon checkout'))
  problems.push(...await pinnedAgainst(root, source.store, { key: 'store', site: 'the Store site', flag: '--against-store', what: 'store checkout', checkout: options.storeCheckout }, options))
  problems.push(...await pinnedAgainst(root, source.docs, { key: 'docs', site: 'the docs checkout', flag: '--against-docs', what: 'docs checkout', checkout: options.docsCheckout }, options))
  problems.push(...await generatedAgainst(root, source, planned, found))
  return problems
}

if (isInvokedDirectly(import.meta.url)) {
  const args = process.argv.slice(2)
  const valueOf = (flag: string): { at: number, value: string | undefined } => {
    const at = args.indexOf(flag)
    return { at, value: at === -1 ? undefined : args[at + 1] }
  }
  const against = valueOf('--against')
  const againstStore = valueOf('--against-store')
  const againstDocs = valueOf('--against-docs')
  const remote = valueOf('--public-remote')
  if (against.at !== -1 && against.value === undefined) {
    process.stderr.write('check:synced: --against needs an Orivon checkout\n')
    process.exitCode = 1
  } else if (againstStore.at !== -1 && againstStore.value === undefined) {
    process.stderr.write('check:synced: --against-store needs a checkout of the Store site\n')
    process.exitCode = 1
  } else if (againstDocs.at !== -1 && againstDocs.value === undefined) {
    process.stderr.write('check:synced: --against-docs needs a checkout of the documentation\n')
    process.exitCode = 1
  } else if (remote.at !== -1 && remote.value === undefined) {
    process.stderr.write('check:synced: --public-remote needs a remote name\n')
    process.exitCode = 1
  } else {
    const flagged = new Set([against, againstStore, againstDocs, remote].flatMap(({ at }) => (at === -1 ? [] : [at, at + 1])))
    const root = rootFromArgv(['', '', ...args.filter((_arg, index) => !flagged.has(index))])
    const problems = await checkSynced(root)
    const options: SyncedOptions = { ...(remote.value === undefined ? {} : { publicRemote: remote.value }), ...(againstStore.value === undefined ? {} : { storeCheckout: againstStore.value }), ...(againstDocs.value === undefined ? {} : { docsCheckout: againstDocs.value }) }
    if (against.value !== undefined) problems.push(...await checkAgainst(root, against.value, options))
    report('check:synced', problems)
  }
}
