// The part of the small Orivon (orivon-fixture.ts) that holds the readers of an integration's own members: the reader of each type's
// members (`integration-types.ts`) and the reader of an integration's `capabilities` (`integration-capabilities.ts`), each cut to the
// statements the sync reads.

export const INTEGRATION_TYPES_SOURCE = `import { INTEGRATION_LIMITS, SEARCH_KEYWORD_PATTERN } from '../../contracts/index.js'
import { SCHEME } from '../../protocols/protocol.js'
import { isFixedReservedScheme } from '../../protocols/reserved-names.js'
import { address, httpsUrl, compact, present, stringList, skip } from './integration-values.js'
import { UNSAFE_TEXT_CHARS, describeValue, reject } from './manifest.js'
import { readLoadRows } from './load-rows.js'

/** The longest address a search may go to. */
const MAX_SEARCH_URL = 2048

export function searchUrlRejection (value: string): string | null {
  if (value.length === 0 || value.length > MAX_SEARCH_URL) return \`must be 1 to \${String(MAX_SEARCH_URL)} characters\`
  if (UNSAFE_TEXT_CHARS.test(value) || /\\s/.test(value)) return 'must not contain whitespace or an unsafe character (a control code, bidi override or zero-width character)'
  const schemeEnd = value.indexOf('://')
  const scheme = schemeEnd === -1 ? '' : value.slice(0, schemeEnd)
  if (scheme !== 'https' && (!SCHEME.test(scheme) || isFixedReservedScheme(scheme))) return 'must start with https:// or with the lower-case scheme of an address Orivon opens, which is not one the browser keeps for itself'
  if (value.split('%s').length !== 2) return 'must carry the query exactly once, as %s'
  const authority = value.slice(schemeEnd + 3).split(/[/?#]/, 1)[0] ?? ''
  if (authority.includes('%s')) return 'must not carry the query in the host: a typed search must never choose which server is contacted'
  if (authority.includes('@')) return 'must not carry a user name or password'
  try {
    if (new URL(value.replace('%s', 'x')).hostname === '') return 'must name a host'
  } catch {
    return 'is not an absolute URL'
  }
  return null
}

function searchUrl (raw: Fields, path: string): string {
  const value = present(raw, 'url')
  if (value === undefined) reject(\`\${path}.url is required\`)
  if (typeof value !== 'string') reject(\`\${path}.url must be a string, got \${describeValue(value)}\`)
  const problem = searchUrlRejection(value)
  if (problem !== null) reject(\`\${path}.url \${problem}: \${describeValue(value)}\`)
  return value
}

function searchKeyword (raw: Fields, path: string): string | undefined {
  const value = present(raw, 'keyword')
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length === 0 || value.length > INTEGRATION_LIMITS.keywordLength || !SEARCH_KEYWORD_PATTERN.test(value)) {
    skip(\`\${path}.keyword must be 1-\${String(INTEGRATION_LIMITS.keywordLength)} letters, digits, dots, underscores or hyphens, got \${describeValue(value)}\`)
  }
  return value
}

function searchMode (raw: Fields, path: string): 'web2' | 'web3' | undefined {
  const value = present(raw, 'mode')
  if (value === undefined) return undefined
  if (value !== 'web2' && value !== 'web3') skip(\`\${path}.mode must be "web2" or "web3", got \${describeValue(value)}\`)
  return value
}

const ORIGIN_ONLY = /^https:\\/\\/[^/?#]+\\/?$/

/** The fence dials port 443 only, except for a server on this computer in a test build. */
function nonDefaultPortOffComputer (endpoint: string): boolean {
  const { port, hostname } = new URL(endpoint)
  return port !== '' && hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname !== '[::1]'
}

export const TYPE_READERS = {
  'data-gathering': (raw, path) => {
    const records = stringList(raw, path, 'records', (item, at) => { if (recordTypeDefinition(item) === undefined) skip(\`\${at} is not a record type this Orivon defines: \${describeValue(item)}\`) }, true)
    const endpoint = httpsUrl(raw, path, 'endpoint')
    // An IPFS or Swarm source is asked for blocks at paths of its own, so the declaration names the server, never a page of it.
    if (endpoint !== undefined && records?.some((record) => record === 'ipfs' || record === 'bzz') && (!ORIGIN_ONLY.test(endpoint) || nonDefaultPortOffComputer(endpoint))) reject(\`\${path}.endpoint must be the address of a server alone on the default port, such as https://host, got \${describeValue(endpoint)}\`)
    return compact({ records, endpoint, loadRows: readLoadRows(raw, path, records) })
  },
  'web3-score': (raw, path) => compact({
    address: address(raw, path, 'address'),
    outputs: stringList(raw, path, 'outputs', (item, at) => { if (!OUTPUT_KIND.test(item)) reject(\`\${at} must be a lower-case word, got \${describeValue(item)}\`) }, false, MAX_OUTPUTS)
  }),
  catalogue: (raw, path) => ({ feed: address(raw, path, 'feed') }),
  search: (raw, path) => compact({ url: searchUrl(raw, path), suggest: httpsUrl(raw, path, 'suggest'), keyword: searchKeyword(raw, path), mode: searchMode(raw, path) })
}
`

export const INTEGRATION_CAPABILITIES_SOURCE = `import { NETWORK_CAPABILITIES, NETWORK_FREE_TYPES } from '../../contracts/index.js'
import type { Capabilities, IntegrationType } from '../../contracts/index.js'
import { readCapabilities } from './capabilities.js'
import { present } from './integration-values.js'
import { reject } from './manifest.js'

export function readIntegrationCapabilities (entry: Fields, type: IntegrationType, path: string): Capabilities | undefined {
  const raw = present(entry, 'capabilities')
  if (raw === undefined) return undefined
  const field = \`\${path}.capabilities\`
  const declared = readCapabilities(raw, field)
  if ((NETWORK_FREE_TYPES as readonly string[]).includes(type)) {
    const network = NETWORK_CAPABILITIES.find((kind) => declared[kind] !== undefined)
    if (network !== undefined) reject(\`\${field}.\${network} is refused: a \${type} integration may declare no network member (\${NETWORK_CAPABILITIES.join(', ')})\`)
  }
  if (type === 'account') {
    const media = declared.media
    if (media?.microphone !== undefined || media?.screen !== undefined) reject(\`\${field}.media is refused: an account integration may ask for the camera, and has no microphone or screen\`)
  }
  return declared
}
`
