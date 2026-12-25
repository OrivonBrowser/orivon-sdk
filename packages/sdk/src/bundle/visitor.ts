// The visitor page: seven files of `orivon-site`, in its gate/ folder, that tell a visitor whose browser is not Orivon what a Web3site needs, and
// hold in Orivon a site whose code needs its permissions until they are granted. `build` copies them byte for byte into `orivon-gate/` of the site
// (a name with no leading dot, since some hosts serve no dot folder), with the project's own icon and background picture beside them, and writes
// two tags into every page and the text for a visitor with no JavaScript. The files are read from the installed package, as `init` finds the
// runtime it vendors.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire, isBuiltin } from 'node:module'
import { join, relative, sep } from 'node:path'
import type { Capabilities } from 'orivon-contracts'
import type { Detection } from '../detect/types.ts'
import type { Gate, ResolvedGate } from '../project.ts'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'
import { fitPage } from './page.ts'
import type { PageOptions } from './page.ts'
import { siteAddress } from './page-head.ts'
import type { AddressForm } from './page-head.ts'
import { PICTURE_KEYS, pictureName } from './visitor-pictures.ts'
import type { Picture } from './visitor-pictures.ts'
import type { BundleFile } from './walk.ts'

export const VISITOR_FOLDER = 'orivon-gate'
/** The files of the package's gate/ folder, which is named by the contract in its README: the folder holds those and that README. */
export const VISITOR_FILES = ['core.js', 'gate.js', 'gate.css', 'orivon-mark.png', 'noscript.html', 'default-icon.svg', 'default-background.svg'] as const
/** The second script, from the site's root: the one a page loads and `check` and `build` know the page by. */
export const VISITOR_SCRIPT = `${VISITOR_FOLDER}/gate.js`

/**
 * What a project's `gate` comes to: the mode and the values the second tag carries (the pictures as the names of their files beside the visitor
 * page's own), and whether the site waits for its permissions in Orivon (`waitsForGrant`).
 */
export interface VisitorSettings {
  mode: Gate
  address?: string
  mount?: string
  title?: string
  description?: string
  icon?: string
  background?: string
  wait?: boolean
}

/** What the tags carry for `gate`: each value as orivon.json writes it, but each picture by the name `build` gives it beside the visitor page's files. */
export const visitorSettingsOf = (gate: ResolvedGate, wait: boolean): VisitorSettings => {
  const settings: VisitorSettings = { ...gate, wait }
  for (const key of PICTURE_KEYS) {
    const path = gate[key]
    if (path !== undefined) settings[key] = pictureName(key, path)
  }
  return settings
}

/**
 * Whether a site's code needs its permissions before it runs: its manifest declares a capability, or its source imports a module of Node or
 * `electron`, which throws in Orivon until the person has granted them. The visitor page of such a site waits for the grant in Orivon.
 */
export function waitsForGrant (capabilities: Capabilities | undefined, detected: Detection): boolean {
  return Object.keys(capabilities ?? {}).length > 0 || detected.uses.some((use) => use.module === 'electron' || isBuiltin(`node:${use.module}`))
}

const require = createRequire(import.meta.url)
const bytesOf = new Map<string, Buffer>()

/** The bytes of one of the seven files, read once from the installed package. */
export function visitorBytes (name: string): Buffer {
  let bytes = bytesOf.get(name)
  if (bytes === undefined) {
    bytes = readFileSync(require.resolve(`orivon-site/gate/${name}`))
    bytesOf.set(name, bytes)
  }
  return bytes
}

/** Whether `path`, from the site's root, is one of the seven files in the folder `build` writes them to. */
export const isVisitorFile = (path: string): boolean => VISITOR_FILES.some((name) => path === `${VISITOR_FOLDER}/${name}`)

/** `value` as the text of an attribute written in double quotes. */
export const escapeAttribute = (value: string): string => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** The two tags for a page that resolves its addresses against `folder`, written in `form`: the first script, then the second with the attributes that have a value (`page` is the mode when it is left out, and `data-wait="grant"` marks a site that waits). */
export function visitorTags (folder: string, settings: VisitorSettings, form: AddressForm = 'relative'): string {
  const up = siteAddress(VISITOR_FOLDER, folder, form)
  const named = (['title', 'description', 'icon', 'background'] as const).map((key) => [key, settings[key]])
  const attributes = [['mode', settings.mode === 'page' ? undefined : settings.mode], ['address', settings.address], ['mount', settings.mount], ...named, ['wait', settings.wait === true ? 'grant' : undefined]]
    .flatMap(([name, value]) => (value === undefined ? [] : [` data-${name as string}="${escapeAttribute(value)}"`])).join('')
  return `<script src="${up}/core.js"></script><script src="${up}/gate.js"${attributes}></script>`
}

/** The text a visitor with no JavaScript is shown, as the package holds it. */
export const visitorNoscript = (): string => visitorBytes('noscript.html').toString('utf8')

/** What `fitPage` places for the visitor page: nothing when the mode is off. The link to the manifest goes ahead of the tags, since a page they hold reads nothing after them. */
export function visitorOptions (settings: VisitorSettings): PageOptions {
  if (settings.mode === 'off') return {}
  return { aheadOfCode: (folder, form) => visitorTags(folder, settings, form), linkFirst: true, firstInBody: visitorNoscript(), placedScript: VISITOR_SCRIPT, loadsSheetAndImage: true }
}

/** Whether the file at `absolute`, which stands at `relative` from the site's root, is anything but the package's own file of that name. */
const isForeign = (relative: string, absolute: string): boolean => !(isVisitorFile(relative) && readFileSync(absolute).equals(visitorBytes(relative.slice(VISITOR_FOLDER.length + 1))))

/** The problem there is when the output already holds a file under `orivon-gate/` that is not the package's own file of that name: nothing of the developer's is overwritten. */
export function visitorTaken (output: string, files: readonly BundleFile[]): Finding[] {
  const taken = files.some((file) => file.relative.startsWith(`${VISITOR_FOLDER}/`) && isForeign(file.relative, file.absolute))
  return taken ? [problem(`${output}/${VISITOR_FOLDER}`, words.buildVisitorTaken)] : []
}

/** Whether the site folder at `siteDir` holds an `orivon-gate` with anything in it but the package's own files, or that is no folder: a copy must not write over or beside what is there. */
export function visitorFolderTaken (siteDir: string): boolean {
  const folder = join(siteDir, VISITOR_FOLDER)
  if (!existsSync(folder)) return false
  try {
    return readdirSync(folder, { recursive: true, withFileTypes: true }).some((entry) => {
      const absolute = join(entry.parentPath, entry.name)
      return !entry.isFile() || isForeign(relative(siteDir, absolute).split(sep).join('/'), absolute)
    })
  } catch {
    return true
  }
}

/** The one of the seven files that the project path `path` is the vendored copy of, when its last two parts are `orivon-gate/<name>`. */
export function visitorFileAt (path: string): (typeof VISITOR_FILES)[number] | undefined {
  const parts = path.split('/')
  return parts.at(-2) === VISITOR_FOLDER ? VISITOR_FILES.find((name) => name === parts.at(-1)) : undefined
}

/** Whether the page `text`, at `path` from the site's root, already loads the visitor page's script: `build` refuses to place it again, and `check` takes the page for one that has it. */
export const carriesVisitor = (text: string, path: string): boolean => fitPage(text, path, visitorOptions({ mode: 'page' })).holdsPlaced === true

/** The seven files written into `orivon-gate/` of the folder at `root`, and each of `pictures` beside them by its name there. */
export function writeVisitorFiles (root: string, pictures: readonly Picture[] = []): void {
  mkdirSync(join(root, VISITOR_FOLDER), { recursive: true })
  for (const name of VISITOR_FILES) writeFileSync(join(root, VISITOR_FOLDER, name), visitorBytes(name))
  for (const picture of pictures) copyFileSync(picture.absolute, join(root, VISITOR_FOLDER, picture.name))
}
