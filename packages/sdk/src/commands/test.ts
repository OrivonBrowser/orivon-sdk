// `orivon-sdk test`: the official vectors of every code a page-hosted integration declares, run through the test host the
// browser's rules were copied into, so a vector that passes here passes when the browser installs the integration.
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Integration } from '@orivon/contracts'
import { createTestHost, loadEntry, runCodeVectors } from '@orivon/integration/test-host'
import type { TestHost } from '@orivon/integration/test-host'
import { createOfficialRegistry, validateModule } from '@orivon/standards'
import type { StandardModule } from '@orivon/standards'
import { CODE_META } from '@orivon/standards/codes'
import type { CommandSpec, Parsed } from '../args.ts'
import { effectiveHosting, findTarget, knownTargets, loadCompat, nameOf } from '../compat.ts'
import type { CompatEntry } from '../compat.ts'
import { loadConfig } from '../config.ts'
import { isFields, problem } from '../findings.ts'
import type { Fields } from '../findings.ts'
import type { Io } from '../main.ts'
import { readManifest } from '../manifest-read.ts'
import { diskSite } from '../site.ts'
import type { Site } from '../site.ts'
import * as words from '../words.ts'

export const spec: CommandSpec = { values: ['config', 'code', 'entry'], switches: ['live'] }

interface Tally {
  codes: number
  passed: number
  skipped: number
  failures: number
}

/** One declared entry, read as the install reads it: what it is hosted as and which codes it is tested for. */
interface Planned {
  raw: Fields
  id: string
  hosting: string | undefined
  provides: readonly string[]
}

interface Project {
  siteDir: string
  integrations: readonly Fields[]
  modules: readonly StandardModule[]
  target: CompatEntry
}

/** The manifest as the test host reads it: its `integrations` only, which `check` is the one to hold to their shape. */
const manifestOf = (integrations: readonly Fields[]): { integrations: readonly Integration[] } => ({ integrations: integrations as unknown as readonly Integration[] })

/** The codes an entry would be tested for, asked of a host that is closed again at once. */
function providesOf (integrations: readonly Fields[], id: string): readonly string[] {
  const probe = createTestHost({ manifest: manifestOf(integrations), entryId: id })
  const codes = probe.provides
  probe.close()
  return codes
}

function plan (project: Project, raw: Fields, id: string): Planned {
  const type = raw['type']
  const hasCode = raw['entry'] !== undefined || raw['module'] !== undefined
  const hosting = typeof type === 'string' ? effectiveHosting(project.target, type, raw['hosting'], hasCode) : undefined
  return { raw, id, hosting, provides: hosting === 'page' ? providesOf(project.integrations, id) : [] }
}

/** The modules the manifest's `standard` entries ship, held as the browser holds them: a code it has already is left to it. */
function standardModules (integrations: readonly Fields[], site: Site, out: (line: string) => void): { modules: StandardModule[], failures: number } {
  const held = createOfficialRegistry()
  const modules: StandardModule[] = []
  let failures = 0
  for (const raw of integrations) {
    if (raw['type'] !== 'standard' || typeof raw['module'] !== 'string') continue
    const bytes = site.read(raw['module'])
    if (bytes === undefined) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(bytes.toString('utf8'))
    } catch {
      parsed = undefined
    }
    const result = validateModule(parsed)
    if (!result.ok) {
      out(words.testStandardInvalid(String(raw['id']), raw['module'], result.errors[0] ?? ''))
      failures += 1
    } else if (held.lookup(result.module.code) === null) {
      modules.push(result.module)
    }
  }
  return { modules, failures }
}

/** `path:line:column` of the first frame of the error's stack inside the site folder, spelled as the folder spells it; a header that has only the line is the fallback. */
function placeOf (error: unknown, siteDir: string): string | undefined {
  const root = resolve(siteDir)
  const prefixes = [pathToFileURL(`${root}/`).href, `${root}${sep}`]
  const places: string[] = []
  for (const line of (error instanceof Error ? error.stack ?? '' : '').split('\n')) {
    for (const prefix of prefixes) {
      const at = line.indexOf(prefix)
      const found = at === -1 ? null : /^([^\s)]+?:\d+(?::\d+)?)/.exec(line.slice(at + prefix.length))
      if (found?.[1] !== undefined) places.push(decodeURI(found[1]).replace(/\?load=\d+/, ''))
    }
  }
  return places.find((place) => /:\d+:\d+$/.test(place)) ?? places[0]
}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? ''

function usesOf (raw: Fields): string[] {
  const uses = Array.isArray(raw['uses']) ? raw['uses'] as unknown[] : []
  return uses.flatMap((use) => (isFields(use) && typeof use['code'] === 'string' ? [use['code']] : []))
}

function logLines (host: TestHost): string[] {
  return host.logs.map((line) => words.testLog(line.level, line.text))
}

async function testPage (project: Project, planned: Planned, codes: readonly string[], live: boolean, out: (line: string) => void, tally: Tally): Promise<void> {
  const { id, raw } = planned
  const page = String(raw['entry'])
  const host = createTestHost({
    manifest: manifestOf(project.integrations),
    entryId: id,
    modules: project.modules,
    decline: [...Object.keys(CODE_META), ...usesOf(raw)]
  })
  const before = tally.failures
  try {
    try {
      await loadEntry(project.siteDir, page, host.host)
    } catch (error) {
      out(words.testLoadFailed(id, page, reasonOf(error), placeOf(error, project.siteDir)))
      tally.failures += 1
      return
    }
    if (planned.provides.length === 0) out(words.testNoCodes(id))
    for (const code of codes) {
      if (host.registry.lookup(code) === null) {
        out(words.testNoStandard(id, code))
        continue
      }
      try {
        const report = await runCodeVectors(host, code, { includeLive: live })
        tally.codes += 1
        tally.passed += report.passed
        tally.skipped += report.skipped
        if (report.failed.length === 0) {
          out(words.testCodeLine(id, code, report.passed, report.skipped))
        } else {
          out(report.format())
          tally.failures += 1
        }
      } catch (error) {
        out(words.testRunFailed(id, code, reasonOf(error)))
        tally.failures += 1
      }
    }
  } finally {
    if (tally.failures > before) for (const line of logLines(host)) out(line)
    host.close()
  }
}

async function testEntry (project: Project, planned: Planned, wanted: string | undefined, live: boolean, out: (line: string) => void, tally: Tally): Promise<void> {
  const { id, hosting, raw } = planned
  if (hosting === undefined) {
    out(words.testTypeUnknown(id, raw['type'], nameOf(project.target)))
    tally.failures += 1
  } else if (hosting === 'component') {
    out(words.testComponent(id, project.target.developerMode === true))
  } else if (hosting !== 'page') {
    out(words.testNothingToRun(id, hosting === 'none' ? 'extension' : hosting))
  } else if (typeof raw['entry'] !== 'string') {
    out(words.testNoPage(id))
    tally.failures += 1
  } else if (wanted === undefined || planned.provides.includes(wanted)) {
    await testPage(project, planned, planned.provides.filter((code) => wanted === undefined || code === wanted), live, out, tally)
  }
}

export async function run (parsed: Parsed, io: Io, table: readonly CompatEntry[] = loadCompat()): Promise<number> {
  const out = (line: string): void => io.out(line)
  const loaded = loadConfig(io.cwd, parsed.values['config'])
  if (loaded.config === undefined) {
    for (const finding of loaded.findings) out(words.findingLine(finding))
    return 1
  }
  const target = findTarget(table, loaded.config.orivon)
  if (target === undefined) {
    out(words.findingLine(problem(loaded.file, words.configOrivon(loaded.config.orivon ?? '', knownTargets(table)))))
    return 1
  }
  const site = diskSite(join(loaded.root, loaded.config.site))
  const read = readManifest(site, loaded.config.site)
  if (!isFields(read.manifest)) {
    for (const finding of read.problems) out(words.findingLine(finding))
    return 1
  }
  const declared = Array.isArray(read.manifest['integrations']) ? read.manifest['integrations'] as unknown[] : []
  const integrations = declared.filter((raw): raw is Fields => isFields(raw) && typeof raw['id'] === 'string')
  if (integrations.length === 0) {
    out(words.testNoIntegrations)
    return 1
  }
  const entry = parsed.values['entry']
  const ids = integrations.map((raw) => String(raw['id']))
  if (entry !== undefined && !ids.includes(entry)) {
    io.err(words.usageError(words.testUnknownEntry(entry, ids)))
    return 2
  }
  const tally: Tally = { codes: 0, passed: 0, skipped: 0, failures: 0 }
  const standards = standardModules(integrations, site, out)
  tally.failures += standards.failures
  const project: Project = { siteDir: join(loaded.root, loaded.config.site), integrations, modules: standards.modules, target }
  const selected = integrations.filter((raw) => entry === undefined || raw['id'] === entry).map((raw) => plan(project, raw, String(raw['id'])))
  const wanted = parsed.values['code']
  const provided = [...new Set(selected.flatMap((planned) => planned.provides))].sort()
  if (wanted !== undefined && !provided.includes(wanted)) {
    io.err(words.usageError(words.testUnknownCode(wanted, provided)))
    return 2
  }
  const live = parsed.switches.has('live')
  for (const planned of selected) await testEntry(project, planned, wanted, live, out, tally)
  out(words.testSummary(selected.length, tally.codes, tally.passed, tally.skipped, tally.failures))
  if (!live && tally.skipped > 0) out(words.TEST_SKIPPED_NOTE)
  return tally.failures > 0 ? 1 : 0
}
