// The sentences `check` prints for the manifest rules that read an address are the browser's own: each is looked up, with its
// parameters written the way the browser writes them, in the source the sync recorded for the Orivon in SOURCE.json.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './lib.ts'
import { loadCompat } from '../packages/sdk/src/compat.ts'
import * as words from '../packages/sdk/src/words.ts'

const SOURCE = JSON.parse(await readFile(join(REPO_ROOT, 'SOURCE.json'), 'utf8')) as { commit: string }
const recorded = (name: string): Promise<string> => readFile(join(REPO_ROOT, 'scripts/sync/compat-inputs', SOURCE.commit.slice(0, 9), name), 'utf8')

/** The value a message shows, which the browser writes `describeValue(<name>)` and the SDK's `shown` stands for. */
const GOT = 'GOT'
const withValue = (message: string, name: string): string => message.replace(`"${GOT}"`, `\${describeValue(${name})}`)
const rejecting = (message: string): string => `reject(\`${message}\`)`

describe('the words of the address rules, as the browser\'s source recorded for SOURCE.json writes them', () => {
  it('has each reason of the https rule, as support.ts gives it', async () => {
    const support = await recorded('support.ts')
    for (const reason of [words.HTTPS_URL_UNSAFE, words.HTTPS_URL_NOT_ABSOLUTE, words.HTTPS_URL_SCHEME, words.HTTPS_URL_CREDENTIALS]) expect(support).toContain(`'${reason}'`)
    expect(support).toContain(`\`${words.httpsUrlLength(2048).replace('2048', '${MAX_ISSUES_LENGTH}')}\``)
  })

  it('has the sentence of an integration address that fails the rule, as httpsUrl gives it for a url, a suggest address and an endpoint', async () => {
    const values = await recorded('integration-values.ts')
    expect(values).toContain(rejecting(withValue(words.httpsUrlRefused('${path}.${key}', '${problem}', GOT), 'value')))
    expect(values).toContain(rejecting(withValue(words.mustBeString('${path}.${key}', GOT), 'value')))
  })

  it('has the sentences of the root\'s support, as readSupport gives them', async () => {
    const support = await recorded('support.ts')
    expect(support).toContain(rejecting(withValue(words.supportNotObject(GOT), 'raw')))
    expect(support).toContain(`reject('${words.SUPPORT_NEEDS_ISSUES}')`)
    expect(support).toContain(rejecting(withValue(words.mustBeString('support.issues', GOT), 'issues')))
    expect(support).toContain(rejecting(withValue(words.httpsUrlRefused('support.issues', '${problem}', GOT), 'issues')))
  })

  it('has the sentences of a search url and keyword the browser refuses, as searchUrlRejection, searchUrl and searchKeyword give them', async () => {
    const types = await recorded('integration-types.ts')
    for (const reason of [words.SEARCH_URL_SCHEME, words.searchUrlOnce('%s'), words.SEARCH_URL_QUERY_IN_HOST, words.HTTPS_URL_CREDENTIALS, words.SEARCH_URL_NO_HOST, words.HTTPS_URL_NOT_ABSOLUTE, words.HTTPS_URL_UNSAFE]) {
      expect(types).toContain(`return '${reason}'`)
    }
    expect(types).toContain(`return \`${words.httpsUrlLength(2048).replace('2048', '${String(MAX_SEARCH_URL)}')}\``)
    expect(types).toContain(rejecting(withValue(words.httpsUrlRefused('${path}.url', '${problem}', GOT), 'value')))
    expect(types).toContain(`skip(\`${withValue(words.searchKeywordGrammar('${path}', 20, GOT).replace('1-20', '1-${String(INTEGRATION_LIMITS.keywordLength)}'), 'value')}\`)`)
  })

  it('has the sentences of an integration\'s grants its type refuses, as readIntegrationCapabilities and checkConsistency give them', async () => {
    const capabilities = await recorded('integration-capabilities.ts')
    expect(capabilities).toContain(rejecting(words.networkMemberRefused('${field}', '${network}', '${type}', ["${NETWORK_CAPABILITIES.join(', ')}"])))
    expect(capabilities).toContain(rejecting(words.accountMediaRefused('${field}')))
    expect(await recorded('integrations.ts')).toContain(rejecting(words.libraryHasNoGrants('${path}')))
  })

  it('has the sentence of an endpoint that is no server alone, as the data-gathering reader gives it', async () => {
    expect(await recorded('integration-types.ts')).toContain(rejecting(withValue(words.endpointNotOrigin('${path}', GOT), 'endpoint')))
  })

  it('has the sentence of an address that is none of an ipfs:// address, an ENS name and an https: URL, as address gives it', async () => {
    expect(await recorded('integration-values.ts')).toContain(rejecting(withValue(words.addressRefused('${path}.${key}', GOT), 'value')))
  })

  it('has the words the compat entry holds for a feed the install refuses in the install\'s own source', async () => {
    const refusal = loadCompat().at(-1)?.feedRule?.refusal
    expect(refusal).toBeDefined()
    expect(await recorded('run-refusals.ts')).toContain(`'${(refusal ?? '').replaceAll("'", "\\'")}'`)
  })
})
