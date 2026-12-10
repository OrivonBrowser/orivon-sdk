// What the specs share: an in-memory site folder, the good fixture as data, and a compatibility table with an older
// entry beside the real one, so a rule about another Orivon has one to compare with.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadCompat } from '../src/compat.ts'
import type { CompatEntry } from '../src/compat.ts'
import { isFields } from '../src/findings.ts'
import type { Fields } from '../src/findings.ts'
import { typeOf } from '../src/integration-shape.ts'
import { DEFAULT_SETTINGS } from '../src/project.ts'
import type { ProjectSettings } from '../src/project.ts'
import type { Context, EntryContext } from '../src/rules/context.ts'
import { definedBy } from '../src/rules/codes.ts'
import { diskSite, MANIFEST_PATH } from '../src/site.ts'
import type { Site } from '../src/site.ts'

export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url))
export const GOOD_SITE = `${FIXTURES}good/site`
export const REAL: CompatEntry = loadCompat().at(-1) as CompatEntry

/** An older Orivon beside the real one: no `LLM_0_1`, and a protocol without `loadingScreen`. */
export function olderEntry (): CompatEntry {
  const older = structuredClone(REAL)
  older.commit = 'a'.repeat(40)
  older.orivonVersion = '0.0.9'
  older.syncedAt = '2026-01-01T00:00:00.000Z'
  older.officialCodes = older.officialCodes.filter((code) => code !== 'LLM_0_1')
  const protocol = older.integrationShape.types['protocol']
  if (protocol !== undefined) older.integrationShape.types['protocol'] = protocol.filter((property) => property.name !== 'loadingScreen')
  return older
}

export const TABLE: readonly CompatEntry[] = [olderEntry(), REAL]

export function memorySite (files: Readonly<Record<string, string | Buffer>>): Site {
  const bytes = new Map(Object.entries(files).map(([path, content]): [string, Buffer] => [path, Buffer.from(content)]))
  return {
    files: () => [...bytes.keys()].sort(),
    read: (path) => bytes.get(path)
  }
}

export function goodFiles (): Record<string, string> {
  const site = diskSite(GOOD_SITE)
  return Object.fromEntries(site.files().map((path) => [path, readFileSync(`${GOOD_SITE}/${path}`, 'utf8')]))
}

export function goodManifest (): Fields {
  return JSON.parse(goodFiles()[MANIFEST_PATH] as string) as Fields
}

export const CONFIG: ProjectSettings = { ...DEFAULT_SETTINGS, site: 'site', listing: { git: 'https://github.com/acme-names/names.git' } }

/** A context over `manifest` and the good fixture's files, with `files` added or replaced. */
export function context (manifest: Fields = goodManifest(), files: Record<string, string | Buffer> = {}, options: { target?: CompatEntry, table?: readonly CompatEntry[], config?: ProjectSettings } = {}): Context {
  const table = options.table ?? TABLE
  return {
    manifest,
    site: memorySite({ ...goodFiles(), [MANIFEST_PATH]: JSON.stringify(manifest), ...files }),
    config: options.config ?? CONFIG,
    target: options.target ?? REAL,
    entries: table,
    definedHere: definedBy(manifest)
  }
}

/** The context of entry `index` of the manifest. */
export function entryOf (ctx: Context, index = 0): EntryContext {
  const raw = (ctx.manifest['integrations'] as unknown[])[index]
  if (!isFields(raw)) throw new Error('the entry is not an object')
  const at = `integrations[${String(index)}]`
  return { ctx, at, raw, type: typeOf(ctx, at, raw).type }
}

/** The manifest with the first integration changed by `change`, and the context over it. */
export function withEntry (change: (entry: Fields) => void, files: Record<string, string | Buffer> = {}, options: Parameters<typeof context>[2] = {}): EntryContext {
  const manifest = goodManifest()
  change((manifest['integrations'] as Fields[])[0] as Fields)
  return entryOf(context(manifest, files, options))
}

/** The manifest changed by `change`, and the context over it. */
export function withRoot (change: (manifest: Fields) => void, files: Record<string, string | Buffer> = {}, options: Parameters<typeof context>[2] = {}): Context {
  const manifest = goodManifest()
  change(manifest)
  return context(manifest, files, options)
}
