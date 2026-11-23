import { describe, expect, it } from 'vitest'
import { readUnpackedHostRule } from './compat-unpacked-host.ts'
import { FAILURE_LOG_SOURCE, UNPACKED_ORIGIN_SOURCE } from './orivon-fixture.ts'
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

const rule = (origin = UNPACKED_ORIGIN_SOURCE, log = FAILURE_LOG_SOURCE): ReturnType<typeof readUnpackedHostRule> => readUnpackedHostRule(origin, log)

describe('readUnpackedHostRule', () => {
  it('names the protocol, the name every folder lies under and the pattern of its label, once isUnpackedHost and the failure log are what the SDK reproduces', () => {
    expect(rule()).toEqual({ protocol: 'https:', host: 'unpacked.invalid', slug: '^[a-z0-9](?:[a-z0-9-]{0,52}[a-z0-9])?-[0-9a-f]{8}$' })
  })

  it('follows a name, a protocol and the numbers of the label that change, since each is read and not typed', () => {
    expect(rule(UNPACKED_ORIGIN_SOURCE.replace("'unpacked.invalid'", "'folder.invalid'")).host).toBe('folder.invalid')
    expect(rule(UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE.replace("'https:'", "'http:'")).protocol).toBe('http:')
    expect(rule(UNPACKED_ORIGIN_SOURCE.replace('HASH_CHARS = 8', 'HASH_CHARS = 12')).slug).toBe('^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?-[0-9a-f]{12}$')
    expect(rule(UNPACKED_ORIGIN_SOURCE.replace('MAX_LABEL = 63', 'MAX_LABEL = 40')).slug).toBe('^[a-z0-9](?:[a-z0-9-]{0,29}[a-z0-9])?-[0-9a-f]{8}$')
  })

  it('stops when isUnpackedHost asks another name or another pattern, is written another way or is gone', () => {
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE.replace('name.endsWith(suffix) && ', '')))).toContain('isUnpackedHost is no longer')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE.replace('SLUG.test(name.slice(0, -suffix.length))', 'SLUG.test(name)')))).toContain('isUnpackedHost is no longer')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE.replace('host.toLowerCase().replace', 'host.replace')))).toContain('isUnpackedHost is no longer')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE.replace('export function isUnpackedHost', 'export function isFolderHost')))).toContain('has no function `isUnpackedHost`')
  })

  it('stops when the label is cut by another rule or the numbers are not numbers', () => {
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE.replace('MAX_LABEL - HASH_CHARS - 1', 'MAX_LABEL - HASH_CHARS')))).toContain('MAX_NAME is no longer')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE.replace('{0,${String(MAX_NAME - 2)}}', '{0,${String(MAX_NAME - 1)}}')))).toContain('SLUG is no longer')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE.replace('new RegExp(', 'new RegExp(`x`+')))).toContain('SLUG is no longer')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE.replace('const HASH_CHARS = 8', 'const HASH_CHARS = digits()')))).toContain('HASH_CHARS is no number')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE.replace("UNPACKED_HOST = 'unpacked.invalid'", 'UNPACKED_HOST = hostName()')))).toContain('is not made of literals')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE.replace('const SLUG', 'const LABEL')))).toContain('SLUG is no longer')
  })

  it('stops when isLoadedForTesting asks another thing or takes another host', () => {
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE.replace("parsed?.kind !== 'integration'", "parsed?.kind !== 'site'")))).toContain('the first statements of isLoadedForTesting is no longer')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE.replace('isUnpackedHost(origin.hostname)', 'isUnpackedHost(origin.host)')))).toContain('isLoadedForTesting no longer ends with')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE.replace("origin.protocol === 'https:' && ", '')))).toContain('isLoadedForTesting no longer ends with')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE.replace('} catch {\n    return false', '} catch {\n    return true')))).toContain('isLoadedForTesting no longer ends with')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE.replace('export function isLoadedForTesting', 'export function isLoaded')))).toContain('has no function `isLoadedForTesting`')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE.replace("import { isUnpackedHost } from '../../integrations/unpacked-origin.js'", "import { isUnpackedHost } from './other.js'")))).toContain('no longer imports `isUnpackedHost`')
  })

  it('stops when the log gives an integration\'s own text to more than a folder loaded for testing', () => {
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE.replace('note(what, code, ownText ? detail : undefined)', 'note(what, code, detail)')))).toContain('createFailureLog no longer returns `replied:')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE.replace('const ownText = isLoadedForTesting(principal)', 'const ownText = true')))).toContain('createFailureLog no longer holds `const ownText')
    expect(failureOf(() => rule(UNPACKED_ORIGIN_SOURCE, FAILURE_LOG_SOURCE.replace('    replied: (what', '    answered: (what')))).toContain('createFailureLog no longer returns `replied:')
  })
})
