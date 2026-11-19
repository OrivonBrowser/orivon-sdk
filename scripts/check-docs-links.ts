// A page a developer reads must not send them nowhere. Every relative link of the pages resolves to a file of this
// repository, and every link into Orivon's public repository (`.../blob/main/<path>`) names a path that one of the
// synced copies comes from, or one that scripts/doc-link-allowlist.json lists with the reason it is linked. The Orivon
// pages are normative and not copied, so each is listed; `--against <orivon checkout>` asks the checkout whether every
// linked path exists at the commit SOURCE.json records. A link's `#fragment` is not read.
import { execFile } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { posix } from 'node:path'
import { promisify } from 'node:util'
import { isInvokedDirectly, readText, report, rootFromArgv, walk } from './lib.ts'
import type { Problem } from './lib.ts'
import { INSTALL_PLAN, MANIFEST_LOADER, MANIFEST_PARSER, RESERVED_NAMES } from './sync/compat-sources.ts'
import { SOURCE_FILE, parseSourceFile, readSourceText } from './sync/source-file.ts'

export const ALLOWLIST_FILE = 'scripts/doc-link-allowlist.json'

/** The pages the guard reads: the ones a developer or an agent is sent to. */
const PAGE = /^(?:README\.md|docs\/.+\.md|skills\/.+\.md|\.claude\/skills\/.+\.md|packages\/[^/]+\/[^/]+\.md|templates\/[^/]+\/[^/]+\.md)$/

const ORIVON_URL = /https:\/\/github\.com\/OrivonBrowser\/orivon-mvp\/(?:blob|tree)\/main\/([^\s)>"'`\]]*)/g
const INLINE_LINK = /!?\[(?:[^\]\\]|\\.)*\]\(\s*(<[^>]*>|[^)\s]*)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g
const REFERENCE = /^ {0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/
const FENCE = /^ {0,3}(```|~~~)/
const SCHEME = /^[a-z][a-z0-9+.-]*:/i

const git = promisify(execFile)

export interface Link {
  target: string
  line: number
}

/** The link targets of a page, outside fenced code and inline code spans, with their lines. */
export function linksOf (text: string): Link[] {
  const found: Link[] = []
  let fence: string | undefined
  text.split('\n').forEach((raw, index) => {
    const mark = FENCE.exec(raw)?.[1]
    if (mark !== undefined) {
      fence = fence === undefined ? mark : fence === mark ? undefined : fence
      return
    }
    if (fence !== undefined) return
    const line = raw.replace(/`[^`]*`/g, '')
    for (const match of line.matchAll(INLINE_LINK)) found.push({ target: unwrap(match[1] ?? ''), line: index + 1 })
    const reference = REFERENCE.exec(line)?.[1]
    if (reference !== undefined) found.push({ target: unwrap(reference), line: index + 1 })
  })
  return found
}

const unwrap = (target: string): string => (target.startsWith('<') ? target.slice(1, -1) : target)

/** The paths into Orivon's public repository a page names anywhere in its text, code included, each with its line. */
export function orivonPathsOf (text: string): Link[] {
  const found: Link[] = []
  text.split('\n').forEach((line, index) => {
    for (const match of line.matchAll(ORIVON_URL)) {
      const path = (match[1] ?? '').replace(/[#?].*$/, '').replace(/[.,;:]+$/, '').replace(/\/+$/, '')
      if (path !== '') found.push({ target: path, line: index + 1 })
    }
  })
  return found
}

/** Where a relative `target` of the page `file` points, as a path from the root, or undefined when it leaves the repository. */
export function resolveLink (file: string, target: string): string | undefined {
  const path = target.replace(/[#?].*$/, '')
  let decoded: string
  try {
    decoded = decodeURIComponent(path)
  } catch {
    decoded = path
  }
  const resolved = decoded.startsWith('/') ? posix.normalize(decoded.slice(1)) : posix.normalize(posix.join(posix.dirname(file), decoded))
  return resolved === '..' || resolved.startsWith('../') ? undefined : resolved
}

interface Allowed {
  path: string
  reason: string
}

async function readAllowlist (root: string, problems: Problem[]): Promise<Allowed[]> {
  const text = await readFile(`${root}/${ALLOWLIST_FILE}`, 'utf8').catch(() => undefined)
  if (text === undefined) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    problems.push({ file: ALLOWLIST_FILE, what: 'is not valid JSON' })
    return []
  }
  const paths = (parsed as { paths?: unknown } | null)?.paths
  if (!Array.isArray(paths)) {
    problems.push({ file: ALLOWLIST_FILE, what: 'needs a "paths" array of { "path", "reason" }' })
    return []
  }
  const allowed: Allowed[] = []
  for (const [index, entry] of (paths as unknown[]).entries()) {
    const { path, reason } = (entry ?? {}) as { path?: unknown, reason?: unknown }
    if (typeof path !== 'string' || path === '' || typeof reason !== 'string' || reason.trim() === '') {
      problems.push({ file: ALLOWLIST_FILE, what: `entry ${String(index)} needs a non-empty "path" and the "reason" the page is linked and not copied` })
    } else if (allowed.some((one) => one.path === path)) {
      problems.push({ file: ALLOWLIST_FILE, what: `lists ${path} twice` })
    } else {
      allowed.push({ path, reason })
    }
  }
  return allowed
}

/** The Orivon paths the sync copies from or reads, and every folder above them. */
async function syncedPaths (root: string): Promise<{ paths: Set<string>, commit: string | undefined }> {
  const paths = new Set<string>([INSTALL_PLAN, MANIFEST_LOADER, MANIFEST_PARSER, RESERVED_NAMES])
  const text = await readSourceText(root)
  const parsed = text === undefined ? undefined : parseSourceFile(text)
  const source = parsed !== undefined && 'source' in parsed ? parsed.source : undefined
  for (const entry of Object.values(source?.files ?? {})) paths.add(entry.from)
  for (const path of [...paths]) for (let up = posix.dirname(path); up !== '.' && up !== '/'; up = posix.dirname(up)) paths.add(up)
  return { paths, commit: source?.commit }
}

export interface DocsLinksOptions {
  /** A checkout of Orivon: every linked path must exist in it at the commit SOURCE.json records. */
  orivonCheckout?: string
}

export async function checkDocsLinks (root: string, options: DocsLinksOptions = {}): Promise<Problem[]> {
  const problems: Problem[] = []
  const allowed = await readAllowlist(root, problems)
  const { paths: synced, commit } = await syncedPaths(root)
  const used = new Set<string>()
  const linked = new Map<string, { file: string, line: number }>()
  for (const file of (await walk(root)).filter((candidate) => PAGE.test(candidate))) {
    const text = await readText(root, file)
    if (text === undefined) continue
    for (const { target, line } of linksOf(text)) {
      if (target === '' || target.startsWith('#') || SCHEME.test(target) || target.includes('{{')) continue
      const resolved = resolveLink(file, target)
      if (resolved === undefined) problems.push({ file, line, what: `links to ${target}, which leaves the repository` })
      else if (!(await stat(`${root}/${resolved}`).then((found) => found.isFile(), () => false))) problems.push({ file, line, what: `links to ${target}, which is no file here (${resolved})` })
    }
    for (const { target: path, line } of orivonPathsOf(text)) {
      if (!linked.has(path)) linked.set(path, { file, line })
      const entry = allowed.find((one) => one.path === path)
      if (entry !== undefined) used.add(entry.path)
      else if (!synced.has(path)) problems.push({ file, line, what: `links to ${path} in Orivon's repository, which no synced file comes from and ${ALLOWLIST_FILE} does not list: add it there with the reason, or link a page of this repository` })
    }
  }
  for (const { path } of allowed) {
    if (synced.has(path)) problems.push({ file: ALLOWLIST_FILE, what: `lists ${path}, which a synced file comes from: remove the entry` })
    else if (!used.has(path)) problems.push({ file: ALLOWLIST_FILE, what: `lists ${path}, which no page links to: remove the entry` })
  }
  if (options.orivonCheckout !== undefined) problems.push(...(await absentFromOrivon(options.orivonCheckout, commit, linked)))
  return problems
}

async function absentFromOrivon (checkout: string, commit: string | undefined, linked: Map<string, { file: string, line: number }>): Promise<Problem[]> {
  if (commit === undefined) return [{ file: SOURCE_FILE, what: 'records no commit, so the linked Orivon paths cannot be looked up' }]
  const problems: Problem[] = []
  for (const [path, at] of linked) {
    const there = await git('git', ['-C', checkout, 'cat-file', '-e', `${commit}:${path}`]).then(() => true, () => false)
    if (!there) problems.push({ file: at.file, line: at.line, what: `links to ${path}, which Orivon does not hold at ${commit.slice(0, 9)}` })
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) {
  const args = process.argv.slice(2)
  const at = args.indexOf('--against')
  const value = at === -1 ? undefined : args[at + 1]
  if (at !== -1 && (value === undefined || value.startsWith('--'))) {
    process.stderr.write('check:docs-links: --against needs an Orivon checkout\n')
    process.exitCode = 2
  } else {
    const rest = at === -1 ? args : args.filter((_arg, index) => index !== at && index !== at + 1)
    const root = rootFromArgv(['', '', ...rest])
    report('check:docs-links', await checkDocsLinks(root, value === undefined ? {} : { orivonCheckout: value }))
  }
}

