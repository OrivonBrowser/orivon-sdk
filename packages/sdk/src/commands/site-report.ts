// What `start` and `build` say of a project's source before they serve or build it: the Permissions block of what detection
// found, each of its warnings as a finding of the line it is about, and the Node and Electron support report.
import { permissionsBlock } from '../detect/table.ts'
import type { Detection } from '../detect/types.ts'
import { warning } from '../findings.ts'
import { supportReportOf } from '../report/support.ts'
import * as words from '../words.ts'

/** The Node and Electron support report of what the project calls, or the finding that says it was skipped: the one place `start` and `build` print it from. */
export function supportReportLines (detected: Detection): string[] {
  const { lines, findings } = supportReportOf(detected)
  return [...lines, ...findings.map(words.findingLine)]
}

/** The lines `start` and `build` print of `detected`; none for a project whose source needs nothing and is warned of nothing. */
export function siteReport (detected: Detection): string[] {
  return [
    ...permissionsBlock(detected.rows),
    ...detected.warnings.map((one) => words.findingLine(warning(`${one.file}:${String(one.line)}`, one.text))),
    ...supportReportLines(detected)
  ]
}
