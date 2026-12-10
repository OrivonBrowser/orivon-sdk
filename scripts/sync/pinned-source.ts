// The Store site and the documentation as sources of the sync beside Orivon: one commit of the checkout, read with `git archive`
// like Orivon's, and the plan of the files the manifest takes from it.
import { archiveFiles, isPublished, resolveCommit } from './archive.ts'
import { archivePaths, buildPlan, planViolations } from './plan.ts'
import type { PlannedFile } from './plan.ts'
import type { SyncEntry, SyncSource } from './manifest.ts'
import { describeViolation } from './purity.ts'
import { SyncError } from './sync-error.ts'

export const STORE_ADVICE = 'the fix belongs to the Store site; never edit a synced file here'
export const DOCS_ADVICE = 'the fix belongs to the documentation; never edit a synced file here'

export interface PinnedPlan {
  commit: string
  published: boolean
  planned: PlannedFile[]
}

export type StorePlan = PinnedPlan

export interface PinnedRequest {
  checkout: string
  commit?: string
  manifest: readonly SyncEntry[]
  /** The checkout's remote that is the public repository. */
  remote: string
  allowUnpublished: boolean
}

export type StoreRequest = PinnedRequest

/** How a source is named in the sentences that refuse it. */
const WORDS = {
  store: { commit: 'the Store commit', site: 'the Store site', advice: STORE_ADVICE, label: 'Store site' },
  docs: { commit: 'the docs commit', site: 'the docs checkout', advice: DOCS_ADVICE, label: 'docs checkout' }
} as const

async function planPinned (source: Exclude<SyncSource, 'orivon'>, request: PinnedRequest): Promise<PinnedPlan> {
  const { checkout, remote } = request
  const words = WORDS[source]
  const commit = await resolveCommit(checkout, request.commit)
  const published = await isPublished(checkout, commit, remote)
  if (!published && !request.allowUnpublished) {
    throw new SyncError(
      `${words.commit} ${commit} is not reachable from ${remote}/main of ${checkout}, so no release could carry what it yields: fetch the public repository there ` +
      `(or name its remote with --public-remote), or pass --allow-unpublished to record the copy as unpublished`
    )
  }
  const planned = buildPlan(await archiveFiles(checkout, commit, archivePaths(request.manifest, source)), request.manifest, commit, source)
  const violations = planViolations(planned)
  if (violations.length > 0) {
    const rows = violations.map((violation) => `  ${describeViolation(violation)} (${words.label}: ${violation.from})`)
    throw new SyncError(`${String(violations.length)} import(s) of ${words.site}'s files break the purity rule, so nothing was written:\n${rows.join('\n')}\nThe ${words.advice}.`)
  }
  return { commit, published, planned }
}

/** The files the manifest takes from the Store checkout's commit, or the reason the sync must stop. */
export const planStore = (request: PinnedRequest): Promise<PinnedPlan> => planPinned('store', request)

/** The files the manifest takes from the docs checkout's commit, or the reason the sync must stop. */
export const planDocs = (request: PinnedRequest): Promise<PinnedPlan> => planPinned('docs', request)
