// The Vite adapter: starts and builds a project through its own Vite, the one installed in the project and never the SDK's,
// with the plugin of `vite-plugin.ts` added to whatever the project's configuration holds. The dev server listens on this
// computer alone, on the port Vite took; a build is written to `.orivon/raw`, with the settings of `vite-output.ts` for few files,
// and the project's own output folder is left alone.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isFields, problem } from '../findings.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import * as words from '../words.ts'
import { AdapterFailure, failureFindings } from './failure.ts'
import { exportTarget } from './package-exports.ts'
import { rawDirOf } from './raw.ts'
import { handOver } from './replaced.ts'
import type { Adapter, AdapterContext } from './types.ts'
import { fewFiles } from './vite-output.ts'
import { pluginFor } from './vite-plugin.ts'

export { orivon } from './vite-plugin.ts'
export type { OrivonOptions, OrivonPlugin } from './vite-plugin.ts'

const TOOL = 'Vite'
const PACKAGE = 'vite'
const PACKAGE_FILE = 'package.json'
const LOOPBACK = '127.0.0.1'
// The colours a terminal is sent, which a line of a finding does not carry.
// eslint-disable-next-line no-control-regex
const COLOURS = /\u001B\[[0-9;]*[A-Za-z]/g

/** What the adapter calls of Vite. */
interface ViteServer {
  listen (): Promise<unknown>
  close (): Promise<void>
  httpServer: { address (): unknown } | null
}
interface ViteApi {
  version: string
  createServer (config: object): Promise<ViteServer>
  build (config: object): Promise<unknown>
}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).replace(COLOURS, '')

/** The Vite installed in `project`, loaded. */
async function viteOf (project: Project): Promise<ViteApi> {
  let entry: string
  try {
    const manifest = createRequire(join(project.dir, PACKAGE_FILE)).resolve(`${PACKAGE}/${PACKAGE_FILE}`)
    const own: unknown = JSON.parse(readFileSync(manifest, 'utf8'))
    const target = isFields(own) ? exportTarget(own['exports'], '.', ['import', 'node']) : undefined
    if (target === undefined) throw new Error(PACKAGE)
    entry = join(dirname(manifest), target)
  } catch {
    throw new AdapterFailure([problem(PACKAGE_FILE, words.adaptersNoVite)])
  }
  try {
    return await import(pathToFileURL(entry).href) as ViteApi
  } catch (error) {
    throw new AdapterFailure([problem(PACKAGE_FILE, words.adaptersViteUnreadable(reasonOf(error)))])
  }
}

/** Vite's logger over `log`: what Vite warns of and its errors, a line each, and none of what it says of its own address. */
function loggerOf (log: (line: string) => void): object {
  const warned = new Set<string>()
  const logged = new WeakSet<object>()
  const say = (message: string): void => {
    for (const line of message.replace(COLOURS, '').split('\n')) if (line.trim() !== '') log(line)
  }
  const logger = {
    hasWarned: false,
    info: (): void => undefined,
    warn (message: string): void {
      logger.hasWarned = true
      say(message)
    },
    warnOnce (message: string): void {
      if (warned.has(message)) return
      warned.add(message)
      logger.warn(message)
    },
    error (message: string, options?: { error?: object | null }): void {
      if (options?.error !== undefined && options.error !== null) logged.add(options.error)
      say(message)
    },
    clearScreen: (): void => undefined,
    hasErrorLogged: (error: object): boolean => logged.has(error)
  }
  return logger
}

/** What a start or a build that Vite rejected is told as: the built-ins the plugin reported, else Vite's own reason beside the file it names. */
function failureOf (project: Project, error: unknown, reported: readonly Finding[]): AdapterFailure {
  if (error instanceof AdapterFailure) return error
  if (reported.length > 0) return new AdapterFailure(reported)
  const id = (error as { id?: unknown } | null)?.id
  const file = typeof id === 'string' && id.startsWith(`${project.dir}${sep}`) ? relative(project.dir, id.split('?')[0] as string).split(sep).join('/') : words.PROJECT_FILE
  return new AdapterFailure([problem(file, words.adaptersFailed(TOOL, reasonOf(error)))])
}

/**
 * Runs `task` with `NODE_ENV` at `production` and puts the variable back as it was. Vite reads the variable before its own mode, so a
 * shell or a test runner that sets another value (`test`) would otherwise get a development build: React's, with its warnings.
 */
async function inProduction<T> (task: () => Promise<T>): Promise<T> {
  const was = process.env['NODE_ENV']
  process.env['NODE_ENV'] = 'production'
  try {
    return await task()
  } finally {
    if (was === undefined) delete process.env['NODE_ENV']
    else process.env['NODE_ENV'] = was
  }
}

/** What both calls hand Vite: the project's folder, the logger, and the plugin with any `more`, after whatever the project's own configuration holds. */
function settingsOf (ctx: AdapterContext, reported: Finding[], more: readonly object[] = []): object {
  return {
    root: ctx.project.dir,
    clearScreen: false,
    logLevel: 'warn',
    customLogger: loggerOf(ctx.log),
    plugins: [pluginFor({ shim: ctx.shim, report: (finding) => { if (!reported.some((one) => one.file === finding.file && one.what === finding.what)) reported.push(finding) } }), ...more]
  }
}

export const viteAdapter: Adapter = {
  id: 'vite',
  async start (ctx) {
    const vite = await viteOf(ctx.project)
    const reported: Finding[] = []
    const { live } = ctx
    /** A server over the plugins as they are now, on `port` where one is asked. */
    const serve = async (port?: number): Promise<{ server: ViteServer, port: number, asks: string | undefined }> => {
      const answer = live?.held()
      const loaded = answer?.loaded ?? ctx.plugins
      // The configuration is read as the server is made: the plugin in it takes what the command already found of the project's plugins.
      const release = loaded === undefined ? undefined : handOver(ctx.project.dir, loaded)
      let server: ViteServer | undefined
      try {
        server = await vite.createServer({ ...settingsOf(ctx, reported), server: { host: LOOPBACK, open: false, ...(port === undefined ? {} : { port, strictPort: true }) } })
        await server.listen()
      } catch (error) {
        await server?.close().catch(() => undefined)
        throw failureOf(ctx.project, error, reported)
      } finally {
        release?.()
      }
      const address = server.httpServer?.address()
      const at = isFields(address) && typeof address['port'] === 'number' ? address['port'] : undefined
      if (at === undefined) {
        await server.close()
        throw new AdapterFailure([problem(words.PROJECT_FILE, words.adaptersNoAddress(TOOL))])
      }
      return { server, port: at, asks: answer?.asks }
    }
    let running: Awaited<ReturnType<typeof serve>> | undefined = await serve()
    const { port } = running
    let closed = false
    let restarting: Promise<void> = Promise.resolve()
    // Vite reads what an import leads to once: a plugin that changes it has the server made again, on the same port.
    const unheard = live?.onChange(() => {
      restarting = restarting.then(async () => {
        if (closed || live.held()?.asks === running?.asks) return
        await running?.server.close()
        running = undefined
        running = await serve(port)
      }).catch((error: unknown) => { for (const finding of failureFindings(error)) ctx.log(words.findingLine(finding)) })
    })
    return {
      upstream: `http://${LOOPBACK}:${String(port)}`,
      async close () {
        closed = true
        unheard?.()
        await restarting
        await running?.server.close()
      }
    }
  },
  async build (ctx) {
    const vite = await viteOf(ctx.project)
    const rawDir = rawDirOf(ctx.project)
    const reported: Finding[] = []
    ctx.log(words.adaptersBuilding(TOOL, vite.version))
    const release = ctx.plugins === undefined ? undefined : handOver(ctx.project.dir, ctx.plugins)
    try {
      await inProduction(() => vite.build({ ...settingsOf(ctx, reported, [fewFiles({ shim: ctx.shim, vite: vite.version, log: ctx.log })]), build: { outDir: rawDir, emptyOutDir: true } }))
    } catch (error) {
      throw failureOf(ctx.project, error, reported)
    } finally {
      release?.()
    }
    return { rawDir }
  }
}
