// Where a standard code stands: one the browser ships, one this manifest defines, or one someone else defines.
import { moduleCodeOf, parseStandardCode } from '@orivon/standards'
import { CODE_META } from '@orivon/standards/codes'
import { nameOf } from '../compat.ts'
import { problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { MANIFEST_PATH } from '../site.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'

/** The module code of `code` (the code without its profile), or undefined when it is not a code at all. */
export function moduleOf (code: unknown): string | undefined {
  return typeof code === 'string' ? moduleCodeOf(code) : undefined
}

/** The module codes of the manifest's `standard` entries: the codes this manifest defines. */
export function definedBy (manifest: Record<string, unknown>): Set<string> {
  const integrations = manifest['integrations']
  const defined = new Set<string>()
  if (!Array.isArray(integrations)) return defined
  for (const entry of integrations as unknown[]) {
    const record = entry as { type?: unknown, code?: unknown } | null
    const code = record?.type === 'standard' ? moduleOf(record.code) : undefined
    if (code !== undefined) defined.add(code)
  }
  return defined
}

function officialAnywhere (ctx: Context, code: string): boolean {
  return ctx.entries.some((entry) => entry.officialCodes.includes(code))
}

/** The finding about a code at `path` that nothing defines: not a code Orivon ships, and no standard entry of the manifest, or another site's. */
export function definitionRule (ctx: Context, path: string, code: unknown): Finding[] {
  if (typeof code !== 'string') return [problem(MANIFEST_PATH, words.mustBeString(path, code))]
  const parsed = parseStandardCode(code)
  const module = moduleCodeOf(code)
  if (parsed === null || module === undefined) return [problem(MANIFEST_PATH, words.notStandardCode(path, code))]
  if (ctx.definedHere.has(module)) return []
  if (parsed.definer !== undefined) return [warning(MANIFEST_PATH, words.codeDefinedElsewhere(path, code, parsed.definer))]
  return officialAnywhere(ctx, module) ? [] : [problem(MANIFEST_PATH, words.codeNotOfficial(path, code))]
}

/** A code Orivon ships, that the targeted Orivon does not have yet, and that the manifest does not define itself. */
export function targetHasCodeRule (ctx: Context, path: string, code: unknown): Finding[] {
  const module = moduleOf(code)
  if (module === undefined || ctx.definedHere.has(module) || ctx.target.officialCodes.includes(module) || !officialAnywhere(ctx, module)) return []
  return [problem(MANIFEST_PATH, words.codeUnknownToTarget(path, code as string, nameOf(ctx.target)))]
}

/** The kind of module a code ships as (`crypto`, `network-node`, `core`), or undefined for a code Orivon does not ship. */
export function kindOf (code: unknown): string | undefined {
  const module = moduleOf(code)
  const meta = (CODE_META as Record<string, { kind: string } | undefined>)[module ?? '']
  return meta?.kind
}
