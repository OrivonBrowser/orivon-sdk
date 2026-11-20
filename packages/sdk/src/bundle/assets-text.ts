// Replaces the manifest's `assets` array inside its text and touches nothing else: the developer's key order, spacing
// and line breaks stay, so a rerun of hash on a site that has not changed writes nothing.
import { indentBefore, members, unitOf } from './json-text.ts'
import type { Member } from './json-text.ts'

function render (assets: readonly string[], multiline: boolean, keyIndent: string, unit: string): string {
  if (!multiline) return `[${assets.map((asset) => JSON.stringify(asset)).join(', ')}]`
  return `[\n${assets.map((asset) => `${keyIndent}${unit}${JSON.stringify(asset)}`).join(',\n')}\n${keyIndent}]`
}

/** `text` without the member at `index`, with the comma that joined it to its neighbour. */
function without (text: string, all: readonly Member[], index: number): string {
  const member = all[index] as Member
  const next = all[index + 1]
  const previous = all[index - 1]
  if (next !== undefined) return text.slice(0, member.keyStart) + text.slice(next.keyStart)
  if (previous !== undefined) return text.slice(0, previous.valueEnd) + text.slice(member.valueEnd)
  return text.slice(0, member.keyStart) + text.slice(member.valueEnd)
}

/**
 * The manifest text with `assets` set to `assets`: replaced where it stands, in the style it is written in (one line or
 * one entry a line); added right after `entry` when there is none; removed when the list is empty, because the browser
 * refuses an empty array. The text is returned as it is when the array already holds exactly these entries.
 */
export function withAssets (text: string, assets: readonly string[]): string {
  const all = members(text)
  const index = all.findLastIndex((member) => member.key === 'assets')
  const unit = unitOf(text)
  if (index !== -1) {
    const member = all[index] as Member
    const old = text.slice(member.valueStart, member.valueEnd)
    let parsed: unknown
    try {
      parsed = JSON.parse(old)
    } catch {
      parsed = undefined
    }
    if (Array.isArray(parsed) && parsed.length === assets.length && parsed.every((item, at) => item === assets[at])) return text
    if (assets.length === 0) return without(text, all, index)
    const keyIndent = indentBefore(text, member.keyStart) ?? ''
    return text.slice(0, member.valueStart) + render(assets, old.includes('\n'), keyIndent, unit) + text.slice(member.valueEnd)
  }
  if (assets.length === 0) return text
  const entry = all.find((member) => member.key === 'entry') ?? all.at(-1)
  if (entry === undefined) return text
  const blanksBefore = /[ \t\n\r]*$/.exec(text.slice(0, entry.keyStart))?.[0] ?? ''
  const colon = text.slice(entry.keyEnd, entry.valueStart)
  const keyIndent = indentBefore(text, entry.keyStart) ?? ''
  const array = render(assets, text.trimEnd().includes('\n'), keyIndent, unit)
  return `${text.slice(0, entry.valueEnd)},${blanksBefore}"assets"${colon}${array}${text.slice(entry.valueEnd)}`
}
