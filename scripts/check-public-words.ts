// What this repository publishes may not name anything that is not public: every
// file git tracks is read. The words are data, and they stay out of the tree: the
// list itself would name what it keeps out. It is read from the path in
// ORIVON_SDK_PRIVATE_WORDS, else from .private-words.json at the root, which git
// ignores; CI writes it from a secret. A hit in a copy taken from Orivon is a
// warning, since only Orivon can fix it, and fails with `--strict`.
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { formatProblem, isInvokedDirectly, readText, report, rootFromArgv } from './lib.ts'
import type { Problem } from './lib.ts'
import { isSyncOwned } from './sync/owned.ts'

export const WORDS_ENV = 'ORIVON_SDK_PRIVATE_WORDS'
export const DEFAULT_WORDS_FILE = '.private-words.json'
const HOW_TO_PROVIDE = `put the list at ${DEFAULT_WORDS_FILE} in the repository root or set ${WORDS_ENV} to its path; CI writes it from the secret PRIVATE_WORDS`

type Environment = Readonly<Record<string, string | undefined>>

const WORD_CHARACTER = /[\p{L}\p{N}_]/u

const git = promisify(execFile)
const SYMLINK_OR_SUBMODULE = /^1[26]0000 /

/** A case-insensitive pattern for one word, anchored at an end only where that end is a word character. */
export function wordPattern (word: string): RegExp {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const first = WORD_CHARACTER.test(word.charAt(0)) ? '(?<![\\p{L}\\p{N}_])' : ''
  const last = WORD_CHARACTER.test(word.charAt(word.length - 1)) ? '(?![\\p{L}\\p{N}_])' : ''
  return new RegExp(`${first}${escaped}${last}`, 'iu')
}

/** The list's path as the person gave it, and where it is on disk: the environment's path, else the default in the root. */
export function wordsFile (root: string, env: Environment): { file: string, path: string } {
  const given = env[WORDS_ENV]
  return given === undefined || given === '' ? { file: DEFAULT_WORDS_FILE, path: resolve(root, DEFAULT_WORDS_FILE) } : { file: given, path: resolve(given) }
}

async function loadWords ({ file, path }: { file: string, path: string }): Promise<{ words: string[] } | { problem: Problem }> {
  const text = await readFile(path, 'utf8').catch(() => undefined)
  if (text === undefined) return { problem: { file, what: `is missing, so the guard has no words to look for: ${HOW_TO_PROVIDE}` } }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { problem: { file, what: 'is not valid JSON' } }
  }
  const words = (parsed as { words?: unknown } | null)?.words
  if (!Array.isArray(words) || words.length === 0 || !words.every((word) => typeof word === 'string' && word !== '')) {
    return { problem: { file, what: 'needs a "words" array of non-empty strings' } }
  }
  return { words: words as string[] }
}

/** The files git tracks at `root`, regular ones only: a link or a submodule is no text of ours. */
async function trackedFiles (root: string): Promise<{ files: string[] } | { problem: Problem }> {
  try {
    const { stdout } = await git('git', ['-C', root, 'ls-files', '-z', '--stage'], { maxBuffer: 256 * 1024 * 1024 })
    const files = stdout.split('\0').filter((entry) => entry !== '' && !SYMLINK_OR_SUBMODULE.test(entry)).map((entry) => entry.slice(entry.indexOf('\t') + 1))
    return { files: files.sort() }
  } catch {
    return { problem: { file: root, what: 'is not a git checkout, so there is no list of tracked files to read: run the guard in a clone of the repository' } }
  }
}

export interface PublicWordsResult {
  /** Hits in files written here, and the guard's own failures. */
  problems: Problem[]
  /** Hits in copies taken from Orivon or generated from them: the fix is on the Orivon side. */
  warnings: Problem[]
}

export const SYNCED_ADVICE = 'a synced copy: the fix is on the Orivon side, or a re-sync from the public repository'

export async function scanPublicWords (root: string, env: Environment = process.env): Promise<PublicWordsResult> {
  const loaded = await loadWords(wordsFile(root, env))
  if ('problem' in loaded) return { problems: [loaded.problem], warnings: [] }
  const tracked = await trackedFiles(root)
  if ('problem' in tracked) return { problems: [tracked.problem], warnings: [] }
  const patterns = loaded.words.map((word) => [word, wordPattern(word)] as const)
  const result: PublicWordsResult = { problems: [], warnings: [] }
  for (const file of tracked.files) {
    const text = await readText(root, file).catch(() => undefined)
    if (text === undefined) continue
    const synced = isSyncOwned(file)
    text.split('\n').forEach((line, index) => {
      for (const [word, pattern] of patterns) {
        if (!pattern.test(line)) continue
        const what = `names "${word}", which is not public: ${synced ? SYNCED_ADVICE : 'reword it'}`
        ;(synced ? result.warnings : result.problems).push({ file, line: index + 1, what })
      }
    })
  }
  return result
}

/** What fails: the hits in files written here and, with `strict`, the hits in synced copies too. */
export async function checkPublicWords (root: string, env: Environment = process.env, options: { strict?: boolean } = {}): Promise<Problem[]> {
  const { problems, warnings } = await scanPublicWords(root, env)
  return options.strict === true ? [...problems, ...warnings] : problems
}

if (isInvokedDirectly(import.meta.url)) {
  const args = process.argv.slice(2)
  const strict = args.includes('--strict')
  const root = rootFromArgv(['', '', ...args.filter((arg) => arg !== '--strict')])
  const { problems, warnings } = await scanPublicWords(root)
  if (!strict) for (const warning of warnings) process.stderr.write(`check:public-words: warning: ${formatProblem(warning)}\n`)
  report('check:public-words', strict ? [...problems, ...warnings] : problems)
}
