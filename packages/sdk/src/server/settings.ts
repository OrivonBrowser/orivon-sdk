// The `server` block of `orivon.json`: a project whose own program is a server that serves its web pages over HTTP. The
// block is read here, and so is what the SDK asks for every such site. Nothing reads a file.
import { isFields, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'

export interface ServerSettings {
  /** The file the server starts from, from the folder of orivon.json. */
  run: string
  /** What runs it: a name a plugin answers in `servers`. */
  with: string
  /** The port its pages are served on. */
  port: number
  args: readonly string[]
  env: Readonly<Record<string, string>>
  /** Files and folders it reads by path while it runs, from the folder of orivon.json. */
  files: readonly string[]
}

/** Where the site holds the server's files, from its root. */
export const SERVER_FOLDER = 'orivon-server'
/** Ports a server opens on port 0, for sockets of its own. */
export const EPHEMERAL_PORTS = '49152-65535'
export const SERVER_PORTS = { min: 1024, max: 65535 } as const

const KEYS = ['run', 'with', 'port', 'args', 'env', 'files']

/** A file or folder below the project's folder, written with `/`, that is not the project's folder itself or the SDK's own. */
export function isServerPath (value: unknown): value is string {
  if (typeof value !== 'string' || value === '' || value.includes('\\') || value.startsWith('/') || /^[A-Za-z]:/.test(value)) return false
  const parts = value.replace(/^\.\//, '').replace(/\/$/, '').split('/')
  return parts.every((part) => part !== '' && part !== '.' && part !== '..') && parts[0]?.toLowerCase() !== '.orivon'
}

/** The path as the site and the program name it: no `./` before it and no `/` after it. */
export const tidyPath = (path: string): string => path.replace(/^(?:\.\/)+/, '').replace(/\/+$/, '')

/** The block, or undefined after a finding for each thing wrong with it. */
export function readServer (raw: unknown, file: string, findings: Finding[]): ServerSettings | undefined {
  if (!isFields(raw)) {
    findings.push(problem(file, words.projectObject('server', raw)))
    return undefined
  }
  const before = findings.length
  for (const key of Object.keys(raw)) if (!KEYS.includes(key)) findings.push(problem(file, words.projectExtraKey('server', key, undefined)))
  const { run, with: runner, port, args = [], env = {}, files = [] } = raw
  if (run === undefined) findings.push(problem(file, words.required('server.run')))
  else if (!isServerPath(run)) findings.push(problem(file, words.serverPath('server.run', run)))
  if (runner === undefined) findings.push(problem(file, words.required('server.with')))
  else if (typeof runner !== 'string' || runner === '') findings.push(problem(file, words.projectText('server.with', runner)))
  if (port === undefined) findings.push(problem(file, words.required('server.port')))
  else if (typeof port !== 'number' || !Number.isInteger(port) || port < SERVER_PORTS.min || port > SERVER_PORTS.max) findings.push(problem(file, words.serverPort(port)))
  if (!Array.isArray(args) || !args.every((one) => typeof one === 'string')) findings.push(problem(file, words.serverArgs(args)))
  if (!isFields(env) || !Object.values(env).every((one) => typeof one === 'string')) findings.push(problem(file, words.serverEnv(env)))
  if (!Array.isArray(files)) findings.push(problem(file, words.serverFiles(files)))
  else for (const [index, one] of files.entries()) if (!isServerPath(one)) findings.push(problem(file, words.serverPath(`server.files[${String(index)}]`, one)))
  if (findings.length > before) return undefined
  return { run: tidyPath(run as string), with: runner as string, port: port as number, args: args as string[], env: env as Record<string, string>, files: (files as string[]).map(tidyPath) }
}

/** What the SDK asks for every site that runs a server: the port and the ports it opens besides, the launcher's look at it, the view of it, and files. */
export const serverManifest = ({ port }: ServerSettings): { capabilities: Readonly<Record<string, unknown>> } => ({
  capabilities: {
    net: { tcp: { listen: { local: [String(port), EPHEMERAL_PORTS] }, connect: [`127.0.0.1:${String(port)}`] } },
    web: { embed: { origins: [`http://127.0.0.1:${String(port)}`] } },
    fs: {}
  }
})
