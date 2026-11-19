// A release carries what Orivon's public repository holds: SOURCE.json must say
// the commit it was synced from is reachable from the public main, and the
// compatibility table must hold no entry for a commit that is not. A sync of a
// commit ahead of the public repository records `published: false` on purpose,
// for development; this guard is the release's, so it is not part of
// `npm run check`.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isInvokedDirectly, report, rootFromArgv } from './lib.ts'
import type { Problem } from './lib.ts'
import { COMPAT_FILE, parseCompat } from './sync/gen-compat.ts'
import { SOURCE_FILE, parseSourceFile, readSourceText } from './sync/source-file.ts'
import { SyncError } from './sync/sync-error.ts'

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
  const compat = await readFile(join(root, COMPAT_FILE), 'utf8').catch(() => undefined)
  if (compat === undefined) return [...problems, { file: COMPAT_FILE, what: 'is missing' }]
  try {
    for (const entry of parseCompat(compat)) {
      if (!entry.published) problems.push({ file: COMPAT_FILE, what: `holds an entry for ${entry.commit}, which is not published: no release ran it, so a sync of a public commit drops it` })
    }
  } catch (error) {
    if (!(error instanceof SyncError)) throw error
    problems.push({ file: COMPAT_FILE, what: error.message })
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:published', await checkPublished(rootFromArgv()))
