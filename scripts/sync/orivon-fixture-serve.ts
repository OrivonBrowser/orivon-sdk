// The part of the small Orivon (orivon-fixture.ts) that holds the path decision of the loader: the file that says which pinned file a request
// names, the one that types it, and the broker policy files they import, each cut to the imports the sync reads. The import of `path.ts`
// leaves its folder for the broker's policy folder, which is the shape the `policySibling` transform is for.

export const PATH_SOURCE = `import { canonicalAssetPath } from '../../broker/policy/canonical-path.js'
import { isPinnedPath } from '../../broker/policy/pin.js'
import type { PinRecord } from '../../broker/policy/pin.js'

export function resolveRequestPath (url: string, pin: Pick<PinRecord, 'assets'>): string | undefined {
  const path = canonicalAssetPath(url)
  return path !== undefined && isPinnedPath(pin, path) ? path : undefined
}
`

export const CONTENT_TYPE_SOURCE = `export const DEFAULT_CONTENT_TYPE = 'application/octet-stream'

export function contentTypeFor (path: string): string {
  return path.endsWith('.html') ? 'text/html; charset=utf-8' : DEFAULT_CONTENT_TYPE
}
`

/** The broker policy files the path decision imports, by their path in Orivon. */
export const PATH_DECISION_POLICY: Record<string, string> = {
  'src/broker/policy/origin.ts': "import { classifyAddress } from './address.js'\nimport { normalizeHost } from './canonical-host.js'\nimport { isExtensionId } from './extension-id.js'\n\nexport const ORIGIN = [classifyAddress, normalizeHost, isExtensionId]\n",
  'src/broker/policy/own-property.ts': "export const isString = (value: unknown): value is string => typeof value === 'string'\n",
  'src/broker/policy/address.ts': "import { IPV4_MAX } from './address-ranges.js'\nimport { parseIpv4 } from './address-parse.js'\n\nexport const classifyAddress = [IPV4_MAX, parseIpv4]\n",
  'src/broker/policy/address-ranges.ts': 'export const IPV4_MAX = 255\n',
  'src/broker/policy/address-parse.ts': "import { IPV4_MAX } from './address-ranges.js'\n\nexport const parseIpv4 = IPV4_MAX\n",
  'src/broker/policy/canonical-host.ts': 'export const normalizeHost = (host: string): string => host.toLowerCase()\n',
  'src/broker/policy/extension-id.ts': 'export const isExtensionId = (id: string): boolean => /^[a-p]{32}$/.test(id)\n'
}
