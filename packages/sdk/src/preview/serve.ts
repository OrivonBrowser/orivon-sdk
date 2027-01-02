// The server `preview` runs: one loopback port, GET and HEAD, every answer decided by `answerRequest` and every file read from
// the list the folder was walked into when it started, never from a path the request wrote. What a request names can only pick
// among those files; a file that is no longer what was walked (gone, a link, moved outside the folder) is refused as one. A
// request is answered only when it is addressed to a loopback name and is not another site's page asking for anything but a page:
// the folder is a site that is not published yet.
import { createReadStream } from 'node:fs'
import { lstat, realpath } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http'
import { isAbsolute, relative, sep } from 'node:path'
import { pipeline } from 'node:stream'
import type { BundleFile } from '../bundle/walk.ts'
import { isFittedFile } from '../bundle/page.ts'
import { isVisitorFile } from '../bundle/visitor.ts'
import { requestRefusal } from '../host-guard.ts'
import { isolate } from '../isolation.ts'
import * as words from '../words.ts'
import { answerRequest, nearerFile } from './answer.ts'
import type { Held } from './answer.ts'

export interface ServeOptions {
  held: Held
  /** The site folder, as the disk spells it. */
  root: string
  /** The port on 127.0.0.1; 0 asks the system for a free one. */
  port: number
  /** The site's manifest, for the headers of an isolated one. */
  manifest?: object
  /** One line for each request, as the command prints it; not called with `--quiet`. */
  onRequest?: (line: string) => void
  /** Set when the folder is the output of the project's `build`: a file named like one `build` writes is then said to be `build`'s, and in any other folder it is the developer's. */
  built?: boolean
}

export interface Running {
  address: string
  port: number
  /** Stops listening and ends every connection, open or idle; resolves once the port is free. */
  close: () => Promise<void>
}

const METHODS = ['GET', 'HEAD']
const TEXT = 'text/plain; charset=utf-8'

/** The headers every answer carries. The policy header an installed site's answers carry is the browser's to add and is not sent. */
const base = (type: string): OutgoingHttpHeaders => ({ 'content-type': type, 'cache-control': 'no-store' })

/** The headers of the request as the decision reads them: every one, so a header a later decision reads is not missed. */
function headersOf (req: IncomingMessage): Headers {
  const headers = new Headers()
  for (let at = 0; at + 1 < req.rawHeaders.length; at += 2) {
    try {
      headers.append(req.rawHeaders[at] as string, req.rawHeaders[at + 1] as string)
    } catch {
      // A header a Headers object refuses is one the decision cannot read either.
    }
  }
  return headers
}

/** The file to send for `file`, or why not: it must still be a regular file, not a link, that lies inside the folder. */
async function opened (file: BundleFile, inside: string): Promise<{ path: string, size: number } | { reason: string }> {
  try {
    const own = await lstat(file.absolute)
    if (own.isSymbolicLink()) return { reason: words.previewLinked }
    const real = await realpath(file.absolute)
    const between = relative(inside, real)
    if (between === '' || between === '..' || between.startsWith(`..${sep}`) || isAbsolute(between)) return { reason: words.previewOutside }
    const target = await lstat(real)
    return target.isFile() ? { path: real, size: target.size } : { reason: words.previewGone }
  } catch {
    return { reason: words.previewGone }
  }
}

function send (res: ServerResponse, status: number, headers: OutgoingHttpHeaders, body?: string): void {
  res.writeHead(status, headers)
  res.end(body)
}

/** The note for the file a request would have found nearer the root: one sentence for a file `build` wrote, in a folder it made, another for a file of the page's own. */
const noteFor = (file: string, built: boolean): string => (built && (isFittedFile(file) || isVisitorFile(file)) ? words.previewRelativeBuilt(file) : words.previewRelativeFiles(file))

/** What a run has said already: the explanation of a file asked below a route is said once. */
interface Said {
  relative: boolean
}

/** What a line says of a 200 whose file is not the one the path names. */
const WHY_PRINTED = { file: undefined, root: words.previewWhyRoot, folder: words.previewWhyFolder, route: words.previewWhyRoute } as const

/** Answers one request and says the lines to print for it: its own, and after it the one explanation a run gives of a file asked below a route. */
async function respond (held: Held, inside: string, built: boolean, port: number, req: IncomingMessage, res: ServerResponse, said: Said): Promise<string[]> {
  const method = req.method ?? ''
  const target = req.url ?? ''
  const line = (status: number, file?: string, why?: string): string[] => [words.previewRequest(method, target, status, file, why)]
  const refusal = requestRefusal(req.rawHeaders, { foreign: words.previewForeignHost, none: words.previewNoHost, crossSite: words.previewCrossSite }, req)
  if (refusal !== undefined) {
    req.resume()
    send(res, 403, { 'content-type': TEXT, 'cache-control': 'no-store', connection: 'close' }, method === 'HEAD' ? undefined : refusal.sentence)
    return line(403, undefined, words.withCodePoints(refusal.sentence))
  }
  if (!METHODS.includes(method)) {
    send(res, 405, { allow: METHODS.join(', '), 'cache-control': 'no-store' })
    return line(405)
  }
  if (!target.startsWith('/')) {
    send(res, 400, { 'cache-control': 'no-store' })
    return line(400)
  }
  const headers = headersOf(req)
  let answer: ReturnType<typeof answerRequest>
  try {
    answer = answerRequest(held, `http://127.0.0.1:${String(port)}${target}`, headers)
  } catch {
    send(res, 400, { 'cache-control': 'no-store' })
    return line(400)
  }
  if (answer.status === 404) {
    send(res, 404, base(TEXT), method === 'HEAD' ? undefined : words.previewDenied(answer.reason))
    const nearer = said.relative ? undefined : nearerFile(held, target, headers)
    said.relative ||= nearer !== undefined
    return nearer === undefined ? line(404) : [...line(404), noteFor(nearer, built)]
  }
  if (answer.status === 302) {
    send(res, 302, { ...base(answer.type), location: answer.location })
    return line(302, answer.file.relative, answer.why === 'entry' ? words.previewWhyMoved : words.previewWhyFolderMoved)
  }
  const found = await opened(answer.file, inside)
  if ('reason' in found) {
    send(res, 404, base(TEXT), method === 'HEAD' ? undefined : words.previewDenied(found.reason))
    return line(404)
  }
  res.writeHead(200, { ...base(answer.type), 'content-length': String(found.size) })
  if (method === 'HEAD') res.end()
  else pipeline(createReadStream(found.path), res, (error) => { if (error !== undefined && error !== null) res.destroy() })
  return line(200, answer.file.relative, WHY_PRINTED[answer.why])
}

/** Listens on 127.0.0.1, or says why it cannot: the error the system gave, `EADDRINUSE` among them. Nothing listens after an error. */
export async function listen (options: ServeOptions): Promise<{ running: Running } | { failed: NodeJS.ErrnoException }> {
  const inside = await realpath(options.root)
  let port = options.port
  const said: Said = { relative: false }
  const made = createServer((req, res) => {
    isolate(res, () => options.manifest)
    respond(options.held, inside, options.built === true, port, req, res, said).then((lines) => { for (const line of lines) options.onRequest?.(line) }, () => { res.destroy() })
  })
  return new Promise((done) => {
    made.once('error', (error: NodeJS.ErrnoException) => { done({ failed: error }) })
    made.listen(options.port, '127.0.0.1', () => {
      const at = made.address()
      if (at === null || typeof at === 'string') {
        made.close()
        done({ failed: Object.assign(new Error('the server has no address'), { code: 'ENOADDR' }) })
        return
      }
      port = at.port
      // A connection's own error ends that connection; none is the command's to report.
      made.on('error', () => undefined)
      done({
        running: {
          address: at.address,
          port: at.port,
          close: () => new Promise((closed) => {
            made.close(() => { closed() })
            made.closeAllConnections()
          })
        }
      })
    })
  })
}
