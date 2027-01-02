// What the SDK says of a project that is a server with its own web pages.
import { shown } from './shared.ts'

export const serverPath = (key: string, value: unknown): string => `${key} must be a path below the project's folder, written with "/", not ${shown(value)}`
export const serverPort = (value: unknown): string => `server.port must be a whole number from 1024 to 65535, not ${shown(value)}`
/** `block` is the block of orivon.json that names the program: `server` or `terminal`. */
export const serverArgs = (value: unknown, block = 'server'): string => `${block}.args must be a list of strings, not ${shown(value)}`
export const serverEnv = (value: unknown, block = 'server'): string => `${block}.env must be an object of strings, not ${shown(value)}`
export const serverFiles = (value: unknown, block = 'server'): string => `${block}.files must be a list of files and folders, not ${shown(value)}`
export const serverWithOthers = (key: string): string => `a project has "server" or "${key}", never both: a server serves its own pages`
export const serverOwnPort = (port: number): string => `server.port and port are both ${String(port)}: "port" is where orivon-sdk start serves the site, so write another one`
/** The plugin that answers each name `server.with` and `terminal.with` take. */
export const RUNNERS: Readonly<Record<string, string>> = { bare: 'orivon-bare-wasm' }
export const serverNoRunner = (runner: string): string => {
  const plugin = Object.hasOwn(RUNNERS, runner) ? RUNNERS[runner] as string : undefined
  return plugin === undefined
    ? `no installed plugin runs a server with ${shown(runner)}: install the plugin that does, or correct server.with`
    : `no installed plugin runs a server with ${shown(runner)}: npm install -D ${plugin}`
}
export const serverTwoRunners = (runner: string, first: string): string => `also runs servers with ${shown(runner)}, as ${first} does: leave one out in "plugins" of orivon.json`
export const serverNoFile = (path: string, block = 'server'): string => `${block}.files names ${shown(path)}, which is not in the project`
export const serverHidden = (path: string): string => `${path} is left out of the site: an installed site holds no file whose name starts with a dot`
export const serverSpecial = (path: string): string => `${path} is no plain file or folder, so it cannot be copied into the site`
export const serverCopied = (count: number, folder: string, block = 'server'): string => `copied ${String(count)} ${count === 1 ? 'file' : 'files'} the ${block === 'server' ? 'server' : 'program'} reads into ${folder}/`
export const serverNoModule = (file: string): string => `answers servers with ${shown(file)}, which is not a file`

export const initServerFound = (run: string, runner: string): string => `A server found: package.json's "start" runs ${run} with ${runner}, and it serves its own pages`
export const initServerPort = (port: number, from: string): string => `its pages are served on port ${String(port)} (${from})`
export const initServerFiles = (files: readonly string[]): string => (files.length === 0
  ? 'no file it reads by path was found: list any in server.files'
  : `files it reads by path, copied into the site: ${files.join(', ')} (server.files)`)
export const initServerConnect = 'its code loads a network client, so orivon.json asks to connect to any server (capabilities.net.tcp.connect "*:*"): narrow it to what it reaches'
export const initServerWrote = 'Wrote orivon.json'
export const initServerNext: readonly string[] = ['Next:', '  npx orivon-sdk start', '  npx orivon-sdk build']
export const initServerAskPort = 'the port its pages are served on'
export const initServerNeedsPort = 'no port was found in README.md or a Dockerfile: say it with --port, or --kind service for a program that serves no pages'
export const initServerBadPort = (value: string): string => `${shown(value)} is no port: a whole number from 1024 to 65535`
const NODE_SITE = '`npm install orivon-node-wasm` and then `npx orivon-sdk build` make it a site as it is'
/** `plugin` is the one that runs the project, where it is installed. */
export const initServerNode = (run: string, plugin?: string): string => `this project runs a server with node (${run}): ${plugin === undefined ? NODE_SITE : `${plugin} is installed, and \`npx orivon-sdk build\` makes it a site as it is`}, with nothing to init`
/** Said beside a site made of plain pages; `wrote` is what makes it one. */
export const initServerBeside = (run: string, wrote: readonly string[]): string => `package.json's "start" runs a server with node (${run}), which this site does not hold. Where that server is the site, not these pages alone, remove ${wrote.join(', ')}: ${NODE_SITE}`
export const initServerBuilds = (run: string): string => `package.json's "start" runs a server with node (${run}): where that server is the site, ${NODE_SITE}, with nothing to init`
/** Said where a plugin that runs the project itself is installed; `run` is what starts orivon-sdk in the project. */
export const initRunsAsItIs = (plugin: string, run: string): string[] => [`nothing to set up, and nothing written: ${plugin} is installed, and runs this project as it is`, 'Next:', `  ${run} orivon-sdk build`, `  ${run} orivon-sdk preview`]
export const initPortNotHere = '--port is only for a project that is a server with its own pages'
export const initServerFromReadme = 'from README.md'
export const initServerFromDockerfile = 'from the Dockerfile'
export const initServerFromFlag = 'from --port'
export const initServerAsked = 'as you said'
export const initServerProject = 'a server with its own pages'
export const serverTwins = (count: number, bytes: number, block = 'server'): string =>
  `${String(count)} compressed ${count === 1 ? 'copy' : 'copies'} of files in ${block}.files (${(bytes / (1024 * 1024)).toFixed(1)} MiB) left out of the site: the ${block === 'server' ? 'server' : 'program'} runs on the visitor's computer, so ${count === 1 ? 'it saves' : 'they save'} nothing. Name one by its own path in ${block}.files to keep it`
