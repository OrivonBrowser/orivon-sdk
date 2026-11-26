// `orivon-sdk <command> [--flag value] [--switch]`: no dependency, and every command names the options it takes.
import * as words from './words.ts'

export interface CommandSpec {
  /** Options that take a value, without the dashes. */
  values: readonly string[]
  /** Options that take none. */
  switches: readonly string[]
  /** The arguments that are no option, by name, in this order; no more are taken. Each is required unless `required` says fewer are. */
  positional?: readonly string[]
  /** How many of `positional` must be given; the rest may be left out. All of them when absent. */
  required?: number
  /** Any other `--name value` is read as an option with a value, for the command to accept or refuse by name: `init` takes a flag per question of its template. */
  open?: boolean
}

export interface Parsed {
  values: Record<string, string>
  switches: ReadonlySet<string>
  positional: readonly string[]
}

export type ParseResult = { ok: true, parsed: Parsed } | { ok: false, message: string }

/** The options of `argv` (everything after the command name) read against what `command` takes. */
export function parseArgs (command: string, argv: readonly string[], spec: CommandSpec): ParseResult {
  const values: Record<string, string> = {}
  const switches = new Set<string>()
  const positional: string[] = []
  const given = new Set<string>()
  const wanted = spec.positional ?? []
  for (let at = 0; at < argv.length; at += 1) {
    const argument = argv[at] as string
    if (!argument.startsWith('--')) {
      if (positional.length >= wanted.length) return { ok: false, message: words.unexpectedArgument(command, argument) }
      positional.push(argument)
      continue
    }
    const equals = argument.indexOf('=')
    const name = argument.slice(2, equals === -1 ? undefined : equals)
    const known = spec.switches.includes(name) || spec.values.includes(name) || spec.open === true
    if (known && given.has(name)) return { ok: false, message: words.optionRepeated(`--${name}`) }
    if (known) given.add(name)
    if (spec.switches.includes(name)) {
      if (equals !== -1) return { ok: false, message: words.optionTakesNoValue(`--${name}`) }
      switches.add(name)
    } else if (spec.values.includes(name) || spec.open === true) {
      const value = equals === -1 ? argv[at + 1] : argument.slice(equals + 1)
      if (value === undefined || (equals === -1 && value.startsWith('--'))) return { ok: false, message: words.optionNeedsValue(`--${name}`) }
      Object.defineProperty(values, name, { value, enumerable: true, writable: true, configurable: true })
      if (equals === -1) at += 1
    } else {
      return { ok: false, message: words.unknownOption(command, `--${name}`) }
    }
  }
  const missing = positional.length < (spec.required ?? wanted.length) ? wanted[positional.length] : undefined
  if (missing !== undefined) return { ok: false, message: words.missingArgument(command, missing) }
  return { ok: true, parsed: { values, switches, positional } }
}
