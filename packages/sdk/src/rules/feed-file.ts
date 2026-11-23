// The feed of a catalogue is a file the project keeps and names by its content identifier, so an edit to the file that leaves `feed` as it was
// is a feed nobody can fetch the new text from. The folder's feed files are the JSON files that carry the format the install reads, and the
// identifier is the one `ipfs add` prints for each (`fileCid`, the importer `pack` uses).
import { fileCid } from '../car.ts'
import { warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import type { Site } from '../site.ts'
import * as words from '../words.ts'
import type { CompatEntry } from '../compat.ts'
import type { Context, EntryContext } from './context.ts'
import { ipfsCid } from './address.ts'

type FeedRule = NonNullable<CompatEntry['feedRule']>

/** The folder's feed files: a `.json` file of at most the size the install reads that is an object with the feed's format. */
function feedFiles (site: Site, rule: FeedRule): { path: string, bytes: Buffer }[] {
  const found: { path: string, bytes: Buffer }[] = []
  for (const path of site.files()) {
    const bytes = path.endsWith('.json') ? site.read(path) : undefined
    if (bytes === undefined || bytes.toString('utf8').length > rule.maxBytes) continue
    try {
      const value: unknown = JSON.parse(bytes.toString('utf8'))
      if (typeof value === 'object' && value !== null && (value as Record<string, unknown>)['format'] === rule.format) found.push({ path, bytes })
    } catch {
      // A file that is no JSON is no feed.
    }
  }
  return found
}

/** A catalogue whose `feed` is the identifier of none of the folder's feed files is warned of with every identifier, when the folder has any: a folder with none names a feed kept elsewhere. A warning, since the browser cannot know which file is meant and this is told by the file's format. */
export async function feedFileRule (ctx: Context, entries: readonly EntryContext[]): Promise<Finding[]> {
  const { addressRule: address, feedRule: rule } = ctx.target
  if (address === undefined || rule === undefined) return []
  const named = entries.flatMap((ec) => {
    const value = ec.raw['feed']
    const parsed = ec.type === 'catalogue' && typeof value === 'string' ? ipfsCid(value, address) : undefined
    return parsed === undefined ? [] : [{ ec, value: value as string, ...parsed }]
  })
  if (named.length === 0) return []
  const files = feedFiles(ctx.site, rule)
  if (files.length === 0) return []
  const found: Finding[] = []
  const ids = new Map<number, { path: string, cid: string }[]>()
  for (const { ec, value, cid, version } of named) {
    if (!ids.has(version)) ids.set(version, await Promise.all(files.map(async (file) => ({ path: file.path, cid: await fileCid(file.bytes, version as 0 | 1) }))))
    const held = ids.get(version) ?? []
    if (!held.some((file) => file.cid === cid)) found.push(warning(MANIFEST_PATH, words.feedStale(ec.at, value, version, held)))
  }
  return found
}
