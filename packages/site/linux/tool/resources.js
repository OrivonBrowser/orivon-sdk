// @ts-check
// GLib's compiled-in resources (menus, dialogs, pictures) register themselves before main() from an object nothing names.
// In a library of the project's own that is shared on Linux and static here, the linker leaves such an object out, and the
// program stops at its first menu or before its first window. Named to the linker, it is taken.
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const LEFT = /^(node_modules|\.git|\.orivon|dist|program|orivon-libs)$|^orivon/
const BUILD_FILE = /^(meson\.build|CMakeLists\.txt|Makefile(\.am|\.in)?|GNUmakefile|makefile|.*\.(cmake|mk))$/
const MOST_FOLDERS = 2000

/** @param {string} dir @returns {string[]} the functions that name the resources the project compiles in */
export function resourcesOf (dir) {
  const names = /** @type {Set<string>} */ (new Set())
  const folders = [dir]
  for (let at = 0; at < folders.length && at < MOST_FOLDERS; at++) {
    const folder = /** @type {string} */ (folders[at])
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name)
      if (entry.isDirectory()) {
        if (!LEFT.test(entry.name)) folders.push(path)
      } else if (/\.gresources?\.xml(\.in)?$/.test(entry.name)) {
        // glib-compile-resources makes the C name of the file's own where none is given.
        names.add(basename(entry.name).replace(/\..*$/, '').replace(/[^A-Za-z0-9_]/g, '_'))
      } else if (entry.isFile() && BUILD_FILE.test(entry.name)) {
        for (const [, name] of readFileSync(path, 'utf8').matchAll(/(?:--c-name[= ]\s*|\bc_name\s*:\s*)["']?(\w+)/g)) names.add(/** @type {string} */ (name))
      }
    }
  }
  return [...names].sort().map((name) => `${name}_get_resource`)
}

/** What a link line is given for them. A name that turns out to be in no object is no error. */
export const resourceFlags = (/** @type {string} */ dir) => resourcesOf(dir).map((name) => `-Wl,-u,${name}`)
