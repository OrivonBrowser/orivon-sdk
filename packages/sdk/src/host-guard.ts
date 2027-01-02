// Who a server on loopback answers: a request addressed to `127.0.0.1`, `localhost` or `[::1]`, and no other name, and a request
// from another site's page only when it opens a page. The server of `preview` and the proxy of `dev` hold what a developer is
// working on, and a page of another site, whether its name has been pointed at this computer or it sends the request as it
// is, would otherwise read or probe it through them; each says so in its own words.

export interface Refusal {
  /** What is said once in a log for each distinct value. */
  key: string
  sentence: string
}

/** What a refusal says: of a request with the host it names, of one that names none, and of one from another site's page that is not the opening of a page. */
export interface HostWords {
  foreign: (host: string) => string
  none: string
  /** `mode` is the fetch mode the request names, or nothing when it names none. */
  crossSite: (mode: string) => string
}

/** `127.0.0.1`, `localhost` or `[::1]`, in any letter case, with or without a port. `localhost.` is refused: a name that is not these three, spelled as another. */
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i

/** Every value a header of this name has, as written once per line and once per comma, trimmed and in lower case. */
function valuesOf (rawHeaders: readonly string[], name: string): string[] {
  const values: string[] = []
  for (let at = 0; at + 1 < rawHeaders.length; at += 2) {
    if ((rawHeaders[at] ?? '').toLowerCase() !== name) continue
    for (const value of (rawHeaders[at + 1] ?? '').split(',')) if (value.trim() !== '') values.push(value.trim().toLowerCase())
  }
  return values
}

/** A request addressed to anything but a loopback name, with no Host, or with two, is refused: a second one would be the one a server behind it read. */
export function hostRefusal (rawHeaders: readonly string[], say: Pick<HostWords, 'foreign' | 'none'>): Refusal | undefined {
  const hosts: string[] = []
  for (let at = 0; at + 1 < rawHeaders.length; at += 2) if ((rawHeaders[at] ?? '').toLowerCase() === 'host') hosts.push(rawHeaders[at + 1] ?? '')
  if (hosts.length === 0) return { key: 'host:', sentence: say.none }
  if (hosts.length === 1 && LOOPBACK_HOST.test(hosts[0] ?? '')) return undefined
  const host = hosts.join(', ')
  return { key: `host:${host}`, sentence: say.foreign(host) }
}

/**
 * Who the browser says a request is from, by `Sec-Fetch-Site`: `another` is a page of another site (`cross-site`, in any of its lines or values);
 * `own` is the page of the site the request goes to, or the person (`same-origin`, `none`); `near` is everything else, a page on another port of this
 * computer (`same-site`) and a client that says nothing, which only a browser's own header could tell apart from the first.
 */
export type Asker = 'own' | 'near' | 'another'

export function askerOf (rawHeaders: readonly string[]): Asker {
  const sites = valuesOf(rawHeaders, 'sec-fetch-site')
  if (sites.includes('cross-site')) return 'another'
  return sites.length > 0 && sites.every((site) => site === 'same-origin' || site === 'none') ? 'own' : 'near'
}

/** Whether the browser says a request is from a page of another site: `Sec-Fetch-Site` names `cross-site`, in any of its lines or values. */
export const fromAnotherSite = (rawHeaders: readonly string[]): boolean => askerOf(rawHeaders) === 'another'

/** The shim's runtime script as a build names it: `runtime.` and the hash of its bytes, in `orivon-electron/`. */
const VIEW_RUNTIME = /^\/orivon-electron\/runtime\.[0-9a-f]{8}\.js$/

/** A script `build` takes out of a frame's `data:` page, named by the hash of its text (`bundle/page-data-frame.ts`). */
const FRAME_SCRIPT = /^\/(?:[^?#]*\/)?frame\.[0-9a-f]{12}\.js$/

/** The method and the address of a request, as a server's own request object names them. */
export interface Asked {
  method?: string | undefined
  url?: string | undefined
}

/**
 * Whether a request is the one a frame with no origin of its own makes for a script it may have: an Electron app's view of a `data:`
 * address for its runtime script, or a frame that was a `data:` address in the page for a script moved out of it. The browser calls
 * such a request another site's, and sends it no Origin and no Referer. Another site can send the same, so this lets through those
 * files and no other, each named by a hash of its bytes: the shim's runtime is the same for every app built with that shim, and a
 * frame's script can be named only by who holds its text already. A script request hands its page nothing to read.
 */
function asksFramedScript (rawHeaders: readonly string[], asked: Asked): boolean {
  const only = (name: string, value: string): boolean => {
    const values = valuesOf(rawHeaders, name)
    return values.length > 0 && values.every((one) => one === value)
  }
  const named = rawHeaders.some((name, at) => at % 2 === 0 && (name.toLowerCase() === 'origin' || name.toLowerCase() === 'referer'))
  return (asked.method === 'GET' || asked.method === 'HEAD') && (VIEW_RUNTIME.test(asked.url ?? '') || FRAME_SCRIPT.test(asked.url ?? '')) &&
    only('sec-fetch-mode', 'no-cors') && only('sec-fetch-dest', 'script') && !named
}

/**
 * What a request is refused for, by its Host first: then, when the browser says the request is from another site (`Sec-Fetch-Site`),
 * for anything but the opening of a page (`Sec-Fetch-Mode: navigate`), which is what a link of another site starts, and for the scripts
 * a frame of no origin asks for (`asksFramedScript`, which reads `asked`). A request that says nothing of where it comes from, as a tool's or an old
 * browser's, and one from the page's own origin or site, are answered.
 */
export function requestRefusal (rawHeaders: readonly string[], say: HostWords, asked: Asked = {}): Refusal | undefined {
  const refusal = hostRefusal(rawHeaders, say)
  if (refusal !== undefined) return refusal
  if (!fromAnotherSite(rawHeaders) || asksFramedScript(rawHeaders, asked)) return undefined
  const modes = valuesOf(rawHeaders, 'sec-fetch-mode')
  if (modes.length > 0 && modes.every((mode) => mode === 'navigate')) return undefined
  const mode = modes.join(', ')
  return { key: `cross-site:${mode}`, sentence: say.crossSite(mode) }
}
