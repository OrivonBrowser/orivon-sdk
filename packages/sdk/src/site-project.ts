// The two files `init` writes into a project that already has one, composed from a plan (a row of the table, or the answers
// given) and the project's package.json. Nothing here reads or writes a file.
import { findTarget, loadCompat } from './compat.ts'
import type { CompatEntry } from './compat.ts'
import { DEFAULTS, outputProblem, portOf } from './config.ts'
import type { Config } from './config.ts'
import { isFields } from './findings.ts'
import type { Fields, Finding } from './findings.ts'
import type { Context } from './rules/context.ts'
import { idRule, nameRule, versionRule } from './rules/root.ts'
import { CAR_NAME } from './site.ts'
import type { Site } from './site.ts'
import type { OwnScript } from './words.ts'

/** What the project file is made of: how the site is built and served, or the folder that holds a site that is files already. */
export interface Plan {
  build?: { command: string, output: string }
  dev?: { command: string, url: string }
  site?: string
  /** The scripts of the project's package.json that `build.command` and `dev.command` run, for the lines `init` prints; they are not part of the file. */
  scripts?: { build?: OwnScript, dev?: OwnScript }
}

/** The folders `out` may be, in order: the first the build's own output is not inside. */
const OUT_CHOICES = ['out', 'orivon-out'] as const
/** The ports `orivon-sdk dev` may serve on, in order: the default, then two more; 4781 is left for the preview the SDK serves. */
const DEV_PORTS = [DEFAULTS.devPort, 4782, 4783] as const
/** The id of a project whose own names no rule takes: a reverse-DNS name under the example domain, which the developer replaces with one they own. */
const FALLBACK_ID = 'com.example.site'
const NO_SITE: Site = { files: () => [], read: () => undefined }
const NO_CONFIG: Config = { sdk: 1, site: 'site', out: 'out' }

/** The folder the SDK writes to: `out`, or another when the framework's own output is `out` or inside it. */
export function outFolderFor (output: string | undefined): string {
  return OUT_CHOICES.find((choice) => output === undefined || outputProblem(output, choice) === undefined) ?? OUT_CHOICES[1]
}

/** The port `orivon-sdk dev` serves on for a dev server at `url`: the first of `DEV_PORTS` that is not the dev server's own. */
export function devPortFor (url: string): number {
  return DEV_PORTS.find((port) => port !== portOf(url)) ?? DEV_PORTS[1]
}

/** The text of `orivon-sdk.json` for the plan, in the order a reader looks for the keys. */
export function configTextOf (plan: Plan): string {
  const file = {
    sdk: 1,
    ...(plan.build === undefined ? { site: plan.site } : { build: plan.build }),
    ...(plan.dev === undefined ? {} : { dev: { command: plan.dev.command, url: plan.dev.url, port: devPortFor(plan.dev.url) } }),
    ...(plan.build === undefined ? {} : { manifest: 'orivon.json' }),
    out: outFolderFor(plan.build?.output)
  }
  return `${JSON.stringify(file, null, 2)}\n`
}

/** `text` with `{project}` and `{entry}` replaced. */
export const fillRow = (text: string, facts: { project: string, entry: string }): string => text.replace(/\{project\}/g, facts.project).replace(/\{entry\}/g, facts.entry)

const labelOf = (text: string): string => text.toLowerCase().replace(/^@/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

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
  return rule({ manifest: { [member]: value }, site: NO_SITE, config: NO_CONFIG, target, entries: [target], definedHere: new Set() }).length === 0
}

/**
 * The manifest source: package.json's name, version and id where the rules take them, else the folder's name and 0.1.0. A site's id is
 * any text the browser takes, so the package's own name is the id when `pack` can name a file after it; a scoped name is
 * written with dots (`@acme/shop` is `acme.shop`), then the folder's name, and a name under `com.example.` when none is taken.
 */
export function manifestTextOf (pkg: Fields, folder: string, entry: string): string {
  const target = findTarget(loadCompat())
  const named = typeof pkg['name'] === 'string' ? pkg['name'] : ''
  const dotted = named.toLowerCase().replace(/^@/, '').replace(/\//g, '.').split('.').map(labelOf).filter((label) => label !== '').join('.')
  const ids = [named, dotted, labelOf(folder)]
  const id = ids.find((candidate) => candidate !== '' && CAR_NAME.test(candidate) && fits(idRule, 'id', candidate, target)) ?? FALLBACK_ID
  const name = [pkg['name'], folder].find((candidate) => typeof candidate === 'string' && candidate.trim() !== '' && fits(nameRule, 'name', candidate, target)) ?? 'site'
  const version = pkg['version'] !== undefined && fits(versionRule, 'version', pkg['version'], target) ? pkg['version'] : '0.1.0'
  return `${JSON.stringify({ orivonApiVersion: 0, id, name, version, entry, capabilities: {} }, null, 2)}\n`
}
