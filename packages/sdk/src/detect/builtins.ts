// When a bare name of a Node built-in in a project's code means a package of the same name: by the rule the SDK's plugins
// give a bundler (`adapters/builtin-or-package.ts`), over the names the shim at hand has a module for. On a page that is
// the shim's table; in an Electron app's main process and preload every built-in is the shim's. With no built shim to read
// the table from, every name is taken as one it has a module for, so a built-in's name is the built-in.
import { meansPackage } from '../adapters/builtin-or-package.ts'
import { shimModules } from '../adapters/shim-modules.ts'
import type { Side } from './packages.ts'

/** Whether the bare `specifier`, a name of a built-in, means a package where `importer` stands, on `side`. */
export type BuiltinRule = (specifier: string, importer: string, side: Side) => boolean

/** The rule over the shim at `shim`, its table read once. */
export function builtinRule (shim: string | undefined): BuiltinRule {
  let hasModule: (specifier: string) => boolean = () => true
  try {
    if (shim !== undefined) {
      const modules = shimModules(shim)
      hasModule = (specifier) => modules.fileOf(specifier, 'page') !== undefined
    }
  } catch {
    // A shim with no compiled modules has no table: every name stays the built-in.
  }
  return (specifier, importer, side) => side === 'browser' && meansPackage(specifier, importer, hasModule)
}
