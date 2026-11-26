// `hash` and `pack`: the bundle, the files it holds, and what keeps a folder out of one.
import { counted, shown } from './shared.ts'
import { ORIVON_CARD_HASH_LABEL } from './folder.ts'

/** The line `hash` ends with: the card's own label and hash, as the Unpacked card of the browser reads them, then the files and the bytes the bundle hash covers. */
export const hashLine = (bundleHash: string, files: number, bytes: number): string => `${ORIVON_CARD_HASH_LABEL} ${bundleHash} · ${counted(files, 'file')} · ${counted(bytes, 'byte')}`
export const hashWrote = (file: string): string => `wrote ${file}`
export const manifestKeepsChanging = (attempts: number): string => `the manifest changed on disk each of the ${String(attempts)} times it was read, so nothing was written: stop editing it, then run the command again`
export const assetsStale = 'assets is not the list of files the site folder holds, as orivon-sdk hash writes it: run orivon-sdk hash'
export const ddocMissing = 'is missing: run orivon-sdk hash'
export const ddocStale = 'does not match the files of the site folder: run orivon-sdk hash'
export const entryNotBundled = (value: string): string => `entry names ${shown(value)}, which the bundle leaves out: a file or folder whose name starts with a dot is skipped, except .well-known/`
export const bundleRefused = (reason: string): string => `the files cannot be hashed as a bundle: ${reason}`
export const outInsideSite = (out: string, site: string): string => `out is ${shown(out)}, inside the site folder ${shown(site)}: the bundle would hold its own output. Set out to a folder beside the site`
export const walkUnreadable = (reason: string): string => `cannot be read: ${reason}`
export const walkSymlink = 'is a symbolic link, which a static host serves as its target or not at all: copy the file it points to into the site folder'
export const walkSpecial = 'is neither a file nor a folder, which a static host cannot serve'
export const walkFolder = (name: string): string => `is a folder named ${shown(name)}, which a bundle never holds: a build writes it beside the site folder, not inside it`
export const walkNoCanonical = (reason: string): string => `has a name the browser refuses on every platform: ${reason}`
export const NAME_RULES = 'control characters, "\\", ":", "|", a name ending in a dot or a space and the Windows device names (CON, PRN, AUX, NUL, COM1-9, LPT1-9) are refused'
export const notCanonicalPath = (path: string): string => `not a valid canonical path: ${shown(path)} (${NAME_RULES})`
export const rewrittenByUrlParser = 'a tab, newline, backslash or trailing space in it is rewritten by a URL parser, so a request would name another file'
/** A name with each character that is not plain ASCII written as its code point, so two names that look alike read differently. */
export const withCodePoints = (name: string): string => name.replace(/[^\u0020-\u007e]/gu, (char) => `<U+${(char.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')}>`)
export const walkCollision = (other: string, own: string): string => {
  const alike = /[^\u0020-\u007e]/u.test(`${other}${own}`)
  return `paths collide under percent-decoding/case/Unicode folding with ${shown(alike ? withCodePoints(other) : other)}${alike ? `, while this name is ${shown(withCodePoints(own))}` : ''} -- this bundle cannot have one identity across platforms`
}
export const limitEntries = (count: number, max: number): string => `bundle exceeds MAX_BUNDLE_ENTRIES (${String(count)} > ${String(max)})`
const mebibytes = (bytes: number): string => `${String(bytes / 1024 / 1024)} MiB`
export const limitAsset = (path: string, bytes: number, max: number): string => `asset exceeds MAX_ASSET_BYTES (${String(bytes)} > ${String(max)} bytes, ${mebibytes(max)}): ${shown(path)}`
export const limitBundle = (bytes: number, max: number): string => `bundle exceeds MAX_BUNDLE_BYTES (${String(bytes)} > ${String(max)} bytes, ${mebibytes(max)})`
export const manifestTooBig = (bytes: number, max: number): string => `manifest exceeds ${String(max)} bytes: it is ${String(bytes)} with the assets[] orivon-sdk hash writes, and the browser refuses a larger one`
export const packNeedsHash = 'pack packs what hash declared and the site folder differs from it: run orivon-sdk hash first'
/** The line `pack` and `listing` print when `check` finds problems in the project, before they write anything. */
export const checkFirst = (count: number, command: string): string =>
  `orivon-sdk check finds ${counted(count, 'problem')} in this project, which the browser refuses: run orivon-sdk check and fix ${count === 1 ? 'it' : 'them'}, then run ${command} again`
export const packName = (id: string, version: string): string => `id ${shown(id)} and version ${shown(version)} name the CAR file: use letters, digits and . _ + - only`
export const packCarLine = (path: string, files: number, blocks: number, bytes: number): string => `car ${path} · ${counted(files, 'file')} · ${counted(blocks, 'block')} · ${counted(bytes, 'byte')}`
export const packCid = (cid: string): string => `CID ${cid}`
export const packPkgHash = (bundleHash: string): string => `pkg-hash ${bundleHash}`
export const cannotWrite = (path: string, reason: string): string => `cannot write ${path}: ${reason}`
export const KEEP_REMINDER = 'Keep this bundle pinned where it stays reachable: the Store hides a listing whose files it cannot fetch.'
export const kuboAgrees = (cid: string): string => `Kubo agrees: ${cid}`
export const kuboDiffers = (kubo: string, ours: string): string => `Kubo computes ${kubo} for the site folder and this SDK ${ours}: do not publish either until the difference is understood`
export const kuboMissing = '--kubo: ipfs is not on the PATH, so the CID was not cross-checked'
export const kuboFailed = (reason: string): string => `--kubo: ipfs could not hash the site folder: ${reason}`
export const kuboExit = (command: string, status: number | null): string => `ipfs ${command} exited ${String(status)}`
export const kuboNoCid = (printed: string): string => `it printed ${shown(printed)}, which is no CID`
