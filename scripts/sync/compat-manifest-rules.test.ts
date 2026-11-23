import { describe, expect, it } from 'vitest'
import { checkHttpsUrlReader, readEndpointOriginRule, readSearchUrlRule, readSupportIssuesRule } from './compat-manifest-rules.ts'
import { HTTPS_URL_SOURCE, INTEGRATION_TYPES_SOURCE, INTEGRATION_VALUES_SOURCE, MANIFEST_PARSER } from './orivon-fixture.ts'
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

describe('readSearchUrlRule', () => {
  it('names the placeholder, once searchUrl is the statements the SDK reproduces and the search reader asks it of url', () => {
    expect(readSearchUrlRule(INTEGRATION_TYPES_SOURCE)).toEqual({ placeholder: '%s' })
  })

  it('follows a placeholder that changes, and stops when what the message says of it does not change with it', () => {
    expect(failureOf(() => readSearchUrlRule(INTEGRATION_TYPES_SOURCE.replace("split('%s')", "split('{q}')")))).toContain('searchUrl is no longer')
    const renamed = INTEGRATION_TYPES_SOURCE.replace("split('%s')", "split('{q}')").replace('as %s:', 'as {q}:')
    expect(readSearchUrlRule(renamed)).toEqual({ placeholder: '{q}' })
  })

  it('stops when the count, the order of the checks or the words change, or the function or its reader is gone', () => {
    expect(failureOf(() => readSearchUrlRule(INTEGRATION_TYPES_SOURCE.replace('.length !== 2', '.length > 3')))).toContain('searchUrl is no longer')
    expect(failureOf(() => readSearchUrlRule(INTEGRATION_TYPES_SOURCE.replace('exactly once', 'at least once')))).toContain('searchUrl is no longer')
    expect(failureOf(() => readSearchUrlRule(INTEGRATION_TYPES_SOURCE.replace("httpsUrl(raw, path, 'url', true)", "httpsUrl(raw, path, 'url')")))).toContain('searchUrl is no longer')
    expect(failureOf(() => readSearchUrlRule(INTEGRATION_TYPES_SOURCE.replace('function searchUrl', 'function searchAddress')))).toContain('has no function `searchUrl`')
    expect(failureOf(() => readSearchUrlRule(INTEGRATION_TYPES_SOURCE.replace("url: searchUrl(raw, path), suggest: httpsUrl(raw, path, 'suggest')", "url: httpsUrl(raw, path, 'url'), suggest: httpsUrl(raw, path, 'suggest')")))).toContain('the reader of "search" is no longer')
    expect(failureOf(() => readSearchUrlRule(INTEGRATION_TYPES_SOURCE.replace("  search: (raw, path)", "  searched: (raw, path)")))).toContain('TYPE_READERS has no reader of "search"')
    expect(failureOf(() => readSearchUrlRule(INTEGRATION_TYPES_SOURCE.replace('export const TYPE_READERS', 'export const READERS')))).toContain('has no `const TYPE_READERS`')
    expect(failureOf(() => readSearchUrlRule(INTEGRATION_TYPES_SOURCE.replace("url.split('%s').length !== 2", "count(url) !== 2")))).toContain('no longer counts a placeholder')
  })
})

describe('readEndpointOriginRule', () => {
  it('names the origin pattern, the record types it holds and the hosts that may name a port', () => {
    expect(readEndpointOriginRule(INTEGRATION_TYPES_SOURCE)).toEqual({ pattern: '^https:\\/\\/[^/?#]+\\/?$', records: ['ipfs', 'bzz'], localHosts: ['localhost', '127.0.0.1', '[::1]'] })
  })

  it('follows a record type or a host that is added, and a pattern that changes, since each is read and not typed', () => {
    const more = INTEGRATION_TYPES_SOURCE.replace("record === 'ipfs' || record === 'bzz'", "record === 'ipfs' || record === 'bzz' || record === 'ipns'")
    expect(readEndpointOriginRule(more).records).toEqual(['ipfs', 'bzz', 'ipns'])
    const hosts = INTEGRATION_TYPES_SOURCE.replace("hostname !== '[::1]'", "hostname !== '[::1]' && hostname !== '0.0.0.0'")
    expect(readEndpointOriginRule(hosts).localHosts).toEqual(['localhost', '127.0.0.1', '[::1]', '0.0.0.0'])
    expect(readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace('[^/?#]+\\/?$/', '[^/?#]+$/')).pattern).toBe('^https:\\/\\/[^/?#]+$')
  })

  it('stops when the check changes: another condition, another message, a statement added, the order of the operands', () => {
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace('!ORIGIN_ONLY.test(endpoint) ||', '')))).toContain('after its list of records, is no longer')
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace('a server alone on the default port', 'a server')))).toContain('after its list of records, is no longer')
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace('    return compact({ records, endpoint })', "    if (endpoint === 'x') reject('x')\n    return compact({ records, endpoint })")))).toContain('after its list of records, is no longer')
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace('(!ORIGIN_ONLY.test(endpoint) || nonDefaultPortOffComputer(endpoint))', '(nonDefaultPortOffComputer(endpoint) || !ORIGIN_ONLY.test(endpoint))')))).toContain('after its list of records, is no longer')
  })

  it('stops when the list of records is asked another way, or the reader is not the block it knew', () => {
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace("records?.some((record) => record === 'ipfs' || record === 'bzz')", "records?.includes('ipfs')")))).toContain('no longer asks `records?.some')
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace("const records = stringList(raw, path, 'records',", "const records = list(raw, path, 'records',")))).toContain('no longer a block that starts with `const records = stringList')
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace("'data-gathering': (raw, path) => {", "'data-gathering': (raw, path) => ((): Fields => {").replace("    return compact({ records, endpoint })\n  },", "    return compact({ records, endpoint })\n  })(),")))).toContain('no longer a block')
  })

  it('stops when the port rule, the origin pattern or the hosts are written another way', () => {
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace("return port !== '' && ", 'return ')))).toContain('nonDefaultPortOffComputer is no longer')
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace("hostname !== '127.0.0.1'", "!hostname.startsWith('127.')")))).toContain('nonDefaultPortOffComputer is no longer')
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace('const { port, hostname } = new URL(endpoint)', 'const { port, hostname } = new URL(endpoint, base)')))).toContain('nonDefaultPortOffComputer is no longer')
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace('function nonDefaultPortOffComputer', 'function portOffComputer')))).toContain('has no function `nonDefaultPortOffComputer`')
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace('const ORIGIN_ONLY', 'const ORIGIN')))).toContain('has no `const ORIGIN_ONLY`')
    expect(failureOf(() => readEndpointOriginRule(INTEGRATION_TYPES_SOURCE.replace(/\/\^https[^\n]*\n/, "'^https://x$'\n")))).toContain('ORIGIN_ONLY is not a regular expression literal')
  })
})

describe('readSupportIssuesRule', () => {
  it('holds once readSupport is the statements the SDK reproduces and the manifest parser reads the root with it', () => {
    expect(readSupportIssuesRule(HTTPS_URL_SOURCE, MANIFEST_PARSER)).toBe(true)
  })

  it('stops when a statement of readSupport changes, is added or goes, or the function is gone', () => {
    expect(failureOf(() => readSupportIssuesRule(HTTPS_URL_SOURCE.replace("reject('support.issues is required when support is present')", "reject('support.issues is required')"), MANIFEST_PARSER))).toContain('readSupport is no longer')
    expect(failureOf(() => readSupportIssuesRule(HTTPS_URL_SOURCE.replace('  const problem = httpsUrlRejection(issues)\n', ''), MANIFEST_PARSER))).toContain('readSupport is no longer')
    expect(failureOf(() => readSupportIssuesRule(HTTPS_URL_SOURCE.replace("  return { issues }\n", "  return { issues, other: 1 }\n"), MANIFEST_PARSER))).toContain('readSupport is no longer')
    expect(failureOf(() => readSupportIssuesRule(HTTPS_URL_SOURCE.replace('function readSupport', 'function readHelp'), MANIFEST_PARSER))).toContain('has no function `readSupport`')
  })

  it('stops when the manifest parser no longer calls it once, as the root does', () => {
    expect(failureOf(() => readSupportIssuesRule(HTTPS_URL_SOURCE, MANIFEST_PARSER.replace('const support = readSupport(value)', 'const support = undefined')))).toContain('no longer calls readSupport exactly once')
    expect(failureOf(() => readSupportIssuesRule(HTTPS_URL_SOURCE, MANIFEST_PARSER.replace('const support = readSupport(value)', 'const support = readSupport(value.other)')))).toContain('no longer calls readSupport exactly once')
    expect(failureOf(() => readSupportIssuesRule(HTTPS_URL_SOURCE, `${MANIFEST_PARSER}\nexport const again = readSupport({})\n`))).toContain('no longer calls readSupport exactly once')
  })
})

describe('checkHttpsUrlReader', () => {
  it('holds once httpsUrl is the statements the SDK reproduces and takes its rule from support.ts', () => {
    expect(checkHttpsUrlReader(INTEGRATION_VALUES_SOURCE)).toBeUndefined()
  })

  it('stops when a statement changes, is added or goes, the rule is another function, or the function is gone', () => {
    expect(failureOf(() => checkHttpsUrlReader(INTEGRATION_VALUES_SOURCE.replace('const problem = httpsUrlRejection(value)', 'const problem = value.startsWith(\'https:\') ? null : \'no\'')))).toContain('httpsUrl is no longer')
    expect(failureOf(() => checkHttpsUrlReader(INTEGRATION_VALUES_SOURCE.replace('if (typeof value !== \'string\') reject(`${path}.${key} must be a string, got ${describeValue(value)}`)\n', '')))).toContain('httpsUrl is no longer')
    expect(failureOf(() => checkHttpsUrlReader(INTEGRATION_VALUES_SOURCE.replace('${problem}: ${describeValue(value)}', '${problem}')))).toContain('httpsUrl is no longer')
    expect(failureOf(() => checkHttpsUrlReader(INTEGRATION_VALUES_SOURCE.replace("import { httpsUrlRejection } from './support.js'", "import { httpsUrlRejection } from './other.js'")))).toContain('no longer imports `httpsUrlRejection` from `./support.js`')
    expect(failureOf(() => checkHttpsUrlReader(INTEGRATION_VALUES_SOURCE.replace('function httpsUrl ', 'function httpsAddress ')))).toContain('has no function `httpsUrl`')
  })
})
