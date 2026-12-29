// The shared parts of every guard: finding files, one problem shape, one report.
import { readdir, readFile } from 'node:fs/promises'
import { existsSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Directories no guard reads: dependencies, VCS data and tool output. */
export const DEFAULT_SKIP = /^(?:node_modules|\.git|out|dist|dist-coverage|\.cache|coverage)$/

export interface Problem {
  file: string
  line?: number
  what: string
}

export interface WalkOptions {
  /** Matched against each directory's name; a match is not entered. */
  skip?: RegExp
}

async function traverse (dir: string, skip: RegExp | undefined, links: string[] | undefined): Promise<string[]> {
  const found: string[] = []
  async function visit (relative: string): Promise<void> {
    let entries
    try {
      entries = await readdir(join(dir, relative), { withFileTypes: true })
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT' || code === 'ENOTDIR') return
      throw error
    }
    for (const entry of entries) {
      const path = relative === '' ? entry.name : `${relative}/${entry.name}`
      if (entry.isSymbolicLink()) {
        links?.push(path)
      } else if (entry.isDirectory()) {
        if (skip === undefined || !skip.test(entry.name)) await visit(path)
      } else if (entry.isFile()) {
        found.push(path)
      }
    }
  }
  await visit('')
  return found.sort()
}

/**
 * Every regular file under `dir`, as paths relative to it with forward
 * slashes, sorted. Symlinks are ignored, so a link cannot loop the walk or
 * lead it out of the tree. A missing `dir` has no files.
 */
export async function walk (dir: string, options: WalkOptions = {}): Promise<string[]> {
  return traverse(dir, options.skip ?? DEFAULT_SKIP, undefined)
}

export interface Tree {
  files: string[]
  symlinks: string[]
}

/**
 * Everything under `dir` with no directory skipped: for a directory the sync owns, a file in `out/` or a link is as
 * much a hand edit as any other. Symlinks are listed and never followed.
 */
export async function walkTree (dir: string): Promise<Tree> {
  const symlinks: string[] = []
  const files = await traverse(dir, undefined, symlinks)
  return { files, symlinks: symlinks.sort() }
}

/** The file as UTF-8 text, or undefined when it holds a NUL byte: a binary file no text guard reads. */
export async function readText (root: string, file: string): Promise<string | undefined> {
  const bytes = await readFile(join(root, file))
  return bytes.includes(0) ? undefined : bytes.toString('utf8')
}

export function formatProblem (problem: Problem): string {
  const where = problem.line === undefined ? problem.file : `${problem.file}:${String(problem.line)}`
  return `${where}: ${problem.what}`
}

/** Prints the result under the guard's name and makes the process exit 1 when there is any problem. */
export function report (name: string, problems: readonly Problem[]): void {
  if (problems.length === 0) {
    process.stdout.write(`${name}: ok\n`)
    return
  }
  const rows = problems.map((problem) => `  ${formatProblem(problem)}`)
  process.stderr.write(`${name}: ${String(problems.length)} problem(s)\n${rows.join('\n')}\n`)
  process.exitCode = 1
}

/** True when the module at `metaUrl` is the script Node was started with, links resolved. */
export function isInvokedDirectly (metaUrl: string): boolean {
  const entry = process.argv[1]
  if (entry === undefined) return false
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(metaUrl))
  } catch {
    return false
  }
}

/** Why `root` is not a repository root, or undefined: a guard that finds nothing where it looked would report ok. */
export function rootProblem (root: string): string | undefined {
  const marker = join(root, 'package.json')
  return existsSync(marker) ? undefined : `${marker} does not exist: pass the repository root`
}

/** The directory a guard checks: its first argument, or this repository. A guard run on anything else stops with exit 1. */
export function rootFromArgv (argv: readonly string[] = process.argv): string {
  const given = argv[2]
  const root = given === undefined ? REPO_ROOT : resolve(given)
  const problem = rootProblem(root)
  if (problem !== undefined) {
    process.stderr.write(`${problem}\n`)
    process.exit(1)
  }
  return root
}
