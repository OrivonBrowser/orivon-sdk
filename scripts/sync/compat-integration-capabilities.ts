// What an integration may declare in its `capabilities`, beyond the keys a site's manifest reader accepts there (`capabilitiesShape`):
// `readIntegrationCapabilities` reads the member with the site's own reader and then holds it to the rule of the declaration's type, and
// the manifest loader's `checkConsistency` gives a library no grants at all. The statements are compared with the ones the SDK reproduces,
// and the two lists the rule names (`NETWORK_FREE_TYPES`, `NETWORK_CAPABILITIES`) are read from the contracts, so a list that changes
// flows to the SDK and a statement that changes stops the sync.
import { importsFrom } from './compat-data-rules.ts'
import { functionStatements, sameStatements } from './compat-manifest-rules.ts'
import type { SourceText } from './compat-contracts.ts'
import { MANIFEST_LOADER } from './compat-sources.ts'
import { constInitializer, fail, normalized, parseSource, stringList } from './ts-source.ts'

export const INTEGRATION_CAPABILITIES_SOURCE = 'src/loader/manifest/integration-capabilities.ts'

export interface IntegrationCapabilitiesRule {
  /** The types that may declare no member of `networkCapabilities` (`NETWORK_FREE_TYPES`). */
  networkFreeTypes: string[]
  /** The members of `capabilities` that reach a network (`NETWORK_CAPABILITIES`). */
  networkCapabilities: string[]
}

/** The statements of `readIntegrationCapabilities`: the site's reader, then a network-free type declares no network member and an account no microphone or screen. */
const READ_INTEGRATION_CAPABILITIES = [
  "const raw = present(entry, 'capabilities')",
  'if (raw === undefined) return undefined',
  'const field = `${path}.capabilities`',
  'const declared = readCapabilities(raw, field)',
  "if ((NETWORK_FREE_TYPES as readonly string[]).includes(type)) { const network = NETWORK_CAPABILITIES.find((kind) => declared[kind] !== undefined) if (network !== undefined) reject(`${field}.${network} is refused: a ${type} integration may declare no network member (${NETWORK_CAPABILITIES.join(', ')})`) }",
  "if (type === 'account') { const media = declared.media if (media?.microphone !== undefined || media?.screen !== undefined) reject(`${field}.media is refused: an account integration may ask for the camera, and has no microphone or screen`) }",
  'return declared'
] as const

/** The last statement of the loader's `checkConsistency`: a library declares none of `uses`, `capabilities` and `background`. */
const LIBRARY_HAS_NO_GRANTS = "if (type === 'library' && (common.uses !== undefined || common.capabilities !== undefined || common.background !== undefined)) reject(`${path} is a library, which has no grants of its own: it declares none of uses, capabilities and background`)"

function contractList (files: readonly SourceText[], name: string): string[] {
  for (const file of files) {
    const initializer = constInitializer(parseSource(file.text, file.path), name)
    if (initializer !== undefined) return stringList(initializer, file.path, name)
  }
  return fail('packages/contracts/src', `no contracts file declares \`const ${name}\``)
}

/** The rule of an integration's `capabilities`, after checking the reader and the library's statement, with its two lists read from the contracts. */
export function readIntegrationCapabilitiesRule (capabilitiesText: string, loaderText: string, contracts: readonly SourceText[]): IntegrationCapabilitiesRule {
  const source = parseSource(capabilitiesText, INTEGRATION_CAPABILITIES_SOURCE)
  const statements = functionStatements(source, INTEGRATION_CAPABILITIES_SOURCE, 'readIntegrationCapabilities')
  sameStatements(INTEGRATION_CAPABILITIES_SOURCE, 'readIntegrationCapabilities', source, statements, READ_INTEGRATION_CAPABILITIES)
  if (!importsFrom(source, './capabilities.js', 'readCapabilities')) fail(INTEGRATION_CAPABILITIES_SOURCE, 'no longer imports `readCapabilities` from `./capabilities.js`')
  const loader = parseSource(loaderText, MANIFEST_LOADER)
  const last = functionStatements(loader, MANIFEST_LOADER, 'checkConsistency').at(-1)
  if (last === undefined || normalized(last, loader) !== LIBRARY_HAS_NO_GRANTS) fail(MANIFEST_LOADER, `checkConsistency no longer ends with \`${LIBRARY_HAS_NO_GRANTS}\``)
  return { networkFreeTypes: contractList(contracts, 'NETWORK_FREE_TYPES'), networkCapabilities: contractList(contracts, 'NETWORK_CAPABILITIES') }
}
