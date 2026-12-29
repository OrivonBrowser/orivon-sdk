// Writing the folder `orivon-plugins/` of a site: each file whose bytes differ from what the folder holds, and nothing else. A
// file of an earlier build that this one lacks is removed, with the folder of a plugin that is gone, so a second build over its
// own result writes the same bytes.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { PLUGINS_FOLDER } from '../site.ts'
import { LINUX_FOLDER, PLUGINS_FOLDER_OF } from '../linux/names.ts'
import * as words from '../words.ts'
import type { BuiltPlugins } from './build.ts'

/** Every file below `dir`, from it, with `/` for every separator. */
function filesBelow (dir: string, from = ''): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesBelow(join(dir, entry.name), `${from}${entry.name}/`) : [`${from}${entry.name}`]))
}

/** Removes the folders below `dir` that hold nothing, and `dir` itself when it holds nothing. */
function pruneEmpty (dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) if (entry.isDirectory()) pruneEmpty(join(dir, entry.name))
  if (readdirSync(dir).length === 0) rmdirSync(dir)
}

/** The folders of a site that hold what plugins placed. */
export const PLACED_FOLDERS: readonly string[] = [PLUGINS_FOLDER, LINUX_FOLDER]

/** The path, from the site's root, of each file `built` places. */
export const placedPaths = (built: BuiltPlugins): string[] => [...built.files].flatMap(([name, own]) => [...own.keys()].map((path) => `${PLUGINS_FOLDER_OF(name, PLUGINS_FOLDER)}/${path}`))

/** Writes into the folders of `outDir` the files of `built`. Says how many it wrote or removed. */
export function placePlugins (outDir: string, built: BuiltPlugins): { findings: Finding[], changed: number } {
  let changed = 0
  let folder: string = PLUGINS_FOLDER
  try {
    const wanted = new Map<string, Buffer>()
    for (const [name, own] of built.files) for (const [path, bytes] of own) wanted.set(`${PLUGINS_FOLDER_OF(name, PLUGINS_FOLDER)}/${path}`, bytes)
    // What is not wanted goes first: a file of an earlier build may stand where a folder is wanted now, or the other way round.
    for (folder of PLACED_FOLDERS) {
      const root = join(outDir, folder)
      if (!existsSync(root)) continue
      for (const path of filesBelow(root)) {
        if (wanted.has(`${folder}/${path}`)) continue
        rmSync(join(root, ...path.split('/')), { force: true })
        changed += 1
      }
      pruneEmpty(root)
    }
    for (const [path, bytes] of wanted) {
      folder = path.split('/')[0] as string
      const target = join(outDir, ...path.split('/'))
      let held: Buffer | undefined
      try {
        held = readFileSync(target)
      } catch {
        held = undefined
      }
      if (held?.equals(bytes) === true) continue
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, bytes)
      changed += 1
    }
    return { findings: [], changed }
  } catch (error) {
    return { findings: [problem(folder, words.cannotWrite(folder, (error as Error).message))], changed }
  }
}
