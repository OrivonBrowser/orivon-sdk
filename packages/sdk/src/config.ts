// `orivon-sdk.json` at the root of a project: where the site is, where output goes, which Orivon it targets and the
// fields of a listing only its publisher can write. Never throws: what is wrong with it is a list of findings.
import { readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { isFields, problem } from './findings.ts'
import type { Fields, Finding } from './findings.ts'
import { parseGit } from './git-address.ts'
import { locate } from './json-position.ts'
import { pathProblem } from './site.ts'
import * as words from './words.ts'

export interface Listing {
  title?: string
  description?: string
  git?: string
  reproduce?: string
  license?: string
  changelog?: string
  /** The Swarm address of the bundle (`bzz://` and 64 hex digits), when the publisher keeps one beside the IPFS one. */
  bzz?: string
  /** An address, or a file of the site folder: the Store reads it from the bundle. */
  picture?: string
  screenshots?: string[]
}

export interface Config {
  sdk: 1
  site: string
  out: string
  orivon?: string
  listing?: Listing
}

const TOP_KEYS = ['sdk', 'site', 'out', 'orivon', 'listing']
const LISTING_TEXT_KEYS = ['title', 'description', 'git', 'reproduce', 'license', 'changelog', 'bzz', 'picture'] as const
const LISTING_KEYS = [...LISTING_TEXT_KEYS, 'screenshots']

export const DEFAULTS = { site: 'site', out: 'out' } as const

function folderProblem (key: string, value: unknown): string | undefined {
  if (typeof value !== 'string' || value === '') return words.configFolder(key, value, 'not empty text')
  const why = pathProblem(value)
  if (why === 'not-relative') return words.configFolder(key, value, 'not an absolute path')
  if (why !== undefined) return words.configFolder(key, value, 'with no ".." or empty part')
  return undefined
}

function readListing (raw: unknown, file: string, findings: Finding[]): Listing | undefined {
  if (!isFields(raw)) {
    findings.push(problem(file, words.configListing(raw)))
    return undefined
  }
  const listing: Listing = {}
  for (const key of Object.keys(raw)) {
    if (!LISTING_KEYS.includes(key)) findings.push(problem(file, words.configExtraKey('listing', key)))
  }
  for (const key of LISTING_TEXT_KEYS) {
    const value = raw[key]
    if (value === undefined) continue
    if (typeof value !== 'string' || value === '') findings.push(problem(file, words.configText(`listing.${key}`, value)))
    else if (key === 'git' && parseGit(value) === undefined) findings.push(problem(file, words.configGit(value)))
    else listing[key] = value
  }
  const screenshots = raw['screenshots']
  if (screenshots !== undefined) {
    if (Array.isArray(screenshots) && screenshots.every((item) => typeof item === 'string' && item !== '')) listing.screenshots = screenshots as string[]
    else findings.push(problem(file, words.configScreenshots(screenshots)))
  }
  return listing
}

/** The configuration `text` holds, with the defaults filled in, or the findings that say what is wrong with it, named after `file`. */
export function parseConfig (text: string, file: string = words.CONFIG_FILE): { config?: Config, findings: Finding[] } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    const at = locate(text, error)
    return { findings: [problem(file, words.configSyntax(at.line, at.column, at.reason))] }
  }
  if (!isFields(raw)) return { findings: [problem(file, words.configNotObject(raw))] }
  const findings: Finding[] = []
  for (const key of Object.keys(raw)) if (!TOP_KEYS.includes(key)) findings.push(problem(file, words.configExtraKey('', key)))
  if (raw['sdk'] !== 1) findings.push(problem(file, words.configSdk(raw['sdk'])))
  const folders: Fields = {}
  for (const key of ['site', 'out'] as const) {
    const value = raw[key] ?? DEFAULTS[key]
    const why = folderProblem(key, value)
    if (why === undefined) folders[key] = value
    else findings.push(problem(file, why))
  }
  const orivon = raw['orivon']
  if (orivon !== undefined && (typeof orivon !== 'string' || orivon === '')) findings.push(problem(file, words.configText('orivon', orivon)))
  const listing = raw['listing'] === undefined ? undefined : readListing(raw['listing'], file, findings)
  if (findings.length > 0) return { findings }
  return {
    config: {
      sdk: 1,
      site: folders['site'] as string,
      out: folders['out'] as string,
      ...(typeof orivon === 'string' ? { orivon } : {}),
      ...(listing === undefined ? {} : { listing })
    },
    findings
  }
}

export interface LoadedConfig {
  /** The folder the file is in: `site` and `out` are inside it. */
  root: string
  /** How the file is named in a finding. */
  file: string
  config?: Config
  findings: Finding[]
}

/** The file `--config` names: `path` itself, or the `orivon-sdk.json` inside it when `path` is a folder; `orivon-sdk.json` in `cwd` when there is none. */
export function configFile (cwd: string, path?: string): { full: string, display: string } {
  const given = path ?? words.CONFIG_FILE
  const full = resolve(cwd, given)
  try {
    if (statSync(full).isDirectory()) return { full: join(full, words.CONFIG_FILE), display: join(given, words.CONFIG_FILE) }
  } catch {
    // Nothing there: reading it says so.
  }
  return { full, display: given }
}

/** The project file at `path` (`orivon-sdk.json` in `cwd` when there is none given), or the one inside the folder `path` names. */
export function loadConfig (cwd: string, path?: string): LoadedConfig {
  const { full, display: file } = configFile(cwd, path)
  const root = dirname(full)
  let text: string
  try {
    text = readFileSync(full, 'utf8')
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return { root, file, findings: [problem(file, missing ? words.configMissing() : words.configUnreadable((error as Error).message))] }
  }
  return { root, file, ...parseConfig(text, file) }
}
