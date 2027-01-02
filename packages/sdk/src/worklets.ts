// An audio worklet an app makes from text: `audioWorklet.addModule(URL.createObjectURL(new Blob([code])))`, which Orivon's policy
// refuses, since it runs no script of a `blob:` address. Two scripts of the shim make it work (`orivon-shim/worklet/page` and
// `/run`): the one runs in the page ahead of its own code, and has the worklet load the other, a file of the site that evaluates
// the text there. So a site whose code may make such a worklet, as detection finds it, gets both in a folder of their own and the tag
// of the first in each page that runs a script, from `build` and from `start` alike.
//
// Evaluating takes `'unsafe-eval'`, which Orivon's policy allows and a page's own `<meta>` policy seldom does. One whose scripts may
// come from a `blob:` is given it: that policy lets the page's code run any text it makes, which is what `'unsafe-eval'` allows. One
// that lists no `blob:` refuses the worklet in every browser, and is left as it is.
import { isUtf8 } from 'node:buffer'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { placeScript } from './bundle/place-script.ts'
import { PAGE } from './bundle/tree.ts'
import { VISITOR_FOLDER, escapeAttribute } from './bundle/visitor.ts'
import { walkSite } from './bundle/walk.ts'
import type { PageFile } from './bundle/page.ts'
import type { Detection } from './detect/types.ts'
import type { PageHook } from './dev/proxy.ts'
import { RELOAD_SCRIPT, WAIT_SCRIPT } from './dev/proxy-reload.ts'
import { isIdentityFile } from './electron/identity-script.ts'
import { changePolicies, widen } from './electron/meta-policy.ts'
import type { Widened } from './electron/meta-policy.ts'
import { isBootFile, siteFile } from './electron/page-hold.ts'
import { hint, problem, warning } from './findings.ts'
import type { Finding } from './findings.ts'
import * as words from './words.ts'

/** The folder of the site the two scripts stand in. The page's finds the other beside itself. */
export const WORKLET_FOLDER = 'orivon-worklet'
const PAGE_SCRIPT = `${WORKLET_FOLDER}/page.js`
const SCRIPTS = { [PAGE_SCRIPT]: 'orivon-shim/worklet/page', [`${WORKLET_FOLDER}/run.js`]: 'orivon-shim/worklet/run' }

/** The two scripts of the shim at `shim`, each at its place in a site; undefined for a shim that has none. */
function scriptsOf (shim: string): PageFile[] | undefined {
  try {
    const { resolve } = createRequire(join(shim, 'package.json'))
    return Object.entries(SCRIPTS).map(([path, name]) => ({ path, text: readFileSync(resolve(name), 'utf8') }))
  } catch {
    return undefined
  }
}

const SCRIPT_FILES = ['script-src-elem', 'script-src', 'default-src']
const EVALUATES = ['script-src', 'default-src']

/** `policy` with what a worklet made from text needs, where its scripts may come from a `blob:`. */
export const widenedForWorklets = (policy: string): Widened => widen(policy, ({ decides, allow }) => {
  if (decides(SCRIPT_FILES)?.some((source) => source.toLowerCase() === 'blob:') !== true) return
  allow(EVALUATES, "'unsafe-eval'", ["'unsafe-eval'"], true)
  // The two scripts are the site's own files.
  allow(decides(['script-src-elem']) === undefined ? EVALUATES : ['script-src-elem'], "'self'", ["'self'"], true)
})

/** Whether `file` is a script of the SDK's own that stands ahead of this one: the visitor page's, the boot, the identity and `start`'s. */
const isAhead = (file: string): boolean =>
  isBootFile(file) || isIdentityFile(file) || file === RELOAD_SCRIPT || file === WAIT_SCRIPT || file.startsWith(`${VISITOR_FOLDER}/`)

/** `text`, the page at `path` from the site's root, with the tag ahead of its own code and its policy widened, and a hint for each policy that was. A page that runs no script is answered as it is. */
export function letWorkletsLoad (text: string, path: string): { text: string, findings: Finding[] } {
  const placed = placeScript(text, path, {
    script: PAGE_SCRIPT,
    tag: (address) => `<script src="${escapeAttribute(address)}"></script>`,
    fileAt: siteFile,
    there: (file) => file === PAGE_SCRIPT,
    served: (file) => file === RELOAD_SCRIPT || file === WAIT_SCRIPT,
    behind: isAhead
  })
  return placed === text ? { text, findings: [] } : changePolicies(placed, path, widenedForWorklets, words.workletPagePolicy)
}

/**
 * The scripts written into the folder `dir`, which a build is about to fit, and the tag into each page, when `detected` found a worklet
 * that may be made from text. One hint at that place; a warning, and nothing written, where the shim at `shim` has no such scripts;
 * a problem where the site holds a file of its own in their place.
 */
export function placeWorklets (input: { detected: Detection, dir: string, shim: string }): Finding[] {
  const { detected: { worklet }, dir, shim } = input
  if (worklet === undefined) return []
  const at = `${worklet.file}:${String(worklet.line)}`
  const scripts = scriptsOf(shim)
  if (scripts === undefined) return [warning(at, words.workletShimNone(shim))]
  const taken = scripts.find(({ path, text }) => existsSync(join(dir, path)) && readFileSync(join(dir, path), 'utf8') !== text)
  if (taken !== undefined) return [problem(taken.path, words.pageFileTaken)]
  const findings: Finding[] = []
  let placed = 0
  for (const file of walkSite(dir).files) {
    if (!PAGE.test(file.relative)) continue
    const read = readFileSync(file.absolute)
    // The fitting says so of a page that is no text.
    if (!isUtf8(read)) continue
    const text = read.toString('utf8')
    const made = letWorkletsLoad(text, file.relative)
    if (made.text === text) continue
    writeFileSync(file.absolute, made.text)
    findings.push(...made.findings)
    placed += 1
  }
  if (placed === 0) return []
  for (const { path, text } of scripts) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  return [hint(at, words.workletPlaced(placed)), ...findings]
}

/** `hook` with each page it gives `start` changed as `build` changes it, where what `now()` found of the source asks for it, and the two scripts among the files the page names. */
export function workletHook (hook: PageHook, now: () => Detection, shim: string): PageHook {
  let scripts: PageFile[] | undefined
  return {
    ...(hook.watch === undefined ? {} : { watch: hook.watch }),
    change (text, path) {
      const changed = hook.change(text, path)
      const { worklet } = now()
      if (worklet === undefined) return changed
      scripts ??= scriptsOf(shim)
      if (scripts === undefined) return { ...changed, findings: [...changed.findings, warning(`${worklet.file}:${String(worklet.line)}`, words.workletShimNone(shim))] }
      const made = letWorkletsLoad(changed.text, path)
      return made.text === changed.text ? changed : { ...changed, text: made.text, files: [...changed.files, ...scripts], findings: [...changed.findings, ...made.findings] }
    }
  }
}
