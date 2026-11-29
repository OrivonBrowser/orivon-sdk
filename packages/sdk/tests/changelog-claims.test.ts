// What CHANGELOG.md says of work not yet released holds, where a review found a sentence that said more than the record shows: how far a first visit by the
// address was tried, which npm versions install the repository from its lock, and what `check` says of an entry page and of pages in folders.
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
