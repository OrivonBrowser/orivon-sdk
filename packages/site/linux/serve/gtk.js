// @ts-check
// What a GTK program reads at its start and a page has not: the folder libs/gtk-data.sh makes, part of the runtime folder, and
// the environment that points GTK at it. A program is GTK's when it holds one of the names of GTK's own settings.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP, walk } from './files.js'

/** Both GTK 3 and GTK 4 name this property of GtkSettings. */
export const isGtk = (/** @type {Buffer} */ program) => program.includes('gtk-theme-name')

/**
 * The files to serve, by path below the site's `gtk/`, and the environment; undefined where `data` holds none.
 * `dataDirs` is what XDG_DATA_DIRS already is for the program's own files.
 */
export function gtkData (/** @type {string | undefined} */ dataDirs, /** @type {string} */ data) {
  if (!existsSync(join(data, 'share/glib-2.0/schemas/gschemas.compiled'))) return undefined
  const files = new Map(walk(data).files.filter((file) => !file.startsWith('xkb/')).map((file) => [file, readFileSync(join(data, file))]))
  const env = {
    XDG_DATA_DIRS: `${dataDirs === undefined ? '' : `${dataDirs.replace(':/usr/local/share:/usr/share', '')}:`}${APP}/gtk/share:/usr/local/share:/usr/share`,
    // No settings daemon and no database: what a program changes is kept in a file below its home, from visit to visit.
    GSETTINGS_BACKEND: 'keyfile'
  }
  return { files, env }
}
