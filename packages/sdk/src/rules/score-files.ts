// A Web3 Score provider's verdicts are filed by bucket: a client hashes the identifier it asks about, takes the first characters and fetches
// that bucket's file alone, so a verdict in another file is never found and reads as "no score". The bucket and the folders come from the
// browser's own client (`bucketOf`, `readProvider`), whose values the sync records.
import { createHash } from 'node:crypto'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'

const DESCRIPTION = 'provider.json'

function json (ctx: Context, path: string): unknown {
  try {
    return JSON.parse(ctx.site.read(path)?.toString('utf8') ?? '')
  } catch {
    return undefined
  }
}

/** A verdict filed in a bucket file other than its identifier's, in the files of a project that declares a score provider: the file it belongs in is named. */
export function scoreFilesRule (ctx: Context): Finding[] {
  const rule = ctx.target.scoreFilesRule
  const declared: unknown[] = Array.isArray(ctx.manifest['integrations']) ? ctx.manifest['integrations'] : []
  if (rule === undefined || !declared.some((raw) => typeof raw === 'object' && raw !== null && (raw as Record<string, unknown>)['type'] === 'web3-score')) return []
  const files = ctx.site.files()
  const folder = ['', `${rule.folder}/`].find((candidate) => files.includes(`${candidate}${DESCRIPTION}`))
  const described = folder === undefined ? undefined : json(ctx, `${folder}${DESCRIPTION}`)
  const hexChars = typeof described === 'object' && described !== null ? (described as Record<string, unknown>)['bucketHexChars'] : undefined
  if (folder === undefined || typeof hexChars !== 'number' || !rule.hexChars.includes(hexChars)) return []
  const found: Finding[] = []
  for (const subject of rule.subjects) {
    const prefix = `${folder}${subject}/`
    for (const path of files.filter((file) => file.startsWith(prefix) && file.endsWith('.json') && !file.slice(prefix.length).includes('/'))) {
      const entries = (json(ctx, path) as { entries?: unknown } | undefined)?.entries
      if (!Array.isArray(entries)) continue
      const bucket = path.slice(prefix.length, -'.json'.length)
      entries.forEach((entry: unknown, index) => {
        const id = typeof entry === 'object' && entry !== null ? (entry as Record<string, unknown>)['id'] : undefined
        if (typeof id !== 'string') return
        const belongs = createHash(rule.algorithm).update(id, 'utf8').digest('hex').slice(0, hexChars)
        if (belongs !== bucket) found.push(problem(path, words.scoreWrongBucket(`entries[${String(index)}]`, id, bucket, belongs, `${prefix}${belongs}.json`)))
      })
    }
  }
  return found
}
