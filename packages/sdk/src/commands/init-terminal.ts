// `init` in a project that is a program of the terminal: package.json has `bare` run one file, in `start` or `bin`, and nothing in
// it is a page. It writes orivon.json with the `terminal` block, and what the visitor page shows of the project; it edits no file
// of the project but `.gitignore`.
import type { Parsed } from '../args.ts'
import { problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Io } from '../main.ts'
import { guessPort, readServerCode } from '../server/detect.ts'
import { pearScript, readTerminalCode, terminalStart } from '../terminal/detect.ts'
import type { TerminalStartLine } from '../terminal/detect.ts'
import { TERMINAL_KINDS, isTerminalKind } from '../terminal/settings.ts'
import * as words from '../words.ts'
import { CHOICE_FLAGS } from './init-scaffold.ts'
import { writeProgram } from './init-server.ts'
import type { ServerQuestion } from './init-server.ts'

const PACKAGE_FILE = 'package.json'

/** Whether the program is one of the terminal: `--kind` says so; else nothing of it serves pages, and no port is named for any. */
function isOfTerminal (root: string, line: TerminalStartLine, parsed: Parsed): boolean {
  if (parsed.values['kind'] !== undefined) return true
  if (parsed.values['port'] !== undefined || guessPort(root) !== undefined) return false
  const { serves, web } = readServerCode(root, line.run)
  return !(serves && web)
}

/** The exit code; undefined for a project that is no program of the terminal, which `init` goes on with as any other. */
export function initTerminal (root: string, pkg: Fields, parsed: Parsed, io: Io, question: ServerQuestion): Promise<number> | undefined {
  const line = terminalStart(root, pkg)
  if (line === undefined) {
    const pear = pearScript(pkg)
    if (pear === undefined) return undefined
    io.out(words.findingLine(problem(PACKAGE_FILE, words.initTerminalPear(pear.script, pear.command))))
    return Promise.resolve(1)
  }
  if (!isOfTerminal(root, line, parsed)) return undefined
  const chosen = CHOICE_FLAGS.find((one) => parsed.values[one] !== undefined)
  if (chosen !== undefined) {
    io.err(words.usageError(words.initChoiceNotNew(chosen, words.initTerminalProject)))
    return Promise.resolve(2)
  }
  return write(line)

  async function write ({ run, args, env, from, others }: TerminalStartLine): Promise<number> {
    const seen = readTerminalCode(root, run)
    const kind = (await question.answer('kind', words.initTerminalAskKind(run), seen.kind))?.toLowerCase()
    if (kind === undefined) return 1
    if (!isTerminalKind(kind)) {
      io.err(words.usageError(words.initTerminalBadKind(kind, TERMINAL_KINDS)))
      return 2
    }
    const code = readServerCode(root, run)
    const terminal = {
      run,
      with: 'bare',
      kind,
      ...(args.length === 0 ? {} : { args }),
      ...(Object.keys(env).length === 0 ? {} : { env }),
      ...(code.files.length === 0 ? {} : { files: code.files })
    }
    // What it connects to is the plugin's to read: it asks for the addresses the code writes, and names the ones it cannot.
    return await writeProgram(root, io, { terminal }, false, [
      words.initTerminalFound(run, 'bare', from === 'start' ? words.INIT_FROM_START : words.INIT_FROM_BIN, kind),
      ...(args.length === 0 ? [] : [`  ${words.initTerminalArgs(args)}`]),
      ...(others.length === 0 ? [] : [`  ${words.initTerminalOtherBins(others)}`]),
      `  ${words.initTerminalFiles(code.files)}`,
      `  ${words.initTerminalEnds}`,
      ...(seen.daemon ? [`  ${words.initTerminalDaemon}`] : [])
    ])
  }
}
