// The record in CHANGELOG.md that a sync changed files: one bullet per synced
// commit under `### Synced from Orivon` in `[Unreleased]`.
import { orivonLabel } from './readme-line.ts'
import { shortSha } from './source-file.ts'
import { SyncError } from './sync-error.ts'

export const SYNCED_HEADING = '### Synced from Orivon'

export function syncedLine (commit: string, orivonVersion: string | null): string {
  return orivonVersion === null ? `- Synced from ${orivonLabel(null, commit)}` : `- Synced from Orivon ${shortSha(commit)} (${orivonVersion})`
}

/** The line for a sync of the Store site's listing reader, which no release tag names. */
export function storeSyncedLine (commit: string): string {
  return `- Synced the listing reader from the Store site at ${shortSha(commit)}`
}

/** The line for a sync of the documentation pages the conformance tests read, which no release tag names. */
export function docsSyncedLine (commit: string): string {
  return `- Synced the documentation pages the conformance tests read from the docs checkout at ${shortSha(commit)}`
}

/**
 * `changelog` with `line` last under the heading, which is created at the end
 * of `[Unreleased]` when absent. A line already there is not added twice.
 */
export function addSyncedLine (changelog: string, line: string): string {
  const lines = changelog.split('\n')
  const start = lines.findIndex((text) => /^## \[Unreleased\]/.test(text))
  if (start === -1) throw new SyncError('CHANGELOG.md has no "## [Unreleased]" section to record the sync in')
  const nextRelease = lines.findIndex((text, index) => index > start && /^## /.test(text))
  const end = nextRelease === -1 ? lines.length : nextRelease
  const lastContent = (from: number, until: number): number => {
    let last = until - 1
    while (last > from && lines[last]?.trim() === '') last -= 1
    return last
  }
  const heading = lines.findIndex((text, index) => index > start && index < end && text.trim() === SYNCED_HEADING)
  if (heading === -1) {
    lines.splice(lastContent(start, end) + 1, 0, '', SYNCED_HEADING, '', line)
    return lines.join('\n')
  }
  const nextHeading = lines.findIndex((text, index) => index > heading && index < end && /^###? /.test(text))
  const last = lastContent(heading, nextHeading === -1 ? end : nextHeading)
  if (lines.slice(heading + 1, last + 1).some((text) => text.trim() === line)) return changelog
  lines.splice(last + 1, 0, ...(last === heading ? ['', line] : [line]))
  return lines.join('\n')
}
