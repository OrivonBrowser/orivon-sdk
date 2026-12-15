// The source maps a site leaves out. A map is the file a developer's tools read to show a script as it was written (`app.js.map`
// beside `app.js`): a page works without it, and the maps of a build are often as large as the scripts they map. `build` ships none
// unless `keepSourceMaps` is `true`. A file is one when its name ends in `.map` and it holds a source map (JSON of revision 3 with
// `mappings`, or with `sections` for an index of them): a `.map` that holds anything else, such as a game's level, is a file of the
// site and stays, and so does a source map under another name.
import { readFileSync } from 'node:fs'
import { isFields } from '../findings.ts'
import type { BundleFile } from './walk.ts'

const MAP_NAME = /\.map$/i

export interface WithoutSourceMaps {
  /** The files that are shipped. */
  files: BundleFile[]
  /** The source maps left out. */
  left: BundleFile[]
  /** The bytes of all of them. */
  bytes: number
}

/** Whether `text` is a source map of revision 3, or an index of them. */
export function isSourceMap (text: string): boolean {
  if (!text.trimStart().startsWith('{')) return false
  try {
    const map: unknown = JSON.parse(text)
    return isFields(map) && map['version'] === 3 && (typeof map['mappings'] === 'string' || Array.isArray(map['sections']))
  } catch {
    return false
  }
}

/** Whether the file at `absolute` is a `.map` that holds a source map; one that cannot be read is not. */
function holdsMap (file: BundleFile): boolean {
  if (!MAP_NAME.test(file.relative)) return false
  try {
    return isSourceMap(readFileSync(file.absolute, 'utf8'))
  } catch {
    return false
  }
}

/** `files` without their source maps, and which were left out. */
export function withoutSourceMaps (files: readonly BundleFile[]): WithoutSourceMaps {
  const kept: BundleFile[] = []
  const left: BundleFile[] = []
  for (const file of files) (holdsMap(file) ? left : kept).push(file)
  return { files: kept, left, bytes: left.reduce((sum, file) => sum + file.size, 0) }
}
