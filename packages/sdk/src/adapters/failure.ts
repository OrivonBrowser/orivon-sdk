// What an adapter rejects with when it cannot start or build a project: the findings that say why, as every command prints them.
import { problem } from '../findings.ts'
import { TooDeep } from '../detect/parse-file.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'

export class AdapterFailure extends Error {
  findings: Finding[]

  constructor (findings: readonly Finding[]) {
    super(findings.map((finding) => finding.what).join('; '))
    this.name = 'AdapterFailure'
    this.findings = [...findings]
  }
}

/** The findings of what an adapter rejected with: its own, or one of the project file that carries what was thrown. */
export function failureFindings (error: unknown): Finding[] {
  if (error instanceof AdapterFailure) return error.findings
  if (error instanceof TooDeep) return [problem(error.file, words.nestedTooDeep)]
  return [problem(words.PROJECT_FILE, error instanceof Error ? error.message : String(error))]
}
