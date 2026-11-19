import { afterEach, describe, expect, it } from 'vitest'
import { checkDocsLinks, linksOf, orivonPathsOf, resolveLink, ALLOWLIST_FILE } from './check-docs-links.ts'
import { makeTree, removeTrees } from './fixture.ts'
import { makeCheckout } from './sync/git-fixture.ts'
import { REPOSITORY, serializeSourceFile } from './sync/source-file.ts'

afterEach(removeTrees)

const BLOB = `${REPOSITORY}/blob/main`
const HASH = `sha256:${'0'.repeat(64)}`

function sourceJson (commit: string, froms: string[]): string {
  const files = Object.fromEntries(froms.map((from) => [`packages/contracts/${from}`, { from, upstream: HASH, here: HASH }]))
  return serializeSourceFile({ repository: REPOSITORY, commit, orivonVersion: null, published: true, syncedAt: '2026-01-01T00:00:00.000Z', files, generated: {} })
}

const allowlist = (...entries: [string, string][]): string => JSON.stringify({ paths: entries.map(([path, reason]) => ({ path, reason })) })

describe('linksOf', () => {
  it('reads inline links, images, titles, angle brackets and reference definitions with their lines', () => {
    const text = ['# T', '[a](one.md) and ![b](two.png "t")', '[c]: <three.md>', '[d](<four five.md>)'].join('\n')
    expect(linksOf(text)).toEqual([
      { target: 'one.md', line: 2 }, { target: 'two.png', line: 2 }, { target: 'three.md', line: 3 }, { target: 'four five.md', line: 4 }
    ])
  })

  it('leaves out what sits in fenced code or inline code', () => {
    const text = ['`[x](code-span.md)`', '```', '[y](fenced.md)', '```', '~~~md', '[z](tilde.md)', '~~~', '[ok](kept.md)'].join('\n')
    expect(linksOf(text)).toEqual([{ target: 'kept.md', line: 8 }])
  })
})

describe('orivonPathsOf', () => {
  it('finds a path anywhere, code included, without its fragment, query, trailing punctuation or slash', () => {
    const text = [`see ${BLOB}/docs/a.md#top.`, `\`${BLOB}/src/contracts/\``, `[x](${BLOB}/docs/b.md?plain=1)`, `${REPOSITORY}/blob/v1/docs/c.md`].join('\n')
    expect(orivonPathsOf(text)).toEqual([{ target: 'docs/a.md', line: 1 }, { target: 'src/contracts', line: 2 }, { target: 'docs/b.md', line: 3 }])
  })
})

describe('resolveLink', () => {
  it('resolves against the page, decodes escapes, takes a leading slash from the root and refuses to leave the repository', () => {
    expect(resolveLink('docs/a.md', 'b.md#x')).toBe('docs/b.md')
    expect(resolveLink('docs/a.md', '../README.md')).toBe('README.md')
    expect(resolveLink('docs/a.md', 'a%20b.md')).toBe('docs/a b.md')
    expect(resolveLink('docs/a.md', '/packages/x/README.md')).toBe('packages/x/README.md')
    expect(resolveLink('docs/a.md', '../../outside.md')).toBeUndefined()
  })
})

describe('checkDocsLinks: relative links', () => {
  it('accepts a link to a file, an address, a mail address and a fragment', async () => {
    const root = await makeTree({
      'docs/a.md': '[b](b.md) [r](../README.md#top) [w](https://example.com) [m](mailto:a@example.com) [h](#here)\n',
      'docs/b.md': '# B\n',
      'README.md': '# R\n'
    })
    expect(await checkDocsLinks(root)).toEqual([])
  })

  it('names the page and line of a link to a missing file and one that leaves the repository', async () => {
    const root = await makeTree({ 'docs/a.md': '# A\n\n[b](gone.md)\n[c](../../elsewhere.md)\n', 'README.md': '# R\n' })
    expect(await checkDocsLinks(root)).toEqual([
      { file: 'docs/a.md', line: 3, what: expect.stringContaining('gone.md, which is no file here (docs/gone.md)') },
      { file: 'docs/a.md', line: 4, what: expect.stringContaining('leaves the repository') }
    ])
  })

  it('does not take a folder for a file', async () => {
    const root = await makeTree({ 'docs/a.md': '[d](dir)\n', 'docs/dir/x.md': '# X\n' })
    expect((await checkDocsLinks(root)).map((p) => p.line)).toEqual([1])
  })

  it('reads the pages a developer is sent to and leaves other Markdown alone', async () => {
    const bad = '[x](nowhere.md)\n'
    const root = await makeTree({
      'README.md': bad, 'packages/p/README.md': bad, 'packages/p/commands.md': bad, 'templates/t/README.md': bad,
      'skills/s/SKILL.md': bad, '.claude/skills/s/SKILL.md': bad, 'CHANGELOG.md': bad, 'CONTRIBUTING.md': bad, 'packages/p/src/note.md': bad
    })
    expect((await checkDocsLinks(root)).map((p) => p.file)).toEqual([
      '.claude/skills/s/SKILL.md', 'README.md', 'packages/p/README.md', 'packages/p/commands.md', 'skills/s/SKILL.md', 'templates/t/README.md'
    ])
  })

  it('skips a link a template still has to fill', async () => {
    const root = await makeTree({ 'templates/t/README.md': '[x]({{docs}}/a.md)\n' })
    expect(await checkDocsLinks(root)).toEqual([])
  })
})

describe('checkDocsLinks: links into Orivon', () => {
  it('accepts a path a synced file comes from, a folder above one and a source the sync reads', async () => {
    const root = await makeTree({
      'SOURCE.json': sourceJson('a'.repeat(40), ['src/contracts/manifest.ts']),
      'docs/a.md': [`${BLOB}/src/contracts/manifest.ts`, `${BLOB}/src/contracts`, `${BLOB}/src/main/integrations/install-plan.ts`].join('\n')
    })
    expect(await checkDocsLinks(root)).toEqual([])
  })

  it('accepts a listed path, and names an unlisted one with its page and line', async () => {
    const root = await makeTree({
      [ALLOWLIST_FILE]: allowlist(['docs/architecture/integrations.md', 'the normative page, not copied']),
      'docs/a.md': `# A\n[i](${BLOB}/docs/architecture/integrations.md)\n[j](${BLOB}/docs/architecture/other.md)\n`
    })
    expect(await checkDocsLinks(root)).toEqual([{ file: 'docs/a.md', line: 3, what: expect.stringContaining('docs/architecture/other.md in Orivon') }])
  })

  it('names a listed path that no page links to, one a synced file covers, a missing reason and a repeat', async () => {
    const root = await makeTree({
      'SOURCE.json': sourceJson('a'.repeat(40), ['src/contracts/manifest.ts']),
      [ALLOWLIST_FILE]: JSON.stringify({ paths: [
        { path: 'docs/unused.md', reason: 'x' }, { path: 'src/contracts/manifest.ts', reason: 'y' }, { path: 'docs/nothing.md', reason: ' ' }, { path: 'docs/unused.md', reason: 'z' }
      ] }),
      'docs/a.md': `${BLOB}/src/contracts/manifest.ts\n`
    })
    const whats = (await checkDocsLinks(root)).map((p) => p.what)
    expect(whats).toEqual(expect.arrayContaining([
      expect.stringContaining('entry 2 needs a non-empty "path"'),
      expect.stringContaining('lists docs/unused.md twice'),
      expect.stringContaining('lists docs/unused.md, which no page links to'),
      expect.stringContaining('lists src/contracts/manifest.ts, which a synced file comes from')
    ]))
    expect(whats).toHaveLength(4)
  })

  it('fails on an allowlist that is not JSON or has no paths array', async () => {
    expect((await checkDocsLinks(await makeTree({ [ALLOWLIST_FILE]: '{' }))).map((p) => p.what)).toEqual(['is not valid JSON'])
    expect((await checkDocsLinks(await makeTree({ [ALLOWLIST_FILE]: '{}' }))).map((p) => p.what)).toEqual([expect.stringContaining('"paths" array')])
  })

  it('with --against, asks the checkout whether each linked path exists at the recorded commit', async () => {
    const { root: orivon, commit } = await makeCheckout({ 'docs/architecture/here.md': '# here\n', 'src/contracts/manifest.ts': 'export {}\n' })
    const root = await makeTree({
      'SOURCE.json': sourceJson(commit, ['src/contracts/manifest.ts']),
      [ALLOWLIST_FILE]: allowlist(['docs/architecture/here.md', 'normative'], ['docs/architecture/gone.md', 'normative']),
      'docs/a.md': `${BLOB}/docs/architecture/here.md\n${BLOB}/docs/architecture/gone.md\n${BLOB}/src/contracts\n`
    })
    expect(await checkDocsLinks(root)).toEqual([])
    expect(await checkDocsLinks(root, { orivonCheckout: orivon })).toEqual([
      { file: 'docs/a.md', line: 2, what: expect.stringContaining(`docs/architecture/gone.md, which Orivon does not hold at ${commit.slice(0, 9)}`) }
    ])
  })
})
