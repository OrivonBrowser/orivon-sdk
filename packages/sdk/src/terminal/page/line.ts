// The line of arguments above a terminal: a text as a shell reads the words of a command, and words as such a text. Nothing else a
// shell does is done: no variable, pattern, pipe or redirection, which are kept as they are written.

/** The words of `line`: split at blanks, a part in quotes kept whole, `\` before a character taken as that character outside `'`. */
export function wordsOf (line: string): string[] {
  const words: string[] = []
  let word: string | undefined
  let quote = ''
  for (let at = 0; at < line.length; at += 1) {
    const one = line[at] as string
    if (quote !== '') {
      if (one === quote) quote = ''
      else if (one === '\\' && quote === '"' && /["\\]/.test(line[at + 1] ?? '')) word += line[at += 1] as string
      else word += one
    } else if (one === '"' || one === "'") {
      quote = one
      word ??= ''
    } else if (/\s/.test(one)) {
      if (word !== undefined) words.push(word)
      word = undefined
    } else word = (word ?? '') + (one === '\\' && at + 1 < line.length ? line[at += 1] as string : one)
  }
  return word === undefined ? words : [...words, word]
}

/** `words` as a line that reads back as them. */
export const lineOf = (words: readonly string[]): string =>
  words.map((word) => (word !== '' && !/[\s"'\\]/.test(word) ? word : `"${word.replace(/(["\\])/g, '\\$1')}"`)).join(' ')
