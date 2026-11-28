// What `preview` prints: what it is and what it is not, a line for each request, and the problems that stop it. The
// sentences of a response body are here too: nothing else in src/ holds one.
import { withCodePoints } from './bundle.ts'
import { LOOPBACK_NAMES, shown } from './shared.ts'

/** The first line: the folder, the address and the Orivon whose way of answering a path the files of this package were taken from. */
export const previewServing = (site: string, address: string, orivon: string): string => `Serving ${site} at ${address} the way ${orivon} answers an installed site`
export const previewOpen = 'Open that address in Orivon. Ctrl+C stops it.'
/** What it is not: the three things an installed site has that a served folder does not. */
export const previewNot = 'It answers paths and nothing more: it does not pin a copy of the site, run an update, or send the policy header that Orivon adds itself to a loopback address that holds a grant.'

/** Why the file answered is not the one the path names: the root, a route with no file (a navigation), a folder's own index.html, or an address moved (the root to an entry in a folder, a folder to its closing slash). */
export const previewWhyRoot = 'the entry'
export const previewWhyRoute = 'the entry: no file at this path'
export const previewWhyFolder = 'the folder\'s own index.html'
export const previewWhyMoved = 'the entry is in a folder: the address moves there'
export const previewWhyFolderMoved = 'a folder: the address moves to the one with a closing slash'

const MOST = 100

/**
 * A request target as one line shows it, here and in the log of `dev`: cut at 100 characters with their total, and anything but printable ASCII
 * written as its code point, so a request cannot write to the terminal.
 */
export const requestTarget = (target: string): string => withCodePoints(target.length > MOST ? `${target.slice(0, MOST)}...(${String(target.length)} chars)` : target)

/** `GET /about/  200  about/index.html (why)`: the request, what answered it, and why when it is not the file the path names. A refusal names no file. */
export const previewRequest = (method: string, target: string, status: number, file?: string, why?: string): string =>
  `${method} ${requestTarget(target)}  ${String(status)}${file === undefined ? '' : `  ${file}`}${why === undefined ? '' : ` (${why})`}`

/**
 * What a 404 for a file below a folder means when the site holds that file nearer the root: a page answered at an address of more than one part
 * (a route such as /inbox/42) that names its own files relative to itself asks for them below that address, where the site holds none, and nothing
 * shows. Said once a run, after the line of the request, with the file the site does hold.
 */
export const previewRelativeFiles = (file: string): string =>
  `note: the file asked for is not in the site, but ${withCodePoints(file)} is. A page answered at an address of more than one part (a route such as /inbox/42) that writes its own files relative to itself asks for them below that address, where the site holds none, and shows nothing. Write the page's own files from the root (/${withCodePoints(file)}); docs/site-routing.md says more`

/**
 * The same, when the file is one `build` wrote (a moved script, a file of the visitor page) in a project with a `build`: the developer wrote none of it, so it
 * says why the file is relative and what makes `build` write it from the root, and never tells them to rewrite it. Where no `build` ran the files are the
 * developer's, and the note above is the one said.
 */
export const previewRelativeBuilt = (file: string): string =>
  `note: the file asked for is not in the site, but ${withCodePoints(file)} is, and build wrote it: build writes its files relative to the page when the page's own scripts and style sheets are relative or it loads none. A page answered at an address of more than one part (a route such as /inbox/42) asks for a relative file below that address, where the site holds none, and shows nothing. With the page's own files written from the root, or <base href="/"> as the first thing in <head>, build writes its files from the root; docs/site-routing.md says more`

/** The body of a refusal, as the browser words its own. */
export const previewDenied = (reason: string): string => `Orivon: ${reason}`
export const previewGone = 'the file is no longer in the site folder'
export const previewLinked = 'the file is now a symbolic link, which the folder held none of when it was read'
export const previewOutside = 'the file is no longer inside the site folder'

export const previewPortInUse = (port: number): string =>
  `port ${String(port)} on 127.0.0.1 is in use, so nothing was started: stop what holds it, or give another with --port (Orivon keeps a site's grant for its address, so a changed port asks again)`
export const previewPortInvalid = (got: string): string => `--port is ${shown(got)}, which is not a whole number from 1024 to 65535`
export const previewListenFailed = (port: number, reason: string): string => `cannot listen on 127.0.0.1:${String(port)}: ${reason}`

const ANSWERS_ONLY = `preview answers only requests addressed to ${LOOPBACK_NAMES}`

/** What a request addressed to another name is told, and the line printed for it: the folder is a site that is not published, which a page of another site whose name has been pointed at this computer must not read through the server. */
export const previewForeignHost = (host: string): string =>
  `refused a request addressed to ${shown(host)}: ${ANSWERS_ONLY}, so a page of another site whose name has been pointed at this computer cannot read a site that is not published yet through it`
export const previewNoHost = `refused a request that names no host: ${ANSWERS_ONLY}`
/** `mode` is the fetch mode the request names, empty when it names none. */
export const previewCrossSite = (mode: string): string =>
  `refused a request from a page of another site that was not opening a page (${mode === '' ? 'it names no fetch mode' : `its fetch mode is ${shown(mode)}`}): preview answers a page of another site only when it opens a page, so nothing else that page sends reaches a site that is not published yet`
