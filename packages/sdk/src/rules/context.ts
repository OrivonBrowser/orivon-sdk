// What a rule is given: the manifest, the folder it describes, the settings of the project file and the Orivon it is checked against.
import type { CompatEntry } from '../compat.ts'
import type { Fields } from '../findings.ts'
import type { ProjectSettings } from '../project.ts'
import type { Site } from '../site.ts'

export interface Context {
  manifest: Fields
  site: Site
  config: ProjectSettings
  /** Whether `build` makes the site, by a command or by the project's framework; left out, a `build` in `config` says so. */
  built?: boolean
  target: CompatEntry
  /** Every entry of the compatibility table, the target among them. */
  entries: readonly CompatEntry[]
  /** The module codes the manifest's own `standard` entries define. */
  definedHere: ReadonlySet<string>
}

/** One integration of the manifest, with where it is written. */
export interface EntryContext {
  ctx: Context
  /** `integrations[0]`. */
  at: string
  raw: Fields
  /** Its `type` when that is a type the target knows, else undefined. */
  type: string | undefined
}
