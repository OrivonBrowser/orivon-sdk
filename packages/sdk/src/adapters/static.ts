// The static adapter, for a project that is a folder of pages: `build` makes the pages ready in the project's state folder,
// copied as they are but for the scripts the SDK bundles (`static-pages.ts`); `start` does the same into a folder of its own,
// serves it (`static-serve.ts`), and makes the pages again when a file of the folder changes, which reloads the open pages.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { countOf, isFields } from '../findings.ts'
import { NO_PLUGINS, bundleExtras } from '../plugins/find.ts'
import type { Project } from '../project.ts'
import { MANIFEST_PATH } from '../site.ts'
import { watchTree } from '../watch-tree.ts'
import type { TreeWatch } from '../watch-tree.ts'
import * as words from '../words.ts'
import { RAW } from './raw.ts'
import { pagesFolder, pagesOf } from './static-pages.ts'
import type { Pages } from './static-pages.ts'
import { servePages } from './static-serve.ts'
import type { Adapter, AdapterContext } from './types.ts'

/** The folder of the project's state folder the pages are made ready in for `start`: `build` has its own (`RAW`), so a build while `start` runs takes nothing from under it. */
const SERVED = 'start'
/** How long after the last change of a file the pages are made again: an editor that saves writes more than once. */
const SETTLE_MS = 60

function pagesFor (ctx: AdapterContext, folder: string): Pages {
  const found = pagesFolder(ctx.project)
  if ('tried' in found) throw new Error(words.staticNoPages(found.tried))
  const { live } = ctx
  const bundles = live === undefined ? {} : { extras: () => bundleExtras(ctx.project, live.held()?.loaded ?? NO_PLUGINS) }
  return pagesOf(ctx, found.dir, join(ctx.project.stateDir, folder), bundles)
}

/** The entry the pages are served with: the one `orivon.json` writes, else the one of the manifest the folder holds, else `index.html`. */
function entryOf (project: Project, dir: string): string {
  if (typeof project.manifestSource.entry === 'string') return project.manifestSource.entry
  try {
    const manifest: unknown = JSON.parse(readFileSync(join(dir, MANIFEST_PATH), 'utf8'))
    if (isFields(manifest) && typeof manifest['entry'] === 'string') return manifest['entry']
  } catch {
    // No manifest in the folder, or one that is not JSON: the default below.
  }
  return 'index.html'
}

export const staticAdapter: Adapter = {
  id: 'static',
  async start (ctx) {
    const pages = pagesFor(ctx, SERVED)
    /** The findings of the last pass, as lines: one that is still there after an edit is not said again. */
    let last = new Set<string>()
    const pass = async (): Promise<number> => {
      // No page is made before the plugins' builds have ended, and a plugin that fails leaves the pages as they were.
      if (ctx.live !== undefined && (await ctx.live.answer()).failed) return 0
      const { findings, changed } = await pages.pass()
      const lines = findings.map((finding) => words.findingLine(finding))
      for (const line of new Set(lines)) if (!last.has(line)) ctx.log(line)
      last = new Set(lines)
      return changed.length
    }
    await pass()
    const served = await servePages({ root: pages.out, entry: entryOf(ctx.project, pages.dir), manifest: ctx.manifest, log: (line) => { ctx.log(line) } }).catch(async (error: unknown) => {
      await pages.close()
      throw error
    })
    let closed = false
    let timer: NodeJS.Timeout | undefined
    let filesChanged = false
    let running: Promise<void> = Promise.resolve()
    const again = (): void => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        running = running.then(async () => {
          if (closed) return
          const count = await pass()
          const plugins = filesChanged
          filesChanged = false
          if ((count === 0 && !plugins) || closed) return
          if (count > 0) ctx.log(words.staticChanged(count))
          served.changed()
        }).catch((error: unknown) => { ctx.log(words.staticPassFailed(error instanceof Error ? error.message : String(error))) })
      }, SETTLE_MS)
    }
    let watcher: TreeWatch | undefined
    try {
      watcher = watchTree(pages.dir, (name) => { if (name === null || pages.holds(name)) again() }, (error) => { ctx.log(words.staticWatchFailed(pages.dir, error.message)) })
    } catch (error) {
      ctx.log(words.staticWatchFailed(pages.dir, (error as Error).message))
    }
    // The files a plugin serves are no page, and a page that runs them shows the old ones until it is reloaded.
    const unheard = ctx.live?.onChange(() => { filesChanged = true; again() })
    return {
      upstream: served.upstream,
      async close () {
        closed = true
        unheard?.()
        clearTimeout(timer)
        watcher?.close()
        await running
        await served.close()
        await pages.close()
      }
    }
  },
  async build (ctx) {
    const pages = pagesFor(ctx, RAW)
    try {
      const { findings } = await pages.pass()
      for (const finding of findings) ctx.log(words.findingLine(finding))
      const problems = countOf(findings, 'problem')
      if (problems > 0) throw new Error(words.staticNotBuilt(problems))
      return { rawDir: pages.out }
    } finally {
      await pages.close()
    }
  }
}
