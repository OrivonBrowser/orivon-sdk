// The manifest file and its root: what is wrong with the file as text and with the fields every manifest has.
import { PACKAGE_NAME_RULE, counted, orList, shown } from './shared.ts'

export const manifestMissing = (site: string, file: string): string => `is missing: the manifest is read from ${site}/${file}`
export const manifestUnreadable = (reason: string): string => `cannot be read: ${reason}`
export const manifestSyntax = (line: number, column: number, reason: string): string => `is not valid JSON, at line ${String(line)} column ${String(column)}: ${reason}`
export const jsonEnd = 'the text ends before the value is complete'
export const jsonUnexpected = (char: string): string => `unexpected ${JSON.stringify(char)}`
export const manifestNotObject = (got: unknown): string => `manifest must be a JSON object, got ${shown(got)}`

export const apiVersion = (got: unknown): string => `orivonApiVersion must be exactly 0, got ${shown(got)}`
export const required = (path: string): string => `${path} is required`
export const mustBeString = (path: string, got: unknown): string => `${path} must be a string, got ${shown(got)}`
export const idNotPackage = (got: string): string => `id must be a package name (${PACKAGE_NAME_RULE}), got ${shown(got)}`
export const idStartsOrivon = (got: string): string => `id must not start with "orivon.", which Orivon keeps for what it ships: ${shown(got)}`
export const idLength = (length: number, max: number): string => `id must be 1-${String(max)} characters, got ${String(length)}`
export const ID_UNSAFE = 'id contains an unsafe character (a control code, bidi override or zero-width character)'
export const ID_BLANK = 'id must contain a non-whitespace character'
export const idSurrogate = (got: string): string => `id contains an unpaired UTF-16 surrogate: ${shown(got)}`
export const idTooLong = (length: number, max: number): string => `id is ${String(length)} characters, past the ${String(max)} allowed`
export const nameEmpty = (got: string): string => `name must contain a non-whitespace character, got ${shown(got)}`
export const versionNotSemver = (got: string): string => `version does not parse as orderable semver: ${shown(got)}`
export const capabilitiesNotObject = (got: unknown, path = 'capabilities'): string => `${path} must be an object, got ${shown(got)}`
export const capabilityValue = (path: string, got: unknown, right: string): string => `${path} is ${JSON.stringify(got)}, which Orivon refuses the whole manifest for when it loads the site: ${right}`
export const capabilityKeyUnknown = (path: string, accepted: readonly string[], target: string): string => `${path} is not a key ${target} reads there (${accepted.length === 0 ? 'it reads none' : `it reads ${orList(accepted)}`}): it refuses the whole manifest`
export const capabilityKeysNotRecorded = (target: string): string => `capabilities: ${target} was synced before the keys it reads inside capabilities were recorded, so none is checked: check against a later Orivon with --target`
/** A `"*"` in a list of ports a site listens or binds on, which the browser refuses the whole manifest for: only a port or a range names one. */
export const bindPortWildcard = (path: string, kind: 'listen' | 'bind'): string =>
  `${path} is "*", and a ${kind} takes a port or a range of ports, never "*": Orivon refuses the whole manifest for it, so write the ports the site ${kind}s on, such as "8080" or "6660-6699"`
/** A host of a connect or a send with a `*` anywhere but the whole first label, written once: `suggestion` is the pattern that reaches every name under a domain. */
export const hostStarMisplaced = (path: string, pattern: string, suggestion: string): string =>
  `${path} is ${shown(pattern)}, and a "*" in a host is only the whole first label, written once, as in "*.example.com": Orivon refuses the whole manifest for any other, so write ${shown(suggestion)}, which reaches every name under its domain, or name each host in full`
/** A `*.` over a public suffix, which every site under it shares: `example` is a pattern over a domain of the person's own below it. */
export const hostPublicSuffix = (path: string, pattern: string, suffix: string, example: string): string =>
  `${path} is ${shown(pattern)}, and ${shown(suffix)} is a public suffix, shared by every site under it: Orivon refuses the whole manifest for a "*." over one, so write the domain you reach, such as ${shown(example)}, or name each host in full`
/** A `*.` over an address, which has no names under it. */
export const hostAddressAfterStar = (path: string, pattern: string, address: string, port: string): string =>
  `${path} is ${shown(pattern)}, and "*." goes before a domain name, not an address: Orivon refuses the whole manifest for it, so write the address itself, ${shown(`${address}:${port}`)}`
/** A `*.` over a name of one label or none. */
export const hostOneLabelAfterStar = (path: string, pattern: string, rest: string): string =>
  `${path} is ${shown(pattern)}, and the name after "*." needs two labels or more, as in "*.example.com", where ${shown(rest)} has fewer: Orivon refuses the whole manifest for it, so name each host in full`
/** A `*.` over text that is not a domain name, such as a label that starts with a hyphen or holds a space. */
export const hostNotANameAfterStar = (path: string, pattern: string, rest: string): string =>
  `${path} is ${shown(pattern)}, and "*." goes before a domain name, which ${shown(rest)} is not: Orivon refuses the whole manifest for it, so write a domain name such as "*.example.com", or name each host in full`
export const notAFile = (field: string, value: string): string => `${field} names ${shown(value)}, which is not a file in the site folder`
export const mustBeArray = (path: string, got: unknown): string => `${path} must be an array, got ${shown(got)}`
export const mustNotBeEmpty = (path: string): string => `${path} must not be empty when present -- omit the field instead`
export const assetReserved = (at: string, value: string): string => `${at} names a reserved path the loader fetches on its own, never as an asset: ${shown(value)}`
export const assetDuplicates = (at: string, of: string, value: string): string => `${at} duplicates ${of}: ${shown(value)}`
export const assetUnlisted = (path: string): string => `${path} is in the site folder but not in assets: run orivon-sdk hash`
export const assetUnlistedMore = (count: number): string => `${counted(count, 'more file')} ${count === 1 ? 'is' : 'are'} in the site folder but not in assets: run orivon-sdk hash`
export const tooMany = (path: string, count: number, max: number): string => `${path} has ${String(count)} entries, more than the ${String(max)} allowed: the whole field is ignored`
export const notStandardCode = (at: string, got: unknown): string => `${at} is not a standard code (NAME_MAJOR_MINOR[_PROFILE][@definer]): ${shown(got)}`
export const unknownRootField = (key: string, target: string): string => `${shown(key)} is not a member of the manifest ${target} reads: it ignores the field`
export const pathNotRelative = (field: string, value: string): string => `${field} must be a path relative to the site folder, without a leading slash: ${shown(value)}`
export const pathIsUrl = (field: string, value: string): string => `${field} must not be an absolute URL or use a URL scheme: ${shown(value)}`
export const pathUnsafe = (field: string, value: string): string => `${field} is not a safe relative path (no "..", "\\" or empty part): ${shown(value)}`
