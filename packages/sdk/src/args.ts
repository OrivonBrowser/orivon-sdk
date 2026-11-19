// `orivon-sdk <command> [--flag value] [--switch]`: no dependency, and every command names the options it takes.
import * as words from './words.ts'

export interface CommandSpec {
  /** Options that take a value, without the dashes. */
  values: readonly string[]
  /** Options that take none. */
  switches: readonly string[]
}

export interface Parsed {
  values: Record<string, string>
  switches: ReadonlySet<string>
}

export type ParseResult = { ok: true, parsed: Parsed } | { ok: false, message: string }

/** The options of `argv` (everything after the command name) read against what `command` takes. */
export function parseArgs (command: string, argv: readonly string[], spec: CommandSpec): ParseResult {
  const values: Record<string, string> = {}
  const switches = new Set<string>()
  for (let at = 0; at < argv.length; at += 1) {
    const argument = argv[at] as string
    if (!argument.startsWith('--')) return { ok: false, message: words.unexpectedArgument(command, argument) }
    const equals = argument.indexOf('=')
    const name = argument.slice(2, equals === -1 ? undefined : equals)
    if (spec.switches.includes(name)) {
      if (equals !== -1) return { ok: false, message: words.optionTakesNoValue(`--${name}`) }
      switches.add(name)
    } else if (spec.values.includes(name)) {
      const value = equals === -1 ? argv[at + 1] : argument.slice(equals + 1)
      if (value === undefined || (equals === -1 && value.startsWith('--'))) return { ok: false, message: words.optionNeedsValue(`--${name}`) }
      values[name] = value
      if (equals === -1) at += 1
    } else {
      return { ok: false, message: words.unknownOption(command, `--${name}`) }
    }
  }
  return { ok: true, parsed: { values, switches } }
}
