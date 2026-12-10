// The server the static adapter runs for `start`: one loopback port over the folder the pages were made ready in, each request
// answered by the rules an installed site is answered by (`src/preview/answer.ts`). A page goes out fitted as `build` fits it,
// with one more tag: a script of the server's own that reloads the page when the server says the files changed, over a stream
// of server-sent events. That script and what a fitted page moves into files are answered from memory and never written.
import { isUtf8 } from 'node:buffer'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { pipeline } from 'node:stream'
import { fitPage } from '../bundle/page.ts'
import { walkSite } from '../bundle/walk.ts'
import { requestRefusal } from '../host-guard.ts'
import { answerRequest, holdSite } from '../preview/answer.ts'
import type { Held } from '../preview/answer.ts'
import * as words from '../words.ts'

/** The script a served page loads to reload itself, and the stream it listens to: two addresses of the server's own, at the site's root. */
export const RELOAD_SCRIPT = 'orivon-start/reload.js'
const RELOAD_EVENTS = 'orivon-start/events'
const RELOAD_TAG = `<script src="/${RELOAD_SCRIPT}"></script>`
/** The first line the stream sends names what the page was made from; a later line that names something else means the files changed, or the server is another one. */
const RELOAD_CODE = `(() => {
  const events = new EventSource(new URL('events', document.currentScript.src))
  let made
  events.onmessage = (event) => {
    if (made !== undefined && made !== event.data) location.reload()
    made = event.data
  }
})()
`
const METHODS = ['GET', 'HEAD']
const TEXT = 'text/plain; charset=utf-8'
const SCRIPT = 'text/javascript; charset=utf-8'
/** The characters no file of a site is named with: a page asked at an address that holds one is answered as written, since the files fitting moves out of it would be named for that address. */
const NOT_IN_A_FILE_NAME = /[\u0000-\u001f\u007f\u2028\u2029]/
const GUARD = { foreign: words.staticForeignHost, none: words.staticNoHost, crossSite: words.staticCrossSite }

export interface ServeOptions {
  /** The folder the pages were made ready in. */
  root: string
  /** The entry of the site's manifest: what the root, and an address that names no file, are answered with. */
  entry: string
  log (line: string): void
}

export interface ServedPages {
  /** `http://127.0.0.1:<port>`. */
  upstream: string
  /** Says the files of the folder changed: they are listed again, and every open page reloads. */
  changed (): void
  /** Stops listening and ends every connection; resolves once the port is free. */
  close (): Promise<void>
}

const base = (type: string): OutgoingHttpHeaders => ({ 'content-type': type, 'cache-control': 'no-store' })

function send (res: ServerResponse, status: number, headers: OutgoingHttpHeaders, body?: string | Buffer): void {
  const bytes = body === undefined ? undefined : Buffer.from(body)
  res.writeHead(status, bytes === undefined ? headers : { ...headers, 'content-length': String(bytes.length) })
  res.end(bytes)
}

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

const decoded = (text: string): string => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** The path a page is fitted at, from the site's root, by the address it was asked at: `/a/b` is `a/b`, `/a/b/` is `a/b/index.html`. */
const pagePathOf = (path: string): string => (path.endsWith('/') ? `${path}index.html` : path).replace(/^\/+/, '')

/** One line of the stream: the name of what the pages are made from now. */
const eventOf = (made: string): string => `data: ${made}\n\n`

export async function servePages (options: ServeOptions): Promise<ServedPages> {
  const started = Date.now().toString(36)
  let passes = 0
  let held: Held | undefined
  /** What the pages answered since the last change moved into files, by the path each is asked at. */
  const moved = new Map<string, string>()
  /** What was said since the last change, so a page asked twice says its findings once. */
  const said = new Set<string>()
  const streams = new Set<ServerResponse>()
  const made = (): string => `${started}.${String(passes)}`
  const say = (line: string): void => {
    if (said.has(line)) return
    said.add(line)
    options.log(line)
  }

  /** The page in the file at `absolute`, fitted as the page at `path`, with the tag of the reload script ahead of its code; as written when it cannot be fitted. */
  async function page (absolute: string, path: string): Promise<Buffer> {
    const bytes = await readFile(absolute)
    if (!isUtf8(bytes) || NOT_IN_A_FILE_NAME.test(path)) return bytes
    const fitted = fitPage(bytes.toString('utf8'), path, { form: 'relative', aheadOfCode: RELOAD_TAG, placedScript: RELOAD_SCRIPT })
    for (const file of fitted.files) moved.set(`/${file.path}`, file.text)
    for (const finding of fitted.findings) say(words.findingLine(finding))
    return Buffer.from(fitted.text, 'utf8')
  }

  async function respond (req: IncomingMessage, res: ServerResponse, port: number): Promise<void> {
    const method = req.method ?? ''
    const target = req.url ?? ''
    const head = method === 'HEAD'
    const refusal = requestRefusal(req.rawHeaders, GUARD)
    if (refusal !== undefined) {
      req.resume()
      say(refusal.sentence)
      send(res, 403, { ...base(TEXT), connection: 'close' }, head ? undefined : refusal.sentence)
      return
    }
    if (!METHODS.includes(method)) {
      send(res, 405, { allow: METHODS.join(', '), 'cache-control': 'no-store' })
      return
    }
    if (!target.startsWith('/')) {
      send(res, 400, { 'cache-control': 'no-store' })
      return
    }
    const path = decoded(target.split(/[?#]/, 1)[0] ?? '')
    if (path === `/${RELOAD_EVENTS}`) {
      res.writeHead(200, base('text/event-stream'))
      if (head) {
        res.end()
        return
      }
      res.write(eventOf(made()))
      streams.add(res)
      res.on('close', () => { streams.delete(res) })
      return
    }
    const own = path === `/${RELOAD_SCRIPT}` ? RELOAD_CODE : moved.get(path)
    if (own !== undefined) {
      send(res, 200, base(SCRIPT), head ? undefined : own)
      return
    }
    held ??= holdSite(walkSite(options.root).files, options.entry)
    let answer: ReturnType<typeof answerRequest>
    try {
      answer = answerRequest(held, `http://127.0.0.1:${String(port)}${target}`, headersOf(req))
    } catch {
      send(res, 400, { 'cache-control': 'no-store' })
      return
    }
    if (answer.status === 404) {
      send(res, 404, base(TEXT), head ? undefined : words.previewDenied(answer.reason))
      return
    }
    if (answer.status === 302) {
      send(res, 302, { ...base(answer.type), location: answer.location })
      return
    }
    try {
      if (answer.type.startsWith('text/html')) {
        const body = await page(answer.file.absolute, pagePathOf(path))
        send(res, 200, base(answer.type), head ? undefined : body)
        return
      }
      const { size } = await stat(answer.file.absolute)
      res.writeHead(200, { ...base(answer.type), 'content-length': String(size) })
      if (head) res.end()
      else pipeline(createReadStream(answer.file.absolute), res, (error) => { if (error !== undefined && error !== null) res.destroy() })
    } catch {
      send(res, 404, base(TEXT), head ? undefined : words.previewDenied(words.previewGone))
    }
  }

  let port = 0
  const server = createServer((req, res) => {
    respond(req, res, port).catch(() => { res.destroy() })
  })
  await new Promise<void>((listening, failed) => {
    server.once('error', failed)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', failed)
      // A connection's own error ends that connection.
      server.on('error', () => undefined)
      listening()
    })
  })
  port = (server.address() as AddressInfo).port

  return {
    upstream: `http://127.0.0.1:${String(port)}`,
    changed () {
      held = undefined
      moved.clear()
      said.clear()
      passes += 1
      for (const stream of streams) stream.write(eventOf(made()))
    },
    close: () => new Promise((closed) => {
      for (const stream of streams) stream.end()
      server.close(() => { closed() })
      server.closeAllConnections()
    })
  }
}
