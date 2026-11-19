// The line every page that states compatibility carries, read back by
// check:version against SOURCE.json and rewritten by the sync tool.
import { shortSha } from './source-file.ts'

export const COMPAT_PAGES = ['README.md', 'packages/contracts/README.md', 'packages/standards/README.md'] as const

const COMPAT_LINE = /^Synced from Orivon (?:\S+ \([0-9a-f]{7,40}\)|at [0-9a-f]{7,40} \(no release\))[ \t]*$/m

/** How a page names the Orivon the copies came from: its version when the commit is a release, else its commit. */
export function orivonLabel (orivonVersion: string | null, commit: string): string {
  return orivonVersion === null ? `Orivon at ${shortSha(commit)} (no release)` : `Orivon ${orivonVersion}`
}

export function compatLine (orivonVersion: string | null, commit: string): string {
  return `Synced from ${orivonLabel(orivonVersion, commit)}${orivonVersion === null ? '' : ` (${shortSha(commit)})`}`
}

/** The page's compatibility line, or undefined when it has none. */
export function findCompatLine (text: string): string | undefined {
  return COMPAT_LINE.exec(text)?.[0].trimEnd()
}

/** The page with its compatibility line replaced, or undefined when it has none. */
export function withCompatLine (text: string, line: string): string | undefined {
  return COMPAT_LINE.test(text) ? text.replace(COMPAT_LINE, line) : undefined
}
