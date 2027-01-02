// `orivon-sdk check`: the manifest of the site folder, read the way the browser reads it, before the browser is asked.
import { parseStandardCode } from 'orivon-standards'
import { MANIFEST_PATH, diskSite } from '../site.ts'
import type { Site } from '../site.ts'
import type { CommandSpec, Parsed } from '../args.ts'
import { findTarget, knownTargets, loadCompat } from '../compat.ts'
import type { CompatEntry } from '../compat.ts'
import { refuseStale } from '../bundle/build-record.ts'
import { largePictures } from '../bundle/visitor-pictures.ts'
import { countOf, isFields, problem, warning } from '../findings.ts'
import type { Fields, Finding } from '../findings.ts'
import { entryShapeRule, rootShapeRule, typeOf } from '../integration-shape.ts'
import { placeOf } from '../json-position.ts'
import { declaredIntegrations, readManifest } from '../manifest-read.ts'
import { NO_DETECTION, composeManifest } from '../manifest/compose.ts'
import { NO_PLUGINS, loadPlugins, pluginManifests, pluginsLine } from '../plugins/find.ts'
import { definedBy } from '../rules/codes.ts'
import { compatRules } from '../rules/compat.ts'
import type { Context, EntryContext } from '../rules/context.ts'
import { feedFileRule } from '../rules/feed-file.ts'
import { flagsRule, hashRule, iconRule, idRule, nameRule, pathsRule, usesRule } from '../rules/entry.ts'
import { pageRules } from '../rules/pages.ts'
import { placeholderRule } from '../rules/placeholder.ts'
import { reachRules } from '../rules/reach.ts'
import { ROOT_RULES } from '../rules/root.ts'
import { scoreHints } from '../rules/score-hints.ts'
import { typeRules } from '../rules/types.ts'
import { entryCapabilitiesRule } from '../rules/capabilities.ts'
import { visitorRules } from '../rules/visitor.ts'
import type { Io } from '../main.ts'
import { gateOf, projectAt, siteOf } from '../project.ts'
import type { ProjectSettings } from '../project.ts'
import { programOf } from '../terminal/settings.ts'
import * as words from '../words.ts'

export const spec: CommandSpec = { values: ['target', 'config'], switches: ['score-hints'] }

export interface CheckInput {
  manifest: Fields
  site: Site
  config: ProjectSettings
  /** Whether `build` makes the site; left out, a `build` in `config` says so. */
  built?: boolean
  entries: readonly CompatEntry[]
  target: CompatEntry
  scoreHints: boolean
}

export interface CheckResult {
  findings: Finding[]
  integrations: number
  types: string[]
  codes: string[]
}

function codesOf (manifest: Fields, entries: readonly Fields[]): string[] {
  const codes = new Set<string>()
  const add = (value: unknown): void => { if (typeof value === 'string' && parseStandardCode(value) !== null) codes.add(value) }
  if (Array.isArray(manifest['standards'])) manifest['standards'].forEach(add)
  for (const raw of entries) {
    if (Array.isArray(raw['codes'])) raw['codes'].forEach(add)
    if (Array.isArray(raw['uses'])) for (const use of raw['uses'] as unknown[]) add((use as { code?: unknown } | null)?.code)
    if (raw['type'] === 'standard') add(raw['code'])
  }
  return [...codes].sort()
}

/** The text of the site's manifest, undefined where there is none or it is not UTF-8. */
function textOf (site: Site): string | undefined {
  const bytes = site.read(MANIFEST_PATH)
  try {
    return bytes === undefined ? undefined : new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return undefined
  }
}

/** Every finding about a manifest that parsed to an object, with what the summary line counts. Pure: the files are read through `site`. */
export async function checkManifest (input: CheckInput): Promise<CheckResult> {
  const { manifest } = input
  const ctx: Context = { manifest, site: input.site, config: input.config, ...(input.built === undefined ? {} : { built: input.built }), target: input.target, entries: input.entries, definedHere: definedBy(manifest), place: placeOf(MANIFEST_PATH, () => textOf(input.site)) }
  const findings: Finding[] = [...rootShapeRule(ctx), ...ROOT_RULES.flatMap((rule) => rule(ctx)), ...pageRules(ctx)]
  const declared = declaredIntegrations(manifest)
  const seenIds = new Set<string>()
  const checked: EntryContext[] = []
  declared.forEach((raw: unknown, index) => {
    const at = `integrations[${String(index)}]`
    if (!isFields(raw)) {
      findings.push(problem(MANIFEST_PATH, words.entryNotObject(at, raw)))
      return
    }
    const { type, found } = typeOf(ctx, at, raw)
    const ec: EntryContext = { ctx, at, raw, type }
    checked.push(ec)
    findings.push(...found, ...entryShapeRule(ec), ...idRule(ec, seenIds), ...nameRule(ec), ...pathsRule(ec), ...hashRule(ec), ...iconRule(ec), ...usesRule(ec), ...flagsRule(ec), ...typeRules(ec), ...entryCapabilitiesRule(ec), ...placeholderRule(ec), ...compatRules(ec))
  })
  findings.push(...await feedFileRule(ctx, checked))
  if (input.scoreHints) findings.push(...scoreHints(ctx, checked))
  findings.push(...reachRules(ctx), ...visitorRules(ctx))
  const raws = checked.map((ec) => ec.raw)
  const types = [...new Set(raws.map((raw) => raw['type']).filter((type): type is string => typeof type === 'string'))]
  return { findings, integrations: declared.length, types, codes: codesOf(manifest, raws) }
}

/** What follows the findings of a check that read the manifest. */
interface Ending {
  result: CheckResult
  /** Whether the targeted Orivon loads a folder, which the closing line names the steps of. */
  developerMode: boolean
  /** Whether the hints were asked for, which the line saying they are no rating always follows. */
  scoreHints: boolean
}

/** `findings` as lines; with an `ending`, the line on the hints when they were asked for, the summary and the closing line. */
function report (io: Io, findings: readonly Finding[], ending?: Ending): number {
  for (const finding of findings) io.out(words.findingLine(finding))
  if (ending === undefined) return findings.some((finding) => finding.level === 'problem') ? 1 : 0
  const problems = countOf(findings, 'problem')
  if (ending.scoreHints) io.out(words.HINT_NOT_A_RATING)
  const { integrations, types, codes } = ending.result
  const warnings = countOf(findings, 'warning')
  io.out(integrations === 0 ? words.siteSummary(codes, problems, warnings) : words.summary(integrations, types, codes, problems, warnings))
  io.out(integrations === 0 ? words.SITE_CLOSING : words.closing(ending.developerMode))
  return problems > 0 ? 1 : 0
}

export async function run (parsed: Parsed, io: Io, entries: readonly CompatEntry[] = loadCompat()): Promise<number> {
  const loaded = projectAt(io.cwd, parsed.values['config'])
  const { project } = loaded
  // A program with no plugin that runs it cannot be built at all, which is said before the build that is missing.
  const unrun = project === undefined || programOf(project.settings) === undefined ? [] : (await loadPlugins(project, { mode: 'check', env: io.env })).findings.filter((finding) => finding.level === 'problem')
  if (unrun.length > 0) return report(io, unrun)
  if (refuseStale(io, parsed.values['config'])) return 1
  if (project === undefined) return report(io, loaded.findings)
  const located = siteOf(project, loaded.shown)
  if (located.site === undefined) return report(io, located.findings)
  const { settings } = project
  // What each plugin's setup says, and what it adds to the manifest. No build runs. A site with no build has nothing a plugin adds to.
  const plugins = located.site.maker === undefined ? NO_PLUGINS : await loadPlugins(project, { mode: 'check', env: io.env })
  const found = pluginsLine(plugins)
  if (found !== undefined) io.out(found)
  const added = plugins.plugins.length === 0 ? [] : composeManifest(project, NO_DETECTION, pluginManifests(plugins)).problems.filter((one) => one.level === 'hint')
  const fromPlugins = [...plugins.findings, ...added]
  if (plugins.findings.some((finding) => finding.level === 'problem')) return report(io, fromPlugins)
  const wanted = parsed.values['target']
  const target = findTarget(entries, wanted ?? settings.orivon)
  if (target === undefined) {
    if (wanted !== undefined) {
      io.err(words.usageError(words.unknownTarget(wanted, knownTargets(entries))))
      return 2
    }
    return report(io, [problem(loaded.shown, words.projectOrivon(settings.orivon ?? '', knownTargets(entries)))])
  }
  const site = diskSite(located.site.dir)
  const read = readManifest(site, located.site.name)
  if (!isFields(read.manifest)) return report(io, read.problems)
  const scoreHints = parsed.switches.has('score-hints')
  const result = await checkManifest({ manifest: read.manifest, site, config: settings, built: located.site.maker !== undefined, entries, target, scoreHints })
  const gate = gateOf(settings)
  const pictures = gate.mode === 'off' ? [] : largePictures(project.dir, gate)
  const fs = isFields(read.manifest['capabilities']) ? read.manifest['capabilities']['fs'] : undefined
  const unsized = isFields(fs) && fs['quotaBytes'] === undefined ? [warning(located.site.name, words.QUOTA_UNSET)] : []
  return report(io, [...fromPlugins, ...read.problems, ...result.findings, ...pictures, ...unsized], { result, developerMode: target.developerMode === true, scoreHints })
}
