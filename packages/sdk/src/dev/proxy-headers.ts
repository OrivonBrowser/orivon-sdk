// The header rules of the proxy. Headers are handled as the list of names and values they were written as, so a name keeps its case
// and a header sent twice (a duplicated Set-Cookie) stays twice. Host and Origin are never touched.
import type { IncomingHttpHeaders } from 'node:http'

export { isolate } from '../isolation.ts'

/** What belongs to one connection and is not passed on: the proxy makes its own to each side. */
const HOP_BY_HOP: ReadonlySet<string> = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade'])

/** What a page's request must not carry, so the answer is the whole page and not a reply that says the browser's copy is fine. */
const REVALIDATING: ReadonlySet<string> = new Set(['if-none-match', 'if-modified-since', 'range', 'if-range'])

/** What describes the dev server's own text of a page, which the fitted text is not. */
const OF_THE_UPSTREAM_TEXT: ReadonlySet<string> = new Set(['content-length', 'content-encoding', 'etag', 'last-modified', 'cache-control'])

/** A request a browser makes to open a page: it says so by `Sec-Fetch-Dest`, or else by asking for HTML. */
export function isPageRequest (method: string | undefined, headers: IncomingHttpHeaders): boolean {
  if (method !== 'GET') return false
  const destination = String(headers['sec-fetch-dest'] ?? '')
  return destination === 'document' || destination === 'iframe' || destination === 'frame' || String(headers['accept'] ?? '').includes('text/html')
}

function kept (raw: readonly string[], drop: (name: string) => boolean): string[] {
  const out: string[] = []
  for (let at = 0; at + 1 < raw.length; at += 2) {
    const name = raw[at] ?? ''
    if (!drop(name.toLowerCase())) out.push(name, raw[at + 1] ?? '')
  }
  return out
}

/**
 * The headers sent to the dev server: all of them, but the connection's own; a page's request also asks for no compression and no
 * validation. `Transfer-Encoding` goes on: the body reaches the proxy with its framing taken off and leaves it framed by this header,
 * where it would leave unframed for a method that has no body by default, and be read there as the start of the next request.
 */
export function requestHeaders (raw: readonly string[], page: boolean): string[] {
  const out = kept(raw, (name) => (HOP_BY_HOP.has(name) && name !== 'transfer-encoding') || (page && (name === 'accept-encoding' || REVALIDATING.has(name))))
  if (page) out.push('Accept-Encoding', 'identity')
  return out
}

/** The headers of an answer that is passed on as it came. */
export const passedHeaders = (raw: readonly string[]): string[] => kept(raw, (name) => HOP_BY_HOP.has(name))

/** The headers of a fitted page: the dev server's own, but what described its text, which now has a length of its own and no validator. */
export function fittedHeaders (raw: readonly string[], length: number): string[] {
  return [...kept(raw, (name) => HOP_BY_HOP.has(name) || OF_THE_UPSTREAM_TEXT.has(name)), 'Content-Length', String(length), 'Cache-Control', 'no-cache']
}
