// What `hash` and `pack` start from: the project file, the site folder it names and that folder's declaration.
import { existsSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { loadConfig } from '../config.ts'
import type { Config } from '../config.ts'
import { isFields, problem } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import { readManifest } from '../manifest-read.ts'
import { DDOC_PATH, MANIFEST_PATH, diskSite } from '../site.ts'
import * as words from '../words.ts'
import { declareSite } from './declare.ts'
import type { Declaration } from './declare.ts'

export interface Prepared {
  /** The folder of the project file: `site` and `out` are inside it. */
  root: string
  siteDir: string
  config: Config
  manifest: Fields
  declaration: Declaration
  stale: string[]
}

export interface Preparation {
  /** Every one a problem; empty exactly when `prepared` is there. */
  findings: Finding[]
  prepared?: Prepared
}

function inside (folder: string, parent: string): boolean {
  const between = relative(parent, folder)
  return between === '' || (!between.startsWith('..') && !isAbsolute(between))
}

/** The project at `path` (or in `cwd`), its site folder read and declared; nothing is written. */
export async function prepare (cwd: string, path?: string): Promise<Preparation> {
  const loaded = loadConfig(cwd, path)
  const { config } = loaded
  if (config === undefined) return { findings: loaded.findings }
  const siteDir = join(loaded.root, config.site)
  if (inside(join(loaded.root, config.out), siteDir)) return { findings: [problem(loaded.file, words.outInsideSite(config.out, config.site))] }
  const site = diskSite(siteDir)
  const read = readManifest(site, config.site)
  const bytes = site.read(MANIFEST_PATH)
  if (!isFields(read.manifest) || bytes === undefined) return { findings: read.problems }
  const declared = await declareSite(siteDir, read.manifest, bytes)
  if (declared.declaration === undefined) return { findings: declared.findings }
  return { findings: [], prepared: { root: loaded.root, siteDir, config, manifest: read.manifest, declaration: declared.declaration, stale: declared.stale } }
}

/** One problem for each declared file that disk does not hold as declared. */
export function staleFindings (prepared: Prepared): Finding[] {
  return prepared.stale.map((file) => {
    if (file === MANIFEST_PATH) return problem(file, words.assetsStale)
    return problem(file, existsSync(join(prepared.siteDir, DDOC_PATH)) ? words.ddocStale : words.ddocMissing)
  })
}
