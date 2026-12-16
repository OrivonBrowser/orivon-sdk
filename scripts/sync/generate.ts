// The generated files from the files the sync copied, as bytes in a map keyed
// by repository path. The sync calls it with the plan it is about to write and
// check:synced with what is on disk, so a difference between the two is a
// hand edit and nothing else.
import { COMPAT_INPUTS_DIR } from './manifest.ts'
import { ENGINE_RULE_SOURCE, HTTPS_URL_SOURCE, INSTALL_PLAN, INTEGRATION_TYPES_SOURCE, INTEGRATION_VALUES_SOURCE, ISO_CODES, MANIFEST_LOADER, MANIFEST_PARSER, PROTOCOL_SOURCE, REACH_TABLES, RESERVED_NAMES, SYNCED_CANONICAL_PATH, readEngineFirstRule } from './compat-sources.ts'
import { CATALOGUE_FEED_SOURCE, PIN_SOURCE, PROVIDER_CHECKS_SOURCE, RUN_REFUSALS_SOURCE, SCORE_CLIENT_SOURCE, SCORE_PROVIDER_SOURCE } from './compat-data-rules.ts'
import { FAILURE_LOG_SOURCE, UNPACKED_ORIGIN_SOURCE } from './compat-unpacked-host.ts'
import { CSP_SOURCE } from './compat-page-policy.ts'
import { RESERVED_PORTS_SOURCE } from './compat-reserved-ports.ts'
import { CAPABILITY_SOURCES, readCapabilitiesShape } from './compat-capabilities.ts'
import { INTEGRATION_CAPABILITIES_SOURCE } from './compat-integration-capabilities.ts'
import { MANIFEST_SCHEMA_FILE, generateManifestSchema } from './gen-manifest-schema.ts'
import { COMPAT_FILE, generateCompat, parseCompat } from './gen-compat.ts'
import { CODES_FILE, generateCodeTypes, OFFICIAL_DIR, parseModule } from './gen-code-types.ts'
import { shortSha } from './source-file.ts'
import { SyncError } from './sync-error.ts'

export const GENERATED_FILES = [CODES_FILE, COMPAT_FILE, MANIFEST_SCHEMA_FILE] as const

const CONTRACTS_DIR = 'packages/contracts/src/'

export interface GeneratedFile {
  path: string
  text: string
}

export interface GenerateMeta {
  commit: string
  orivonVersion: string | null
  published: boolean
  syncedAt: string
  /** Whether the commit has Unpacked integrations: only a checkout of Orivon can say, so a rebuild with none keeps what the compat entry of the commit recorded. */
  developerMode?: boolean
  /** The version Orivon's package.json pins the public suffix package to: only a checkout of Orivon can say, so a rebuild with none keeps what the compat entry of the commit recorded. */
  publicSuffixVersion?: string
}

/** Where the sync records the Orivon source `from` of `commit`, as `COMPAT_INPUTS_DIR` says. */
export function compatInputPath (commit: string, from: string): string {
  return `${COMPAT_INPUTS_DIR}${shortSha(commit)}/${from.split('/').pop() ?? from}`
}

function textsUnder (files: ReadonlyMap<string, Buffer>, directory: string, extension: string): { path: string, text: string }[] {
  return [...files.keys()].filter((path) => path.startsWith(directory) && !path.slice(directory.length).includes('/') && path.endsWith(extension)).sort()
    .map((path) => ({ path, text: (files.get(path) as Buffer).toString('utf8') }))
}

function recorded (files: ReadonlyMap<string, Buffer>, commit: string, from: string): string {
  const bytes = files.get(compatInputPath(commit, from))
  if (bytes === undefined) throw new SyncError(`${compatInputPath(commit, from)} is missing: it is Orivon's ${from} at ${commit}, which the compatibility table is read from; run npm run sync`)
  return bytes.toString('utf8')
}

function canonicalPathText (files: ReadonlyMap<string, Buffer>): string {
  const bytes = files.get(SYNCED_CANONICAL_PATH)
  if (bytes === undefined) throw new SyncError(`${SYNCED_CANONICAL_PATH} is missing: the manifest's size limit is worked out from the bundle limit it holds; run npm run sync`)
  return bytes.toString('utf8')
}

/** The package the recorded `isEngineFirstNamespace` asks, whose pinned version the sync reads in Orivon's package.json. */
export function publicSuffixPackage (files: ReadonlyMap<string, Buffer>, commit: string): string {
  return readEngineFirstRule(recorded(files, commit, ENGINE_RULE_SOURCE)).package
}

/** Whether Unpacked integrations are there: what the sync read in Orivon, else what the compat entry of the commit already says. */
function developerModeOf (meta: GenerateMeta, previousCompat: string | undefined): boolean {
  if (meta.developerMode !== undefined) return meta.developerMode
  const held = previousCompat === undefined ? undefined : parseCompat(previousCompat).find((entry) => entry.commit === meta.commit)
  return held?.developerMode ?? false
}

/** The version the public suffix package is pinned to: what the sync read in Orivon, else what the compat entry of the commit already says. */
function publicSuffixVersionOf (meta: GenerateMeta, previousCompat: string | undefined): string {
  if (meta.publicSuffixVersion !== undefined) return meta.publicSuffixVersion
  const held = previousCompat === undefined ? undefined : parseCompat(previousCompat).find((entry) => entry.commit === meta.commit)
  if (held?.publicSuffixList === undefined) throw new SyncError(`${COMPAT_FILE} does not say which version of its public suffix package Orivon pins at ${meta.commit}, and no Orivon checkout was given to read it from: run npm run sync -- <orivon checkout> --commit <sha>`)
  return held.publicSuffixList.version
}

/** codes.ts, compat.json and the manifest's schema for `meta.commit`; `previousCompat` is the compat.json now on disk, if any. */
export function generate (files: ReadonlyMap<string, Buffer>, meta: GenerateMeta, previousCompat: string | undefined): GeneratedFile[] {
  const modules = textsUnder(files, OFFICIAL_DIR, '.json').map((file) => parseModule(file.text, file.path))
  if (modules.length === 0) throw new SyncError(`${OFFICIAL_DIR} holds no module: the generators have nothing to read`)
  const contracts = textsUnder(files, CONTRACTS_DIR, '.ts')
  const capabilitySources = Object.fromEntries(CAPABILITY_SOURCES.map((path) => [path, recorded(files, meta.commit, path)]))
  const compat = generateCompat({
    ...meta,
    contracts,
    installPlan: recorded(files, meta.commit, INSTALL_PLAN),
    manifestLoader: recorded(files, meta.commit, MANIFEST_LOADER),
    reservedNames: recorded(files, meta.commit, RESERVED_NAMES),
    isoCodes: recorded(files, meta.commit, ISO_CODES),
    manifestParser: recorded(files, meta.commit, MANIFEST_PARSER),
    canonicalPath: canonicalPathText(files),
    reachTables: recorded(files, meta.commit, REACH_TABLES),
    protocolSource: recorded(files, meta.commit, PROTOCOL_SOURCE),
    engineRuleSource: recorded(files, meta.commit, ENGINE_RULE_SOURCE),
    capabilitySources,
    httpsUrlSource: recorded(files, meta.commit, HTTPS_URL_SOURCE),
    integrationTypesSource: recorded(files, meta.commit, INTEGRATION_TYPES_SOURCE),
    integrationValuesSource: recorded(files, meta.commit, INTEGRATION_VALUES_SOURCE),
    integrationCapabilitiesSource: recorded(files, meta.commit, INTEGRATION_CAPABILITIES_SOURCE),
    pinSource: recorded(files, meta.commit, PIN_SOURCE),
    catalogueFeedSource: recorded(files, meta.commit, CATALOGUE_FEED_SOURCE),
    providerChecksSource: recorded(files, meta.commit, PROVIDER_CHECKS_SOURCE),
    runRefusalsSource: recorded(files, meta.commit, RUN_REFUSALS_SOURCE),
    scoreClientSource: recorded(files, meta.commit, SCORE_CLIENT_SOURCE),
    scoreProviderSource: recorded(files, meta.commit, SCORE_PROVIDER_SOURCE),
    unpackedOriginSource: recorded(files, meta.commit, UNPACKED_ORIGIN_SOURCE),
    failureLogSource: recorded(files, meta.commit, FAILURE_LOG_SOURCE),
    cspSource: recorded(files, meta.commit, CSP_SOURCE),
    reservedPortsSource: recorded(files, meta.commit, RESERVED_PORTS_SOURCE),
    publicSuffixVersion: publicSuffixVersionOf(meta, previousCompat),
    developerMode: developerModeOf(meta, previousCompat),
    officialCodes: modules.map((module) => module.code)
  }, previousCompat)
  return [
    { path: CODES_FILE, text: generateCodeTypes(modules) },
    { path: COMPAT_FILE, text: compat },
    { path: MANIFEST_SCHEMA_FILE, text: generateManifestSchema(contracts, readCapabilitiesShape(capabilitySources, contracts)) }
  ]
}
