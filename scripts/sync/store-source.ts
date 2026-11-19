// The Store site as the second source of the sync: one commit of its checkout, read with `git archive` like Orivon's, and
// the plan of the files the manifest takes from it.
import { archiveFiles, isPublished, resolveCommit } from './archive.ts'
import { archivePaths, buildPlan, planViolations } from './plan.ts'
import type { PlannedFile } from './plan.ts'
import type { SyncEntry } from './manifest.ts'
import { describeViolation } from './purity.ts'
import { SyncError } from './sync-error.ts'

export const STORE_ADVICE = 'the fix belongs to the Store site; never edit a synced file here'

export interface StorePlan {
  commit: string
  published: boolean
  planned: PlannedFile[]
}

export interface StoreRequest {
  checkout: string
  commit?: string
  manifest: readonly SyncEntry[]
  /** The checkout's remote that is the public repository. */
  remote: string
  allowUnpublished: boolean
}

/** The files the manifest takes from the Store checkout's commit, or the reason the sync must stop. */
export async function planStore (request: StoreRequest): Promise<StorePlan> {
  const { checkout, remote } = request
  const commit = await resolveCommit(checkout, request.commit)
  const published = await isPublished(checkout, commit, remote)
  if (!published && !request.allowUnpublished) {
    throw new SyncError(
      `the Store commit ${commit} is not reachable from ${remote}/main of ${checkout}, so no release could carry what it yields: fetch the public repository there ` +
      `(or name its remote with --public-remote), or pass --allow-unpublished to record the copy as unpublished`
    )
  }
  const planned = buildPlan(await archiveFiles(checkout, commit, archivePaths(request.manifest, 'store')), request.manifest, commit, 'store')
  const violations = planViolations(planned)
  if (violations.length > 0) {
    const rows = violations.map((violation) => `  ${describeViolation(violation)} (Store site: ${violation.from})`)
    throw new SyncError(`${String(violations.length)} import(s) of the Store site's files break the purity rule, so nothing was written:\n${rows.join('\n')}\nThe ${STORE_ADVICE}.`)
  }
  return { commit, published, planned }
}
