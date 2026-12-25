import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'

// A small site on a loopback port, for a real browser to open. It serves the seven gate files exactly as `packages/site/gate/` holds
// them, under `orivon/gate/`, an `index.html` that carries the two gate tags as the contract places them, and a site script and
// stylesheet after them. A site script sets a marker when it runs, so a test can tell a held site from one that started.

export const GATE_DIR = join(import.meta.dirname, '..', '..', 'gate')
export const GATE_FILES = ['core.js', 'gate.js', 'gate.css', 'noscript.html', 'orivon-mark.png', 'default-icon.svg', 'default-background.svg'] as const
const TYPES: Record<string, string> = { js: 'text/javascript', css: 'text/css', html: 'text/html; charset=utf-8', png: 'image/png', svg: 'image/svg+xml' }

export interface SiteOptions {
  /** A path the whole site is served under, as an IPFS path gateway does: `/ipfs/<cid>`. Default none. */
  prefix?: string
  /** The attributes of the gate's second tag, as written in the page: `data-address="mysite.eth"`. */
  attributes?: string
  /** Attributes of `<html>`, for example `dir="rtl"`. */
  htmlAttributes?: string
  /** Markup placed before the gate tags: a host page's own stylesheet. */
  before?: string
  /** Markup placed after the gate tags, in `<head>`. By default a stylesheet and a script of the site. */
  head?: string
  /** The body. By default a heading and a paragraph. */
  body?: string
  /** Whether the page carries a viewport tag. Default true. */
  viewport?: boolean
  /** Headers on every response, for example a Content-Security-Policy. */
  headers?: Record<string, string>
  /** Files of the site beside the gate: a path under the prefix, its text and type. */
  files?: Record<string, string>
  /**
   * How long a response is held back, by path under the prefix: a time in milliseconds, which the page sits through, or `'held'`, which
   * lasts until the test calls `site.release(path)` (or the site closes), so a state the test needs lasts as long as the test does.
   */
  delays?: Record<string, number | 'held'>
  /** The whole index page, in place of the one built from the other options. */
  html?: string
  /** The page arrives slowly: what comes before the first `after` is sent at once and the rest is held until `site.release('stall')`, or sent `ms` later where a time is given, so a test can look at a document still being read. */
  stall?: { after: string, ms?: number }
  /** A path with no file is answered 200 with the index's bytes under the type its name asks for, as a gateway that rewrites does: `/inbox/orivon/gate/core.js` is the page, typed as a script. */
  rewrite?: boolean
}

export interface Logged { path: string, referer: string | undefined, dest: string | undefined }

export interface Site {
  origin: string
  /** The address of the site's first page, with its prefix and a trailing slash. */
  url: string
  /** Every request the site answered, in order. */
  requests: Logged[]
  /** When each held-back response was sent, by path under the prefix and `stall` for the rest of a stalled page: a test reads it to know a file had not arrived yet. */
  sent: Record<string, number>
  /** Lets a held response go: a path of `delays` or `'stall'`. Every request waiting for it goes, and a later one is answered at once. */
  release: (name: string) => void
  close: () => Promise<void>
}

/** A path with each escape of a letter, a digit or one of `-._~` read as the character, as a gateway reads it: WebKit sends a path that way, Chromium and Firefox as written. */
const plain = (path: string): string => path.replace(/%([0-9A-Fa-f]{2})/g, (escape, hex: string) => {
  const char = String.fromCharCode(parseInt(hex, 16))
  return /^[A-Za-z0-9._~-]$/.test(char) ? char : escape
})

/** The text of the site's script: it records that it ran. */
const marker = (name: string): string => `(window.__siteRan = window.__siteRan || []).push(${JSON.stringify(name)})\n`

export const SITE_CSS = 'body { margin: 0; padding: 32px 24px; background: #fff3d6; color: #2b1d00; font: 16px/1.5 Georgia, serif; }\n'
  + 'h1 { margin: 0 0 12px; font-size: 32px; }\nbutton { padding: 8px 16px; font: inherit; }\n'

/** The index page the contract describes: the gate tags after the charset, the title, the link tags and the icons, before any other script or stylesheet. */
export function indexHtml (options: SiteOptions): string {
  const prefix = options.prefix ?? ''
  const gate = `${prefix}/orivon/gate`
  const attributes = options.attributes === undefined || options.attributes === '' ? '' : ` ${options.attributes}`
  return [
    '<!doctype html>',
    `<html lang="en"${options.htmlAttributes === undefined ? '' : ` ${options.htmlAttributes}`}>`,
    '<head>',
    '<meta charset="utf-8">',
    '<title>The Marker Site</title>',
    '<meta property="og:title" content="The Marker Site">',
    '<meta property="og:description" content="A site that sets a marker when its script runs">',
    `<link rel="icon" href="${prefix}/icon.png">`,
    options.viewport === false ? '' : '<meta name="viewport" content="width=device-width, initial-scale=1">',
    options.before ?? '',
    `<script src="${gate}/core.js"></script>`,
    `<script src="${gate}/gate.js"${attributes}></script>`,
    options.head ?? `<link rel="stylesheet" href="${prefix}/site.css">\n<script src="${prefix}/site.js"></script>`,
    '</head>',
    '<body>',
    options.body ?? '<h1>The Marker Site</h1>\n<p>Real content, shown only where the site runs.</p>\n<p><button type="button">A button of the site</button></p>',
    readFileSync(join(GATE_DIR, 'noscript.html'), 'utf8'),
    '</body>',
    '</html>',
    ''
  ].join('\n')
}

/** Starts the site on a free loopback port. */
export async function serveSite (options: SiteOptions = {}): Promise<Site> {
  const prefix = options.prefix ?? ''
  const requests: Logged[] = []
  const sent: Record<string, number> = {}
  const index = options.html ?? indexHtml(options)
  const files = new Map<string, { type: string, body: string | Buffer }>()
  for (const name of GATE_FILES) files.set(`/orivon/gate/${name}`, { type: TYPES[name.split('.').pop() as string] as string, body: readFileSync(join(GATE_DIR, name)) })
  files.set('/icon.png', files.get('/orivon/gate/orivon-mark.png') as { type: string, body: Buffer })
  files.set('/site.js', { type: 'text/javascript', body: marker('external') })
  files.set('/site.css', { type: 'text/css', body: SITE_CSS })
  for (const [path, body] of Object.entries(options.files ?? {})) files.set(path, { type: TYPES[path.split('.').pop() as string] ?? 'text/plain', body })

  const pending = new Set<NodeJS.Timeout>()
  const released = new Set<string>()
  const waiting = new Map<string, Array<() => void>>()
  /** Runs `go` after `ms`, or, for `'held'`, once the test has released `name`. */
  const after = (name: string, ms: number | 'held', go: () => void): void => {
    if (ms !== 'held') { pending.add(setTimeout(go, ms)); return }
    if (released.has(name)) go()
    else waiting.set(name, [...(waiting.get(name) ?? []), go])
  }
  const answer = (request: IncomingMessage, response: ServerResponse): void => {
    const path = (request.url ?? '/').split('?')[0] as string
    const decoded = plain(path)
    const under = plain(prefix)
    const inside = prefix === '' ? path : decoded.startsWith(`${under}/`) || decoded === under ? decoded.slice(under.length) || '/' : undefined
    requests.push({ path, referer: request.headers.referer, dest: request.headers['sec-fetch-dest'] as string | undefined })
    const headers: Record<string, string> = { 'cache-control': 'no-store', ...options.headers }
    const file = inside === undefined ? undefined : files.get(inside)
    // An address with no file extension is a page of the site: the index answers it, as a single-page site's server does.
    const kept = file ?? (inside !== undefined && !/\.[A-Za-z0-9]+$/.test(inside) ? { type: TYPES['html'] as string, body: index } : undefined)
    const rewritten = kept === undefined && inside !== undefined && options.rewrite === true ? { type: TYPES[/\.([A-Za-z0-9]+)$/.exec(inside)?.[1] ?? ''] ?? (TYPES['html'] as string), body: index } : undefined
    const served = kept ?? rewritten
    const send = (): void => {
      if (served === undefined) { response.writeHead(404, headers); response.end(); return }
      response.writeHead(200, { ...headers, 'content-type': served.type })
      const { stall } = options
      if (stall === undefined || served.body !== index) { response.end(served.body); return }
      const cut = Math.max(0, index.indexOf(stall.after))
      response.write(index.slice(0, cut))
      after('stall', stall.ms ?? 'held', () => { sent['stall'] = Date.now(); response.end(index.slice(cut)) })
    }
    const delay = inside === undefined ? undefined : options.delays?.[inside]
    if (delay === undefined || inside === undefined) send()
    else after(inside, delay, () => { sent[inside] = Date.now(); send() })
  }

  const server: Server = createServer(answer)
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
  return {
    origin,
    url: `${origin}${prefix}/`,
    requests,
    sent,
    release: (name) => {
      released.add(name)
      for (const go of waiting.get(name) ?? []) go()
      waiting.delete(name)
    },
    close: async () => {
      for (const timer of pending) clearTimeout(timer)
      waiting.clear()
      server.closeAllConnections()
      await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
    }
  }
}
