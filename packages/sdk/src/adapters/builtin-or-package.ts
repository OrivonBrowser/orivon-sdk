// Whether a bare name of a Node built-in means the built-in or a package of the same name: one rule for the plugins the SDK
// gives a bundler and for detection. A name written with `node:`, and a name the shim has a module for, is always the
// built-in; any other is a package where one of that name is installed where the importing file would find it.
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** Whether a package named `name` is installed where `importer` would find it: in a `node_modules` folder of its folder or of one above it. */
export function installedFrom (name: string, importer: string): boolean {
  for (let folder = dirname(importer); ; folder = dirname(folder)) {
    if (existsSync(join(folder, 'node_modules', name, 'package.json'))) return true
    if (dirname(folder) === folder) return false
  }
}

/** Whether `specifier`, a name of a built-in, means a package where `importer` stands; `hasModule` says whether the shim has a module for a name. */
export function meansPackage (specifier: string, importer: string, hasModule: (specifier: string) => boolean): boolean {
  return !specifier.startsWith('node:') && !hasModule(specifier) && installedFrom(specifier.split('/')[0] as string, importer)
}
