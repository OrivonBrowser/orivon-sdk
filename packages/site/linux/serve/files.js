// @ts-check
// The files of the folder that "files" names, as the program will see them, and the fonts fontconfig reads.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const APP = '/orivon/app'
export const MOST_FILES = 20000
export const MOST_BYTES = 4 * 1024 * 1024 * 1024
/** A file past this is served in pieces, so that a read in the middle fetches only what it meets. */
export const PIECED_ABOVE = 8 * 1024 * 1024
export const PIECE_BYTES = 4 * 1024 * 1024
/** Every file's time: the same at every build, so that what a program caches by time (fontconfig) stays good. */
export const FILE_TIME = Date.UTC(2020, 0, 1)
/** Where a project keeps the list `orivon-sdk linux record` writes: what a start opens, fetched ahead. */
export const AHEAD_FILE = 'orivon-files-ahead.txt'

/** A part of a path that a site's files cannot hold: hidden ones, and what some system refuses. */
const unheld = (/** @type {string} */ part) => part.startsWith('.') || /[<>:"|?*\\\u0000-\u001f]/.test(part) || /[. ]$/.test(part)

/**
 * The files below `folder`, by path from it with "/". `left` are the ones no site can hold.
 * @returns {{ files: string[], left: string[], bytes: number, over: 'count' | 'bytes' | undefined }}
 */
export function walk (/** @type {string} */ folder) {
  const found = /** @type {string[]} */ ([])
  const left = /** @type {string[]} */ ([])
  let bytes = 0
  /** @type {'count' | 'bytes' | undefined} */
  let over
  const visit = (/** @type {string} */ below) => {
    for (const entry of readdirSync(join(folder, below), { withFileTypes: true })) {
      if (over !== undefined) return
      const path = below === '' ? entry.name : `${below}/${entry.name}`
      if (unheld(entry.name)) { left.push(path); continue }
      // A link to a file is that file; a link to a folder is left, so that no link can lead round for ever.
      if (entry.isDirectory()) { visit(path); continue }
      const at = join(folder, path)
      if (!existsSync(at) || !statSync(at).isFile()) { left.push(path); continue }
      bytes += statSync(at).size
      found.push(path)
      if (found.length > MOST_FILES) over = 'count'
      else if (bytes > MOST_BYTES) over = 'bytes'
    }
  }
  visit('')
  return { files: found.sort(), left, bytes, over }
}

/** A module or a script may be run: the program host cannot look before the file is fetched. */
const runs = (/** @type {Uint8Array} */ b) => (b[0] === 0 && b[1] === 0x61 && b[2] === 0x73 && b[3] === 0x6d) || (b[0] === 0x23 && b[1] === 0x21)

const sha256 = (/** @type {Uint8Array} */ bytes) => createHash('sha256').update(bytes).digest('hex')

/**
 * What the site serves of a file, each asset named by its sum, and how app.json lists it: with its size, so that it is
 * there for the program at once and fetched when it is opened.
 * @returns {{ entry: object, assets: [string, Uint8Array][] }}
 */
export function served (/** @type {string} */ path, /** @type {Uint8Array} */ content, /** @type {string} */ address) {
  const sum = sha256(content)
  const base = { path, sha256: sum, size: content.length, mtime: FILE_TIME, ...(runs(content) ? { executable: true } : {}) }
  if (content.length <= PIECED_ABOVE) return { entry: { ...base, url: `${address}data/${sum}` }, assets: [[`data/${sum}`, content]] }
  /** @type {[string, Uint8Array][]} */
  const assets = []
  const parts = []
  for (let at = 0; at < content.length; at += PIECE_BYTES) {
    const part = content.subarray(at, at + PIECE_BYTES)
    const of = sha256(part)
    assets.push([`data/${of}`, part])
    parts.push({ url: `${address}data/${of}`, sha256: of })
  }
  return { entry: { ...base, pieces: { size: PIECE_BYTES, parts } }, assets }
}

/** What app.json lists of a file that lies in a pack, and of a pack. */
export const inPack = (/** @type {string} */ path, /** @type {Uint8Array} */ content, /** @type {string} */ pack, /** @type {number} */ offset) =>
  ({ path, sha256: sha256(content), size: content.length, mtime: FILE_TIME, ...(runs(content) ? { executable: true } : {}), in: { pack, offset } })

/** The lines of the list that name files the program has: `path` or `path#piece`, each once, in the order given. */
export function aheadList (/** @type {string} */ text, /** @type {Set<string>} */ paths) {
  const listed = /** @type {Set<string>} */ (new Set())
  for (const line of text.split('\n')) {
    const entry = line.trim()
    if (entry !== '' && paths.has(entry.replace(/#\d+$/, ''))) listed.add(entry)
  }
  return [...listed]
}

// Regular, bold, italic and bold italic of both faces: a terminal or a toolkit that finds no bold face draws plain text.
export const FONTS = ['Sans', 'SansMono'].flatMap((face) => ['', '-Bold', '-Oblique', '-BoldOblique'].map((style) => `DejaVu${face}${style}.ttf`))
// A name no rule knows is answered by whichever font fontconfig lists first, which may be a serif the site added. So
// "Sans", GTK's own default, and "Sans Serif", Qt's, are aliased, and any other unknown name ends in sans-serif.
/** Where the program sees the fonts and the cache of them: the paths libs/fc-cache.sh makes a cache for. */
export const FONT_DIR = '/usr/share/fonts'
export const CACHE_DIR = '/var/cache/fontconfig'

export const CONFIG = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <dir>${FONT_DIR}</dir>
  <cachedir>${CACHE_DIR}</cachedir>
  <cachedir>/tmp/fontconfig</cachedir>
  <!-- The program host has a DejaVu Sans of its own here: listed once, from the faces above. -->
  <selectfont><rejectfont><glob>${FONT_DIR}/truetype/dejavu/DejaVuSans.ttf</glob></rejectfont></selectfont>
  <match target="pattern">${['sans-serif', 'serif', 'monospace'].map((name) => `<test qual="all" name="family" compare="not_eq"><string>${name}</string></test>`).join('')}<edit name="family" mode="append_last"><string>sans-serif</string></edit></match>
${[['sans-serif', 'DejaVu Sans'], ['sans', 'DejaVu Sans'], ['Sans Serif', 'DejaVu Sans'], ['serif', 'DejaVu Sans'], ['monospace', 'DejaVu Sans Mono']]
    .map(([name, family]) => `  <alias binding="same"><family>${name}</family><prefer><family>${family}</family></prefer></alias>`).join('\n')}
</fontconfig>
`

/** Whether the program holds GTK, which compiles a keymap of its own before the display's arrives and stops without one. */
export const asksForKeyboard = (/** @type {Buffer} */ program) => program.includes('GTK_THEME')

/** The keyboard data below `place` by path, or undefined where it holds none. */
export function keyboard (/** @type {string} */ place) {
  if (!existsSync(join(place, 'rules/evdev'))) return undefined
  return new Map(walk(place).files.filter((file) => /^(compat|keycodes|rules|symbols|types)\//.test(file)).map((file) => [file, readFileSync(join(place, file))]))
}

/** What libxkbcommon reads to find the Compose table of the person's locale. A locale without one of its own uses English. */
export const COMPOSE_FILES = ['compose.dir', 'locale.alias', 'en_US.UTF-8/Compose']

/** Whether the program composes keys itself (Qt): it names the variable that points at a Compose file. */
export const asksForCompose = (/** @type {Buffer} */ program) => program.includes('XCOMPOSEFILE')

/** The Compose data below `place` by path, or undefined where it holds none. */
export function compose (/** @type {string} */ place) {
  return !COMPOSE_FILES.every((name) => existsSync(join(place, name))) ? undefined : new Map(COMPOSE_FILES.map((name) => [name, readFileSync(join(place, name))]))
}

/** Whether the program holds fontconfig, which names the file it reads its settings from. */
export const asksForFonts = (/** @type {Buffer} */ program) => program.includes('fonts.conf')

/** The fonts below `place`, their settings and fontconfig's cache of them by name, or undefined. */
export function fonts (/** @type {string} */ place) {
  if (!FONTS.every((name) => existsSync(join(place, name)))) return undefined
  const made = new Map([['fonts.conf', Buffer.from(CONFIG)], ...FONTS.map((name) => /** @type {[string, Buffer]} */ ([name, readFileSync(join(place, name))]))])
  const cache = join(place, 'cache')
  if (existsSync(cache)) for (const name of readdirSync(cache)) made.set(`cache/${name}`, readFileSync(join(cache, name)))
  return made
}

/** Whether the program holds libxkbcommon, which makes no context, and so reads no key, where its data folder is missing. */
export const asksForKeyboardFolder = (/** @type {Buffer} */ program) => program.includes('XKB_CONFIG_ROOT') || program.includes('share/X11/xkb')

/** The keymap comes from the display, so the folder only has to be there. */
export const KEYBOARD = /** @type {const} */ (['usr/share/X11/xkb/README', 'the display gives the keymap\n'])
