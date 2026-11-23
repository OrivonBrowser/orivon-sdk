// Every sentence the command line prints is here, and nothing else in src/ holds a sentence. The words are the
// browser's own where the browser has them (its manifest loader and its install plan), so a developer reads the
// same refusal in the terminal that the browser would give. A path argument such as `integrations[0]` says where.

/** A value as a message shows it: a string quoted and cut at 100 characters, anything else by its kind. */
export function shown (value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value.length > 100 ? `${value.slice(0, 100)}...(${String(value.length)} chars)` : value)
  if (value === undefined) return 'undefined'
  if (typeof value === 'number' && !Number.isFinite(value)) return String(value)
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return JSON.stringify(value)
  if (Array.isArray(value)) return `an array of length ${String(value.length)}`
  if (typeof value === 'object') return 'an object'
  return `a ${typeof value}`
}

/** `"a", "b" or "c"`. */
export function orList (items: readonly string[]): string {
  const quoted = items.map((item) => JSON.stringify(item))
  return quoted.length < 2 ? quoted.join('') : `${quoted.slice(0, -1).join(', ')} or ${quoted.at(-1) ?? ''}`
}

const list = (items: readonly string[], none: string): string => (items.length === 0 ? none : items.join(', '))

/** `1 file`, `2 files`: the count and its noun, which takes an `s` for any count but one. */
export const counted = (count: number, noun: string): string => `${String(count)} ${noun}${count === 1 ? '' : 's'}`

// --- the command line ---------------------------------------------------------------------------------------

/** Each command's usage and what it does, as `help` prints them; docs/cli.md carries both and a test keeps the two equal. */
export const HELP_ROWS: readonly (readonly [string, string])[] = [
  ['init <dir> --template <name> [--<question> <answer>]... [--yes]', 'write a new project from a template, hashed and ready to check; each question has a flag, --yes asks nothing'],
  ['check [--target <commit|version>] [--score-hints] [--config <path>]', 'read the manifest the way the browser does and say what it refuses'],
  ['doctor [--config <path>]', 'check this computer and this project folder'],
  ['hash [--check] [--config <path>]', 'write assets[], the hash of each module and the ddoc from the site folder; --check writes nothing and fails when any is stale'],
  ['pack [--kubo] [--config <path>]', 'write the site folder as a CAR file and print its CID and pkg-hash'],
  ['listing [--interactions-id <n>] [--config <path>]', 'write the Store listing draft for the packed bundle and say whether the Store\'s reader accepts it'],
  ['test [--live] [--code <CODE>] [--entry <id>] [--config <path>]', 'run the official vectors of each code a page integration declares, through the browser\'s own host and runner'],
  ['dev [--no-watch] [--recipe] [--config <path>]', 'keep the bundle hash fresh while the site changes, and say where to load the folder in Orivon']
]
const HELP_WIDTH = Math.max(...HELP_ROWS.map(([usage]) => usage.length)) + 3

export const HELP = [
  'usage: orivon-sdk <command> [options]',
  '',
  ...HELP_ROWS.map(([usage, what]) => `  ${usage.padEnd(HELP_WIDTH)}${what}`),
  '',
  `  ${'--version, -v'.padEnd(HELP_WIDTH)}print the SDK version and the Orivon it is synced to`,
  '',
  'exit codes: 0 nothing found, 1 problems found, 2 the command line was wrong'
].join('\n')

export const noCommand = 'no command given'
export const unknownCommand = (name: string): string => `there is no command ${shown(name)}`
export const unknownOption = (command: string, option: string): string => `${command} has no option ${option}`
export const optionNeedsValue = (option: string): string => `${option} needs a value`
export const optionTakesNoValue = (option: string): string => `${option} takes no value`
export const optionRepeated = (option: string): string => `${option} is given more than once: give it one time`
export const unexpectedArgument = (command: string, argument: string): string => `${command} takes no argument, got ${shown(argument)}`
export const missingArgument = (command: string, name: string): string => `${command} needs <${name}>`
export const unknownTarget = (wanted: string, known: readonly string[]): string => `${shown(wanted)} is no Orivon this SDK holds a compatibility entry for; known: ${known.join(', ')}`
export const usageError = (message: string): string => `usage error: ${message}`
/** The line `--version` and `-v` print: this package's version, then the Orivon it is synced to, worded as the `doctor` row words it. */
export const versionLine = (sdk: string, synced: string): string => `orivon-sdk ${sdk} · ${synced}`

// --- the project file ---------------------------------------------------------------------------------------

export const CONFIG_FILE = 'orivon-sdk.json'
export const configMissing = (): string => `is missing. orivon-sdk init writes one; by hand it is {"sdk": 1}`
export const configUnreadable = (reason: string): string => `cannot be read: ${reason}; --config takes the path of ${CONFIG_FILE}, or of the folder that holds it`
export const configSyntax = (line: number, column: number, reason: string): string => `is not valid JSON, at line ${String(line)} column ${String(column)}: ${reason}`
export const configNotObject = (got: unknown): string => `must be a JSON object, got ${shown(got)}`
export const configSdk = (got: unknown): string => `sdk must be 1, got ${shown(got)}`
export const configFolder = (key: string, got: unknown, why: string): string => `${key} must be a folder name inside the project, ${why}, got ${shown(got)}`
export const configText = (path: string, got: unknown): string => `${path} must be a non-empty string, got ${shown(got)}`
export const configExtraKey = (path: string, key: string): string => `${path.length === 0 ? '' : `${path}: `}has an unrecognised field: ${shown(key)}`
export const configListing = (got: unknown): string => `listing must be an object, got ${shown(got)}`
export const configGit = (got: unknown): string => `listing.git must be the https:// address of a repository, such as https://github.com/acme/names.git (an ssh address only warns), with no spaces and no password, got ${shown(got)}`
export const configScreenshots = (got: unknown): string => `listing.screenshots must be an array of non-empty strings, got ${shown(got)}`
export const configOrivon = (wanted: string, known: readonly string[]): string => `orivon names ${shown(wanted)}, which this SDK holds no compatibility entry for; known: ${known.join(', ')}`

// --- the manifest file --------------------------------------------------------------------------------------

export const manifestMissing = (site: string, file: string): string => `is missing: the manifest is read from ${site}/${file}`
export const manifestUnreadable = (reason: string): string => `cannot be read: ${reason}`
export const manifestSyntax = (line: number, column: number, reason: string): string => `is not valid JSON, at line ${String(line)} column ${String(column)}: ${reason}`
export const jsonEnd = 'the text ends before the value is complete'
export const jsonUnexpected = (char: string): string => `unexpected ${JSON.stringify(char)}`
export const manifestNotObject = (got: unknown): string => `manifest must be a JSON object, got ${shown(got)}`

// --- the manifest root --------------------------------------------------------------------------------------

const PACKAGE_NAME_RULE = '2 to 8 labels of lower-case letters, digits and hyphens, separated by dots, none starting or ending with a hyphen, such as com.example.names'
export const apiVersion = (got: unknown): string => `orivonApiVersion must be exactly 0, got ${shown(got)}`
export const required = (path: string): string => `${path} is required`
export const mustBeString = (path: string, got: unknown): string => `${path} must be a string, got ${shown(got)}`
export const idNotPackage = (got: string): string => `id must be a package name (${PACKAGE_NAME_RULE}), got ${shown(got)}`
export const idStartsOrivon = (got: string): string => `id must not start with "orivon.", which Orivon keeps for what it ships: ${shown(got)}`
export const idTooLong = (length: number, max: number): string => `id is ${String(length)} characters, past the ${String(max)} allowed`
export const nameEmpty = (got: string): string => `name must contain a non-whitespace character, got ${shown(got)}`
export const versionNotSemver = (got: string): string => `version does not parse as orderable semver: ${shown(got)}`
export const capabilitiesNotObject = (got: unknown): string => `capabilities must be an object, got ${shown(got)}`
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

// --- one integration ----------------------------------------------------------------------------------------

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
export const listTooLong = (path: string, count: number, max: number): string => `${path} has ${String(count)} entries, more than the ${String(max)} allowed`
export const netServerGrammar = (at: string, got: unknown): string =>
  `${at}.server must be one lower-case host name and one port, such as rpc.example.org:9545 (no wildcard, address, path or range), got ${shown(got)}`
export const netServerRepeats = (at: string, got: string): string => `${at}.server repeats an earlier need: ${shown(got)}`
export const tunnelNeedsTcp = (at: string): string => `${at}.kinds must include "tcp": a tunnel carries the browser's own traffic over it`
export const SCHEME_RULE_PROTOCOL = 'a lower-case letter, then lower-case letters and digits, at most 31 characters in all'
export const SCHEME_RULE_LINK = 'a lower-case letter, then lower-case letters, digits, "+", "." or "-"'

// --- what the targeted Orivon runs -------------------------------------------------------------------------

export const hostingNotRun = (at: string, type: string, hosting: string, runs: readonly string[], target: string): string =>
  `${at}: ${target} does not run a ${type} integration hosted as "${hosting}"${runs.length === 0 ? ' (it runs none of that type)' : ` (it runs ${orList(runs)})`}`
export const codeUnknownToTarget = (at: string, code: string, target: string): string => `${at} ${shown(code)} is a code ${target} does not have, and no standard entry of this manifest defines it`

// --- hints ----------------------------------------------------------------------------------------------------

export const hintNet = (at: string, id: string): string => `${at} (${id}) reaches servers of its own: a provider rates an integration that does at Level 3 at most`
export const hintAnyServer = (at: string, id: string): string =>
  `${at} (${id}) declares no net list, so its sockets reach any public server: a provider rates an integration that reaches servers of its own at Level 3 at most; list the servers in net to narrow it`
export const hintMayReach = (at: string, id: string, type: string): string =>
  `${at} (${id}) is a ${type}, which can reach servers of its own: a provider rates one that relies on a server at Level 3 at most, and check cannot tell whether yours does`
export const hintNoGit = (): string => `${CONFIG_FILE} has no listing.git: a provider reads the source from it, and an integration with none is rated Level 1 at most`
export const hintReachesNothing = (at: string, id: string): string => `${at} (${id}) reaches no server of its own: it is eligible for Level 4`
export const HINT_NOT_A_RATING = 'These hints are not a rating: the level comes from a Web3 Score provider\'s own file, and the integration\'s declaration is never read for it. With no rating the integration reads "Integration not rated".'

// --- loading a folder in Orivon ---------------------------------------------------------------------------

/** The words of the browser's own screens that the steps name: one edit here when a screen is renamed. */
export const ORIVON_SETTING_PATH = 'Settings > Developer'
export const ORIVON_SETTING = 'Unpacked integrations'
export const ORIVON_UNPACKED_VIEW = 'Integrations > Unpacked'
export const ORIVON_ADD_FOLDER = 'Add folder...'
export const ORIVON_RELOAD = 'Reload'
export const ORIVON_CARD_HASH_LABEL = 'Bundle'

/** What a person does in an Orivon that loads a folder, as one clause. */
export const LOAD_FOLDER = `turn on "${ORIVON_SETTING}" (${ORIVON_SETTING_PATH}), then ${ORIVON_UNPACKED_VIEW} > ${ORIVON_ADD_FOLDER}`
/** What is true of an Orivon that does not, as one clause. */
export const NO_UNPACKED = 'the targeted Orivon has no Unpacked integrations: orivon-sdk dev --recipe prints the from-source steps'

// --- the report of check ------------------------------------------------------------------------------------

export const findingLine = (finding: { level: string, file: string, what: string }): string => `${finding.level} ${finding.file}: ${finding.what}`
export const summary = (integrations: number, types: readonly string[], codes: readonly string[], problems: number, warnings: number): string =>
  `${counted(integrations, 'integration')} · ${list(types, 'no types')} · ${list(codes, 'no codes')} · ${counted(problems, 'problem')}, ${counted(warnings, 'warning')}`
/** The last line of `check`: where the install plan's own verdict is seen, in the words of whether the targeted Orivon loads a folder. */
export const closing = (developerMode: boolean): string =>
  `The browser's install plan runs more checks${developerMode ? `: ${LOAD_FOLDER}, to see its verdict` : `, and ${NO_UNPACKED}`}.`

// --- doctor ---------------------------------------------------------------------------------------------------

export const checkLine = (check: { level: string, what: string, detail: string }): string => `${check.level.padEnd(4)} ${check.what}: ${check.detail}`
export const doctorNode = 'Node'
export const doctorNodeOld = (version: string, wanted: string): string => `${version} is older than ${wanted}, which runs the SDK from source`
export const doctorNodeTypes = 'Node runs a .ts file'
export const doctorNodeTypesOk = 'type stripping works'
export const doctorNodeTypesFail = (reason: string): string => `Node 22.18 or newer runs TypeScript directly; this Node did not (${reason})`
export const doctorGit = 'git'
export const doctorGitMissing = 'not found: init, listing and the reproduce line of a listing use it'
export const doctorKubo = 'Kubo'
export const doctorKuboMissing = 'optional, not found: pack --kubo cross-checks a CID with it'
export const doctorOrivon = 'Orivon'
export const doctorOrivonMissing = 'not found: loading a folder needs it (set ORIVON_APP, put orivon on PATH, or set ORIVON_MVP_ROOT)'
export const doctorOrivonAt = (source: string, path: string): string => `${path} (from ${source})`
const SYNCED_TO = 'which this SDK is synced to'
export const doctorOrivonVersion = (at: string, version: string): string => `${at}: version ${version}`
export const doctorOrivonUnreadable = (at: string, looked: string, synced: string): string => `${at}: its version is not readable there (no ${looked}), so it cannot be compared with ${synced}, ${SYNCED_TO}`
export const doctorOrivonOlder = (at: string, version: string, synced: string): string => `${at}: version ${version} is older than ${synced}, ${SYNCED_TO}`
export const doctorOrivonNoOrder = (at: string, version: string, synced: string): string => `${at}: version ${shown(version)} cannot be ordered against ${synced}, ${SYNCED_TO}`
export const doctorOrivonNotCompared = (at: string, version: string, synced: string): string => `${at}: version ${version}; ${synced}, ${SYNCED_TO}, is no release, so the two are not compared`
export const doctorOrivonNoUnpackedFolder = (at: string, version: string, synced: string): string => `${at}: version ${version} has no src/main/unpacked/, which ${synced}, ${SYNCED_TO}, has: it is older`
export const doctorUnpacked = 'Unpacked integrations'
export const doctorUnpackedOff = 'the synced Orivon has no Unpacked integrations: dev prints the from-source steps'
export const doctorUnpackedOn = `the synced Orivon loads a folder: ${LOAD_FOLDER}`
export const doctorSynced = 'Synced Orivon'
export const doctorSyncedAt = (commit: string, version: string | null): string => (version === null ? `Orivon at ${commit.slice(0, 9)} (no release)` : `Orivon ${version} (${commit.slice(0, 9)})`)
export const doctorSyncedNone = 'the compatibility table holds no entry'
export const doctorProject = 'Project'
export const doctorNoProject = (file: string): string => `no ${file} in this folder: the checks of a project folder are skipped`
export const doctorProjectAt = (folder: string): string => folder
export const doctorRuntime = 'Vendored runtime'
export const doctorRuntimeSame = 'site/vendor/orivon-integration.js is the SDK\'s own copy'
export const doctorRuntimeDiffers = 'site/vendor/orivon-integration.js differs from the SDK\'s own copy: copy it again'
export const doctorRuntimeMissing = 'site/vendor/orivon-integration.js is not there: only a page integration needs it'
export const doctorOut = 'out folder'
export const doctorOutOk = (path: string): string => `${path} can be written`
export const doctorOutFail = (path: string, reason: string): string => `${path} cannot be written: ${reason}`
export const doctorSummary = (checks: number, warnings: number, failures: number): string => `${counted(checks, 'check')}, ${counted(warnings, 'warning')}, ${counted(failures, 'failure')}`

// --- hash and pack: the bundle ------------------------------------------------------------------------------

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

// --- test -----------------------------------------------------------------------------------------------------

export const testNoIntegrations = 'the manifest declares no integrations to test'
export const testUnknownEntry = (id: string, ids: readonly string[]): string => `${shown(id)} is no integration of the manifest, which declares ${list(ids.map((one) => shown(one)), 'none')}`
export const testUnknownCode = (code: string, codes: readonly string[]): string => `no integration to test provides ${shown(code)}; they provide ${list(codes, 'no code')}`
export const testCodeLine = (id: string, code: string, passed: number, skipped: number): string => `${id} · ${code}: ${counted(passed, 'vector')} passed, ${String(skipped)} skipped`
export const testNoStandard = (id: string, code: string): string => `${id} · ${code}: no standard of that code is held here to test it against, skipped`
export const testNoCodes = (id: string): string => `${id}: its page loads, and it provides no code to test`
export const testComponent = (id: string, developerMode: boolean): string =>
  `${id}: component, ${developerMode ? `${LOAD_FOLDER}, to test it` : `which only the browser runs, and ${NO_UNPACKED}`}`
export const testNothingToRun = (id: string, hosting: string): string => `${id}: ${hosting}, nothing to run`
export const testNoPage = (id: string): string => `${id}: it is hosted as a page and names no entry to load`
export const testTypeUnknown = (id: string, type: unknown, target: string): string => `${id}: type ${shown(type)} is not one ${target} knows, so there is nothing to run`
export const testLoadFailed = (id: string, page: string, reason: string, place: string | undefined): string => `${id}: ${page} failed to load: ${reason}${place === undefined ? '' : ` (${place})`}`
export const testRunFailed = (id: string, code: string, reason: string): string => `${id} · ${code}: the vectors could not be run: ${reason}`
export const testLog = (level: string, text: string): string => `  ${level}: ${text}`
export const testStandardRefused = (id: string, refusal: string): string => `${id}: ${refusal}`
export const testSummary = (integrations: number, codes: number, passed: number, skipped: number, failures: number): string =>
  `${counted(integrations, 'integration')} · ${counted(codes, 'code')} tested · ${counted(passed, 'vector')} passed, ${String(skipped)} skipped · ${counted(failures, 'failure')}`
export const TEST_SKIPPED_NOTE = 'Skipped vectors are the ones that need the real network, which the browser leaves out when it installs an integration (--live runs them), and the ones the browser answers itself.'

// --- dev --------------------------------------------------------------------------------------------------------

export const devHash = (bundleHash: string): string => `${ORIVON_CARD_HASH_LABEL} ${bundleHash}`
export const devSteps = (site: string): string[] => [
  `In Orivon: ${ORIVON_SETTING_PATH}, turn on "${ORIVON_SETTING}" (once).`,
  `Then ${ORIVON_UNPACKED_VIEW} > ${ORIVON_ADD_FOLDER} and choose ${site}.`,
  `The card's line "${ORIVON_CARD_HASH_LABEL} sha256:..." must show the hash above; after an edit here, press ${ORIVON_RELOAD} there.`,
  'A code you define yourself must end in @ the host the card shows while the folder is loaded; set it to your site\'s host before you publish.'
]
export const devNoUnpacked = (target: string, released: boolean): string => released
  ? `${target} has no Unpacked integrations, so it cannot load a folder: run Orivon from source with the recipe below instead.`
  : `${target} is no release, and no released Orivon runs integrations yet: run Orivon from source with the recipe below to load a folder.`
export const ORIVON_REPOSITORY = 'https://github.com/OrivonBrowser/orivon-mvp'
export const ORIVON_PORTS_REPOSITORY = 'https://github.com/OrivonBrowser/orivon-ports'
/** The folder of the ports clone's `apps/<id>/` that holds the copy of the site; the recipe names it and the steps say where to copy. */
export const RECIPE_SITE = 'site'
export const devFromSource = (id: string, site: string): string[] => [
  `1. Clone ${ORIVON_REPOSITORY} and run npm ci there.`,
  `2. In a clone of ${ORIVON_PORTS_REPOSITORY}, save the recipe as apps/${id}/recipe.json, copy ${site} to apps/${id}/${RECIPE_SITE}/ (a copy, never a link: the ports tool writes into that folder), and run: node src/cli.ts run ${id}`,
  `3. In the Orivon clone, start the browser with ORIVON_ETH_NAMES_FILE set to the out/names.json of the ports clone, run npm run dev, and open ${id}.eth.`,
  `4. After an edit, copy ${site} to apps/${id}/${RECIPE_SITE}/ again and run the command of step 2 again.`
]
export const devWatching = (site: string): string => `Watching ${site}; press Ctrl-C to stop.`
export const devNoPackageName = 'id is not a package name, so there is no last label to name the recipe after'
export const devNoPort = 'no free port between 8900 and 8999 for the recipe'
export const devWatchFailed = (reason: string): string => `cannot watch the site folder: ${reason}`

// --- listing ----------------------------------------------------------------------------------------------------

/** What each reason the Store's reader gives means for a draft, by the reason it names. */
export const LISTING_REASONS: Readonly<Record<string, string>> = {
  'too-large': 'The listing is longer than the Store reads: shorten the description, the changelog or the reproduce text.',
  'not-text': 'The listing is not UTF-8 text.',
  'not-json': 'The listing is not JSON.',
  'not-an-object': 'The listing is not an object of fields.',
  'wrong-schema': 'The schema must be orv.store.integration/1.',
  'unknown-key': 'The listing has a field the Store does not know.',
  'missing-key': 'A field the Store requires is missing: set it in the listing part of orivon-sdk.json.',
  'bad-type': 'A field is not the kind of value the Store expects.',
  'bad-length': 'A text is empty or longer than the Store shows.',
  'bad-text': 'A text holds a control, direction or zero-width character, or a space at the end of a line.',
  'bad-address': 'An address is not an ipfs://, bzz:// or ethfs: address the Store can read.',
  'no-verifiable-source': 'The Store checks pictures and downloads against their address, so each needs an ipfs://, bzz:// or ethfs: one: an https address alone is never read.',
  'mutable-download': 'The download must be an address of fixed content (ipfs:// or bzz://), never an ipns:// name.',
  'bad-hash': 'The bundle hash is not sha256: and 64 hexadecimal digits: run orivon-sdk hash and orivon-sdk pack again.',
  'bad-id': 'The interactions id is a whole number from 1.',
  'bad-package': 'The manifest id is not a package name a package may take (lower-case labels joined by dots, not starting with orivon.).',
  'bad-version': 'The manifest version is not a semantic version.',
  'bad-types': 'The manifest holds an integration of a type the Store does not know, or none.',
  'bad-grants': 'The manifest asks for a capability or standard the Store cannot list.',
  'bad-members': 'The members of the pack are not well formed.',
  'few-members': 'A pack names at least two integrations.',
  'too-many': 'There are more screenshots, members or grants than a listing holds.',
  'bad-license': 'The license is not an SPDX expression.'
}

export const LISTING_DRAFT_FILE = 'listing.draft.json'
export const PACK_FILE = 'pack.json'
const bytesText = (bytes: number): string => bytes.toLocaleString('en-US')

export const listingNoPack = 'is missing: run orivon-sdk pack first, which writes it'
export const listingPackUnreadable = (reason: string): string => `cannot be read: ${reason}`
export const listingPackShape = 'is not what orivon-sdk pack writes: run orivon-sdk pack again'
export const listingPackStale = (packed: string, now: string): string => `was written for another state of the site folder (pack: ${packed}, now: ${now}): run orivon-sdk hash and orivon-sdk pack again`
export const listingInteractionsId = (got: string): string => `--interactions-id must be a whole number from 1, got ${shown(got)}`
export const listingInteractionsDefault = 'interactionsId is 1 for now: the Store fills in the one its contract gives the listing when you publish'
export const listingPictureFile = (field: string, path: string): string => `${field} names ${shown(path)}, which is not a file in the site folder`
export const listingPictureUnreadable = (field: string, value: string): string => `${field} is neither an address (ipfs://, bzz://, ethfs: or https://) nor a file of the site folder: ${shown(value)}`
export const listingFileName = (path: string): string => `${shown(path)} is a file name the Store's publish page refuses in a bundle: rename the file`
export const listingFileNameMore = (count: number): string => `${counted(count, 'more file name')} ${count === 1 ? 'is' : 'are'} refused the same way`
const SHELL_SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/
/** `text` as one word of a shell line: itself when nothing in it is special, else in single quotes. */
const shellWord = (text: string): string => (SHELL_SAFE.test(text) ? text : `'${text.replace(/'/g, "'\\''")}'`)
/** The line that rebuilds the bundle: the tag cloned into a folder named for the package, then `hash` and `pack` inside it. */
export const listingReproduce = (git: string, version: string, folder: string, sdk: string, cid: string, bundleHash: string): string =>
  `git clone --branch ${shellWord(`v${version}`)} ${shellWord(git)} ${shellWord(folder)} && cd ${shellWord(folder)} && npx @orivon/sdk@${sdk} hash && npx @orivon/sdk@${sdk} pack  # CID ${cid}, pkg-hash ${bundleHash}`
export const gitPlaceholder = (git: string): string => `listing.git is ${shown(git)}, an address that is a placeholder: set it to the repository that holds the source, which a provider reads and the reproduce line clones`
export const gitSsh = (git: string): string => `listing.git is ${shown(git)}, an ssh address that only someone the host knows can clone: write the https:// address of the repository, which a provider reads and the reproduce line clones with no account`
export const listingWrote = (path: string, bytes: number, max: number): string => `wrote ${path} · ${bytesText(bytes)} of ${bytesText(max)} bytes`
export const listingAccepted = 'the Store\'s reader accepts it'
export const listingRefused = (reason: string, field: string): string => `the Store's reader refuses it: ${reason} (${field}): ${LISTING_REASONS[reason] ?? `The Store would not show it (${reason}).`}`
export const listingPublish = (site: string, cid: string): string => `In the Store's publish page, pick the folder ${site}/ (the page must show CID ${cid}) and paste the draft's fields.`

// --- init -------------------------------------------------------------------------------------------------------

export const initNeedsTemplate = (known: readonly string[]): string => `init needs --template <name>; the templates are ${list(known, 'none')}`
export const initUnknownTemplate = (name: string, known: readonly string[]): string => `there is no template ${shown(name)}; the templates are ${list(known, 'none')}`
export const initTemplateBroken = (name: string, reason: string): string => `the template ${name} cannot be used: ${reason}`
/** The names a folder may hold and still be empty enough for `init`: what `git init` and a placeholder leave, none of which a template writes. */
export const INIT_FOLDER_KEEPS: readonly string[] = ['.git', '.gitattributes', '.gitkeep', '.keep']
export const initDirNotEmpty = `is not an empty folder: init writes into a folder that does not exist yet or holds nothing but ${INIT_FOLDER_KEEPS.join(', ')}`
export const initAnswer = (key: string, value: string, hint: string): string => `${key} ${shown(value)} is refused: it must be ${hint}`
export const initPackageRefused = (value: string): string => `package ${shown(value)} is not a package name an integration may take: ${PACKAGE_NAME_RULE}, not starting with "orivon." or with a number`
const NAMESPACE_OPEN = `use a label of your own, such as ${shown(NAMESPACE_EXAMPLE)}`
export const initNamespaceReserved = (value: string): string => `${namespaceReserved('namespace', value)}; ${NAMESPACE_OPEN}`
export const initNamespaceUnroutable = (value: string): string => `${namespaceUnroutable('namespace', value)}; ${NAMESPACE_OPEN}`
export const initNamespaceCountry = (value: string): string => `${namespaceCountry('namespace', value)}; ${NAMESPACE_OPEN}`
export const initPrompt = (label: string, fallback: string): string => `${label} [${fallback}]: `
export const initNoAnswer = (key: string): string => `no answer for ${key}: the input ended`
export const initWrote = (dir: string, template: string, files: number): string => `wrote ${dir} from the ${template} template · ${counted(files, 'file')}`
export const initNext = (dir: string): string[] => [`Next, in ${dir}:`, '  orivon-sdk check', '  orivon-sdk test', '  orivon-sdk dev']
export const initCannotWrite = (reason: string): string => `cannot write the project: ${reason}`
export const initAnswerLine = (key: string): string => `${key} must be one line of text`
export const initFlagUnknown = (flag: string, template: string, keys: readonly string[]): string => `--${flag} answers no question of the ${template} template, which asks ${list(keys.map((key) => `--${key}`), 'nothing')}`
export const templateUnreadable = (reason: string): string => `template.json cannot be read: ${reason}`
export const templateShape = 'template.json must hold name, description, prompts, placeholders and vendor, and name must be the folder\'s'
export const templatePromptShape = 'each prompt in template.json needs a key, a label, a default and a hint, and a pattern when it has one'
export const templateUnknownPlaceholder = (path: string, key: string): string => `${path} holds {{${key}}}, which no prompt of template.json answers`
export const templateListedMissing = (path: string): string => `template.json lists ${path} among the placeholders, and no such file is in the template`
export const templateNotListed = (path: string): string => `${path} holds placeholders and template.json does not list it, so init would copy them unfilled`
export const templatePromptKeyRefused = (key: string): string => `the prompt key ${shown(key)} must be letters only, and not template or yes: it is the flag --${key} and the placeholder {{${key}}}`
export const templateDefaultRefused = (key: string, value: string): string => `the default of ${key}, ${shown(value)}, does not match its own pattern`
