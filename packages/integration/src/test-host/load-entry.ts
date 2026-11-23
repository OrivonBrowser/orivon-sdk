// Runs the scripts of an integration's entry page in this process, the way the browser's host document runs them: in order,
// with `window.orivonIntegration` in place. There is no DOM: a script that reads `document` fails here. The classic scripts
// of one page share a scope of their own, as the scripts of a document do, so loading a page twice declares its names twice.
import { readFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createContext, Script as VmScript } from 'node:vm'
import type { Context } from 'node:vm'
import type { OrivonIntegrationHost } from '@orivon/contracts'
import { installHost, locationOf } from './host.ts'

const COMMENT = /<!--[\s\S]*?-->/g
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi
const ATTRIBUTE = /([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
const CLASSIC = ['', 'text/javascript', 'application/javascript']

interface Script {
  readonly module: boolean
  readonly src: string | undefined
  readonly code: string
}

function scriptsOf (html: string): Script[] {
  const scripts: Script[] = []
  for (const [, attributes = '', code = ''] of html.replace(COMMENT, '').matchAll(SCRIPT)) {
    const given = new Map<string, string>()
    for (const [, name = '', quoted, single, bare] of attributes.matchAll(ATTRIBUTE)) given.set(name.toLowerCase(), quoted ?? single ?? bare ?? '')
    const type = (given.get('type') ?? '').trim().toLowerCase()
    if (type !== 'module' && !CLASSIC.includes(type)) continue
    scripts.push({ module: type === 'module', src: given.get('src'), code })
  }
  return scripts
}

/** Each load imports its scripts under a new query, so a second `loadEntry` runs them again instead of finding them done. */
let loads = 0

/**
 * What a function of the page answered, as a value of this realm. A page in its own scope makes its objects from that scope's
 * intrinsics, and the browser's checks (a plain object, an array) read the intrinsics of this one; in the browser the answer
 * is copied between realms too.
 */
function carried (value: unknown): unknown {
  if (Array.isArray(value)) return Array.from(value as unknown[], (item) => carried(item))
  if (ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === '[object Uint8Array]') return Uint8Array.from(value as Uint8Array)
  if (typeof value !== 'object' || value === null || Object.prototype.toString.call(value) !== '[object Object]') return value
  const prototype = Object.getPrototypeOf(value) as object | null
  const plain = prototype === Object.prototype || (prototype !== null && Object.getPrototypeOf(prototype) === null)
  if (!plain || Object.getOwnPropertySymbols(value).length > 0) return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, carried(item)]))
}

/** An error made in the page's scope is not an `Error` of this one; the caller is given one that is, with the same name, message, stack and fields. */
function ofThisRealm (error: unknown): unknown {
  if (error instanceof Error || typeof error !== 'object' || error === null) return error
  const { name, message, stack } = error as { name?: unknown, message?: unknown, stack?: unknown }
  if (typeof message !== 'string') return error
  const copy = Object.assign(new Error(message), error)
  if (typeof name === 'string') copy.name = name
  if (typeof stack === 'string') copy.stack = stack
  return copy
}

type Implementation = Parameters<OrivonIntegrationHost['provide']>[1]

/** The implementation a page gave `provide`, each function answering with values of this realm; what is not a function is left for `provide` to refuse. */
function answeringIn (implementation: Implementation): Implementation {
  if (typeof implementation !== 'object' || implementation === null || Array.isArray(implementation)) return implementation
  return Object.fromEntries(Object.entries(implementation).map(([name, answer]) => [name, typeof answer !== 'function'
    ? answer
    : async (...args: unknown[]): Promise<unknown> => {
      try {
        return carried(await (answer as (...given: unknown[]) => unknown)(...args))
      } catch (error) {
        throw ofThisRealm(error)
      }
    }])) as Implementation
}

/** The global scope the classic scripts of one load run in: `window` is that scope, which holds the page's host and what Node shares with it. */
function pageScope (host: OrivonIntegrationHost): Context {
  const hosted: OrivonIntegrationHost = Object.freeze({ ...host, provide: (code: string, implementation: Implementation): void => { host.provide(code, answeringIn(implementation)) } })
  const scope: Record<string, unknown> = { orivonIntegration: hosted, location: locationOf(host), console, setTimeout, clearTimeout, setInterval, clearInterval, URL }
  scope['window'] = scope
  return createContext(scope)
}

function runClassic (code: string, filename: string, scope: Context): void {
  try {
    new VmScript(code, { filename }).runInContext(scope)
  } catch (error) {
    throw ofThisRealm(error)
  }
}

/**
 * Stands `host` as `window.orivonIntegration`, reads the page `entryPath` under `siteDir`, and runs its `<script>` tags in order:
 * a `type="module"` script is imported from its file, a classic one runs in a `node:vm` scope of this load that holds `window`,
 * `orivonIntegration`, `console`, the timers and `URL`. Resolves when every script has settled and rejects with the first that
 * fails. A module script's own imports load once per process.
 */
export async function loadEntry (siteDir: string, entryPath: string, host: OrivonIntegrationHost): Promise<void> {
  installHost(host)
  const root = resolve(siteDir)
  const page = resolve(root, entryPath.replace(/^\/+/, ''))
  loads += 1
  const scope = pageScope(host)
  for (const script of scriptsOf(await readFile(page, 'utf8'))) {
    if (script.src === undefined) {
      if (script.module) await import(`data:text/javascript;base64,${Buffer.from(script.code).toString('base64')}`)
      else runClassic(script.code, page, scope)
      continue
    }
    const path = script.src.split(/[?#]/)[0] ?? ''
    const file = path.startsWith('/') ? resolve(root, path.slice(1)) : resolve(dirname(page), path)
    if (/^[a-z][a-z0-9+.-]*:/i.test(path) || relative(root, file).startsWith('..')) throw new Error(`the script "${script.src}" is not a file of the site: a host document loads nothing from outside it`)
    if (script.module) await import(`${pathToFileURL(file).href}?load=${loads}`)
    else runClassic(await readFile(file, 'utf8'), file, scope)
  }
}
