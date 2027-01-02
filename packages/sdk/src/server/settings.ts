// The `server` block of `orivon.json`: a project whose own program is a server that serves its web pages over HTTP. The
// block is read here, and so is what the SDK asks for every such site. Nothing reads a file.
import { isFields, problem } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import * as words from '../words.ts'

/** A program of the project's own that the page runs: a server with its own pages, or one of the terminal (`terminal/settings.ts`). */
export interface ProgramSettings {
  /** The file it starts from, from the folder of orivon.json. */
  run: string
  /** What runs it: a name a plugin answers in `servers` or `terminals`. */
  with: string
  args: readonly string[]
  env: Readonly<Record<string, string>>
  /** Files and folders it reads by path while it runs, from the folder of orivon.json. */
  files: readonly string[]
}

export interface ServerSettings extends ProgramSettings {
  /** The port its pages are served on. */
  port: number
}

/** Where the site holds the program's files, from its root. */
export const SERVER_FOLDER = 'orivon-server'
/** Ports a server opens on port 0, for sockets of its own. */
export const EPHEMERAL_PORTS = '49152-65535'
export const SERVER_PORTS = { min: 1024, max: 65535 } as const

const KEYS = ['run', 'with', 'args', 'env', 'files']

/** A file or folder below the project's folder, written with `/`, that is not the project's folder itself or the SDK's own. */
export function isServerPath (value: unknown): value is string {
  if (typeof value !== 'string' || value === '' || value.includes('\\') || value.startsWith('/') || /^[A-Za-z]:/.test(value)) return false
  const parts = value.replace(/^\.\//, '').replace(/\/$/, '').split('/')
  return parts.every((part) => part !== '' && part !== '.' && part !== '..') && parts[0]?.toLowerCase() !== '.orivon'
}

/** The path as the site and the program name it: no `./` before it and no `/` after it. */
export const tidyPath = (path: string): string => path.replace(/^(?:\.\/)+/, '').replace(/\/+$/, '')

/**
 * What the blocks of a program hold alike, of the block `key` as written; undefined after a finding for each thing wrong with it,
 * what `more` finds wrong with the members only this block has (`extra`) among them.
 */
export function readProgram (key: 'server' | 'terminal', raw: unknown, file: string, findings: Finding[], extra: readonly string[], more: (raw: Fields) => void): ProgramSettings | undefined {
  if (!isFields(raw)) {
    findings.push(problem(file, words.projectObject(key, raw)))
    return undefined
  }
  const before = findings.length
  for (const name of Object.keys(raw)) if (!KEYS.includes(name) && !extra.includes(name)) findings.push(problem(file, words.projectExtraKey(key, name, undefined)))
  const { run, with: runner, args = [], env = {}, files = [] } = raw
  if (run === undefined) findings.push(problem(file, words.required(`${key}.run`)))
  else if (!isServerPath(run)) findings.push(problem(file, words.serverPath(`${key}.run`, run)))
  if (runner === undefined) findings.push(problem(file, words.required(`${key}.with`)))
  else if (typeof runner !== 'string' || runner === '') findings.push(problem(file, words.projectText(`${key}.with`, runner)))
  more(raw)
  if (!Array.isArray(args) || !args.every((one) => typeof one === 'string')) findings.push(problem(file, words.serverArgs(args, key)))
  if (!isFields(env) || !Object.values(env).every((one) => typeof one === 'string')) findings.push(problem(file, words.serverEnv(env, key)))
  if (!Array.isArray(files)) findings.push(problem(file, words.serverFiles(files, key)))
  else for (const [index, one] of files.entries()) if (!isServerPath(one)) findings.push(problem(file, words.serverPath(`${key}.files[${String(index)}]`, one)))
  if (findings.length > before) return undefined
  return { run: tidyPath(run as string), with: runner as string, args: args as string[], env: env as Record<string, string>, files: (files as string[]).map(tidyPath) }
}

/** The `server` block, or undefined after a finding for each thing wrong with it. */
export function readServer (raw: unknown, file: string, findings: Finding[]): ServerSettings | undefined {
  let port: unknown
  const program = readProgram('server', raw, file, findings, ['port'], (fields) => {
    port = fields['port']
    if (port === undefined) findings.push(problem(file, words.required('server.port')))
    else if (typeof port !== 'number' || !Number.isInteger(port) || port < SERVER_PORTS.min || port > SERVER_PORTS.max) findings.push(problem(file, words.serverPort(port)))
  })
  return program === undefined ? undefined : { ...program, port: port as number }
}

/** What the SDK asks for every site that runs a server: the port and the ports it opens besides, the launcher's look at it, the view of it, and files. */
export const serverManifest = ({ port }: ServerSettings): { capabilities: Readonly<Record<string, unknown>> } => ({
  capabilities: {
    net: { tcp: { listen: { local: [String(port), EPHEMERAL_PORTS] }, connect: [`127.0.0.1:${String(port)}`] } },
    web: { embed: { origins: [`http://127.0.0.1:${String(port)}`] } },
    fs: {}
  }
})
