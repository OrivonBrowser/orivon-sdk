// Sets the `hash` of the manifest's integrations inside its text and touches nothing else: the developer's key order, spacing and line
// breaks stay, so a rerun of hash on a site whose modules have not changed writes nothing.
import { elements, members } from './json-text.ts'
import type { Member } from './json-text.ts'

/** The hash an entry of `integrations` is to hold, and the member naming the file it is the hash of. */
export interface WantedHash {
  /** The position of the entry in `integrations`. */
  index: number
  /** `module`, or `crx` for an extension: where the entry names its file. */
  key: string
  hash: string
}

export interface Hashed {
  text: string
  /** The positions of the entries whose `hash` was not what is wanted, a missing one included. */
  changed: number[]
}

interface Edit {
  start: number
  end: number
  insert: string
}

function editFor (text: string, entry: { start: number, end: number }, wanted: WantedHash): Edit | undefined {
  if (text.charAt(entry.start) !== '{') return undefined
  const all = members(text, entry.start)
  const index = all.findLastIndex((member) => member.key === 'hash')
  const written = JSON.stringify(wanted.hash)
  if (index !== -1) {
    const member = all[index] as Member
    return text.slice(member.valueStart, member.valueEnd) === written ? undefined : { start: member.valueStart, end: member.valueEnd, insert: written }
  }
  const after = all.findLast((member) => member.key === wanted.key) ?? all.at(-1)
  if (after === undefined) return undefined
  const blanksBefore = /[ \t\n\r]*$/.exec(text.slice(0, after.keyStart))?.[0] ?? ''
  const colon = text.slice(after.keyEnd, after.valueStart)
  return { start: after.valueEnd, end: after.valueEnd, insert: `,${blanksBefore}"hash"${colon}${written}` }
}

/**
 * The manifest text with the `hash` of each wanted entry of `integrations` set: replaced where it stands, added right after the member
 * that names the file when there is none. The text is returned as it is when every hash already is what is wanted.
 */
export function withModuleHashes (text: string, wanted: readonly WantedHash[]): Hashed {
  const top = members(text)
  const list = top.findLast((member) => member.key === 'integrations')
  if (list === undefined || text.charAt(list.valueStart) !== '[') return { text, changed: [] }
  const entries = elements(text, list.valueStart)
  const edits: { at: number, edit: Edit }[] = []
  for (const one of wanted) {
    const entry = entries[one.index]
    const edit = entry === undefined ? undefined : editFor(text, entry, one)
    if (edit !== undefined) edits.push({ at: one.index, edit })
  }
  let changed = text
  for (const { edit } of [...edits].sort((left, right) => right.edit.start - left.edit.start)) changed = changed.slice(0, edit.start) + edit.insert + changed.slice(edit.end)
  return { text: changed, changed: edits.map(({ at }) => at).sort((left, right) => left - right) }
}
