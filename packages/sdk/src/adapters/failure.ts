// What an adapter rejects with when it cannot start or build a project: the findings that say why, as every command prints them.
import { problem } from '../findings.ts'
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

/** The findings of what an adapter rejected with: its own, or the one that names `tool` and what it threw. */
export function failureFindings (error: unknown, tool: string): Finding[] {
  if (error instanceof AdapterFailure) return error.findings
  return [problem(words.PROJECT_FILE, words.adaptersFailed(tool, error instanceof Error ? error.message : String(error)))]
}
