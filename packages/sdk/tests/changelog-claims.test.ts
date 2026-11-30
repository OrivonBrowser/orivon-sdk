// What CHANGELOG.md says of work not yet released holds, where a review found a sentence that said more than the record shows: how far a first visit by the
// address was tried, which npm versions install the repository from its lock, what `check` says of an entry page and of pages in folders, and what the early file does after a
// change of an element's marker that it was never told of.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url))
/** The CHANGELOG on one line for each entry's text, so a sentence is found wherever the file wraps it. */
const changelog = async (): Promise<string> => (await readFile(join(REPO_ROOT, 'CHANGELOG.md'), 'utf8')).replace(/\s+/g, ' ')
/** The entry that begins with `start`, to the next entry. */
const entry = (text: string, start: string): string => {
  const from = text.indexOf(`- ${start}`)
  expect(from, `an entry that begins "${start}"`).toBeGreaterThanOrEqual(0)
  const next = text.indexOf(' - ', from + 1)
  return text.slice(from, next === -1 ? undefined : next)
}

describe('CHANGELOG.md, the way from the packed file to a visit', () => {
  it('says the first visit by the address was made by hand at an SDK commit, that no test of this repository holds it and that nothing runs it again', async () => {
    const said = entry(await changelog(), '`docs/site-publishing.md` and the publishing page')
    expect(said).toContain('was made by hand at SDK commit bfd7dc9, no test of this repository holds it, and nothing runs it again when `pack` changes')
    expect(said).toContain('a development build of Orivon (not the commit the SDK is synced to)')
    expect(said).not.toContain('a spec of Orivon')
    expect(said).not.toMatch(/branch|checkout|worktree|feat\/|\/home\/|~\//)
  })
})

describe('CHANGELOG.md, the npm versions that install the repository', () => {
  it('names 10.5 to 11.21 as the versions `npm ci` was run under on the fixed lock, and says npm 12.2 only wrote the same lock', async () => {
    const said = entry(await changelog(), '`npm ci` installs the repository again')
    expect(said).toContain('under every npm tried, 10.5 to 11.21 (npm 12.2 writes the same lock)')
    expect(said).toContain('the other versions tried, 10.5 to 11.21, refuse it, and so does npm 12.2')
    expect(await changelog(), 'the range 10.5 to 12.2 stands nowhere').not.toContain('10.5 to 12.2')
  })
})

describe('CHANGELOG.md, what `check` says of an entry page and of pages in folders', () => {
  it('says the entry hint, the example of an entry in a folder, the folder warning and the base the two readers read apart', async () => {
    const said = entry(await changelog(), '`check` says of an entry page')
    for (const part of [
      'loads none through a tag or an `@import`',
      'an import of an inline module still decides nothing',
      '`reachEntryNothingTellsAt`',
      'no longer counts or names the entry page',
      '`\\v/docs/`',
      '`addressText` in `bundle/page-head.ts`',
      'The frozen value that moves is the entry hint of `words-frozen.test.ts`'
    ]) expect(said, part).toContain(part)
  })
})

describe('CHANGELOG.md, what the early file does after a change of an element\'s marker', () => {
  it('says a function a script sets after the change stays for a change made to an element in the page, a promise\'s then included, and not for one made out of the page or in a shadow tree', async () => {
    const said = entry(await changelog(), 'The early file applies a marker\'s change wherever it meets it')
    for (const part of [
      'before the file comes, stays when the change was made to an element in the page, which the observer is told of',
      'a script of its own is any that runs once the script that made the change has ended, a promise\'s `then` included: `/notclosedlater/` sets it in a `then`, `R.` as written and now, in the three engines',
      'does not stay after a change made while the element was out of the page or in a shadow tree (Not closed, below)',
      'is replaced by the attribute\'s when the file is handed over, since the observer is told when that script ends'
    ]) expect(said, part).toContain(part)
  })

  it('says the function the morphing script sets is replaced when the script ends for a marker the document holds, and when the file is handed over for one it does not', async () => {
    const said = entry(await changelog(), 'The early file applies a marker\'s change wherever it meets it')
    expect(said).toContain('is replaced when the script ends where the document holds the marker\'s rows, and when the file is handed over where it does not')
    expect(said, 'the sentence that said the script\'s end alone').not.toContain('is replaced when the script ends, since the observer is told then')
  })

  it('lists, with their pages and readings, what the file cannot know: a function set after a change no record names, what an element held compared by value, a second change, and the same code with the file late', async () => {
    const said = entry(await changelog(), 'The early file applies a marker\'s change wherever it meets it')
    for (const part of [
      '`/detachedafter/`: `R.` as written, `B.` built; `/detachedoff/`, a function set for an event only the old marker names: `BQ.` as written, `B.` built; `/shadowafter/`: `AR.` as written, `AB.` built; the three engines alike, three rounds each',
      '`/samefnlater/`: `R.` as written, `B.` built; `/emptythen/`: `.` as written, `B.` built; the three engines alike, three rounds each',
      '(the stand only: the second change to a marker the document holds, or the marker removed, reads `.` as written and `R.` by the file; no browser opened it)',
      '`/samecodelate/`, a button whose `onclick` takes itself off, clicked, then morphed to the next page\'s button with the same code before that page\'s file loads: `A.` as written, `AA.` built, in the three engines, three rounds each'
    ]) expect(said, part).toContain(part)
  })

  it('says a browser reaches the stand\'s case of a file a running script appends only with no policy', async () => {
    expect(entry(await changelog(), 'The early file applies a marker\'s change wherever it meets it')).toContain('a sequence a browser reaches only with no policy, since a registered site\'s policy refuses an inline script')
  })

  it('has an entry that says which sentences were corrected and what is now said', async () => {
    const said = entry(await changelog(), 'Two sentences of the entry on a marker\'s change are corrected')
    for (const part of ['what its list of what is not closed lacked is said', 'its item on the same code with the file late says it was opened', 'the early file is not changed']) expect(said, part).toContain(part)
  })
})
