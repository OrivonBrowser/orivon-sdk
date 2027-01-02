// The `terminal` block of `orivon.json`: a project that is a program of the terminal, with no pages of its own. The block is read
// here, and so is what the SDK asks for every such site. Nothing reads a file.
import { problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { ProjectSettings } from '../project.ts'
import { readProgram } from '../server/settings.ts'
import type { ProgramSettings } from '../server/settings.ts'
import * as words from '../words.ts'

/**
 * What the page is for the program: a `command` has a line for its arguments above what it prints; a full-`screen` program has the
 * whole tab while it runs; a `service` runs in one tab of the site at a time, and the page says that it runs and until when.
 */
export const TERMINAL_KINDS = ['command', 'screen', 'service'] as const
export type TerminalKind = (typeof TERMINAL_KINDS)[number]

export interface TerminalSettings extends ProgramSettings { kind: TerminalKind }

export const isTerminalKind = (value: unknown): value is TerminalKind => (TERMINAL_KINDS as readonly unknown[]).includes(value)

/** The `terminal` block, or undefined after a finding for each thing wrong with it. */
export function readTerminal (raw: unknown, file: string, findings: Finding[]): TerminalSettings | undefined {
  let kind: TerminalKind = 'command'
  const program = readProgram('terminal', raw, file, findings, ['kind'], ({ kind: written = kind }) => {
    if (isTerminalKind(written)) kind = written
    else findings.push(problem(file, words.terminalKind(written, TERMINAL_KINDS)))
  })
  return program === undefined ? undefined : { ...program, kind }
}

/** The program the page of a project runs, whichever block names it, and that block. */
export function programOf (settings: ProjectSettings): { block: 'server' | 'terminal', program: ProgramSettings } | undefined {
  if (settings.server !== undefined) return { block: 'server', program: settings.server }
  return settings.terminal === undefined ? undefined : { block: 'terminal', program: settings.terminal }
}

/** What the SDK asks for every site that runs a program of the terminal: files, as a program keeps what it writes. */
export const TERMINAL_MANIFEST: { capabilities: Readonly<Record<string, unknown>> } = { capabilities: { fs: {} } }
