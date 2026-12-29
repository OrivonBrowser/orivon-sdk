// @ts-check
// Which small files travel together. A site holds a few thousand files, and each one the program opens is a request: files
// under SMALL are put in packs of about PACK_BYTES, which the program host fetches once and reads its files from.
import { createHash } from 'node:crypto'

/** A file this small is put in a pack. */
export const SMALL = 256 * 1024
/** The most a pack holds: no more than the piece a file is split at, so a pack is one request. */
export const PACK_BYTES = 8 * 1024 * 1024
/** A pack this full is closed before a folder that does not fit in what is left of it. */
const FULL_ENOUGH = PACK_BYTES / 2

/** @typedef {{ path: string, content: Uint8Array }} File */
/** @typedef {{ content: Uint8Array, members: { file: File, offset: number }[] }} Pack */

const sum = (/** @type {Uint8Array} */ bytes) => createHash('sha256').update(bytes).digest('hex')
const folderOf = (/** @type {string} */ path) => path.slice(0, path.lastIndexOf('/'))

/** `*` within one folder name, `**` across them, everything else as written. */
export function pattern (/** @type {string} */ glob) {
  const body = glob.split(/(\*\*\/|\*\*|\*|\?)/).map((part) => part === '**/' ? '(?:.*/)?' : part === '**' ? '.*' : part === '*' ? '[^/]*' : part === '?' ? '[^/]' : part.replace(/[.+^${}()|[\]\\]/g, '\\$&')).join('')
  return new RegExp(`^${body}$`)
}

/**
 * The files split into packs and ones served alone. The files `ahead` names come first, in its order, so that a start
 * fetches the fewest packs; the rest follow folder by folder. A file over SMALL, one `alone` says yes to, and one that
 * would be a pack's only file are served alone. Files with the same bytes are stored once in a pack.
 * @param {File[]} files @param {{ ahead?: readonly string[], alone?: (path: string) => boolean }} [how]
 * @returns {{ packs: Pack[], alone: File[] }}
 */
export function packed (files, { ahead = [], alone = () => false } = {}) {
  const rest = /** @type {File[]} */ ([])
  const small = /** @type {Map<string, File>} */ (new Map())
  for (const file of files) {
    if (file.content.length >= SMALL || alone(file.path)) rest.push(file)
    else small.set(file.path, file)
  }
  /** @type {File[][]} the files of each step, none of which is split across two packs where it fits one */
  const groups = []
  const early = ahead.flatMap((path) => { const found = small.get(path.replace(/#\d+$/, '')); if (found === undefined) return []; small.delete(found.path); return [found] })
  groups.push(...early.map((file) => [file]))
  const folders = /** @type {Map<string, File[]>} */ (new Map())
  for (const file of [...small.values()].sort((a, b) => a.path < b.path ? -1 : 1)) {
    const at = folderOf(file.path)
    folders.set(at, [...folders.get(at) ?? [], file])
  }
  for (const at of [...folders.keys()].sort()) groups.push(/** @type {File[]} */ (folders.get(at)))

  const made = /** @type {{ parts: Uint8Array[], size: number, offsets: Map<string, number>, members: Pack['members'] }[]} */ ([])
  const open = () => { const pack = { parts: /** @type {Uint8Array[]} */ ([]), size: 0, offsets: /** @type {Map<string, number>} */ (new Map()), members: /** @type {Pack['members']} */ ([]) }; made.push(pack); return pack }
  let pack = open()
  for (const group of groups) {
    const whole = group.reduce((total, file) => total + file.content.length, 0)
    if (pack.size >= FULL_ENOUGH && whole <= PACK_BYTES && pack.size + whole > PACK_BYTES) pack = open()
    for (const file of group) {
      const key = sum(file.content)
      let offset = pack.offsets.get(key)
      if (offset === undefined) {
        if (pack.size + file.content.length > PACK_BYTES && pack.members.length > 0) pack = open()
        offset = pack.size
        pack.offsets.set(key, offset)
        pack.parts.push(file.content)
        pack.size += file.content.length
      }
      pack.members.push({ file, offset })
    }
  }
  /** @type {{ content: Buffer, members: any[] }[]} */
  const packs = []
  for (const each of made) {
    if (each.members.length === 1) rest.push(/** @type {{ file: File }} */ (each.members[0]).file)
    else if (each.members.length > 1) packs.push({ content: Buffer.concat(each.parts), members: each.members })
  }
  return { packs, alone: rest }
}
