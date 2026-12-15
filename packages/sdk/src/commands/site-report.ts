// What `start` and `build` say of a project's source before they serve or build it: the Permissions block of what the manifest
// holds, detection's rows merged with orivon.json's, each warning of detection as a finding of the line it is about, and the Node
// and Electron support report.
import { permissionsBlock } from '../detect/table.ts'
import type { Detection } from '../detect/types.ts'
import { warning } from '../findings.ts'
import { manifestRows } from '../manifest/rows.ts'
import type { Project } from '../project.ts'
import { supportReportOf } from '../report/support.ts'
import type { ReportOptions } from '../report/support.ts'
import * as words from '../words.ts'

/** The Node and Electron support report of what the project calls, or the finding that says it was skipped: the one place `start` and `build` print it from. */
export function supportReportLines (detected: Detection, options: ReportOptions = {}): string[] {
  const { lines, findings } = supportReportOf(detected, process.env, options)
  return [...lines, ...findings.map(words.findingLine)]
}

/** The lines `start` and `build` print of `project` and what its source needs; none for a project whose manifest holds no permission and whose source is warned of nothing. */
export function siteReport (project: Project, detected: Detection, options: ReportOptions = {}): string[] {
  return [
    ...permissionsBlock(manifestRows(project, detected)),
    ...detected.warnings.map((one) => words.findingLine(warning(`${one.file}:${String(one.line)}`, one.text))),
    ...supportReportLines(detected, options)
  ]
}
