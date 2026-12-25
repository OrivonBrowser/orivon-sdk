// What the visitor page shows of the site beside its words, as `gate` of orivon.json says it: the icon and the background picture, each
// a path from the folder that holds that file and a file inside the project, which `build` copies beside the visitor page's own files as
// `site-icon.<ext>` and `site-background.<ext>`; and the longest title and description the page is given.
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { pathProblem } from '../site.ts'
import * as words from '../words.ts'

export const PICTURE_KEYS = ['icon', 'background'] as const
export type PictureKey = (typeof PICTURE_KEYS)[number]
/** The pictures a project names, by key: paths from the folder that holds orivon.json. */
export type Pictures = Partial<Record<PictureKey, string>>
/** The extensions of a picture the visitor page takes: what the browsers it meets draw as an image and as a background. */
export const PICTURE_EXTENSIONS: readonly string[] = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'svg']
/** The longest title and description, in characters. */
export const GATE_TEXT_MOST = { title: 80, description: 300 } as const
/** Over this size a picture is a warning of `check` and `build`: every visitor without Orivon downloads it before the page is whole. */
export const LARGE_PICTURE_BYTES = 1024 * 1024

/** The extension of `path`, in lower case; empty where it has none. */
export const extensionOf = (path: string): string => /\.([A-Za-z0-9]+)$/.exec(path)?.[1]?.toLowerCase() ?? ''

/** Whether `value` is a path inside the project (no absolute path, no `..` or empty part) that ends in the extension of a picture the page takes. */
export const isPicturePath = (value: unknown): value is string => typeof value === 'string' && pathProblem(value) === undefined && PICTURE_EXTENSIONS.includes(extensionOf(value))

/** Whether `value` is one line of text of at most `most` characters (code points, as a person counts them) that is not only blanks. */
export const isGateLine = (value: unknown, most: number): value is string => typeof value === 'string' && value.trim() !== '' && [...value].length <= most && !/[\r\n\u2028\u2029]/.test(value)

/** The name `build` gives the picture of `key` beside the visitor page's own files. */
export const pictureName = (key: PictureKey, path: string): string => `site-${key}.${extensionOf(path)}`

export interface Picture {
  key: PictureKey
  /** As orivon.json writes it. */
  path: string
  /** The file name beside the visitor page's files. */
  name: string
  absolute: string
}

/** The pictures `gate` names in the project at `dir`, the icon first. */
export const picturesOf = (dir: string, gate: Pictures): Picture[] =>
  PICTURE_KEYS.flatMap((key) => { const path = gate[key]; return path === undefined ? [] : [{ key, path, name: pictureName(key, path), absolute: join(dir, path) }] })

/** Why each picture `gate` names is not a file inside the project at `dir`: it is not there, it is a folder, or a link takes it out of the folder. */
export function pictureProblems (dir: string, gate: Pictures, shown: string): Finding[] {
  const found: Finding[] = []
  for (const picture of picturesOf(dir, gate)) {
    const key = `gate.${picture.key}`
    let real: string
    try {
      real = realpathSync(picture.absolute)
      if (!statSync(real).isFile()) throw new Error('no file')
    } catch {
      found.push(problem(shown, words.projectGatePictureMissing(key, picture.path)))
      continue
    }
    const inside = realpathSync(dir)
    if (!real.startsWith(`${inside}${sep}`)) found.push(problem(shown, words.projectGatePictureOutside(key, picture.path)))
  }
  return found
}

/** A warning on each picture over `LARGE_PICTURE_BYTES`, at its path: one that cannot be read is said by `pictureProblems`. */
export function largePictures (dir: string, gate: Pictures): Finding[] {
  return picturesOf(dir, gate).flatMap((picture) => {
    try {
      const { size } = statSync(picture.absolute)
      return size > LARGE_PICTURE_BYTES ? [warning(picture.path, words.visitorPictureLarge(`gate.${picture.key}`, size))] : []
    } catch {
      return []
    }
  })
}

/** The digest of the pictures as `build` copies them: each name and the hash of its bytes on a line of their own. Undefined for none. */
export function picturesDigest (dir: string, gate: Pictures): string | undefined {
  const pictures = picturesOf(dir, gate)
  if (pictures.length === 0) return undefined
  const sha256 = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex')
  const lines = pictures.map((picture) => {
    let bytes: Buffer | string
    try { bytes = readFileSync(picture.absolute) } catch { bytes = '' }
    return `${picture.name}\0${sha256(bytes)}\n`
  })
  return `sha256:${sha256(lines.join(''))}`
}
