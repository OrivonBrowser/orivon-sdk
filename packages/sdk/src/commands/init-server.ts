// `init` in a project that is a server with its own web pages: package.json's `start` runs one file with `bare`. It writes
// orivon.json with the `server` block, and what the visitor page shows of the project; it edits no file of the project but
// `.gitignore`.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Parsed } from '../args.ts'
import { problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Io } from '../main.ts'
import { loadPlugins, pluginsLine } from '../plugins/find.ts'
import { loadProject } from '../project.ts'
import { DEFAULTS, STATE_FOLDER } from '../project-settings.ts'
import { guessPort, readServerCode, serverStart } from '../server/detect.ts'
import { SERVER_PORTS } from '../server/settings.ts'
import * as words from '../words.ts'
import { ignoreFolders } from './init-ignore.ts'
import { CHOICE_FLAGS } from './init-scaffold.ts'
import { inviteProject } from './init-visitor.ts'

const PACKAGE_FILE = 'package.json'

export interface ServerQuestion {
  /** The value of `flag`, else what the person types, else `fallback`; undefined where the input ended (said). */
  answer (flag: string, label: string, fallback: string): Promise<string | undefined>
}

/** The port: `--port`, else asked at a terminal with the guess, else the guess. A number is the exit code, after what it printed. */
async function portOf (root: string, parsed: Parsed, io: Io, question: ServerQuestion): Promise<{ port: number, from: string } | number> {
  const guess = guessPort(root)
  const asked = await question.answer('port', words.initServerAskPort, guess === undefined ? '' : String(guess.port))
  if (asked === undefined) return 1
  if (asked === '') {
    io.err(words.usageError(words.initServerNeedsPort))
    return 2
  }
  const port = Number(asked)
  if (!/^\d+$/.test(asked) || port < SERVER_PORTS.min || port > SERVER_PORTS.max) {
    io.err(words.usageError(words.initServerBadPort(asked)))
    return 2
  }
  const from = parsed.values['port'] !== undefined ? words.initServerFromFlag
    : guess?.port !== port ? words.initServerAsked
      : guess.from === 'readme' ? words.initServerFromReadme : words.initServerFromDockerfile
  return { port, from }
}

/** The file `package.json`'s `start` runs with node, where it is a server; undefined for any other project. */
export function nodeServerOf (root: string, pkg: Fields): string | undefined {
  const line = serverStart(root, pkg)
  return line?.runner === 'node' && readServerCode(root, line.run).serves ? line.run : undefined
}

/** The exit code; undefined for a project that is no server this knows, which `init` goes on with as any other. `runner` is the installed plugin that runs the project itself. */
export function initServer (root: string, pkg: Fields, parsed: Parsed, io: Io, question: ServerQuestion, runner?: string): Promise<number> | undefined {
  const line = serverStart(root, pkg)
  if (line === undefined) return undefined
  const chosen = CHOICE_FLAGS.find((one) => parsed.values[one] !== undefined)
  if (chosen !== undefined) {
    io.err(words.usageError(words.initChoiceNotNew(chosen, words.initServerProject)))
    return Promise.resolve(2)
  }
  const code = readServerCode(root, line.run)
  if (line.runner === 'node') {
    if (!code.serves) return undefined
    io.out(words.findingLine(problem(PACKAGE_FILE, words.initServerNode(line.run, runner))))
    return Promise.resolve(1)
  }
  return write()

  async function write (): Promise<number> {
    const port = await portOf(root, parsed, io, question)
    if (typeof port === 'number') return port
    const { run, args, env } = line as NonNullable<typeof line>
    const server = {
      run,
      with: 'bare',
      port: port.port,
      ...(args.length === 0 ? {} : { args }),
      ...(Object.keys(env).length === 0 ? {} : { env }),
      ...(code.files.length === 0 ? {} : { files: code.files })
    }
    return await writeProgram(root, io, { server, ...(port.port === DEFAULTS.port ? { port: DEFAULTS.port + 2 } : {}) }, code.connects, [
      words.initServerFound(run, 'bare'),
      `  ${words.initServerPort(port.port, port.from)}`,
      `  ${words.initServerFiles(code.files)}`
    ])
  }
}

/** Writes orivon.json with `block`, asking to connect where the code `connects`, and says `found`, what was written and what comes next; the exit code. */
export async function writeProgram (root: string, io: Io, block: Fields, connects: boolean, found: readonly string[]): Promise<number> {
  const file = { ...block, ...(connects ? { capabilities: { net: { tcp: { connect: ['*:*'] } } } } : {}) }
  const said: string[] = []
  try {
    writeFileSync(join(root, words.PROJECT_FILE), `${JSON.stringify(file, null, 2)}\n`, { flag: 'wx' })
    inviteProject(root, { ...io, out: (one) => said.push(one) })
  } catch (error) {
    io.out(words.findingLine(problem(root, words.initCannotWrite((error as Error).message))))
    return 1
  }
  const ignored = ignoreFolders(root, [DEFAULTS.electronOut, STATE_FOLDER])
  for (const one of [...found, ...(connects ? [`  ${words.initServerConnect}`] : []), words.initServerWrote, ...said, ...(ignored.length === 0 ? [] : [words.initIgnored(ignored)])]) io.out(one)
  const { project } = loadProject(root)
  if (project !== undefined) {
    const plugins = await loadPlugins(project, { mode: 'check', env: io.env })
    const line = pluginsLine(plugins)
    if (line !== undefined) io.out(line)
    for (const finding of plugins.findings) io.out(words.findingLine(finding))
  }
  for (const one of words.initServerNext) io.out(one)
  return 0
}
