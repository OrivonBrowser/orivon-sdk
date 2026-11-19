// What this repository publishes may not name anything that is not public. The
// words are data, in private-words.json beside this file, so a new one is a
// one-line change and no guard code has to learn it.
import { isInvokedDirectly, readText, report, rootFromArgv, walk } from './lib.ts'
import type { Problem } from './lib.ts'

export const WORDS_FILE = 'scripts/private-words.json'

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

async function loadWords (root: string): Promise<{ words: string[] } | { problem: Problem }> {
  const text = await readText(root, WORDS_FILE).catch(() => undefined)
  if (text === undefined) return { problem: { file: WORDS_FILE, what: 'missing: the guard has no words to look for' } }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { problem: { file: WORDS_FILE, what: 'is not valid JSON' } }
  }
  const words = (parsed as { words?: unknown } | null)?.words
  if (!Array.isArray(words) || words.length === 0 || !words.every((word) => typeof word === 'string' && word !== '')) {
    return { problem: { file: WORDS_FILE, what: 'needs a "words" array of non-empty strings' } }
  }
  return { words: words as string[] }
}

export async function checkPublicWords (root: string): Promise<Problem[]> {
  const loaded = await loadWords(root)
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
          problems.push({ file, line: index + 1, what: `names "${word}", which is not public: reword it (the list is ${WORDS_FILE})` })
        }
      }
    })
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:public-words', await checkPublicWords(rootFromArgv()))
