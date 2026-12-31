// @ts-check
// Every sentence the site's build says to a developer.

export const NAME = 'linux'
const SHAPE = '"linux": { "program": "program/app.wasm", "args": [], "files": "program/share" }'

/** @param {unknown} value */
export const shown = (value) => {
  const text = JSON.stringify(value) ?? String(value)
  return text.length > 100 ? `${text.slice(0, 100)}...` : text
}

const plural = (/** @type {number} */ count, /** @type {string} */ noun) => `${count} ${noun}${count === 1 ? '' : 's'}`

/** @param {string} key */
export const unknownOption = (key) => `the "linux" block knows "program", "args", "files", "env", "alone", "microphone" and "build", and not ${shown(key)}`
/** @param {string} name */
export const envName = (name) => `"linux.env" names ${shown(name)}, which is no name of an environment variable (letters, digits and _, not starting with a digit)`
/** @param {string[]} names */
export const envTaken = (names) => `"linux.env" sets ${names.join(', ')}, which the page sets itself: yours is used`
/** @param {string[]} over */
export const overLimits = (over) => `the site is past what Orivon holds: ${over.join('; ')}. Point "linux.files" at a smaller folder`
/** @param {{ count: number, bytes: number, large: boolean, most: { MAX_ASSETS: number } }} site @param {number} packs @param {number} inPacks */
export const siteSize = (site, packs, inPacks) =>
  `linux: the site holds ${site.count} of ${site.most.MAX_ASSETS} files, ${(site.bytes / 1024 / 1024).toFixed(1)} MiB in all` +
  (packs === 0 ? '' : `; ${inPacks} small files are in ${plural(packs, 'pack')}`) +
  (site.large ? '. An Orivon up to 0.2.0 runs a site past 512 MiB from the network each time and keeps nothing of it; a later one keeps it' : '')
export const noProgram = `orivon.json names no program to open: write ${SHAPE}, "program" being a .wasm built with Orivon's C library, or let "orivon-sdk build" make it from the project's build files`
/** @param {string} name @param {string} want @param {unknown} got */
export const shape = (name, want, got) => `"linux.${name}" must be ${want}, got ${shown(got)}`
/** @param {string} name @param {string} path */
export const outside = (name, path) => `"linux.${name}" is ${shown(path)}, which leads outside the folder that holds orivon.json`
/** @param {string} path */
export const programMissing = (path) => `is not there: build the program first ("linux.program" names the .wasm that is served, here ${shown(path)})`
export const notWasm = 'is not a WebAssembly program: "linux.program" names the .wasm that Orivon\'s C compiler writes, not the Linux executable of the same source'
export const notWasix = 'is a WebAssembly module for plain WASI, with no sockets and no shared memory, so it cannot open a window: compile it with Orivon\'s C library (the wasix target)'
export const unchecked = 'is a WebAssembly module that cannot be read here, so it is not checked'
/** @param {string} what */
export const noRuntime = (what) => `the data this program needs (${what}) is not in the downloaded runtime: run "npx orivon-sdk linux setup" again`
/** @param {string} path */
export const filesMissing = (path) => `is not a folder: "linux.files" names the folder the program reads its data from, here ${shown(path)}`
export const tooMany = (/** @type {number} */ most) => `holds more than ${most} files, which is more than a site may carry: point "linux.files" at a smaller folder`
export const tooBig = (/** @type {string} */ what, /** @type {number} */ most) => `${what} is larger than ${Math.round(most / 1024 / 1024)} MiB, which is more than a build reads into memory`
export const leftOut = (/** @type {number} */ count, /** @type {string} */ first) => `${count} file${count === 1 ? '' : 's'} whose name a site cannot hold (${first}) ${count === 1 ? 'is' : 'are'} left out`
export const plainServer = `this site asks Orivon for nothing, so a server on this computer that sends no isolation headers leaves it dead: try it with "orivon-sdk preview" or "dev", which send them`
/** @param {string} name @param {number} bytes @param {number} files @param {boolean} fonts */
export const served = (name, bytes, files, fonts) =>
  `linux: ${name}, ${(bytes / 1024 / 1024).toFixed(1)} MiB${files === 0 ? '' : `, ${plural(files, 'file')}`}${fonts ? ', DejaVu Sans and Mono for fontconfig' : ''}`
/** @param {number} files @param {number} bytes @param {number} ahead */
export const later = (files, bytes, ahead) =>
  `linux: at once, the program; when it opens ${files === 1 ? 'it' : 'them'}, ${plural(files, 'file')}, ${(bytes / 1024 / 1024).toFixed(1)} MiB` +
  (ahead === 0 ? ' (run "orivon-sdk linux record <address of the built site>" to have what a start opens fetched ahead)' : `, ${ahead} of them or their pieces fetched ahead`)
/** @param {string[]} flags */
export const unlinkedGl = (flags) => `the program opens a graphics library by name while running and none is linked into it, so it is told "it loads no shared library": link ${flags.join(' ')} (in a CMake or Makefile build, add ${flags.length === 1 ? 'it' : 'them'} to the libraries of the program), even where it calls no function of them`
export const microphone = 'the program records sound, so the site asks for the microphone ("media.microphone")'
