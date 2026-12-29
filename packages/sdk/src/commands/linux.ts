// `orivon-sdk linux <subcommand>`: the display package's tools for a build of one's own. The arguments are read here and not
// by the command line's own reader, since `pkg-config` takes flags of its own.
import { resolve } from 'node:path'
import type { Io } from '../main.ts'
import { problem } from '../findings.ts'
import { linuxTool } from '../linux/parts.ts'
import type { BuildKind, LinuxTool } from '../linux/parts.ts'
import * as words from '../words.ts'

const SUBCOMMANDS = ['setup', 'libs', 'env', 'pkg-config', 'data', 'record', 'native']
const RECORD_SECONDS = 120

interface Args { positional: string[], kind?: BuildKind, from?: string }

/** `--kind` and `--from` out of `args`, and the rest. */
function read (args: readonly string[]): Args | { why: string } {
  const found: Args = { positional: [] }
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at] as string
    if (arg !== '--kind' && arg !== '--from') {
      if (arg.startsWith('--')) return { why: words.unknownOption('linux', arg) }
      found.positional.push(arg)
      continue
    }
    const value = args[at += 1]
    if (value === undefined) return { why: words.optionNeedsValue(arg) }
    if (arg === '--from') found.from = value
    else if (value === 'fork' || value === 'eh') found.kind = value
    else return { why: words.linuxShape('--kind', '"fork" or "eh"', value) }
  }
  return found
}

const kindOf = (env: NodeJS.ProcessEnv, given: BuildKind | undefined): BuildKind | undefined => given ?? (env['ORIVON_BUILD'] === 'fork' || env['ORIVON_BUILD'] === 'eh' ? env['ORIVON_BUILD'] : undefined)

const quoted = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`

/** The exit code of a subcommand, or the line that says how it is written. */
async function run (tool: LinuxTool, name: string, args: readonly string[], io: Io): Promise<number | { usage: string }> {
  // What a subcommand says while it works never mixes into what another program reads from it.
  const say = (line: string): void => { io.err(line) }
  if (name === 'pkg-config') return await tool.pkgConfig(args, kindOf(io.env, undefined))
  const parsed = read(args)
  if ('why' in parsed) return { usage: parsed.why }
  const { positional, from } = parsed
  const kind = kindOf(io.env, parsed.kind)
  if (name === 'setup') {
    await tool.ensureKit({ say: (line) => { io.out(line) } })
    await tool.ensureRuntime({ say: (line) => { io.out(line) } })
    if (positional.length > 0) await tool.addLibs(positional, { ...(kind === undefined ? {} : { kind }), ...(from === undefined ? {} : { from }), say: (line) => { io.out(line) } })
    return 0
  }
  if (name === 'libs') {
    const [what, ...names] = positional
    if (what === 'list') {
      for (const set of tool.listLibs()) io.out(words.linuxSet(set.name, set.kinds, set.added, set.about))
      return 0
    }
    if (what !== 'add' || names.length === 0) return { usage: words.linuxUsage('libs add <set>... [--from <folder|url>] [--kind fork|eh], or libs list') }
    await tool.addLibs(names, { ...(kind === undefined ? {} : { kind }), ...(from === undefined ? {} : { from }), say: (line) => { io.out(line) } })
    return 0
  }
  if (name === 'env') {
    const variables = await tool.environment(kind)
    for (const [key, value] of Object.entries(variables)) io.out(words.linuxExport(key, quoted(value)))
    return 0
  }
  if (name === 'data') {
    const folder = positional.pop()
    if (folder === undefined || positional.length === 0) return { usage: words.linuxUsage('data <set>... <folder>') }
    await tool.copyData(positional, resolve(io.cwd, folder), kind)
    return 0
  }
  if (name === 'record') {
    const [address, seconds = String(RECORD_SECONDS)] = positional
    if (address === undefined || positional.length > 2 || !(Number(seconds) > 0)) return { usage: words.linuxUsage('record <address> [seconds]') }
    const recorded = await tool.record(address, Number(seconds))
    io.out(words.linuxRecorded(recorded.count, recorded.file))
    return 0
  }
  await tool.forThisComputer(io.cwd)
  return 0
}

export async function runLinux (argv: readonly string[], io: Io, load: () => Promise<LinuxTool> = linuxTool): Promise<number> {
  const [name, ...args] = argv
  if (name === undefined || !SUBCOMMANDS.includes(name)) {
    io.err(words.usageError(words.linuxNoCommand(name, SUBCOMMANDS)))
    return 2
  }
  try {
    const answer = await run(await load(), name, args, io)
    if (typeof answer === 'number') return answer
    io.err(words.usageError(answer.usage))
    return 2
  } catch (error) {
    io.out(words.findingLine(problem(words.linuxNamed(name), error instanceof Error ? error.message : String(error))))
    return 1
  }
}
