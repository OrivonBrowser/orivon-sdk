// The proxy `orivon-sdk dev` puts on loopback in front of a project's own dev server, so the pages the dev server writes run under
// the policy Orivon serves a registered site with. It answers the manifest, fits each HTML page as `build` does (the same `fitPage`)
// and keeps the files that gives, and passes everything else through: the request as the browser sent it, the answer as it came,
// the hot-reload socket included. An answer the dev server gives before it has read a posted body (a 413) is passed on as it gave it, unless the
// connection closes under the proxy's next write of the body before the answer is read (proxy-body.ts says what was measured): then the browser
// gets a 502 that says the connection closed, and the dev server is not counted as stopped. It names no framework: what a dev server writes into
// its pages is read from the pages. Whatever it logs is shown with every character that is not printable
// ASCII as its code point: a request and an answer are not its words. A finding about a page names it by its path as the request wrote it,
// is printed once, for a few lines of a page and a few pages, and only for a page that no page of another site started loading. No kind of
// line is unbounded, the dev server's stops are said and counted apart for the developer's own requests and for the rest, and a request that a page
// of another site started changes nothing the proxy says or knows of the dev server, and cannot push out the files the developer's pages named.
// A project changes the pages it fits in one place, the page hook (`PageHook`): a fitted page goes out as the hook gives it back, and the files
// the hook names are kept as the fitted page's are, for whoever asked, under the same bound; a file the hook leaves on disk is kept by name and
// streamed from there (proxy-store.ts). A page of a site that waits for its permissions (`wait`, read at every page) is then made to wait as `build`
// makes it (`waitingPage`, proxy-fit.ts), behind the hook's own tags: from the first such page on, the proxy answers the visitor page's seven files, and
// it answers the stream that tells a waiting page to load again once what the site asks for changed (`reread`).
import { STATUS_CODES, createServer, request } from 'node:http'
import type { ClientRequest, IncomingMessage, ServerResponse } from 'node:http'
import type { LookupFunction } from 'node:net'
import type { Duplex } from 'node:stream'
import type { PageFile } from '../bundle/page.ts'
import { VISITOR_FOLDER, isVisitorFile, visitorBytes } from '../bundle/visitor.ts'
import { warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { askerOf } from '../host-guard.ts'
import type { Asker } from '../host-guard.ts'
import { MANIFEST_PATH } from '../site.ts'
import { contentTypeFor } from '../synced/content-type.ts'
import * as words from '../words.ts'
import type { LineKind } from '../words.ts'
import { MAX_HELD_BYTES, encodingOf, fitReceived, isDecodable, isWholePage, waitingPage } from './proxy-fit.ts'
import type { PageWait } from './proxy-fit.ts'
import { hostRefusal, originRefusal, requestRefusal } from './proxy-guard.ts'
import type { Refusal } from './proxy-guard.ts'
import { sendBody } from './proxy-body.ts'
import { sendForked } from './proxy-forked.ts'
import type { ForkedAnswer } from './proxy-forked.ts'
import { MOST_UNREACHED, boundedLines, fileNamesShown, pageFindings, reachLines } from './proxy-log.ts'
import { fittedHeaders, isPageRequest, isolate, passedHeaders, requestHeaders } from './proxy-headers.ts'
import { RELOAD_EVENTS, WAIT_EVENTS, reloadStreams } from './proxy-reload.ts'
import { createDiskStores, createStores, sendDiskFile } from './proxy-store.ts'
import type { DiskFile } from './proxy-store.ts'
import { codeOf, pipeUpgrade, refuseUpgrade } from './proxy-upgrade.ts'
import type { Reach } from './proxy-upgrade.ts'
import { createPool, reachUpstream } from './proxy-upstream.ts'

export interface DevProxyOptions {
  /** The dev server: only its host and port are used; every request keeps its own path. */
  upstream: URL
  /** The port on 127.0.0.1; 0 lets the system pick one. */
  port: number
  /** The manifest, read at every request; `undefined` when it cannot be read. */
  manifest: () => Buffer | undefined
  /** Where the proxy says what a developer must know: what a page could not be fitted to, a dev server that stopped answering. A line is one line of printable ASCII. */
  log?: (line: string) => void
  /** How the dev server's host is turned into addresses; this computer's own lookup, with the loopback of each family added for `localhost`, by default. */
  lookup?: LookupFunction
  /** What changes each page the proxy fitted before it is sent; none by default. */
  pages?: PageHook
  /** Whether the site waits for its permissions, read at every page: what its pages are made to wait with, or nothing for a site that does not wait. No page waits by default. */
  wait?: () => PageWait | undefined
  /** The answer for the address a script a page forks is started at (`forked.ts`), asked for each read of a file; none for any other address, which goes on to the dev server. */
  forked?: (pathname: string) => Promise<ForkedAnswer> | undefined
}

/** A page as the hook gives it back. */
export interface ChangedPage {
  text: string
  /** The files the page now names besides the ones fitting made, each with its path from the site's root. */
  files: PageFile[]
  /** What to say about the page, as the proxy says what fitting it found. */
  findings: Finding[]
  /** The files the page names whose bytes stay on disk, each with its path from the site's root: the proxy keeps the names and streams each file when it is asked. */
  disk?: DiskFile[]
}

export interface PageHook {
  /** The page at `path`, from the site's root, as the proxy fitted it: what to send in its place. Called for each whole HTML page the dev server answered. */
  change (text: string, path: string): ChangedPage
  /**
   * Set by a hook whose pages change without an edit the dev server sees: calls `changed` each time they do, until the function it
   * returns is called. The proxy then answers the reload stream (`RELOAD_EVENTS`, `proxy-reload.ts`) itself, for any page but one of
   * another site, and sends each open stream the event that reloads its page.
   */
  watch?: (changed: () => void) => () => void
}

export interface DevProxy {
  port: number
  /** Tells the proxy where the dev server was found: every new connection to it tries that loopback address first, whatever an answer taught before. Any other address changes nothing. */
  found: (address: string) => void
  /** Tells the proxy that the project was read again: when the manifest it serves or whether the site waits changed since it was last told, every page that waits for the site's permissions loads again. */
  reread: () => void
  /** Ends the listener, every connection and every piped upgrade; the port is free again when it settles. */
  close: () => Promise<void>
}

/**
 * A dev server closes a connection it has kept idle now and then, as the next request is on its way to it, and a connection to it can
 * time out before it is made. A request that ends in one of these before any answer byte came is asked once more, on a new
 * connection, when it can be (see `repeatable`).
 */
const RETRIED = new Set(['ECONNRESET', 'EPIPE', 'ETIMEDOUT'])

/** What an open connection to the dev server ends in when the dev server closes it. */
const CLOSED = new Set(['ECONNRESET', 'EPIPE'])

/** A GET, HEAD or OPTIONS with no body can be sent again; every other request has a body that is read once, and is never repeated. */
function repeatable (req: IncomingMessage): boolean {
  const bodiless = (req.headers['content-length'] === undefined || req.headers['content-length'] === '0') && req.headers['transfer-encoding'] === undefined
  return bodiless && (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS')
}

/** What a refusal is a kind of: the part of its key before the first colon names it (`host:`, `origin:`, `cross-site:` for a fetch mode). */
const REFUSAL_KINDS: Record<string, LineKind> = { host: 'host', origin: 'origin', 'cross-site': 'mode' }
const kindOf = (refusal: Refusal): LineKind => REFUSAL_KINDS[refusal.key.slice(0, refusal.key.indexOf(':'))] ?? 'host'

const decoded = (text: string): string | undefined => {
  try {
    return decodeURIComponent(text)
  } catch {
    return undefined
  }
}

/** The path of a request target as the request wrote it: not decoded, and up to its query. */
const writtenPath = (url: string | undefined): string => (url ?? '').split(/[?#]/, 1)[0] || '/'

function pathnameOf (url: string | undefined): string {
  try {
    return new URL((url ?? '/').startsWith('/') ? `http://x${url ?? '/'}` : url ?? '/').pathname
  } catch {
    return '/'
  }
}

/** The path a page is fitted at, from the site's root: `/a/b` is `a/b`, `/a/b/` is `a/b/index.html`, and the query is not part of it. */
function pagePathOf (pathname: string): string {
  const path = decoded(pathname) ?? pathname
  return (path.endsWith('/') ? `${path}index.html` : path).replace(/^\/+/, '')
}

/** Written with the standard reason phrase: `writeHead` keeps the one an earlier call gave it even when it refused it, and would refuse this answer for it. */
function sendText (res: ServerResponse, status: number, headers: Record<string, string>, body: string | Buffer, head = false): void {
  const bytes = Buffer.from(body)
  res.writeHead(status, STATUS_CODES[status], { ...headers, 'content-length': String(bytes.length) })
  res.end(head ? undefined : bytes)
}

export async function startDevProxy (options: DevProxyOptions): Promise<DevProxy> {
  if (options.upstream.protocol !== 'http:') throw new Error(words.devProxyNotHttp(options.upstream.origin))
  const upstream = reachUpstream(options.upstream, options.lookup)
  const target = upstream.target
  const log = (line: string): void => { options.log?.(words.withCodePoints(line)) }
  const bounded = boundedLines(log)
  const findings = pageFindings(log)
  /** The port the browser reaches the proxy at, known once it listens. */
  let ownPort = options.port
  const stores = createStores()
  const disks = createDiskStores()
  /** The stream of the pages that wait for the site's permissions, and what the site asked for when they were last told: the manifest and how it waits. */
  const waits = options.wait === undefined ? undefined : reloadStreams()
  const asked = (): string => {
    try {
      return `${options.wait?.()?.mode ?? ''} ${options.manifest()?.toString('base64') ?? ''}`
    } catch {
      return ''
    }
  }
  let asks = waits === undefined ? '' : asked()
  /** Whether a page went out with the visitor page's tags: from then on the proxy answers the visitor page's files. */
  let holds = false
  /** The reload stream of a hook whose pages change by themselves, and the way to stop hearing from it. */
  const reloads = options.pages?.watch === undefined ? undefined : reloadStreams()
  const unwatch = options.pages?.watch?.(() => { reloads?.changed() })
  /** The connections to the dev server that requests which can be repeated share; every other request has one of its own. */
  const pool = createPool()
  const piped = new Set<Duplex>()
  /** What one class of asker has found of the dev server: its own lines about stops, bounded apart, and whether it last found the dev server answering. */
  const reachOf = (stops: ReturnType<typeof reachLines>): Reach => {
    let reachable: boolean | undefined
    return {
      answered: (at) => {
        if (reachable === false) stops.answers()
        reachable = true
        upstream.learned(at)
      },
      failed: (code) => {
        if (reachable !== false) stops.stopped(code)
        reachable = false
      }
    }
  }
  const reaches = {
    own: reachOf(reachLines(log, target.label)),
    near: reachOf(reachLines(log, target.label, MOST_UNREACHED, words.devProxyNearReachCapped))
  }
  /** What a request that a page of another site started reports of the dev server: nothing, so such a page cannot change what the proxy says of it, or holds it to be. */
  const quiet: Reach = { answered: () => undefined, failed: () => undefined }
  const reachFor = (asker: Asker): Reach => (asker === 'another' ? quiet : reaches[asker])

  /**
   * What the page hook gives back for a page the proxy fitted, with what fitting it made, and then made to wait where the site waits for its
   * permissions; the page as it was before the step that throws, with why.
   */
  function changed (body: Buffer, files: readonly PageFile[], found: readonly Finding[], path: string): { body: Buffer, files: PageFile[], findings: Finding[], disk: DiskFile[] } {
    let sent = { body, files: [...files], findings: [...found], disk: [] as DiskFile[] }
    const failed = (error: unknown): void => { sent.findings.push(warning(path, words.devProxyFitFailed(error instanceof Error ? error.message : String(error)))) }
    try {
      const page = options.pages?.change(body.toString('utf8'), path)
      if (page !== undefined) sent = { body: Buffer.from(page.text, 'utf8'), files: [...files, ...page.files], findings: [...found, ...page.findings], disk: page.disk ?? [] }
    } catch (error) {
      failed(error)
    }
    try {
      const wait = options.wait?.()
      const held = wait === undefined ? undefined : waitingPage(sent.body.toString('utf8'), path, wait)
      if (held !== undefined) {
        holds = true
        sent = { ...sent, body: Buffer.from(held.text, 'utf8'), files: [...sent.files, ...held.files], findings: [...sent.findings, ...held.findings] }
      }
    } catch (error) {
      failed(error)
    }
    return sent
  }

  function answerManifest (req: IncomingMessage, res: ServerResponse): void {
    const head = req.method === 'HEAD'
    let manifest: Buffer | undefined
    try {
      manifest = options.manifest()
    } catch (error) {
      sendText(res, 500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }, words.devProxyManifestFailed(error instanceof Error ? error.message : String(error)), head)
      return
    }
    if (manifest === undefined || manifest.length === 0) sendText(res, 404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }, words.devProxyNoManifest, head)
    else sendText(res, 200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, manifest, head)
  }

  /** The request, on to the dev server; an answer to a page is read whole and fitted, any other is streamed back. */
  function forward (req: IncomingMessage, res: ServerResponse, pathname: string): void {
    const headers = requestHeaders(req.rawHeaders, isPageRequest(req.method, req.headers))
    const again = repeatable(req)
    const pagePath = pagePathOf(pathname)
    /** What a finding about this page is named by, and who asked: a page that a page of another site started loading says nothing, and nothing it does to the dev server is reported. */
    const shown = words.requestTarget(writtenPath(req.url))
    const asker = askerOf(req.rawHeaders)
    const reports = reachFor(asker)
    const say = (...found: Finding[]): void => { findings(found, shown, asker) }
    let answered = false
    let gone = false
    let current: ClientRequest | undefined
    /** Stops the body of a request that has one from being sent on to the dev server: set once it is being sent. */
    let stopBody: (() => void) | undefined
    /** Whether the whole body has been written to the dev server: a request with none has nothing to send. */
    let sent = again

    let failed = false
    const fail = (error: unknown): void => {
      if (gone || failed || res.destroyed) return
      failed = true
      const code = codeOf(error)
      reports.failed(code)
      if (res.headersSent) res.destroy()
      else sendText(res, 502, { 'content-type': 'text/plain; charset=utf-8' }, words.devProxyUnreached(target.label, code))
    }

    /** The dev server answered with `status` and the proxy cannot write that answer to the browser: a 502 in its place, said as that, and the dev server still one that answers. */
    const unwritable = (error: unknown, status: number): void => {
      if (gone || failed || res.destroyed) return
      failed = true
      const code = codeOf(error)
      const sentence = words.devProxyUnwritable(target.label, status, code)
      if (asker !== 'another') bounded('unwritable', `${String(status)}:${code}`, sentence)
      if (res.headersSent) res.destroy()
      else sendText(res, 502, { 'content-type': 'text/plain; charset=utf-8' }, sentence)
    }

    /**
     * The dev server closed the connection while the body was being sent, and no answer of it has been read: a 502 in its place, said as that, and no stop of
     * the dev server, which was reached. The answer the dev server may have given first is in this computer's buffer for the connection, which a write that
     * finds the connection closed destroys unread.
     */
    const closedWhileSending = (error: unknown): void => {
      if (gone || failed || res.destroyed) return
      failed = true
      const code = codeOf(error)
      const sentence = words.devProxyClosedWhileSending(target.label, code)
      if (asker !== 'another') bounded('closed', code, sentence)
      sendText(res, 502, { 'content-type': 'text/plain; charset=utf-8' }, sentence)
    }

    /** The head of the answer, written to the browser; false, with the answer ended, when the status line or a header is one that cannot be written. */
    const writeHead = (up: IncomingMessage, status: number, headers: string[]): boolean => {
      try {
        res.writeHead(status, up.statusMessage, headers)
        return true
      } catch (error) {
        up.destroy()
        unwritable(error, status)
        return false
      }
    }

    const onAnswer = (up: IncomingMessage): void => {
      if (gone) {
        up.destroy()
        return
      }
      const status = up.statusCode ?? 0
      const encoding = encodingOf(up.headers)
      const whole = isWholePage(req.method, status, up.headers)
      if (!whole || !isDecodable(encoding)) {
        if (!writeHead(up, status, passedHeaders(up.rawHeaders))) return
        if (whole) say(warning(pagePath, words.devProxyEncodingUnknown(encoding)))
        up.on('error', () => { res.destroy() })
        up.pipe(res)
        return
      }
      const chunks: Buffer[] = []
      let held = 0
      const hold = (chunk: Buffer): void => {
        held += chunk.length
        if (held <= MAX_HELD_BYTES) {
          chunks.push(chunk)
          return
        }
        // Past what is held to fit a page: what came is sent as it came, and the rest is streamed. A status line the response refuses
        // (a reason phrase with a control character) sends nothing: the browser is told, and the page was not sent as it came.
        up.off('data', hold)
        up.off('end', finish)
        const written = writeHead(up, status, passedHeaders(up.rawHeaders))
        if (written) {
          say(warning(pagePath, words.devProxyTooLarge(MAX_HELD_BYTES)))
          for (const earlier of [...chunks, chunk]) res.write(earlier)
        }
        chunks.length = 0
        if (written) up.pipe(res)
      }
      const finish = (): void => {
        const received = Buffer.concat(chunks)
        void fitReceived(received, encoding, pagePath).then((fitted) => {
          if (gone) return
          if (fitted.kind === 'as-received') {
            if (!writeHead(up, status, passedHeaders(up.rawHeaders))) return
            say(fitted.finding)
            res.end(received)
            return
          }
          const sent = changed(fitted.body, fitted.files, fitted.findings, pagePath)
          stores.keep(sent.files, asker)
          disks.keep(sent.disk, asker)
          say(...sent.findings.map((finding) => fileNamesShown(finding, sent.files)))
          if (writeHead(up, status, fittedHeaders(up.rawHeaders, sent.body.length))) res.end(sent.body)
        }).catch(fail)
      }
      up.on('data', hold)
      up.on('error', fail)
      up.on('end', finish)
    }

    const attempt = (first: boolean): void => {
      const out = request({ ...upstream.connecting(), method: req.method, path: req.url, headers, agent: again ? pool : false }, (up) => {
        answered = true
        reports.answered(up.socket.remoteAddress)
        try {
          onAnswer(up)
        } catch (error) {
          up.destroy()
          fail(error)
        }
      })
      current = out
      out.on('error', (error: NodeJS.ErrnoException) => {
        if (gone) return
        if (first && again && !answered && RETRIED.has(error.code ?? '')) {
          attempt(false)
          return
        }
        stopBody?.()
        // A request with a body, whose dev server has answered: it answered before it read the body and closed the connection, which the write of
        // the rest of the body found. That is no stop of the dev server, and the answer is the browser's: what ends it early is `up`'s to say.
        if (!again && answered) return
        if (!sent && CLOSED.has(error.code ?? '')) {
          closedWhileSending(error)
          return
        }
        fail(error)
      })
      if (again) {
        req.resume()
        out.end()
      } else {
        out.once('finish', () => { sent = true })
        stopBody = sendBody(req, out)
      }
    }

    res.on('close', () => {
      if (res.writableFinished) return
      gone = true
      stopBody?.()
      current?.destroy()
    })
    try {
      attempt(true)
    } catch (error) {
      fail(error)
    }
  }

  const refuse = (refusal: Refusal): void => { bounded(kindOf(refusal), refusal.key, refusal.sentence) }

  const server = createServer((req, res) => {
    const pathname = pathnameOf(req.url)
    isolate(res.on('error', () => undefined), options.manifest)
    try {
      const refusal = requestRefusal(req.rawHeaders, req)
      if (refusal !== undefined) {
        refuse(refusal)
        req.resume()
        sendText(res, 403, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', connection: 'close' }, refusal.sentence, req.method === 'HEAD')
        return
      }
      const reading = req.method === 'GET' || req.method === 'HEAD'
      if (reading && pathname === `/${MANIFEST_PATH}`) {
        answerManifest(req, res)
        return
      }
      if (reading && reloads !== undefined && pathname === `/${RELOAD_EVENTS}` && askerOf(req.rawHeaders) !== 'another') {
        reloads.open(res, req.method === 'HEAD')
        return
      }
      if (reading && waits !== undefined && pathname === `/${WAIT_EVENTS}` && askerOf(req.rawHeaders) !== 'another') {
        waits.open(res, req.method === 'HEAD')
        return
      }
      const forked = reading ? options.forked?.(decoded(pathname) ?? pathname) : undefined
      if (forked !== undefined) {
        sendForked(res, forked, req.method === 'HEAD')
        return
      }
      const path = reading ? decoded(pathname)?.replace(/^\//, '') : undefined
      const file = path === undefined ? undefined : stores.get(path)
      const onDisk = path === undefined ? undefined : disks.get(path)
      if (file !== undefined) sendText(res, 200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }, file, req.method === 'HEAD')
      else if (path !== undefined && holds && isVisitorFile(path)) sendText(res, 200, { 'content-type': contentTypeFor(path), 'cache-control': 'no-store' }, visitorBytes(path.slice(VISITOR_FOLDER.length + 1)), req.method === 'HEAD')
      else if (path === undefined || onDisk === undefined || !sendDiskFile(res, onDisk, path, req.method === 'HEAD')) forward(req, res, pathname)
    } catch (error) {
      if (res.headersSent) res.destroy()
      else sendText(res, 500, { 'content-type': 'text/plain; charset=utf-8' }, words.devProxyFailed(error instanceof Error ? error.message : String(error)))
    }
  })
  const keepPiped = (socket: Duplex): void => {
    piped.add(socket)
    socket.on('close', () => { piped.delete(socket) })
  }
  server.on('upgrade', (req, socket, head) => {
    const refusal = hostRefusal(req.rawHeaders) ?? originRefusal(req.headers.origin, ownPort)
    if (refusal !== undefined) {
      refuse(refusal)
      refuseUpgrade(socket, refusal.sentence)
      return
    }
    pipeUpgrade(req, socket, head, upstream, reachFor(askerOf(req.rawHeaders)), keepPiped)
  })

  try {
    await new Promise<void>((done, fail) => {
      server.once('error', fail)
      server.listen(options.port, '127.0.0.1', () => { server.off('error', fail); done() })
    })
  } catch (error) {
    unwatch?.()
    pool.destroy()
    throw error
  }
  const address = server.address()
  if (typeof address === 'object' && address !== null) ownPort = address.port
  let closing: Promise<void> | undefined
  return {
    port: typeof address === 'object' && address !== null ? address.port : options.port,
    found: upstream.found,
    reread: () => {
      const now = waits === undefined ? '' : asked()
      if (now !== asks) waits?.changed()
      asks = now
    },
    close: () => closing ??= new Promise<void>((done) => {
      unwatch?.()
      reloads?.close()
      waits?.close()
      for (const socket of piped) socket.destroy()
      pool.destroy()
      server.close(() => { done() })
      server.closeAllConnections()
    })
  }
}
