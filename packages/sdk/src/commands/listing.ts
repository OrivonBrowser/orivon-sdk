// `orivon-sdk listing`: the Store listing of the bundle `pack` wrote, as a draft the publisher pastes into the Store's publish page,
// judged by the Store's own reader before it leaves this computer.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CommandSpec, Parsed } from '../args.ts'
import { prepare } from '../bundle/prepare.ts'
import type { Prepared } from '../bundle/prepare.ts'
import { checkGate } from '../check-gate.ts'
import { isFields, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { buildListingDraft, gitFindings, pictureSources } from '../listing.ts'
import type { PackSummary } from '../listing.ts'
import type { Io } from '../main.ts'
import { STATE_FOLDER } from '../project-settings.ts'
import { declaredIntegrations } from '../manifest-read.ts'
import { diskSite, pathProblem } from '../site.ts'
import { parseAddress } from '../synced-store/address.js'
import { checkListing, MAX_LISTING_BYTES } from '../synced-store/listing-schema.js'
import { SDK_VERSION } from '../version.ts'
import * as words from '../words.ts'

export const spec: CommandSpec = { values: ['interactions-id', 'config'], switches: [] }

/** The file names listed in a warning before the rest are counted. */
const NAMES_SHOWN = 5

function readPack (path: string, shown: string): { pack: PackSummary } | { finding: Finding } {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return { finding: problem(shown, missing ? words.listingNoPack : words.listingPackUnreadable((error as Error).message)) }
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { finding: problem(shown, words.listingPackShape) }
  }
  if (!isFields(raw) || typeof raw['cid'] !== 'string' || typeof raw['bundleHash'] !== 'string') return { finding: problem(shown, words.listingPackShape) }
  return { pack: { cid: raw['cid'], bundleHash: raw['bundleHash'] } }
}

/** What is wrong with the pictures before the reader sees them: a file that is not in the site folder, and a value that is neither a file nor an address. */
function pictureFindings (prepared: Prepared): Finding[] {
  const site = diskSite(prepared.siteDir)
  const found: Finding[] = []
  for (const { field, value } of pictureSources(prepared.project.settings, prepared.manifest)) {
    if (parseAddress(value) !== null) continue
    if (pathProblem(value) !== undefined) found.push(problem(`${prepared.site.name}/${value}`, words.listingPictureUnreadable(field, value)))
    else if (site.read(value) === undefined) found.push(problem(`${prepared.site.name}/${value}`, words.listingPictureFile(field, value)))
  }
  return found
}

/** A warning for the bundle's files whose names the Store's address reader refuses, which its publish page then refuses too. */
function fileNameFindings (prepared: Prepared, cid: string): Finding[] {
  const refused = prepared.declaration.files.map((file) => file.relative).filter((relative) => parseAddress(`ipfs://${cid}/${relative}`) === null)
  const shown = refused.slice(0, NAMES_SHOWN).map((relative) => warning(relative, words.listingFileName(relative)))
  return refused.length > NAMES_SHOWN ? [...shown, warning(prepared.site.name, words.listingFileNameMore(refused.length - NAMES_SHOWN))] : shown
}

function interactionsIdOf (given: string | undefined): number | undefined | 'refused' {
  if (given === undefined) return undefined
  const id = /^[1-9][0-9]*$/.test(given) ? Number(given) : 0
  return Number.isSafeInteger(id) && id >= 1 ? id : 'refused'
}

export async function run (parsed: Parsed, io: Io): Promise<number> {
  const given = parsed.values['interactions-id']
  const chosen = interactionsIdOf(given)
  if (chosen === 'refused') {
    io.err(words.usageError(words.listingInteractionsId(given ?? '')))
    return 2
  }
  const { findings, prepared } = await prepare(io.cwd, parsed.values['config'])
  if (prepared === undefined) {
    for (const finding of findings) io.out(words.findingLine(finding))
    return 1
  }
  if (declaredIntegrations(prepared.manifest).length === 0) {
    io.out(words.listingNoIntegrations)
    return 0
  }
  const gate = await checkGate(prepared, 'orivon-sdk listing')
  if (gate.length > 0) {
    for (const finding of gate) io.out(words.findingLine(finding))
    return 1
  }
  const { project, declaration } = prepared
  const config = project.settings
  const packFile = `${STATE_FOLDER}/${words.PACK_FILE}`
  const read = readPack(join(project.dir, packFile), packFile)
  if ('finding' in read) {
    io.out(words.findingLine(read.finding))
    return 1
  }
  const { pack } = read
  const refused: Finding[] = prepared.stale.length > 0 || declaration.bundleHash !== pack.bundleHash
    ? [problem(packFile, words.listingPackStale(pack.bundleHash, declaration.bundleHash))]
    : pictureFindings(prepared)
  if (refused.length > 0) {
    for (const finding of refused) io.out(words.findingLine(finding))
    return 1
  }
  for (const finding of [...fileNameFindings(prepared, pack.cid), ...gitFindings(config)]) io.out(words.findingLine(finding))
  if (chosen === undefined) io.out(words.findingLine(warning(`${STATE_FOLDER}/${words.LISTING_DRAFT_FILE}`, words.listingInteractionsDefault)))
  const draft = buildListingDraft({ config, manifest: prepared.manifest, pack, interactionsId: chosen ?? 1, sdkVersion: SDK_VERSION })
  const text = JSON.stringify(draft)
  const draftFile = `${STATE_FOLDER}/${words.LISTING_DRAFT_FILE}`
  try {
    mkdirSync(project.stateDir, { recursive: true })
    writeFileSync(join(project.dir, draftFile), `${JSON.stringify(draft, null, 2)}\n`)
  } catch (error) {
    io.out(words.findingLine(problem(draftFile, words.cannotWrite(draftFile, (error as Error).message))))
    return 1
  }
  io.out(words.listingWrote(draftFile, new TextEncoder().encode(text).length, MAX_LISTING_BYTES))
  const verdict = checkListing(text)
  if (!verdict.ok) {
    io.out(words.findingLine(problem(draftFile, words.listingRefused(verdict.reason, verdict.field))))
    return 1
  }
  io.out(words.listingAccepted)
  io.out(words.listingPublish(prepared.site.name, pack.cid))
  io.out(words.KEEP_REMINDER)
  return 0
}
