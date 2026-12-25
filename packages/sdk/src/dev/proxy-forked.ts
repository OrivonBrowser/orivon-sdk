// What the proxy sends for the address of a script a page forks (`forked.ts` answers for it): the text, as a script of the
// site's own origin that is never kept, or the problem that stopped it as plain text with the status it came with.
import { STATUS_CODES } from 'node:http'
import type { ServerResponse } from 'node:http'
import * as words from '../words.ts'

/** What `start` answers for the address of a forked script: the status and the text of the script, or of the problem that stopped it. */
export interface ForkedAnswer {
  status: number
  text: string
  /** A file's bytes and its content type, sent in place of `text`: a file a plugin placed. */
  bytes?: Buffer
  type?: string
}

/** The answer for a request, once it is made; a failure to make it is a 500 that says so. */
export function sendForked (res: ServerResponse, answer: Promise<ForkedAnswer>, head: boolean): void {
  void answer.then(
    (made) => { write(res, made.status, made.type ?? (made.status === 200 ? 'text/javascript; charset=utf-8' : 'text/plain; charset=utf-8'), made.bytes ?? made.text, head) },
    (error: unknown) => { write(res, 500, 'text/plain; charset=utf-8', words.devProxyFailed(error instanceof Error ? error.message : String(error)), head) }
  )
}

function write (res: ServerResponse, status: number, type: string, text: string | Buffer, head: boolean): void {
  if (res.headersSent || res.destroyed) return
  const bytes = Buffer.from(text)
  res.writeHead(status, STATUS_CODES[status], { 'content-type': type, 'cache-control': 'no-store', 'content-length': String(bytes.length) })
  res.end(head ? undefined : bytes)
}
