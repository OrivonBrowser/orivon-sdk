// The rules of Orivon that a listing is held to, as values the store checks without a request: the kinds of integration, the shape of
// a package name and of a version. They are written out here because the store stands alone and reads no file of the browser; the
// browser's own are `INTEGRATION_TYPES` and `PACKAGE_LIMITS` of its contracts, and a listing is checked again against the bundle's
// manifest (listing-load.js), so a value that drifts hides a listing and never lets a wrong one through.

/** Every kind of integration the browser knows. */
export const INTEGRATION_TYPES = Object.freeze([
  'account', 'crypto', 'address-list', 'payment', 'network-node', 'tunnel', 'name-resolution', 'data-gathering', 'web3-score',
  'extension', 'library', 'standard', 'catalogue', 'dashboard', 'search', 'link-scheme', 'ai-agent', 'protocol'
])

/** A package name is 2 to 8 labels and at most 120 characters. */
export const PACKAGE_NAME = Object.freeze({ maxLength: 120, minLabels: 2, maxLabels: 8 })
/** Names that start with this are the browser's own, and no installed package may take one. */
export const RESERVED_PACKAGE_PREFIX = 'orivon.'

const LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/
/** Semantic Versioning 2.0.0: the core, then an optional prerelease and optional build metadata. */
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$/

/** Reverse-DNS, lower case, as Android writes a package name (`com.example.prices`). @param {unknown} name @returns {name is string} */
export function isPackageName (name) {
  if (typeof name !== 'string' || name.length > PACKAGE_NAME.maxLength) return false
  const labels = name.split('.')
  return labels.length >= PACKAGE_NAME.minLabels && labels.length <= PACKAGE_NAME.maxLabels && labels.every((label) => LABEL.test(label))
}

/** @param {string} name */
export const isReservedPackageName = (name) => name.startsWith(RESERVED_PACKAGE_PREFIX)

/** A name a manifest may take: not the browser's, and not one whose first label is a number, which only an address or a port derives. @param {unknown} name @returns {name is string} */
export const isClaimablePackageName = (name) => isPackageName(name) && !isReservedPackageName(name) && !/^[0-9]+\./.test(name)

/** @param {unknown} version @returns {version is string} */
export const isSemver = (version) => typeof version === 'string' && version.length <= 64 && SEMVER.test(version)
