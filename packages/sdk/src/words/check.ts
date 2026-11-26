// The report of `check`.
import { counted, list } from './shared.ts'
import { LOAD_FOLDER, NO_UNPACKED } from './folder.ts'

export const findingLine = (finding: { level: string, file: string, what: string }): string => `${finding.level} ${finding.file}: ${finding.what}`
export const summary = (integrations: number, types: readonly string[], codes: readonly string[], problems: number, warnings: number): string =>
  `${counted(integrations, 'integration')} · ${list(types, 'no types')} · ${list(codes, 'no codes')} · ${counted(problems, 'problem')}, ${counted(warnings, 'warning')}`
/** The last line of `check`: where the install plan's own verdict is seen, in the words of whether the targeted Orivon loads a folder. */
export const closing = (developerMode: boolean): string =>
  `The browser's install plan runs more checks${developerMode ? `: ${LOAD_FOLDER}, to see its verdict` : `, and ${NO_UNPACKED}`}.`
/** The summary of `check` for a manifest that declares no integrations, such as a Web3site's: what was read, in place of a count of nothing. */
export const siteSummary = (codes: readonly string[], problems: number, warnings: number): string =>
  `the manifest, the files and the capability keys checked · ${codes.length === 0 ? '' : `${list(codes, '')} · `}${counted(problems, 'problem')}, ${counted(warnings, 'warning')}`
/** The last line of `check` for such a manifest: the screens that load an integration's folder are not where a site is added. */
export const SITE_CLOSING = 'The browser\'s install plan runs more checks when the site is added in Orivon.'
