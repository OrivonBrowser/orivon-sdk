// @ts-check
// What Orivon holds of one site. A build past any of these publishes a site nobody can install.

/** Orivon's own numbers, where the SDK gives none. */
export const SITE_LIMITS = {
  /** One less than its entries leave: the manifest is one of them. */
  MAX_ASSETS: 4094,
  MAX_MANIFEST_BYTES: 278_400,
  MAX_ASSET_BYTES: 64 * 1024 * 1024
}
/** A site may be of any size. Past this an Orivon up to 0.2.0 still runs it, from the network each time, and keeps nothing of it. */
export const KEPT_BY_EVERY_ORIVON = 512 * 1024 * 1024
/** What the manifest says beside the list of files, and the page's own files the SDK adds. */
const ASIDE = { files: 8, bytes: 16 * 1024 }
/** A line of the manifest's list holds this much beside the file's address. */
const LINE = 8

/**
 * The size of the site as the manifest will list it, and what of it is over.
 * @param {Record<string, Uint8Array>} served by path below the address the site serves them at
 * @param {string} address @param {Partial<typeof SITE_LIMITS>} [limits]
 */
export function measure (served, address, limits = {}) {
  const most = { ...SITE_LIMITS, ...limits }
  const names = Object.keys(served)
  const count = names.length + ASIDE.files
  const list = names.reduce((total, name) => total + address.length + name.length + LINE, ASIDE.bytes)
  const bytes = names.reduce((total, name) => total + /** @type {Uint8Array} */ (served[name]).length, 0)
  const over = []
  if (count > most.MAX_ASSETS) over.push(`${count} files where a site may hold ${most.MAX_ASSETS}`)
  if (list > most.MAX_MANIFEST_BYTES) over.push(`a manifest of about ${list} bytes where one may be ${most.MAX_MANIFEST_BYTES} (about ${Math.floor((most.MAX_MANIFEST_BYTES - ASIDE.bytes) / (list - ASIDE.bytes) * names.length)} files)`)
  return { count, list, bytes, large: bytes > KEPT_BY_EVERY_ORIVON, over, most }
}
