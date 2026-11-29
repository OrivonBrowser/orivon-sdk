// What the proxy does to the one kind of answer it reads: an HTML page, whole, made to fit as `build` makes the pages of a site fit.
// An answer that cannot be made to fit goes out as it came, with the finding that says why.
import { isUtf8 } from 'node:buffer'
import type { IncomingHttpHeaders } from 'node:http'
import { brotliDecompress, gunzip, inflate } from 'node:zlib'
import type { BrotliOptions, ZlibOptions } from 'node:zlib'
import { fitPage } from '../bundle/page.ts'
import type { PageFile } from '../bundle/page.ts'
import { warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'

/**
 * The most of a page the proxy holds to fit it, as it came and as it decodes to. A page is parsed whole and costs several times its
 * size in memory, so the bundle's own limit for a file (64 MiB, which bounds download and disk) is more than a dev server's page needs.
 */
export const MAX_HELD_BYTES = 16 * 1024 * 1024

type Decompress = (body: Buffer, options: ZlibOptions & BrotliOptions, done: (error: Error | null, result: Buffer) => void) => void

/** A decoder that gives up, with `ERR_BUFFER_TOO_LARGE`, past what the proxy holds. */
const decoder = (decompress: Decompress) => (body: Buffer): Promise<Buffer> =>
  new Promise((done, fail) => { decompress(body, { maxOutputLength: MAX_HELD_BYTES }, (error, result) => { if (error === null) done(result); else fail(error) }) })

const DECODERS: ReadonlyMap<string, (body: Buffer) => Promise<Buffer>> = new Map([
  ['gzip', decoder(gunzip)], ['x-gzip', decoder(gunzip)], ['deflate', decoder(inflate)], ['br', decoder(brotliDecompress)]
])

/** The compression of an answer: nothing for none or `identity`, else the name as the dev server wrote it, in lower case. */
export const encodingOf = (headers: IncomingHttpHeaders): string => {
  const encoding = String(headers['content-encoding'] ?? '').trim().toLowerCase()
  return encoding === 'identity' ? '' : encoding
}

export const isDecodable = (encoding: string): boolean => encoding === '' || DECODERS.has(encoding)

/** Whether an answer is a whole HTML page: to a GET, successful and with a body that is the page, not a part of it. */
export function isWholePage (method: string | undefined, status: number, headers: IncomingHttpHeaders): boolean {
  return method === 'GET' && status >= 200 && status < 300 && ![204, 205, 206].includes(status) && /^text\/html/i.test(String(headers['content-type'] ?? ''))
}

export type Fitted =
  | { kind: 'fitted', body: Buffer, files: PageFile[], findings: Finding[] }
  | { kind: 'as-received', finding: Finding }

/**
 * The characters no file of a site is named with: a control character (U+0000 to U+001F, U+007F), U+2028 and U+2029. The address a page is asked at is chosen by whoever opens it,
 * a page of another site included, so an answer at an address that holds one is no page of the site and is not fitted: the files made beside it would be named for it.
 */
const NOT_IN_A_FILE_NAME = /[\u0000-\u001f\u007f\u2028\u2029]/

/** The page that came as `received`, compressed as `encoding` says, fitted as the page at `path` from the site's root: the address it was asked at, so the link it gets is relative, which holds at any depth. */
export async function fitReceived (received: Buffer, encoding: string, path: string): Promise<Fitted> {
  if (NOT_IN_A_FILE_NAME.test(path)) return { kind: 'as-received', finding: warning(path, words.devProxyNotAPage) }
  let bytes = received
  const decode = DECODERS.get(encoding)
  if (decode !== undefined) {
    try {
      bytes = await decode(received)
    } catch (error) {
      const tooLarge = (error as { code?: unknown }).code === 'ERR_BUFFER_TOO_LARGE'
      return { kind: 'as-received', finding: warning(path, tooLarge ? words.devProxyTooLarge(MAX_HELD_BYTES) : words.devProxyDecodeFailed(encoding)) }
    }
  }
  if (!isUtf8(bytes)) return { kind: 'as-received', finding: warning(path, words.pageNotUtf8) }
  try {
    const fitted = fitPage(bytes.toString('utf8'), path, { form: 'relative' })
    return { kind: 'fitted', body: Buffer.from(fitted.text, 'utf8'), files: fitted.files, findings: fitted.findings }
  } catch (error) {
    return { kind: 'as-received', finding: warning(path, words.devProxyFitFailed(error instanceof Error ? error.message : String(error))) }
  }
}
