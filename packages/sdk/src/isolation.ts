// The two headers of an isolated site. Orivon sends them with every file of a published site whose manifest says
// `crossOriginIsolated`, and with the documents alone of one it reads from a server, where an isolated page refuses a
// Worker whose script came without them. So each server of the SDK sends them with every answer of such a site, in place
// of what a framework's server said for these two names.
import type { OutgoingHttpHeaders, ServerResponse } from 'node:http'
import { isFields } from './findings.ts'

const HEADERS: ReadonlyArray<readonly [string, string]> = [['cross-origin-opener-policy', 'same-origin'], ['cross-origin-embedder-policy', 'credentialless']]
const NAMES: ReadonlySet<string> = new Set(HEADERS.map(([name]) => name))

/** A manifest as a server holds it: its bytes, or what they parse to. */
export type ServedManifest = () => Buffer | object | undefined

function isolated (manifest: ServedManifest): boolean {
  try {
    const held = manifest()
    const parsed: unknown = Buffer.isBuffer(held) ? JSON.parse(held.toString('utf8')) : held
    return isFields(parsed) && parsed['crossOriginIsolated'] === true
  } catch {
    return false
  }
}

/** `headers`, in either shape `writeHead` takes, with the two of an isolated site. */
function withIsolation (headers: OutgoingHttpHeaders | readonly string[] | undefined): OutgoingHttpHeaders | string[] {
  if (Array.isArray(headers)) {
    const flat = headers as readonly string[]
    return [...flat.filter((_, at) => !NAMES.has(String(flat[at - (at % 2)]).toLowerCase())), ...HEADERS.flat()]
  }
  const kept = Object.entries((headers ?? {}) as OutgoingHttpHeaders).filter(([name]) => !NAMES.has(name.toLowerCase()))
  return Object.fromEntries([...kept, ...HEADERS])
}

/** Has `res` answer with the two headers where the manifest, read as the answer is written, isolates the site. */
export function isolate (res: ServerResponse, manifest: ServedManifest): void {
  const writeHead = res.writeHead.bind(res) as (status: number, message: string | undefined, headers: unknown) => ServerResponse
  res.writeHead = ((status: number, ...rest: unknown[]): ServerResponse => {
    const message = typeof rest[0] === 'string' ? rest[0] : undefined
    const headers = (typeof rest[0] === 'string' ? rest[1] : rest[0]) as OutgoingHttpHeaders | string[] | undefined
    return writeHead(status, message, isolated(manifest) ? withIsolation(headers) : headers)
  }) as ServerResponse['writeHead']
}
