// What the proxy does to the one kind of answer it reads: an HTML page, whole, made to fit as `build` makes the pages of a site fit.
// An answer that cannot be made to fit goes out as it came, with the finding that says why.
import { isUtf8 } from 'node:buffer'
import type { IncomingHttpHeaders } from 'node:http'
import { promisify } from 'node:util'
import { brotliDecompress, gunzip, inflate } from 'node:zlib'
import { fitPage } from '../bundle/page.ts'
import type { PageFile } from '../bundle/page.ts'
import { warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'

const DECODERS: ReadonlyMap<string, (body: Buffer) => Promise<Buffer>> = new Map([
  ['gzip', promisify(gunzip)], ['x-gzip', promisify(gunzip)], ['deflate', promisify(inflate)], ['br', promisify(brotliDecompress)]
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

/** The page that came as `received`, compressed as `encoding` says, fitted as the page at `path` from the site's root. */
export async function fitReceived (received: Buffer, encoding: string, path: string): Promise<Fitted> {
  let bytes = received
  const decode = DECODERS.get(encoding)
  if (decode !== undefined) {
    try {
      bytes = await decode(received)
    } catch {
      return { kind: 'as-received', finding: warning(path, words.devProxyDecodeFailed(encoding)) }
    }
  }
  if (!isUtf8(bytes)) return { kind: 'as-received', finding: warning(path, words.pageNotUtf8) }
  try {
    const fitted = fitPage(bytes.toString('utf8'), path)
    return { kind: 'fitted', body: Buffer.from(fitted.text, 'utf8'), files: fitted.files, findings: fitted.findings }
  } catch (error) {
    return { kind: 'as-received', finding: warning(path, words.devProxyFitFailed(error instanceof Error ? error.message : String(error))) }
  }
}

const REMEMBERED = 2000

/** Says a finding to `log` the first time, for its page and its words; what a dev server's page says at every load is said once. */
export function sayOnce (log: (line: string) => void): (finding: Finding) => void {
  const said = new Set<string>()
  return (finding) => {
    const key = `${finding.file}\n${finding.level}\n${finding.what}`
    if (said.has(key)) return
    said.add(key)
    if (said.size > REMEMBERED) said.delete(said.values().next().value as string)
    log(words.findingLine(finding))
  }
}
