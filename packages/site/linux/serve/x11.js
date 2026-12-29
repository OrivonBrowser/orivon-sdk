// @ts-check
// A program that speaks X11 alone is run through `xsession`, which starts Xwayland for it: what the runtime folder holds for
// that is served beside the program, and only then.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP, walk } from './files.js'

const HERE = `${APP}/x11`

/** Whether the program holds libX11 (or asks to load it) and no Wayland client: a program with both speaks Wayland here. */
export const needsX = (/** @type {Buffer} */ program) => program.includes('/tmp/.X11-unix') && !program.includes('WAYLAND_DISPLAY')

/** What Xwayland and a program's X libraries read, by their environment variables. */
export const environment = {
  ORIVON_XWAYLAND: `${HERE}/bin/Xwayland`,
  ORIVON_XKBCOMP: `${HERE}/bin/xkbcomp`,
  ORIVON_XKM_DIR: `${HERE}/xkm`,
  ORIVON_XWAYLAND_ARGS: `-xkbdir ${HERE}/share/X11/xkb`,
  XLOCALEDIR: `${HERE}/share/X11/locale`,
  XERRORDB: `${HERE}/share/X11/XErrorDB`,
  XFILESEARCHPATH: `${HERE}/share/X11/%T/%N%C%S:${HERE}/share/X11/%T/%N%S`,
  TERMINFO: `${HERE}/share/terminfo`
}

/**
 * The files of the X server, by their path below `x11/`, or undefined where `folder` holds none.
 * @returns {[string, Buffer][] | undefined}
 */
export function runtime (/** @type {string} */ folder) {
  if (!existsSync(join(folder, 'bin/Xwayland')) || !existsSync(join(folder, 'bin/xsession'))) return undefined
  return walk(folder).files.map((file) => [file, readFileSync(join(folder, file))])
}
