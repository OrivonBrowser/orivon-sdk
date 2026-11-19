// Runs the scripts of an integration's entry page in this process, the way the browser's host document runs them: in order,
// with `window.orivonIntegration` in place. There is no DOM: a script that reads `document` fails here.
import { readFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInThisContext } from 'node:vm'
import type { OrivonIntegrationHost } from '@orivon/contracts'
import { installHost } from './host.ts'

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
 * Stands `host` as `window.orivonIntegration`, reads the page `entryPath` under `siteDir`, and runs its `<script>` tags in order:
 * a `type="module"` script is imported from its file, a classic one runs in this realm. Resolves when every script has settled and
 * rejects with the first that fails. A module script's own imports load once per process.
 */
export async function loadEntry (siteDir: string, entryPath: string, host: OrivonIntegrationHost): Promise<void> {
  installHost(host)
  const root = resolve(siteDir)
  const page = resolve(root, entryPath.replace(/^\/+/, ''))
  loads += 1
  for (const script of scriptsOf(await readFile(page, 'utf8'))) {
    if (script.src === undefined) {
      if (script.module) await import(`data:text/javascript;base64,${Buffer.from(script.code).toString('base64')}`)
      else runInThisContext(script.code, { filename: page })
      continue
    }
    const path = script.src.split(/[?#]/)[0] ?? ''
    const file = path.startsWith('/') ? resolve(root, path.slice(1)) : resolve(dirname(page), path)
    if (/^[a-z][a-z0-9+.-]*:/i.test(path) || relative(root, file).startsWith('..')) throw new Error(`the script "${script.src}" is not a file of the site: a host document loads nothing from outside it`)
    if (script.module) await import(`${pathToFileURL(file).href}?load=${loads}`)
    else runInThisContext(await readFile(file, 'utf8'), { filename: file })
  }
}
