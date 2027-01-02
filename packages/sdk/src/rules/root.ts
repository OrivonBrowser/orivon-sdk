// The rules of the manifest root: its own members, the files it lists and how many declarations it carries. Each rule
// is one small function of the context; a member that is absent is the shape's finding (integration-shape.ts), so a
// rule here reads only what is there.
import { parseStandardCode } from 'orivon-standards'
import { integrationLimit, packageLimit } from '../compat.ts'
import { isBundled } from '../bundle/walk.ts'
import { problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { DDOC_PATH, MANIFEST_PATH, fileName } from '../site.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'
import { capabilitiesRule, capabilityValuesRule } from './capabilities.ts'
import { httpsUrlRejection } from './https-url.ts'
import { pathFindings } from './paths.ts'
import { scoreFilesRule } from './score-files.ts'

/** The grammar of a package name's labels, and the label counts that stand in for `PACKAGE_LIMITS` when the targeted Orivon's entry was synced before the contracts held it. */
const PACKAGE_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/
const MIN_LABELS = 2
const MAX_LABELS = 8
/**
 * A version as the browser orders it (`parseVersion`, `src/broker/policy/version-order.ts` in Orivon): numbers of up to 9
 * digits between dots, as many as written, then a semver pre-release and build, each part of which is not empty.
 */
const VERSION = /^\d{1,9}(?:\.\d{1,9})*(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/
const MAX_UNLISTED_SHOWN = 20
/** What the browser's manifest reader holds an `id` to when it is no package name (`MAX_ID_LENGTH` and `UNPAIRED_SURROGATE` of its reader, which the compatibility table does not record). */
const ID_MAX_LENGTH = 255
const UNPAIRED_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

export function apiVersionRule (ctx: Context): Finding[] {
  const value = ctx.manifest['orivonApiVersion']
  return value === undefined || value === 0 ? [] : [problem(MANIFEST_PATH, words.apiVersion(value))]
}

/** The first thing the browser's reader refuses in an `id` that names no package: its length, an unsafe character, no visible character, an unpaired surrogate. */
function plainIdProblem (ctx: Context, id: string): string | undefined {
  const unsafe = ctx.target.unsafeTextPattern
  if (id.length < 1 || id.length > ID_MAX_LENGTH) return words.idLength(id.length, ID_MAX_LENGTH)
  if (unsafe !== undefined && new RegExp(unsafe).test(id)) return words.ID_UNSAFE
  if (id.trim().length === 0) return words.ID_BLANK
  return UNPAIRED_SURROGATE.test(id) ? words.idSurrogate(id) : undefined
}

/** The `id` is a package name when the manifest has a `package` block or integrations, which the install names the package after; otherwise it is the text the browser takes. */
export function idRule (ctx: Context): Finding[] {
  const id = ctx.manifest['id']
  if (id === undefined) return []
  if (typeof id !== 'string') return [problem(MANIFEST_PATH, words.mustBeString('id', id))]
  if (ctx.manifest['package'] === undefined && ctx.manifest['integrations'] === undefined) {
    const why = plainIdProblem(ctx, id)
    return why === undefined ? [] : [problem(MANIFEST_PATH, why)]
  }
  const labels = id.split('.')
  const fewest = packageLimit(ctx.target, 'nameMinLabels') ?? MIN_LABELS
  const most = packageLimit(ctx.target, 'nameMaxLabels') ?? MAX_LABELS
  if (labels.length < fewest || labels.length > most || !labels.every((label) => PACKAGE_LABEL.test(label))) return [problem(MANIFEST_PATH, words.idNotPackage(id))]
  const found: Finding[] = []
  if (id.startsWith('orivon.')) found.push(problem(MANIFEST_PATH, words.idStartsOrivon(id)))
  const max = packageLimit(ctx.target, 'nameLength')
  if (max !== undefined && id.length > max) found.push(problem(MANIFEST_PATH, words.idTooLong(id.length, max)))
  return found
}

export function nameRule (ctx: Context): Finding[] {
  const name = ctx.manifest['name']
  if (name === undefined) return []
  if (typeof name !== 'string') return [problem(MANIFEST_PATH, words.mustBeString('name', name))]
  return name.trim() === '' ? [problem(MANIFEST_PATH, words.nameEmpty(name))] : []
}

export function versionRule (ctx: Context): Finding[] {
  const version = ctx.manifest['version']
  if (version === undefined) return []
  if (typeof version !== 'string') return [problem(MANIFEST_PATH, words.mustBeString('version', version))]
  return VERSION.test(version.trim()) ? [] : [problem(MANIFEST_PATH, words.versionNotSemver(version))]
}

export function entryRule (ctx: Context): Finding[] {
  const entry = ctx.manifest['entry']
  return entry === undefined ? [] : pathFindings(ctx.site, 'entry', entry)
}

/** `support`, when present, is an object whose `issues` is one https address, as the manifest reader holds it (`readSupport`); the browser refuses the whole manifest otherwise. */
export function supportRule (ctx: Context): Finding[] {
  const support = ctx.manifest['support']
  const https = ctx.target.httpsUrlRule
  if (support === undefined || ctx.target.supportIssuesRule !== true || https === undefined) return []
  if (typeof support !== 'object' || support === null || Array.isArray(support)) return [problem(MANIFEST_PATH, words.supportNotObject(support))]
  const issues = (support as Record<string, unknown>)['issues']
  if (issues === undefined) return [problem(MANIFEST_PATH, words.SUPPORT_NEEDS_ISSUES)]
  if (typeof issues !== 'string') return [problem(MANIFEST_PATH, words.mustBeString('support.issues', issues))]
  const reason = httpsUrlRejection(issues, https.maxLength, ctx.target.unsafeTextPattern)
  return reason === undefined ? [] : [problem(MANIFEST_PATH, words.httpsUrlRefused('support.issues', reason, issues))]
}

export function assetsRule (ctx: Context): Finding[] {
  const assets = ctx.manifest['assets']
  if (assets === undefined) return []
  if (!Array.isArray(assets)) return [problem(MANIFEST_PATH, words.mustBeArray('assets', assets))]
  if (assets.length === 0) return [problem(MANIFEST_PATH, words.mustNotBeEmpty('assets'))]
  const entry = ctx.manifest['entry']
  const entryName = typeof entry === 'string' ? fileName(entry) ?? entry : undefined
  const reserved = [MANIFEST_PATH, DDOC_PATH]
  const seen = new Map<string, number>()
  return assets.flatMap((asset: unknown, index): Finding[] => {
    const at = `assets[${String(index)}]`
    const found = pathFindings(ctx.site, at, asset)
    if (typeof asset !== 'string') return found
    const name = fileName(asset) ?? asset
    const earlier = seen.get(name)
    seen.set(name, earlier ?? index)
    if (reserved.includes(name)) found.push(problem(MANIFEST_PATH, words.assetReserved(at, asset)))
    if (name === entryName) found.push(problem(MANIFEST_PATH, words.assetDuplicates(at, 'entry', asset)))
    if (earlier !== undefined) found.push(problem(MANIFEST_PATH, words.assetDuplicates(at, `assets[${String(earlier)}]`, asset)))
    return found
  })
}

/** A warning for each file of the folder that the manifest does not list: the browser fetches only what is listed. Dot-files are left out, as `hash` leaves them out. */
export function unlistedAssetsRule (ctx: Context): Finding[] {
  const entry = ctx.manifest['entry']
  const assets = ctx.manifest['assets']
  const listed = new Set<unknown>([MANIFEST_PATH, DDOC_PATH, entry, ...(Array.isArray(assets) ? assets : [])].map((path) => (typeof path === 'string' ? fileName(path) ?? path : path)))
  const unlisted = ctx.site.files().filter((file) => isBundled(file) && !listed.has(file))
  const shownFiles = unlisted.slice(0, MAX_UNLISTED_SHOWN).map((file) => warning(MANIFEST_PATH, words.assetUnlisted(file)))
  return unlisted.length > MAX_UNLISTED_SHOWN ? [...shownFiles, warning(MANIFEST_PATH, words.assetUnlistedMore(unlisted.length - MAX_UNLISTED_SHOWN))] : shownFiles
}

/** `integrations`, `standards` and `widgets` are lists of bounded length, and every standard code is well formed. */
export function declarationCountsRule (ctx: Context): Finding[] {
  const found: Finding[] = []
  const lists: [string, 'declarations' | 'standards' | 'widgets'][] = [['integrations', 'declarations'], ['standards', 'standards'], ['widgets', 'widgets']]
  for (const [field, limit] of lists) {
    const value = ctx.manifest[field]
    if (value === undefined) continue
    const max = integrationLimit(ctx.target, limit)
    if (!Array.isArray(value)) found.push(problem(MANIFEST_PATH, words.mustBeArray(field, value)))
    else if (value.length === 0) found.push(problem(MANIFEST_PATH, words.mustNotBeEmpty(field)))
    else if (max !== undefined && value.length > max) found.push(problem(MANIFEST_PATH, words.tooMany(field, value.length, max)))
  }
  const standards = ctx.manifest['standards']
  if (Array.isArray(standards)) {
    standards.forEach((code: unknown, index) => {
      if (typeof code !== 'string' || parseStandardCode(code) === null) found.push(problem(MANIFEST_PATH, words.notStandardCode(`standards[${String(index)}]`, code)))
    })
  }
  return found
}

export const ROOT_RULES: readonly ((ctx: Context) => Finding[])[] = [
  apiVersionRule, idRule, nameRule, versionRule, entryRule, capabilitiesRule, capabilityValuesRule, supportRule, assetsRule, unlistedAssetsRule, declarationCountsRule, scoreFilesRule
]
