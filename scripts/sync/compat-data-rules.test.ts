import { describe, expect, it } from 'vitest'
import { readAddressRule, readFeedRule, readScoreFilesRule } from './compat-data-rules.ts'
import { CATALOGUE_FEED_SOURCE, INTEGRATION_TYPES_SOURCE, INTEGRATION_VALUES_SOURCE, PIN_SOURCE, PROVIDER_CHECKS_SOURCE, RUN_REFUSALS_SOURCE, SCORE_CLIENT_SOURCE, SCORE_PROVIDER_SOURCE } from './orivon-fixture.ts'
import { SyncError } from './sync-error.ts'

function failureOf (run: () => unknown): string {
  try {
    run()
  } catch (error) {
    if (error instanceof SyncError) return error.message
    throw error
  }
  return 'no failure'
}

const address = (values = INTEGRATION_VALUES_SOURCE, types = INTEGRATION_TYPES_SOURCE, pin = PIN_SOURCE): ReturnType<typeof readAddressRule> => readAddressRule(values, types, pin)
const feed = (source = CATALOGUE_FEED_SOURCE, checks = PROVIDER_CHECKS_SOURCE, refusals = RUN_REFUSALS_SOURCE, values = INTEGRATION_VALUES_SOURCE): ReturnType<typeof readFeedRule> => readFeedRule(source, checks, refusals, values)
const files = (client = SCORE_CLIENT_SOURCE, checks = PROVIDER_CHECKS_SOURCE, score = SCORE_PROVIDER_SOURCE): ReturnType<typeof readScoreFilesRule> => readScoreFilesRule(client, checks, score)

describe('readAddressRule', () => {
  it('names the patterns of a content identifier and an ENS name and the longest name, once address and ipfsAddress are the statements the SDK reproduces', () => {
    expect(address()).toEqual({ cid: '^b[a-z2-7]{20,200}$', cidV0: '^Qm[1-9A-HJ-NP-Za-km-z]{44}$', ethName: '^(?:[a-z0-9-]{1,63}\\.)+eth$', maxEthName: 253 })
  })

  it('follows a pattern or a length that changes, since each is read and not typed', () => {
    expect(address(INTEGRATION_VALUES_SOURCE.replace('MAX_ETH_NAME = 253', 'MAX_ETH_NAME = 100')).maxEthName).toBe(100)
    expect(address(INTEGRATION_VALUES_SOURCE, INTEGRATION_TYPES_SOURCE, PIN_SOURCE.replace('{20,200}', '{30,200}')).cid).toBe('^b[a-z2-7]{30,200}$')
    expect(address(INTEGRATION_VALUES_SOURCE.replace('{44}$/', '{46}$/')).cidV0).toBe('^Qm[1-9A-HJ-NP-Za-km-z]{46}$')
  })

  it('stops when a statement of address or ipfsAddress changes, is added or goes, or the function is gone', () => {
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE.replace('httpsUrlRejection(value) !== null) {', 'httpsUrlRejection(value) === null) {')))).toContain('address is no longer')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE.replace('an ipfs:// address, an ENS name or an https: URL', 'an https: URL')))).toContain('address is no longer')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE.replace('value.length <= MAX_ETH_NAME && ', '')))).toContain('address is no longer')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE.replace("if (!value.startsWith('ipfs://')) return false", "if (!value.startsWith('ipfs:')) return false")))).toContain('ipfsAddress is no longer')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE.replace('CID_PATTERN.test(cid) || CIDV0.test(cid)', 'CID_PATTERN.test(cid)')))).toContain('ipfsAddress is no longer')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE.replace('function ipfsAddress', 'function isIpfs')))).toContain('has no function `ipfsAddress`')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE.replace('export function address', 'export function where')))).toContain('has no function `address`')
  })

  it('stops when the patterns come from another place or are written another way', () => {
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE.replace("import { CID_PATTERN } from '../../broker/policy/pin.js'", "import { CID_PATTERN } from './other.js'")))).toContain('no longer imports `CID_PATTERN`')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE, INTEGRATION_TYPES_SOURCE, PIN_SOURCE.replace('export const CID_PATTERN', 'export const CID')))).toContain('has no `const CID_PATTERN`')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE.replace('const MAX_ETH_NAME = 253', 'const MAX_ETH_NAME = limit()')))).toContain('MAX_ETH_NAME is no number')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE.replace('const ETH_NAME = /^(?:[a-z0-9-]{1,63}\\.)+eth$/', "const ETH_NAME = new RegExp('x')")))).toContain('ETH_NAME is not a regular expression literal')
  })

  it('stops when the catalogue or the score reader asks another reader, another member or another key', () => {
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE, INTEGRATION_TYPES_SOURCE.replace("catalogue: (raw, path) => ({ feed: address(raw, path, 'feed') })", "catalogue: (raw, path) => ({ feed: httpsUrl(raw, path, 'feed') })")))).toContain('the reader of "catalogue" is no longer')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE, INTEGRATION_TYPES_SOURCE.replace("address: address(raw, path, 'address')", "address: httpsUrl(raw, path, 'address')")))).toContain('the reader of "web3-score" no longer holds')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE, INTEGRATION_TYPES_SOURCE.replace("address: address(raw, path, 'address')", "where: address(raw, path, 'address')")))).toContain('the reader of "web3-score" no longer holds')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE, INTEGRATION_TYPES_SOURCE.replace("import { address, httpsUrl", "import { httpsUrl")))).toContain('no longer imports `address`')
    expect(failureOf(() => address(INTEGRATION_VALUES_SOURCE, INTEGRATION_TYPES_SOURCE.replace("  catalogue: (raw, path)", "  catalogued: (raw, path)")))).toContain('TYPE_READERS has no reader of "catalogue"')
  })
})

describe('readFeedRule', () => {
  it('names the format of a feed, the most it may weigh and the browser\'s words for a feed that is not at its content address', () => {
    expect(feed()).toEqual({
      format: 'orivon-catalogue/1',
      maxBytes: 1048576,
      refusal: "This catalogue's feed is not at a content address. Orivon reads a feed only by the ipfs:// identifier of its file, so what it lists cannot change after you add it."
    })
  })

  it('follows a format, a size and a sentence that change, since each is read and not typed', () => {
    expect(feed(CATALOGUE_FEED_SOURCE.replace("'orivon-catalogue/1'", "'orivon-catalogue/2'")).format).toBe('orivon-catalogue/2')
    expect(feed(CATALOGUE_FEED_SOURCE.replace('1024 * 1024', '2048 * 1024')).maxBytes).toBe(2097152)
    expect(feed(CATALOGUE_FEED_SOURCE, PROVIDER_CHECKS_SOURCE, RUN_REFUSALS_SOURCE.replace('not at a content address', 'not content addressed')).refusal).toContain('not content addressed')
  })

  it('stops when contentAddress accepts another form, answers another way or is gone', () => {
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE.replace("address.startsWith('ipns://')", "address.startsWith('ipns:')")))).toContain('contentAddress is no longer')
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE.replace("if (address.startsWith('https://') || address.startsWith('http://')) return { ok: false, why: 'web' }", "if (address.startsWith('http://')) return { ok: false, why: 'web' }")))).toContain('contentAddress is no longer')
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE.replace('if (CID_PATTERN.test(rest) || CIDV0.test(rest)) return', 'if (CID_PATTERN.test(rest) || rest.endsWith(".eth")) return')))).toContain('contentAddress is no longer')
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE.replace('export function contentAddress', 'export function addressOf')))).toContain('has no function `contentAddress`')
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE.replace("why: isNameAddress(address) ? 'name'", "why: address.endsWith('.eth') ? 'name'")))).toContain('contentAddress is no longer')
  })

  it('stops when the CID patterns of the feed and of the manifest reader differ, or the pin file is not where it was', () => {
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE.replace('{44}$/', '{45}$/')))).toContain('CIDV0 is no longer the pattern the manifest reader holds')
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE.replace("'../broker/policy/pin.js'", "'../broker/policy/other.js'")))).toContain('no longer imports `CID_PATTERN`')
  })

  it('stops when the install no longer asks the feed first, or the feed is told another way', () => {
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE, PROVIDER_CHECKS_SOURCE.replace('if (!contentAddress(declaration.feed).ok)', 'if (declaration.feed === undefined)')))).toContain('the first statement of checkCatalogueFeed is no longer')
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE, PROVIDER_CHECKS_SOURCE.replace('return refused(feedNotContentAddressed())', 'return refused(feedUnreadable())')))).toContain('the first statement of checkCatalogueFeed is no longer')
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE.replace("value['format'] !== CATALOGUE_FORMAT", "value['format'] === undefined")))).toContain('the first statements of parseCatalogueFeed is no longer')
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE.replace('text.length > MAX_FEED_BYTES', 'text.length > 100')))).toContain('the first statement of parseCatalogueFeedText is no longer')
  })

  it('stops when the refusal is another kind, has no words or is gone', () => {
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE, PROVIDER_CHECKS_SOURCE, RUN_REFUSALS_SOURCE.replace("'feed-not-content-addressed'", "'feed-other'")))).toContain('feedNotContentAddressed is no longer')
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE, PROVIDER_CHECKS_SOURCE, RUN_REFUSALS_SOURCE.replace(/refusal\('feed-not-content-addressed', '.*'\)/, "refusal('feed-not-content-addressed', words())")))).toContain('feedNotContentAddressed is no longer')
    expect(failureOf(() => feed(CATALOGUE_FEED_SOURCE, PROVIDER_CHECKS_SOURCE, RUN_REFUSALS_SOURCE.replace('export const feedNotContentAddressed', 'export const feedElsewhere')))).toContain('feedNotContentAddressed is no longer')
  })
})

describe('readScoreFilesRule', () => {
  it('names the folder, the subjects, the lengths of a bucket and the hash, once bucketOf, the lookup and the layout are what the SDK reproduces', () => {
    expect(files()).toEqual({ folder: 'score', subjects: ['website', 'operation', 'integration'], hexChars: [1, 2], algorithm: 'sha256' })
  })

  it('follows a hash, a folder, a subject and a length that change, since each is read and not typed', () => {
    expect(files(SCORE_CLIENT_SOURCE.replace("createHash('sha256')", "createHash('sha512')")).algorithm).toBe('sha512')
    const folder = (text: string): string => text.replace("PUBLISHED_FOLDER = 'score'", "PUBLISHED_FOLDER = 'scores'")
    expect(files(folder(SCORE_CLIENT_SOURCE), folder(PROVIDER_CHECKS_SOURCE)).folder).toBe('scores')
    expect(files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE.replace("'integration']", "'integration', 'name']")).subjects).toEqual(['website', 'operation', 'integration', 'name'])
    expect(files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE, SCORE_PROVIDER_SOURCE.replace('bucketHexChars !== 2', 'bucketHexChars !== 2 && bucketHexChars !== 3')).hexChars).toEqual([1, 2, 3])
  })

  it('stops when bucketOf hashes another way or is gone', () => {
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE.replace(".update(id, 'utf8')", '.update(id)')))).toContain('bucketOf is no longer')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE.replace(".digest('hex')", ".digest('base64')")))).toContain('bucketOf is no longer')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE.replace('.slice(0, hexChars)', '.slice(0, 2)')))).toContain('bucketOf is no longer')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE.replace('function bucketOf', 'function bucketFor')))).toContain('has no function `bucketOf`')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE.replace("import { createHash } from 'node:crypto'", "import { createHash } from './crypto.js'")))).toContain('no longer imports `createHash`')
  })

  it('stops when a verdict is looked up another way than by its id in the file fetched for the bucket', () => {
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE, SCORE_PROVIDER_SOURCE.replace("item['id'] === id", "item['name'] === id")))).toContain('the first statements of findEvaluation is no longer')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE, SCORE_PROVIDER_SOURCE.replace("file['bucket'] !== bucket", "file['bucket'] === ''")))).toContain('the first statements of findEvaluation is no longer')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE, SCORE_PROVIDER_SOURCE.replace('export function findEvaluation', 'export function findVerdict')))).toContain('has no function `findEvaluation`')
  })

  it('stops when the files are fetched from another place, the two folders differ or the subjects are no list', () => {
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE.replace('${base}/${subject}/${bucket}.json', '${base}/${bucket}/${subject}.json')))).toContain('readProvider no longer holds')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE.replace('${typed}/provider.json', '${typed}/description.json')))).toContain('readProvider no longer holds')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE.replace("PUBLISHED_FOLDER = 'score'", "PUBLISHED_FOLDER = 'verdicts'")))).toContain('PUBLISHED_FOLDER is no longer the folder the install checks read')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE.replace("const SUBJECTS: readonly ScoreSubject[] = ['website', 'operation', 'integration']", 'const SUBJECTS = subjects()')))).toContain('SUBJECTS is not made of literals')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE.replace('const SUBJECTS', 'const KINDS')))).toContain('has no `const SUBJECTS`')
  })

  it('stops when the lengths of a bucket are held another way', () => {
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE, SCORE_PROVIDER_SOURCE.replace('if (bucketHexChars !== 1 && bucketHexChars !== 2) return undefined', 'if (bucketHexChars > 2) return undefined')))).toContain('parseDescriptor no longer holds')
    expect(failureOf(() => files(SCORE_CLIENT_SOURCE, PROVIDER_CHECKS_SOURCE, SCORE_PROVIDER_SOURCE.replace('export function parseDescriptor', 'export function parseDescription')))).toContain('has no function `parseDescriptor`')
  })
})
