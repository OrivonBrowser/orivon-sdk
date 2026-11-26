// The visitor page: five files of `@orivon/site`, in its gate/ folder, that tell a visitor whose browser is not Orivon what a Web3site needs. `build`
// copies them byte for byte into `orivon-gate/` of the site (a name with no leading dot, since some hosts serve no dot folder) and writes two tags
// into every page and the text for a visitor with no JavaScript. The files are read from the installed package, as `init` finds the runtime it vendors.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { Gate } from '../config.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import type { PageOptions } from './page.ts'
import { rootPrefix } from './page-head.ts'
import type { BundleFile } from './walk.ts'

export const VISITOR_FOLDER = 'orivon-gate'
/** The files of the package's gate/ folder, which is named by the contract in its README: the folder holds those and that README. */
export const VISITOR_FILES = ['core.js', 'gate.js', 'gate.css', 'orivon-mark.png', 'noscript.html'] as const
/** The second script, from the site's root: the one a page loads and `check` and `build` know the page by. */
export const VISITOR_SCRIPT = `${VISITOR_FOLDER}/gate.js`

/** What a project's `gate` comes to: the mode and the two values the second tag carries. */
export interface VisitorSettings {
  mode: Gate
  address?: string
  mount?: string
}

const require = createRequire(import.meta.url)
const bytesOf = new Map<string, Buffer>()

/** The bytes of one of the five files, read once from the installed package. */
export function visitorBytes (name: string): Buffer {
  let bytes = bytesOf.get(name)
  if (bytes === undefined) {
    bytes = readFileSync(require.resolve(`@orivon/site/gate/${name}`))
    bytesOf.set(name, bytes)
  }
  return bytes
}

/** Whether `path`, from the site's root, is one of the five files in the folder `build` writes them to. */
export const isVisitorFile = (path: string): boolean => VISITOR_FILES.some((name) => path === `${VISITOR_FOLDER}/${name}`)

/** `value` as the text of an attribute written in double quotes. */
export const escapeAttribute = (value: string): string => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** The two tags for a page that resolves its addresses against `folder`: the first script, then the second with the attributes that have a value (`page` is the mode when it is left out). */
export function visitorTags (folder: string, settings: VisitorSettings): string {
  const up = `${rootPrefix(folder)}${VISITOR_FOLDER}`
  const attributes = [['mode', settings.mode === 'page' ? undefined : settings.mode], ['address', settings.address], ['mount', settings.mount]]
    .flatMap(([name, value]) => (value === undefined ? [] : [` data-${name as string}="${escapeAttribute(value)}"`])).join('')
  return `<script src="${up}/core.js"></script><script src="${up}/gate.js"${attributes}></script>`
}

/** The text a visitor with no JavaScript is shown, as the package holds it. */
export const visitorNoscript = (): string => visitorBytes('noscript.html').toString('utf8')

/** What `fitPage` places for the visitor page: nothing when the mode is off. */
export function visitorOptions (settings: VisitorSettings): PageOptions {
  if (settings.mode === 'off') return {}
  return { aheadOfCode: (folder) => visitorTags(folder, settings), firstInBody: visitorNoscript(), placedScript: VISITOR_SCRIPT, loadsSheetAndImage: true }
}

/** The problem there is when the output already holds a file under `orivon-gate/` that is not the package's own file of that name: nothing of the developer's is overwritten. */
export function visitorTaken (output: string, files: readonly BundleFile[]): Finding[] {
  const taken = files.some((file) => file.relative.startsWith(`${VISITOR_FOLDER}/`) && !(isVisitorFile(file.relative) && readFileSync(file.absolute).equals(visitorBytes(file.relative.slice(VISITOR_FOLDER.length + 1)))))
  return taken ? [problem(`${output}/${VISITOR_FOLDER}`, words.buildVisitorTaken)] : []
}

/** The five files written into `orivon-gate/` of the folder at `root`. */
export function writeVisitorFiles (root: string): void {
  mkdirSync(join(root, VISITOR_FOLDER), { recursive: true })
  for (const name of VISITOR_FILES) writeFileSync(join(root, VISITOR_FOLDER, name), visitorBytes(name))
}
