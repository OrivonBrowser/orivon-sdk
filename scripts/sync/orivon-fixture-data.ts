// The part of the small Orivon (orivon-fixture.ts) that holds the data rules: the pin file's CID pattern, the catalogue feed's content address,
// the install's checks of a feed and a provider and the words they refuse a feed in, the client that files a verdict in a bucket, and the host a
// folder loaded for testing is served at with the rule that lets its words into the log. Each is Orivon's own file cut to the statements the sync reads.

export const PIN_SOURCE = `/** A CIDv1 in its default base32 string form. */
export const CID_PATTERN = /^b[a-z2-7]{20,200}$/
`

export const CATALOGUE_FEED_SOURCE = `import { CID_PATTERN } from '../broker/policy/pin.js'

export const CATALOGUE_FORMAT = 'orivon-catalogue/1'
/** The most a feed may weigh, as text. */
export const MAX_FEED_BYTES = 1024 * 1024

const CIDV0 = /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/
/** A name under any top-level domain. */
const NAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.){1,8}[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const MAX_NAME_CHARS = 253

export function contentAddress (address: string): FeedAddress {
  if (typeof address !== 'string') return { ok: false, why: 'invalid' }
  if (address.startsWith('ipfs://')) {
    const rest = address.slice('ipfs://'.length)
    if (CID_PATTERN.test(rest) || CIDV0.test(rest)) return { ok: true, cid: rest }
    return { ok: false, why: isNameAddress(rest.replace(/\\/$/, '')) ? 'name' : 'invalid' }
  }
  if (address.startsWith('ipns://')) return { ok: false, why: 'ipns' }
  if (address.startsWith('https://') || address.startsWith('http://')) return { ok: false, why: 'web' }
  return { ok: false, why: isNameAddress(address) ? 'name' : 'invalid' }
}

export function isNameAddress (address: string): boolean {
  return address.length <= MAX_NAME_CHARS && NAME.test(address)
}

export function parseCatalogueFeed (value: unknown): FeedParse {
  if (!isFields(value)) return { ok: false, reason: 'the feed is not an object' }
  if (value['format'] !== CATALOGUE_FORMAT) return { ok: false, reason: \`the feed's format is not \${CATALOGUE_FORMAT}\` }
  const name = cleanText(value['name'], MAX_FEED_NAME, true)
  return { ok: true, feed: { name, entries: [] } }
}

export function parseCatalogueFeedText (text: string): FeedParse {
  if (text.length > MAX_FEED_BYTES) return { ok: false, reason: 'the feed is larger than 1 MiB' }
  try {
    return parseCatalogueFeed(JSON.parse(text))
  } catch {
    return { ok: false, reason: 'the feed is not JSON' }
  }
}
`

export const PROVIDER_CHECKS_SOURCE = `const SUBJECTS: readonly ScoreSubject[] = ['website', 'operation', 'integration']
/** The folder a web3-score-manager build puts its files in, under the site that publishes them. */
const PUBLISHED_FOLDER = 'score'

async function readProvider (declaration: Web3ScoreIntegration, deps: ProviderCheckDeps): Promise<CheckResult> {
  const typed = providerBase(declaration.address, deps.isDevEthName)
  if (typed === undefined) return refused(providerSilent())
  let base = typed
  let described = await deps.fetchJson(\`\${typed}/provider.json\`)
  if (described.kind === 'missing' && !typed.endsWith(\`/\${PUBLISHED_FOLDER}\`)) {
    const inFolder = await deps.fetchJson(\`\${typed}/\${PUBLISHED_FOLDER}/provider.json\`)
    if (inFolder.kind !== 'missing') {
      base = \`\${typed}/\${PUBLISHED_FOLDER}\`
      described = inFolder
    }
  }
  for (const subject of subjectsOf(declaration)) {
    const file = await deps.fetchJson(\`\${base}/\${subject}/\${bucket}.json\`)
    if (file.kind === 'failed') return refused(providerSilent())
  }
  return ok
}

export async function checkCatalogueFeed (declaration: CatalogueIntegration, deps: ProviderCheckDeps): Promise<CheckResult> {
  if (!contentAddress(declaration.feed).ok) return refused(feedNotContentAddressed())
  const read = async (): Promise<CheckResult> => {
    const feed = await deps.fetchJson(servedFeedUrl(declaration.feed))
    return feed.kind === 'ok' && parseCatalogueFeed(feed.body).ok ? ok : refused(feedUnreadable())
  }
  return await within(deps.answerMs ?? ANSWER_MS, read(), feedUnreadable())
}
`

export const RUN_REFUSALS_SOURCE = `const refusal = (code: RunRefusalCode, words: string): RunRefusal => ({ code, words })

export const feedUnreadable = (): RunRefusal =>
  refusal('feed-unreadable', 'This catalogue did not answer with a feed Orivon can read.')

export const feedNotContentAddressed = (): RunRefusal =>
  refusal('feed-not-content-addressed', 'This catalogue\\'s feed is not at a content address. Orivon reads a feed only by the ipfs:// identifier of its file, so what it lists cannot change after you add it.')
`

export const SCORE_CLIENT_SOURCE = `import { createHash } from 'node:crypto'

/** The folder a web3-score-manager build puts the provider's files in, under the site that publishes them. */
const PUBLISHED_FOLDER = 'score'

export function bucketOf (id: string, hexChars: number): string {
  return createHash('sha256').update(id, 'utf8').digest('hex').slice(0, hexChars)
}
`

export const SCORE_PROVIDER_SOURCE = `export function parseDescriptor (value: unknown): ProviderDescriptor | undefined {
  if (!isFields(value) || value['standard'] !== SCORE_STANDARD) return undefined
  const name = text(value['name'], 1, 80)
  const bucketHexChars = value['bucketHexChars']
  const about = optionalText(value, 'about', 2048)
  if (name === undefined || about === null) return undefined
  // Wider buckets would mostly hold one known site each, so the request would name it.
  if (bucketHexChars !== 1 && bucketHexChars !== 2) return undefined
  return { name, bucketHexChars, about }
}

/** \`id\`'s evaluation in the bucket file a provider served for \`subject\`/\`bucket\`. */
export function findEvaluation (file: unknown, subject: ScoreSubject, bucket: string, id: string): BucketLookup {
  if (!isFields(file) || file['standard'] !== SCORE_STANDARD) return { kind: 'malformed', reason: \`not an \${SCORE_STANDARD} file\` }
  if (file['subject'] !== subject || file['bucket'] !== bucket) return { kind: 'malformed', reason: 'it answered for a different bucket' }
  const entries = file['entries']
  if (!Array.isArray(entries)) return { kind: 'malformed', reason: 'it lists no entries' }
  const entry: unknown = entries.find((item) => isFields(item) && item['id'] === id)
  if (!isFields(entry)) return { kind: 'none' }
  return { kind: 'found', evaluation: entry }
}
`

export const UNPACKED_ORIGIN_SOURCE = `/** The name every unpacked origin lies under. */
export const UNPACKED_HOST = 'unpacked.invalid'

const MAX_LABEL = 63
const HASH_CHARS = 8
const MAX_NAME = MAX_LABEL - HASH_CHARS - 1

const SLUG = new RegExp(\`^[a-z0-9](?:[a-z0-9-]{0,\${String(MAX_NAME - 2)}}[a-z0-9])?-[0-9a-f]{\${String(HASH_CHARS)}}$\`)

export function isUnpackedHost (host: string): boolean {
  const name = host.toLowerCase().replace(/\\.$/, '')
  const suffix = \`.\${UNPACKED_HOST}\`
  return name.endsWith(suffix) && SLUG.test(name.slice(0, -suffix.length))
}
`

export const FAILURE_LOG_SOURCE = `import { parsePrincipal } from '../../broker/policy/principal.js'
import { isUnpackedHost } from '../../integrations/unpacked-origin.js'

export function isLoadedForTesting (principal: Principal): boolean {
  const parsed = parsePrincipal(principal)
  if (parsed?.kind !== 'integration') return false
  try {
    const origin = new URL(parsed.origin)
    return origin.protocol === 'https:' && isUnpackedHost(origin.hostname)
  } catch {
    return false
  }
}

export function createFailureLog (principal: Principal, write: HostLogSink | undefined, now: () => number, installCheck = false, privateSession = false): FailureLog {
  const say = createHostConsoleLimit((text) => { write?.(text) }, now, { messageLimit: 2560, leftOut: 'more lines are left out' })
  const sayCheck = createHostConsoleLimit((text) => { write?.(text, 'log') }, now, { messageLimit: 2560, leftOut: 'more lines about the check are left out' })
  const words = (what: string, verb: string, code: OrivonErrorCode, said: string | undefined): string => \`\${what} \${verb} (\${code})\${said === undefined ? '' : \`: \${said}\`}\`
  const note: FailureLog['note'] = (what, code, said) => { say(\`[integration-host] \${principal} \${words(what, 'failed', code, said)}\`) }
  const ownText = !privateSession && isLoadedForTesting(principal)
  return {
    note,
    replied: (what, code, detail) => {
      if (installCheck) sayCheck(\`[integration-host] \${principal} (install check) \${words(what, 'refused', code, ownText ? detail : undefined)}\`)
      else note(what, code, ownText ? detail : undefined)
    },
    refused: (what, error) => failureOf(error)
  }
}
`
