// One integration of the manifest, and the Orivon the checks are made against: the rules `check` reads an entry by, and the hints it gives.
import { orList, shown } from './shared.ts'
import { PROJECT_FILE } from './project.ts'

export const entryNotObject = (at: string, got: unknown): string => `${at} must be an object, got ${shown(got)}`
export const typeMissing = (at: string, got: unknown): string => `${at}.type is required and must be a string, got ${shown(got)}`
export const typeUnknownEverywhere = (at: string, type: string, known: readonly string[]): string => `${at}.type ${shown(type)} is no integration type of any Orivon this SDK knows (${known.join(', ')})`
export const typeUnknownToTarget = (at: string, type: string, target: string): string => `${at}: type ${shown(type)} is not one ${target} knows: it skips the entry`
export const unknownField = (at: string, key: string): string => `${at} has an unrecognised field: ${shown(key)}; the browser skips an entry with one`
export const fieldNewerThanTarget = (at: string, key: string, target: string): string => `${at}.${key} is a field ${target} does not know: the browser ignores it`
export const mustBeOneOf = (path: string, values: readonly string[], got: unknown): string => `${path} must be ${orList(values)}, got ${shown(got)}`
export const idGrammar = (at: string, max: number | undefined, got: unknown): string => `${at}.id must be lower-case letters, digits and hyphens, starting with a letter${max === undefined ? '' : `, at most ${String(max)} characters`}: ${shown(got)}`
export const idRepeats = (at: string, got: string): string => `${at}.id repeats an earlier entry: ${shown(got)}`
export const nameTooLong = (at: string, length: number, max: number): string => `${at}: name is ${String(length)} characters, past the ${String(max)} allowed: skipped`
export const listRepeats = (path: string, got: string): string => `${path} lists ${shown(got)} twice`
export const hashFormat = (at: string, key: string, got: unknown): string => `${at}.${key} must be 64 lower-case hexadecimal digits, got ${shown(got)}`
export const hashDiffers = (at: string, file: string, actual: string): string => `${at}.hash is not the SHA-256 of ${shown(file)}: run orivon-sdk hash, or set it to ${actual}`
export const standardModuleRefused = (at: string, refusal: string): string => `${at}: ${refusal}`
export const hashMissing = (at: string, file: string): string => `${at}.hash is missing for ${shown(file)}: run orivon-sdk hash`
export const hashNeedsModule = (at: string, key: string): string => `${at}.hash needs the ${key} it is the hash of`
export const moduleNeedsHash = (at: string, key: string): string => `${at}.hash is required with ${key}: a module is run by its hash, which orivon-sdk hash writes`
export const componentNeedsModule = (at: string): string => `${at}.module is required when hosting is "component"`
export const exportNeedsModule = (at: string): string => `${at}.export needs the module that exports it`
export const iconTooBig = (at: string, bytes: number, max: number): string => `${at}.icon is ${String(bytes)} bytes, past the ${String(max)} allowed`
export const iconNotImage = (at: string): string => `${at}.icon is not a PNG, WebP, ICO or SVG file by its first bytes: the browser draws the type's own mark instead`
export const mustBeTrue = (path: string, got: unknown): string => `${path} must be true when present, got ${shown(got)}`
export const mustBeBoolean = (path: string, got: unknown): string => `${path} must be true or false, got ${shown(got)}`
export const usesRepeats = (at: string, code: string): string => `${at}.code repeats an earlier use: ${shown(code)}`
export const usesNotObject = (at: string, got: unknown): string => `${at} must be an object, got ${shown(got)}`
export const usesWhy = (at: string, got: unknown): string => `${at}.why is required, one line the install question shows: got ${shown(got)}`
export const codeNotOfficial = (at: string, code: string): string => `${at} ${shown(code)} is not a code Orivon ships and no standard entry of this manifest defines it`
export const codeDefinedElsewhere = (at: string, code: string, definer: string): string => `${at} ${shown(code)} is defined by ${definer}, not by this manifest: the person needs that standard installed`
export const codeOfOtherKind = (at: string, code: string, kind: string, type: string): string => `${at} ${shown(code)} is a code of kind ${shown(kind)}, which a ${type} integration does not provide`
export const codeAnsweredByCore = (at: string, code: string, type: string): string => `${at} ${shown(code)} is answered by the browser itself: a ${type} integration cannot provide it`
/** A namespace that no one holds, which the messages and the scaffold's prompt give as the example. */
export const NAMESPACE_EXAMPLE = '.acme'
export const namespaceGrammar = (at: string, got: unknown): string => `${at} must be a dot and a lower-case label such as ${shown(NAMESPACE_EXAMPLE)}, or "*" for every other name, got ${shown(got)}`
export const namespaceReserved = (at: string, got: string): string => `${at} ${shown(got)} is a name no resolver may claim: the browser keeps it for special use`
export const namespaceCountry = (at: string, got: string): string => `${at} ${shown(got)} is a name no resolver may claim: a two-letter label ISO 3166-1 holds is a country's own`
export const namespaceUnroutable = (at: string, got: string): string => `${at} ${shown(got)} is not a name Orivon can route: it starts with a letter, holds only letters, digits and hyphens, and does not end in a hyphen`
export const namespaceEngineFirst = (at: string, got: string): string =>
  `${at} ${shown(got)} ${got === '*' ? 'covers every other name, which' : 'is a name that'} the internet's DNS answers: the browser puts a resolver of it below its own engine row, where it is never asked until the person moves it above`
export const schemeGrammar = (at: string, rule: string, got: unknown): string => `${at} must be ${rule}, got ${shown(got)}`
export const schemeReserved = (at: string, got: string): string => `${at} ${shown(got)} is a scheme the browser already means something by`
export const textLength = (path: string, max: number, length: number): string => `${path} must be 1-${String(max)} characters, got ${String(length)}`
export const httpsUrlLength = (max: number): string => `must be 1 to ${String(max)} characters`
export const HTTPS_URL_UNSAFE = 'must not contain whitespace or an unsafe character (a control code, bidi override or zero-width character)'
export const HTTPS_URL_NOT_ABSOLUTE = 'is not an absolute URL'
export const HTTPS_URL_SCHEME = 'must be an https: URL written with "https://"'
export const HTTPS_URL_CREDENTIALS = 'must not carry a user name or password'
export const httpsUrlRefused = (at: string, reason: string, got: string): string => `${at} ${reason}: ${shown(got)}`
export const searchUrlPlaceholder = (at: string, placeholder: string, got: string): string => `${at}.url must carry the query exactly once, as ${placeholder}: ${shown(got)}`
export const SEARCH_URL_SCHEME = 'must start with https:// or with the lower-case scheme of an address Orivon opens, which is not one the browser keeps for itself'
export const searchUrlOnce = (placeholder: string): string => `must carry the query exactly once, as ${placeholder}`
export const SEARCH_URL_QUERY_IN_HOST = 'must not carry the query in the host: a typed search must never choose which server is contacted'
export const SEARCH_URL_NO_HOST = 'must name a host'
export const searchKeywordGrammar = (at: string, max: number, got: unknown): string => `${at}.keyword must be 1-${String(max)} letters, digits, dots, underscores or hyphens, got ${shown(got)}`
export const endpointNotOrigin = (at: string, got: string): string => `${at}.endpoint must be the address of a server alone on the default port, such as https://host, got ${shown(got)}`
export const addressRefused = (at: string, got: string): string => `${at} must be an ipfs:// address, an ENS name or an https: URL, got ${shown(got)}`
export const feedNotContentAddressed = (at: string, got: string, refusal: string): string => `${at}.feed is ${shown(got)}, which the install refuses: ${refusal}`
const IPFS_ADD = (version: 0 | 1): string => `ipfs add${version === 1 ? ' --cid-version 1' : ''}`
export const feedStale = (at: string, got: string, version: 0 | 1, files: readonly { path: string, cid: string }[]): string => {
  const [only] = files
  const held = only !== undefined && files.length === 1 ? `${only.path}, the feed file of this folder, is ipfs://${only.cid}` : `no feed file of this folder is that: ${files.map((file) => `${file.path} is ipfs://${file.cid}`).join(', ')}`
  return `${at}.feed is ${shown(got)}, and ${held}, as ${IPFS_ADD(version)} prints it: set feed to the one you publish, then run orivon-sdk hash`
}
export const placeholderAddress = (at: string, got: string, use: string): string => `${at} is ${shown(got)}, an address that is a placeholder: set it to ${use}`
export const PLACEHOLDER_USE: Readonly<Record<string, string>> = {
  url: "your engine's search address",
  suggest: "your engine's suggestions address, or delete suggest",
  endpoint: 'the server that answers for your data source',
  address: 'where your provider publishes its verdicts'
}
export const scoreWrongBucket = (at: string, got: string, bucket: string, belongs: string, path: string): string =>
  `${at}.id ${shown(got)} is filed in bucket ${bucket}, and a client asks bucket ${belongs} for it: move the verdict to ${path}`
export const supportNotObject = (got: unknown): string => `support must be an object, got ${shown(got)}`
export const SUPPORT_NEEDS_ISSUES = 'support.issues is required when support is present'
export const textUnsafe = (path: string): string => `${path} contains an unsafe character (a control code, bidi override or zero-width character)`
export const textBlank = (path: string): string => `${path} must contain a non-whitespace character`
export const networkMemberRefused = (field: string, member: string, type: string, members: readonly string[]): string =>
  `${field}.${member} is refused: a ${type} integration may declare no network member (${members.join(', ')})`
export const accountMediaRefused = (field: string): string => `${field}.media is refused: an account integration may ask for the camera, and has no microphone or screen`
export const libraryHasNoGrants = (at: string): string => `${at} is a library, which has no grants of its own: it declares none of uses, capabilities and background`
export const tunnelNeedsTcp = (at: string): string => `${at}.kinds must include "tcp": a tunnel carries the browser's own traffic over it`
export const SCHEME_RULE_PROTOCOL = 'a lower-case letter, then lower-case letters and digits, at most 31 characters in all'
export const SCHEME_RULE_LINK = 'a lower-case letter, then lower-case letters, digits, "+", "." or "-"'

export const hostingNotRun = (at: string, type: string, hosting: string, runs: readonly string[], target: string): string =>
  `${at}: ${target} does not run a ${type} integration hosted as "${hosting}"${runs.length === 0 ? ' (it runs none of that type)' : ` (it runs ${orList(runs)})`}`
export const codeUnknownToTarget = (at: string, code: string, target: string): string => `${at} ${shown(code)} is a code ${target} does not have, and no standard entry of this manifest defines it`

export const hintMayReach = (at: string, id: string, type: string): string =>
  `${at} (${id}) is a ${type}, which can reach servers of its own: a provider rates one that relies on a server at Level 3 at most, and check cannot tell whether yours does`
export const hintNoGit = (): string => `${PROJECT_FILE} has no listing.git: a provider reads the source from it, and an integration with none is rated Level 1 at most`
export const hintReachesNothing = (at: string, id: string): string => `${at} (${id}) reaches no server of its own: it is eligible for Level 4`
export const HINT_NOT_A_RATING = 'These hints are not a rating: the level comes from a Web3 Score provider\'s own file, and the integration\'s declaration is never read for it. With no rating the integration reads "Integration not rated".'
