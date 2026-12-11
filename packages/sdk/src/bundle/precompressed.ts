// The pre-compressed files a site leaves out: a `.gz` or a `.br` file. A server that holds such a copy answers with it under a
// header that has the browser inflate it; an IPFS gateway hands every file back as it is, so a page that asked for one would get
// compressed bytes. One beside its plain file (`app.js.gz` beside `app.js`) is a copy the plain file already serves. One with no
// plain file is a file the page could not read, and is named. An archive (`.tar.gz`) is meant to arrive compressed, and stays.
import type { BundleFile } from './walk.ts'

const COMPRESSED = /\.(?:gz|br)$/i
const ARCHIVE = /\.tar\.gz$/i

export interface Precompressed {
  /** The files that are shipped. */
  files: BundleFile[]
  /** How many were left out beside their plain file. */
  twins: number
  /** The ones left out with no plain file beside them, by their path in the output. */
  alone: string[]
}

/** `files` without their pre-compressed ones. */
export function withoutPrecompressed (files: readonly BundleFile[]): Precompressed {
  const paths = new Set(files.map((file) => file.relative))
  const kept: BundleFile[] = []
  const alone: string[] = []
  let twins = 0
  for (const file of files) {
    if (!COMPRESSED.test(file.relative) || ARCHIVE.test(file.relative)) kept.push(file)
    else if (paths.has(plainOf(file.relative))) twins += 1
    else alone.push(file.relative)
  }
  return { files: kept, twins, alone }
}

/** The path of the plain file a pre-compressed one at `path` is a copy of. */
export const plainOf = (path: string): string => path.replace(COMPRESSED, '')
