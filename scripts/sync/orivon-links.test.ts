import { describe, expect, it } from 'vitest'
import { LINK_PAGES, ORIVON_LINK, SDK_LINK, SDK_REPOSITORY, pinOrivonLinks } from './orivon-links.ts'
import { REPOSITORY } from './source-file.ts'

const COMMIT = 'c'.repeat(40)

describe('pinOrivonLinks', () => {
  it('names the commit in a link of either kind, whatever ref it named, and keeps the path, fragment and punctuation', () => {
    const text = `[a](${REPOSITORY}/blob/main/docs/a.md#top). See ${REPOSITORY}/tree/v1.0.0/src/main, and \`${REPOSITORY}/blob/${'0'.repeat(40)}/x.ts\`.`
    expect(pinOrivonLinks(text, COMMIT)).toBe(`[a](${REPOSITORY}/blob/${COMMIT}/docs/a.md#top). See ${REPOSITORY}/tree/${COMMIT}/src/main, and \`${REPOSITORY}/blob/${COMMIT}/x.ts\`.`)
  })

  it('changes two links on one line, and nothing else: another repository, this one, a page of the repository with no ref, plain text', () => {
    const plain = `[s](${SDK_REPOSITORY}/blob/main/docs/a.md) [o](${REPOSITORY}/pulls) [p](https://example.com/OrivonBrowser/orivon-mvp/blob/main/a) text`
    expect(pinOrivonLinks(plain, COMMIT)).toBe(plain)
    const two = `${REPOSITORY}/blob/main/a.md and ${REPOSITORY}/blob/main/b.md`
    expect(pinOrivonLinks(two, COMMIT)).toBe(`${REPOSITORY}/blob/${COMMIT}/a.md and ${REPOSITORY}/blob/${COMMIT}/b.md`)
  })

  it('is the same on a second run', () => {
    const once = pinOrivonLinks(`${REPOSITORY}/blob/main/a.md`, COMMIT)
    expect(pinOrivonLinks(once, COMMIT)).toBe(once)
  })
})

describe('the patterns', () => {
  it('read the kind, the ref and the path of an Orivon link, and the kind and path of one of this repository', () => {
    expect([...`${REPOSITORY}/blob/main/docs/a.md`.matchAll(ORIVON_LINK)].map((match) => match.slice(1))).toEqual([['blob', 'main', 'docs/a.md']])
    expect([...`${SDK_REPOSITORY}/tree/main/docs`.matchAll(SDK_LINK)].map((match) => match.slice(1))).toEqual([['tree', 'docs']])
  })

  it('LINK_PAGES takes the pages a developer is sent to and leaves a log, the contributing guide and a source folder alone', () => {
    for (const page of ['README.md', 'INTEGRATIONS.md', 'PRE-RELEASE.md', 'docs/a.md', 'skills/s/SKILL.md', '.claude/skills/s/SKILL.md', 'packages/p/README.md', 'packages/p/commands.md', 'templates/t/README.md']) expect(LINK_PAGES.test(page), page).toBe(true)
    for (const page of ['CHANGELOG.md', 'CONTRIBUTING.md', 'packages/p/src/note.md', 'templates/t/site/note.md', 'docs/a.txt']) expect(LINK_PAGES.test(page), page).toBe(false)
  })
})
