// A package's `main` written as UMD hands the `require` it was given to a factory, so a bundler cannot see what the factory
// requires and leaves those files out: the bundle stops at "Dynamic require of "./impl/format" is not supported". Such a
// package that also names a `module` build is bundled from that one, as Vite and webpack bundle it for an Electron app. Any
// other package resolves as esbuild resolves it.
import { readFileSync } from 'node:fs'
import { findPackageJSON } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Plugin } from 'esbuild-wasm'

/** A factory given the loader's own `require`, which then requires a file beside it. */
const HANDS_ON_REQUIRE = /\bfactory\s*\(\s*require\s*,/
const REQUIRES_A_FILE = /\brequire\s*\(\s*["']\.{1,2}\//

/** The `module` build to bundle for an import or a `require` of `name` from `folder`, where the package's `main` cannot be bundled. */
function moduleBuild (name: string, folder: string): string | undefined {
  try {
    const manifest = findPackageJSON(name, pathToFileURL(join(folder, '_')))
    if (manifest === undefined) return undefined
    const found = JSON.parse(readFileSync(manifest, 'utf8')) as { name?: unknown, main?: unknown, module?: unknown, exports?: unknown }
    // A subpath, and a package with `exports`, say for themselves which file is meant.
    if (found.name !== name || found.exports !== undefined || typeof found.main !== 'string' || typeof found.module !== 'string') return undefined
    const main = readFileSync(join(dirname(manifest), found.main), 'utf8')
    return HANDS_ON_REQUIRE.test(main) && REQUIRES_A_FILE.test(main) ? join(dirname(manifest), found.module) : undefined
  } catch {
    // A built-in, a name an alias makes, a package that is not there: esbuild's to resolve or refuse.
    return undefined
  }
}

export const umdModule: Plugin = {
  name: 'orivon-umd-module',
  setup (build) {
    build.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.kind !== 'import-statement' && args.kind !== 'dynamic-import' && args.kind !== 'require-call') return undefined
      const path = moduleBuild(args.path, args.resolveDir)
      return path === undefined ? undefined : { path }
    })
  }
}
