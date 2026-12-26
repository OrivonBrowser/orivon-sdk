// The shim's modules import the npm package `buffer` as `buffer/`. A project written for Bare may put another package in
// that name's place (its postinstall links `node_modules/buffer` to `bare-buffer`), which is no `buffer` at all and holds
// a native add-on, so a page built there would not build. Where the shim would find anything but `buffer` under that
// name, the SDK's own copy, installed under a name of its own, takes its place.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Plugin } from 'esbuild-wasm'

/** Whether what Node finds as `buffer` from `dir` is the npm package of that name. */
function findsBuffer (dir: string): boolean {
  for (let at = dir; ; at = dirname(at)) {
    const file = join(at, 'node_modules', 'buffer', 'package.json')
    if (existsSync(file)) {
      try {
        return (JSON.parse(readFileSync(file, 'utf8')) as { name?: unknown }).name === 'buffer'
      } catch {
        return false
      }
    }
    if (dirname(at) === at) return false
  }
}

/** The plugin that answers `buffer/` with the SDK's copy, for a shim at `shim` that would find none; else none. */
export function realBuffer (shim: string): Plugin[] {
  if (findsBuffer(existsSync(shim) ? realpathSync(shim) : shim)) return []
  const own = createRequire(import.meta.url).resolve('orivon-buffer/index.js')
  return [{
    name: 'orivon-real-buffer',
    setup (build) {
      build.onResolve({ filter: /^buffer\/$/ }, () => ({ path: own }))
    }
  }]
}
