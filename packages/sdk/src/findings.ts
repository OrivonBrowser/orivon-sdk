// What a check finds: one line each, in the order the rules ran.
export type Level = 'problem' | 'warning' | 'hint'

export interface Finding {
  level: Level
  /** The file the finding is about, relative to the folder that holds it (the site folder, or the project folder for the config). */
  file: string
  what: string
}

export const problem = (file: string, what: string): Finding => ({ level: 'problem', file, what })
export const warning = (file: string, what: string): Finding => ({ level: 'warning', file, what })
export const hint = (file: string, what: string): Finding => ({ level: 'hint', file, what })

export const countOf = (findings: readonly Finding[], level: Level): number => findings.filter((finding) => finding.level === level).length

export type Fields = Record<string, unknown>

export function isFields (value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
