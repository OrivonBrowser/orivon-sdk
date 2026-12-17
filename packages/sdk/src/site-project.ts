// What `init` writes into a project that already has one, composed from a plan (a row of the table, or the answers given) and
// the project's package.json, the `name` it gives a project whose package.json has none, and the `id`, `name` and `version` a
// manifest takes from package.json when `orivon.json` writes none. Nothing here reads or writes a file.
import { builtinModules } from 'node:module'
import { findTarget, loadCompat } from './compat.ts'
import type { CompatEntry } from './compat.ts'
import { isFields } from './findings.ts'
import type { Fields, Finding } from './findings.ts'
import { DEFAULT_SETTINGS } from './project.ts'
import { DEFAULTS, outputProblem, portOf } from './project-settings.ts'
import type { Context } from './rules/context.ts'
import { idRule, nameRule, versionRule } from './rules/root.ts'
import { CAR_NAME } from './site.ts'
import type { Site } from './site.ts'
import type { OwnScript } from './words.ts'

/** What `orivon.json` is made of: the framework's row, how the site is built and served, or the folder that holds a site that is files already. */
export interface Plan {
  framework?: string
  build?: { command: string, output: string }
  start?: { command: string, url: string }
  site?: string
  /** The scripts of the project's package.json that `build.command` and `start.command` run, for the lines `init` prints; they are not part of the file. */
  scripts?: { build?: OwnScript, start?: OwnScript }
}

/** The folders `out` may be, in order: the first the build's own output is not inside, the default first. */
const OUT_CHOICES = [DEFAULTS.out, 'dist-orivon'] as const
/** The ports `orivon-sdk start` may serve on, in order: the default, then two more; 4781 is left for the preview the SDK serves. */
const START_PORTS = [DEFAULTS.port, 4782, 4783] as const
/** The id of a project whose own names no rule takes: a reverse-DNS name under the example domain, which the developer replaces with one they own. */
const FALLBACK_ID = 'com.example.site'
/** The name a project gets when no name npm takes can be made from its folder's. */
export const FALLBACK_NAME = 'web3site'
/** The longest name npm takes for a new package. */
const MOST_NAME = 214
/** The modules of Node that have a plain name, which npm takes no new package under. */
const CORE_NAMES = new Set(builtinModules.filter((name) => !/[:/]/.test(name) && !name.startsWith('_')))
const NO_SITE: Site = { files: () => [], read: () => undefined }

/** The folder the SDK writes to: `dist`, or another when the framework's own output lies inside it or holds it. */
export function outFolderFor (output: string | undefined): string {
  return OUT_CHOICES.find((choice) => output === undefined || outputProblem(output, choice) === undefined) ?? OUT_CHOICES[1]
}

/** The port `orivon-sdk start` serves on for a dev server at `url`: the first of `START_PORTS` that is not the dev server's own. */
export function startPortFor (url: string): number {
  return START_PORTS.find((port) => port !== portOf(url)) ?? START_PORTS[1]
}

/** The text of `orivon.json` for the plan, in the order a reader looks for the keys, with no key at its default. */
export function projectTextOf (plan: Plan): string {
  const out = outFolderFor(plan.build?.output)
  const port = plan.start === undefined ? DEFAULTS.port : startPortFor(plan.start.url)
  const file = {
    ...(plan.framework === undefined ? {} : { framework: plan.framework }),
    ...(plan.build === undefined ? { site: plan.site } : { build: plan.build }),
    ...(plan.start === undefined ? {} : { start: plan.start }),
    ...(port === DEFAULTS.port ? {} : { port }),
    ...(plan.build === undefined || out === DEFAULTS.out ? {} : { out })
  }
  return `${JSON.stringify(file, null, 2)}\n`
}

/** `text` with `{project}` and `{entry}` replaced. */
export const fillRow = (text: string, facts: { project: string, entry: string }): string => text.replace(/\{project\}/g, facts.project).replace(/\{entry\}/g, facts.entry)

const labelOf = (text: string): string => text.toLowerCase().replace(/^@/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

/**
 * The `name` for the package.json of a project in the folder `folder`, which has none: the folder's name in lowercase, each run of other
 * characters than letters and digits one hyphen, none at either end, and at most the 214 characters npm takes. It is the label the
 * manifest's id is made from, so the id of a site built from the project is the one the folder gave. Where nothing is left of the folder's
 * name, or it is the name of a module of Node, which npm takes no new package under, the name is `web3site` and `fromFolder` is false.
 */
export function packageNameFor (folder: string): { name: string, fromFolder: boolean } {
  const name = labelOf(folder).slice(0, MOST_NAME).replace(/-+$/, '')
  return name === '' || CORE_NAMES.has(name) ? { name: FALLBACK_NAME, fromFolder: false } : { name, fromFolder: true }
}

/** What a command or a folder of the table may name: the Angular project (the only one angular.json holds, else the package's name) and the page a bundler is given. */
export function factsOf (files: readonly string[], pkg: Fields, folder: string, angular: Fields | undefined): { project: string, entry: string } {
  const declared = angular?.['projects']
  const projects = isFields(declared) ? Object.keys(declared) : []
  const named = typeof pkg['name'] === 'string' ? pkg['name'].replace(/^@[^/]+\//, '') : folder
  return { project: projects.length === 1 ? projects[0] as string : named, entry: files.includes('index.html') || !files.includes('src/index.html') ? 'index.html' : 'src/index.html' }
}

/** Whether the manifest rule `rule` finds nothing wrong with `member` set to `value`; true when there is no Orivon to judge by. */
function fits (rule: (ctx: Context) => Finding[], member: string, value: unknown, target: CompatEntry | undefined): boolean {
  if (target === undefined) return true
  return rule({ manifest: { [member]: value }, site: NO_SITE, config: DEFAULT_SETTINGS, target, entries: [target], definedHere: new Set() }).length === 0
}

/**
 * The `id`, `name` and `version` of a manifest that writes none: package.json's name, version and id where the rules take them, else
 * the folder's name and 0.1.0. The name people read is the `productName` where package.json has one, as Electron's is, and else the
 * name. A site's id is any text the browser takes, so the package's own name is the id when `pack` can name a
 * file after it; a scoped name is written with dots (`@acme/shop` is `acme.shop`), then the folder's name, and a name under
 * `com.example.` when none is taken. The id never comes from a `domain` or a `productName`, so neither changes the site.
 */
export function packageFields (pkg: Fields, folder: string): { id: string, name: string, version: string } {
  const target = findTarget(loadCompat())
  const named = typeof pkg['name'] === 'string' ? pkg['name'] : ''
  const dotted = named.toLowerCase().replace(/^@/, '').replace(/\//g, '.').split('.').map(labelOf).filter((label) => label !== '').join('.')
  const ids = [named, dotted, labelOf(folder)]
  const id = ids.find((candidate) => candidate !== '' && CAR_NAME.test(candidate) && fits(idRule, 'id', candidate, target)) ?? FALLBACK_ID
  const name = [pkg['productName'], pkg['name'], folder].find((candidate): candidate is string => typeof candidate === 'string' && candidate.trim() !== '' && fits(nameRule, 'name', candidate, target)) ?? 'site'
  const version = typeof pkg['version'] === 'string' && fits(versionRule, 'version', pkg['version'], target) ? pkg['version'] : '0.1.0'
  return { id, name, version }
}

/** The manifest a site that is files already starts from: the fields package.json gives, its entry page, and no capability. */
export function manifestTextOf (pkg: Fields, folder: string, entry: string): string {
  return `${JSON.stringify({ orivonApiVersion: 0, ...packageFields(pkg, folder), entry, capabilities: {} }, null, 2)}\n`
}
