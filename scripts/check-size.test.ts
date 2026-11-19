import { afterEach, describe, expect, it } from 'vitest'
import { checkSize, countLines, README_LIMIT_BYTES, SOURCE_LIMIT, TEST_LIMIT } from './check-size.ts'
import { lines, makeTree, removeTrees, sourceListing } from './fixture.ts'

afterEach(removeTrees)

describe('countLines', () => {
  it('counts lines, not newline characters', () => {
    expect(countLines('')).toBe(0)
    expect(countLines('a')).toBe(1)
    expect(countLines('a\n')).toBe(1)
    expect(countLines('a\nb')).toBe(2)
    expect(countLines('a\n\n')).toBe(2)
  })
})

describe('checkSize', () => {
  it('accepts files exactly at their limits', async () => {
    const root = await makeTree({
      'src/a.ts': lines(SOURCE_LIMIT),
      'src/b.js': lines(SOURCE_LIMIT),
      'src/a.test.ts': lines(TEST_LIMIT),
      'packages/p/README.md': 'x'.repeat(README_LIMIT_BYTES)
    })
    expect(await checkSize(root)).toEqual([])
  })

  it('names a source file one line over', async () => {
    const root = await makeTree({ 'src/a.ts': lines(SOURCE_LIMIT + 1) })
    expect(await checkSize(root)).toEqual([{ file: 'src/a.ts', what: expect.stringContaining('501 lines, limit 500') }])
  })

  it('holds tests to their own limit', async () => {
    const root = await makeTree({ 'a.test.ts': lines(TEST_LIMIT + 1), 'b.test.ts': lines(SOURCE_LIMIT + 1) })
    expect((await checkSize(root)).map((p) => p.file)).toEqual(['a.test.ts'])
  })

  it('names a README over 12 KB, in any directory', async () => {
    const root = await makeTree({ 'packages/p/README.md': 'x'.repeat(README_LIMIT_BYTES + 1), 'docs/guide.md': 'x'.repeat(20000) })
    expect((await checkSize(root)).map((p) => p.file)).toEqual(['packages/p/README.md'])
  })

  it('leaves declarations, other file types and dependencies alone', async () => {
    const root = await makeTree({
      'a.d.ts': lines(900), 'a.json': lines(900), 'node_modules/x/i.js': lines(900), 'out/b.js': lines(900)
    })
    expect(await checkSize(root)).toEqual([])
  })

  it('leaves a file the manifest yields, and a generated one, to the side that writes it', async () => {
    const root = await makeTree({
      'packages/contracts/src/copy.ts': lines(SOURCE_LIMIT + 50),
      'packages/standards/src/registry.ts': lines(SOURCE_LIMIT + 50),
      'packages/standards/generated/codes.ts': lines(SOURCE_LIMIT + 50),
      'packages/contracts/src/mine.test.ts': lines(SOURCE_LIMIT + 50)
    })
    expect(await checkSize(root)).toEqual([])
  })

  it('holds a hand-written file to the limit although SOURCE.json lists it', async () => {
    const root = await makeTree({
      'SOURCE.json': sourceListing(['packages/p/src/mine.ts', 'packages/p/README.md']),
      'packages/p/src/mine.ts': lines(SOURCE_LIMIT + 50),
      'packages/p/README.md': 'x'.repeat(README_LIMIT_BYTES + 1)
    })
    expect((await checkSize(root)).map((p) => p.file)).toEqual(['packages/p/README.md', 'packages/p/src/mine.ts'])
  })
})
