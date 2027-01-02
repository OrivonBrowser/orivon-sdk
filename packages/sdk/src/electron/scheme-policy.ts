// A page's own `<meta>` policy and the schemes the app serves itself (`protocol.handle('app-file', ...)`). In Electron an element
// loads `app-file://x` and the policy names `app-file:`. A tab's browser knows no such scheme, so the shim asks the app's handler
// and gives the element what it answers at an address the browser does load, and that address is the one the policy is asked about.
// So a list that admits a scheme of the app is given the addresses the same content arrives at, and no list is given anything else.
// A list for pictures or media that admits `file:` is the same case: the app admitted the files of its computer, and here those are
// its own, which the site answers.
import { readFileSync } from 'node:fs'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import { changePolicies, widen } from './meta-policy.ts'
import type { Widened } from './meta-policy.ts'
import { FOR_WORKERS } from './worker-policy.ts'

/**
 * Where the shim puts what a handler answers, by the directives that decide for it (`scheme-elements.ts` and `scheme-worker.ts` of
 * orivon-shim). `blob:` is a copy of the answer. `data:` is a document kept apart from the app, in a frame, and a drawing another
 * site answered, in an image. A picture or a recording the handler reads from the app's own files is loaded from the site, whose
 * server sends it on to `orivon-file:`, a scheme that holds those files and nothing else (`OWN_FILES`).
 *
 * Two kinds are left out, since a wider policy of the page would not make them load: a script and a style sheet arrive as `blob:`,
 * which Orivon's own policy refuses for both.
 */
const OWN_FILES = ["'self'", 'orivon-file:']
export const ARRIVES: readonly { names: readonly string[], sources: readonly string[], files?: true }[] = [
  { names: ['img-src', 'default-src'], sources: ['blob:', 'data:', ...OWN_FILES], files: true },
  { names: ['media-src', 'default-src'], sources: ['blob:', ...OWN_FILES], files: true },
  { names: ['frame-src', 'child-src', 'default-src'], sources: ['blob:', 'data:'] },
  { names: FOR_WORKERS, sources: ['blob:'] }
]

/** The schemes a list may name that are the browser's, or Orivon's, to load: every other one is answered by the app or by nothing. */
const BROWSERS = new Set(['http', 'https', 'ws', 'wss', 'data', 'blob', 'file', 'filesystem', 'about', 'javascript', 'mediastream', 'chrome', 'chrome-extension', 'chrome-untrusted', 'devtools', 'view-source', 'orivon-file'])
/** `name:` or `name://host`, and not `localhost:3000`, which is a host and its port. */
const SCHEME = /^([a-z][a-z0-9+.-]*):(?:\/\/.*)?$/i

const schemesIn = (sources: readonly string[]): string[] => sources.flatMap((source) => SCHEME.exec(source)?.[1]?.toLowerCase() ?? [])

/**
 * `policy` with the addresses the content of the schemes it admits arrives at, and what that added; the policy as it was where it
 * admits none. `own`: whether the app serves a scheme at all; without it only `file:` counts.
 */
export const widenedForSchemes = (policy: string, own = true): Widened => widen(policy, ({ decides, allow }) => {
  for (const { names, sources, files } of ARRIVES) {
    const admitted = schemesIn(decides(names) ?? [])
    const given = own && admitted.some((scheme) => !BROWSERS.has(scheme)) ? sources : files === true && admitted.includes('file') ? OWN_FILES : []
    for (const source of given) allow(names, source)
  }
})

/** A method of Electron's `protocol` that gives a scheme a handler. */
const SERVES = /\bprotocol\s*\.\s*(?:handle|register\w+Protocol|intercept\w+Protocol)\b/

/** Whether `text`, a file of the app, gives a scheme a handler. */
export const servesScheme = (text: string): boolean => SERVES.test(text)

/** Whether a file of `inputs`, what the app's scripts were bundled from, does. The packages are read too: one may serve the scheme. */
export function appServesScheme (inputs: Iterable<string>): boolean {
  for (const file of inputs) {
    try {
      if (servesScheme(readFileSync(file, 'utf8'))) return true
    } catch {
      // A file that is gone since it was bundled serves nothing.
    }
  }
  return false
}

/**
 * `text`, the page at `path`, with each `<meta>` policy of its own that admits a scheme of the app or `file:` widened, and a hint for
 * each that was. `serves` is asked only for one that names a scheme: whether the app serves one at all, which takes reading its source.
 */
export const letSchemesLoad = (text: string, path: string, serves: () => boolean): { text: string, findings: Finding[] } =>
  changePolicies(text, path, (policy) => {
    const files = widenedForSchemes(policy, false)
    const made = widenedForSchemes(policy)
    return made.policy === files.policy || !serves() ? files : made
  }, words.schemePagePolicy)
