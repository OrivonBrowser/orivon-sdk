// The plugins' part of a site that is no Electron app, whose own adapter places it: the files each plugin's `build` gives,
// served at their place under `orivon-plugins/` by `start` and copied there by `build`, and a page's own `<meta>` policy
// widened where one of them is a WebAssembly program.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PageHook } from '../dev/proxy.ts'
import type { ForkedAnswer } from '../dev/proxy-forked.ts'
import { letWorkerStart } from '../electron/worker-policy.ts'
import type { Finding } from '../findings.ts'
import type { Project } from '../project.ts'
import { PLUGINS_FOLDER } from '../site.ts'
import { LINUX_FOLDER, LINUX_NAME } from '../linux/names.ts'
import { contentTypeFor } from '../synced/content-type.ts'
import { NOTHING_BUILT } from './build.ts'
import type { BuiltPlugins } from './build.ts'
import { placePlugins } from './place.ts'

/** `pages` with each page's own policy widened for a plugin's WebAssembly program, where `wasm` says one is shipped now. */
function widened (pages: PageHook, wasm: () => boolean): PageHook {
  return {
    ...(pages.watch === undefined ? {} : { watch: pages.watch }),
    change (text, path) {
      const changed = pages.change(text, path)
      if (!wasm()) return changed
      const open = letWorkerStart(changed.text, path)
      return { ...changed, text: open.text, findings: [...changed.findings, ...open.findings] }
    }
  }
}

/** The plugins' files of a site under `start`: made by `make`, answered by `answer`, and the policy of a page widened by `pages`. */
export interface ServedPlugins {
  /** Serves the files the plugins' builds gave, from now on. */
  take (built: BuiltPlugins): void
  /** The file at the path of a request, when a plugin placed one there; none for any other path. */
  answer (pathname: string): Promise<ForkedAnswer> | undefined
  pages (hook: PageHook): PageHook
}

export function servedPlugins (): ServedPlugins {
  let built: BuiltPlugins = NOTHING_BUILT
  const under = `/${PLUGINS_FOLDER}/`
  /** The package's name takes one part of a path, or two with a scope. */
  const fileAt = (pathname: string): Buffer | undefined => {
    if (pathname.startsWith(`/${LINUX_FOLDER}/`)) return built.files.get(LINUX_NAME)?.get(pathname.slice(LINUX_FOLDER.length + 2))
    if (!pathname.startsWith(under)) return undefined
    const parts = pathname.slice(under.length).split('/')
    const taken = parts[0]?.startsWith('@') === true ? 2 : 1
    return built.files.get(parts.slice(0, taken).join('/'))?.get(parts.slice(taken).join('/'))
  }
  return {
    take (made) { built = made },
    answer (pathname) {
      const bytes = fileAt(pathname)
      return bytes === undefined ? undefined : Promise.resolve({ status: 200, text: '', bytes, type: contentTypeFor(pathname.slice(1)) })
    },
    pages: (hook) => widened(hook, () => built.wasm)
  }
}

/**
 * Writes the plugins' files of `built` into the site staged at `dir`, and widens the policy of each page of `pages` (from the
 * site's root) where a program is among them. What it found, a problem where a file could not be written.
 */
export function placeInSite (dir: string, built: BuiltPlugins, pages: readonly string[]): Finding[] {
  const findings = [...placePlugins(dir, built).findings]
  if (!built.wasm) return findings
  for (const page of pages) {
    const file = join(dir, page)
    const text = readFileSync(file, 'utf8')
    const open = letWorkerStart(text, page)
    if (open.text !== text) writeFileSync(file, open.text)
    findings.push(...open.findings)
  }
  return findings
}
