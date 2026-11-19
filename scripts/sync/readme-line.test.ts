import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from '../lib.ts'
import { COMPAT_PAGES, compatLine, findCompatLine, withCompatLine } from './readme-line.ts'

const COMMIT = 'abcdef0123456789abcdef0123456789abcdef01'

describe('CLAUDE.md', () => {
  it('names, for the compatibility line, the pages COMPAT_PAGES lists', async () => {
    const text = (await readFile(join(REPO_ROOT, 'CLAUDE.md'), 'utf8')).replace(/\s+/g, ' ')
    const sentence = /`COMPAT_PAGES` in `scripts\/sync\/readme-line\.ts` names: ([^;]*);/.exec(text)
    expect(sentence).not.toBeNull()
    const named = [...(sentence?.[1] ?? '').matchAll(/`([^`]+)`/g)].map((match) => match[1])
    expect(named).toEqual([...COMPAT_PAGES])
  })
})

describe('the compatibility line', () => {
  it('names the version of a release and the commit of anything else', () => {
    expect(compatLine('1.2.3', COMMIT)).toBe('Synced from Orivon 1.2.3 (abcdef012)')
    expect(compatLine(null, COMMIT)).toBe('Synced from Orivon at abcdef012 (no release)')
  })

  it('is found and replaced in a page, in either form, and absent from one without it', () => {
    for (const line of [compatLine('1.2.3', COMMIT), compatLine(null, COMMIT)]) {
      expect(findCompatLine(`# A\n\n${line}\n`)).toBe(line)
      expect(withCompatLine(`# A\n\n${line}\n`, 'Synced from Orivon at 000000000 (no release)')).toBe('# A\n\nSynced from Orivon at 000000000 (no release)\n')
    }
    expect(findCompatLine('# A\n')).toBeUndefined()
    expect(withCompatLine('# A\n', 'x')).toBeUndefined()
  })
})
