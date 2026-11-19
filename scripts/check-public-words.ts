// What this repository publishes may not name anything that is not public. The
// words are data, and they stay out of the tree: the list itself would name what
// it keeps out. It is read from the path in ORIVON_SDK_PRIVATE_WORDS, else from
// .private-words.json at the root, which git ignores; CI writes it from a secret.
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { isInvokedDirectly, readText, report, rootFromArgv, walk } from './lib.ts'
import type { Problem } from './lib.ts'

export const WORDS_ENV = 'ORIVON_SDK_PRIVATE_WORDS'
export const DEFAULT_WORDS_FILE = '.private-words.json'
const HOW_TO_PROVIDE = `put the list at ${DEFAULT_WORDS_FILE} in the repository root or set ${WORDS_ENV} to its path; CI writes it from the secret PRIVATE_WORDS`

type Environment = Readonly<Record<string, string | undefined>>

const ROOT_PAGES = new Set(['README.md', 'CLAUDE.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md'])
const PUBLISHED_TREES = /^(?:docs|templates|skills)\//
const PACKAGE_README = /^packages\/[^/]+\/README\.md$/
const WORD_CHARACTER = /[\p{L}\p{N}_]/u

export function isPublishedPage (file: string): boolean {
  return ROOT_PAGES.has(file) || PUBLISHED_TREES.test(file) || PACKAGE_README.test(file)
}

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

export async function checkPublicWords (root: string, env: Environment = process.env): Promise<Problem[]> {
  const loaded = await loadWords(wordsFile(root, env))
  if ('problem' in loaded) return [loaded.problem]
  const patterns = loaded.words.map((word) => [word, wordPattern(word)] as const)
  const problems: Problem[] = []
  for (const file of await walk(root)) {
    if (!isPublishedPage(file)) continue
    const text = await readText(root, file)
    if (text === undefined) continue
    text.split('\n').forEach((line, index) => {
      for (const [word, pattern] of patterns) {
        if (pattern.test(line)) {
          problems.push({ file, line: index + 1, what: `names "${word}", which is not public: reword it` })
        }
      }
    })
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:public-words', await checkPublicWords(rootFromArgv()))
