// The adapter for a project that is one program: the site is one page of the SDK's own that starts the program through the plugin
// that runs it, and shows what a server serves (`server/launcher/`) or the terminal a program runs in (`terminal/page/`). Nothing
// is written into the project but its state folder. The program's files go beside the page (`server/files.ts`).
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ownBundler, releaseOf } from '../bundle/own-bundler.ts'
import { countOf } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { NO_PLUGINS, bundleExtras } from '../plugins/find.ts'
import type { LoadedPlugins } from '../plugins/find.ts'
import type { Project } from '../project.ts'
import { collectServerFiles, serverState } from '../server/files.ts'
import { SHELL_STYLE, shellPage } from '../server/launcher/shell.ts'
import { terminalPage, terminalStyle } from '../terminal/page/shell.ts'
import { programOf } from '../terminal/settings.ts'
import { packageFields } from '../site-project.ts'
import { watchTree } from '../watch-tree.ts'
import type { TreeWatch } from '../watch-tree.ts'
import * as words from '../words.ts'
import { RAW } from './raw.ts'
import { servePages } from './static-serve.ts'
import type { Adapter, AdapterContext } from './types.ts'

/** The folder of the project's state folder the page is made in for `start`. */
const SERVED = 'start'
const SETTLE_MS = 60

/** The page script of each block, in the form this package is run from: TypeScript from a clone, JavaScript from a release. */
const LAUNCHERS = {
  server: fileURLToPath(new URL(`../server/launcher/page${extname(import.meta.url)}`, import.meta.url)),
  terminal: fileURLToPath(new URL(`../terminal/page/page${extname(import.meta.url)}`, import.meta.url))
}

const nameOf = (project: Project): string => project.manifestSource.name ?? packageFields(project.packageJson ?? {}, basename(project.dir)).name

/** The one module the page loads: the plugin's starter, and what it is to start. */
function entryText (project: Project, module: string, files: ReturnType<typeof collectServerFiles>['files']): string {
  const { block, program: { run, args, env } } = programOf(project.settings) as NonNullable<ReturnType<typeof programOf>>
  const { server, terminal } = project.settings
  const own = block === 'server' ? { server: { run, args, env, files }, port: server?.port } : { program: { run, args, env, files }, kind: terminal?.kind }
  return [
    `import start from ${JSON.stringify(module)}`,
    `import { open } from ${JSON.stringify(LAUNCHERS[block])}`,
    `open(start, ${JSON.stringify({ ...own, name: nameOf(project) })})`,
    ''
  ].join('\n')
}

/** The page made in `folder` of the state folder; its findings are said, and a problem stops it. */
async function make (ctx: AdapterContext, folder: string, loaded: LoadedPlugins): Promise<string> {
  const { project } = ctx
  const run = programOf(project.settings)
  const terminal = project.settings.terminal
  if (loaded.program === undefined) throw new Error((terminal === undefined ? words.serverNoRunner : words.terminalNoRunner)(run?.program.with ?? ''))
  const collected = collectServerFiles(project)
  const said: Finding[] = [...collected.findings]
  const out = join(project.stateDir, folder)
  const stop = (): void => {
    for (const finding of said) ctx.log(words.findingLine(finding))
    const problems = countOf(said, 'problem')
    if (problems > 0) throw new Error(words.staticNotBuilt(problems))
  }
  if (countOf(said, 'problem') > 0) stop()
  const entry = join(serverState(project), 'launcher.js')
  mkdirSync(serverState(project), { recursive: true })
  writeFileSync(entry, entryText(project, loaded.program.module, collected.files))
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const bundler = await ownBundler(project, ctx.shim, bundleExtras(project, loaded))
  try {
    const result = await bundler.bundle({
      entries: { launcher: entry },
      outDir: out,
      role: 'page',
      format: 'esm',
      shimModules: 'bundled',
      define: { 'process.env.NODE_ENV': JSON.stringify(ctx.mode === 'build' ? 'production' : 'development') },
      alias: {},
      dirname: null,
      ...releaseOf(project, ctx.mode)
    })
    said.push(...result.problems)
    stop()
    // What the server, a program itself, may ask the site for as it starts others.
    for (const { name, path } of result.programs ?? []) {
      mkdirSync(dirname(join(out, name)), { recursive: true })
      copyFileSync(path, join(out, name))
    }
    const script = result.files['launcher'] as string
    writeFileSync(join(out, 'index.html'), terminal === undefined ? shellPage(nameOf(project), script) : terminalPage(nameOf(project), terminal.kind, script))
    writeFileSync(join(out, 'launcher.css'), terminal === undefined ? SHELL_STYLE : terminalStyle())
    return out
  } finally {
    await bundler.close()
  }
}

export const serverAdapter: Adapter = {
  id: 'server',
  async build (ctx) {
    return { rawDir: await make(ctx, RAW, ctx.plugins ?? NO_PLUGINS) }
  },
  async start (ctx) {
    const answered = async (): Promise<{ loaded: LoadedPlugins, failed: boolean }> => (ctx.live === undefined ? { loaded: ctx.plugins ?? NO_PLUGINS, failed: false } : ctx.live.answer())
    const out = await make(ctx, SERVED, (await answered()).loaded)
    const served = await servePages({ root: out, entry: 'index.html', manifest: ctx.manifest, log: (line) => { ctx.log(line) } })
    let closed = false
    let timer: NodeJS.Timeout | undefined
    let running: Promise<void> = Promise.resolve()
    const again = (): void => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        running = running.then(async () => {
          const now = await answered()
          if (closed || now.failed) return
          await make(ctx, SERVED, now.loaded)
          if (!closed) served.changed()
        }).catch((error: unknown) => { ctx.log(words.staticPassFailed(error instanceof Error ? error.message : String(error))) })
      }, SETTLE_MS)
    }
    // The plugins say when what they build changed; the files the program reads are watched here.
    const unheard = ctx.live?.onChange(again)
    const files = programOf(ctx.project.settings)?.program.files ?? []
    let watcher: TreeWatch | undefined
    try {
      watcher = watchTree(ctx.project.dir, (name) => { if (name !== null && files.some((path) => name === path || name.startsWith(`${path}/`))) again() })
    } catch (error) {
      ctx.log(words.staticWatchFailed(ctx.project.dir, (error as Error).message))
    }
    return {
      upstream: served.upstream,
      async close () {
        closed = true
        unheard?.()
        clearTimeout(timer)
        watcher?.close()
        await running
        await served.close()
      }
    }
  }
}
