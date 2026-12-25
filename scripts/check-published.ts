// A release carries what Orivon's public repository holds: SOURCE.json must say
// the commit it was synced from is reachable from the public main (and, when it
// records the Store site's listing reader or the documentation pages, that their
// commits are public and their repositories are named), and the compatibility table must hold no entry for a
// commit that is not. PRE-RELEASE.md says that Orivon has not released
// integrations yet: while it is in the tree, a sync of a commit ahead of the
// public repository is what the packages are meant to carry, so its
// `published: false` is no problem. A page that stays once every record is
// public is one. This guard is the release's, so it is not part of
// `npm run check`.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isInvokedDirectly, report, rootFromArgv } from './lib.ts'
import type { Problem } from './lib.ts'
import { COMPAT_FILE, parseCompat } from './sync/gen-compat.ts'
import { SOURCE_FILE, parseSourceFile, readSourceText } from './sync/source-file.ts'
import { SyncError } from './sync/sync-error.ts'

export const PRE_RELEASE_PAGE = 'PRE-RELEASE.md'

export async function checkPublished (root: string): Promise<Problem[]> {
  const text = await readSourceText(root)
  if (text === undefined) return [{ file: SOURCE_FILE, what: 'is missing, so no commit can be shown to be public' }]
  const parsed = parseSourceFile(text)
  if ('problem' in parsed) return [{ file: SOURCE_FILE, what: parsed.problem }]
  const { source } = parsed
  const problems: Problem[] = []
  if (!source.published) {
    problems.push({ file: SOURCE_FILE, what: `records published: false: ${source.commit} is not in the public Orivon repository; sync from a public commit (npm run sync -- <orivon checkout> --commit <sha>) before a release` })
  }
  if (source.store !== undefined && !source.store.published) {
    problems.push({ file: SOURCE_FILE, what: `records store published: false: ${source.store.commit} is not in a public repository; sync the Store site's listing reader from a public commit (--store <store checkout>) before a release` })
  }
  if (source.store !== undefined && source.store.repository === null) {
    problems.push({ file: SOURCE_FILE, what: 'records store repository: null: name the public repository of the Store site there before a release' })
  }
  if (source.docs !== undefined && !source.docs.published) {
    problems.push({ file: SOURCE_FILE, what: `records docs published: false: ${source.docs.commit} is not in a public repository; sync the documentation pages from a public commit (--docs <docs checkout>) before a release` })
  }
  if (source.docs !== undefined && source.docs.repository === null) {
    problems.push({ file: SOURCE_FILE, what: 'records docs repository: null: name the public repository of the documentation there before a release' })
  }
  const compat = await readFile(join(root, COMPAT_FILE), 'utf8').catch(() => undefined)
  if (compat === undefined) return [...problems, { file: COMPAT_FILE, what: 'is missing' }]
  const before = await isBeforeRelease(root)
  try {
    for (const entry of parseCompat(compat)) {
      if (!entry.published) problems.push({ file: COMPAT_FILE, what: `holds an entry for ${entry.commit}, which is not published: no release ran it, so a sync of a public commit drops it` })
    }
  } catch (error) {
    if (!(error instanceof SyncError)) throw error
    return [...problems, { file: COMPAT_FILE, what: error.message }]
  }
  if (!before) return problems
  if (problems.length > 0) return []
  return [{ file: PRE_RELEASE_PAGE, what: 'describes the time before the release, and every synced commit is public: delete it, and every link to it (npm run check:docs-links finds them), before a release' }]
}

/** Whether the tree says that Orivon has not released integrations yet. */
export async function isBeforeRelease (root: string): Promise<boolean> {
  return readFile(join(root, PRE_RELEASE_PAGE)).then(() => true, () => false)
}

if (isInvokedDirectly(import.meta.url)) {
  const root = rootFromArgv()
  const problems = await checkPublished(root)
  if (problems.length === 0 && await isBeforeRelease(root)) process.stdout.write(`check:published: ${PRE_RELEASE_PAGE} is in the tree, so a synced commit need not be public yet\n`)
  report('check:published', problems)
}
