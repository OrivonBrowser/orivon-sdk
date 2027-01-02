// What the SDK's own bundle of a page asks of esbuild beyond the shim's plugin: answers that depend on the code that asks.
import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Plugin } from 'esbuild-wasm'
import { rewriteDirnameForks } from '../detect/dirname-fork.ts'
import { wsServerFile } from '../detect/ws-server.ts'

/** Writes a page's `fork(path.join(__dirname, ...))` as the script's address on the site, in the project's own files (`dirname-fork.ts`). */
export const forksBeside = (root: string): Plugin => ({
  name: 'orivon-forks-beside',
  setup (build) {
    build.onLoad({ filter: /\.[cm]?[jt]sx?$/, namespace: 'file' }, (args) => {
      if (/[\\/]node_modules[\\/]/.test(args.path)) return undefined
      const contents = rewriteDirnameForks(readFileSync(args.path, 'utf8'), args.path, root)
      const loader = /x$/i.test(args.path) ? (/tsx$/i.test(args.path) ? 'tsx' : 'jsx') : /ts$/i.test(args.path) ? 'ts' : 'js'
      return contents === undefined ? undefined : { contents, loader, resolveDir: dirname(args.path) }
    })
  }
})

/** Gives a page's code that asks `ws` for its server the package's Node build (`ws-server.ts`). */
export const wsServer: Plugin = {
  name: 'orivon-ws-server',
  setup (build) {
    build.onResolve({ filter: /^ws$/ }, (args) => {
      const path = wsServerFile(args.path, args.importer, args.kind === 'require-call')
      return path === undefined ? undefined : { path }
    })
  }
}
