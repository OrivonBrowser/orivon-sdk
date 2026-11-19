import { describe, expect, it } from 'vitest'
import { readManifest } from '../src/manifest-read.ts'
import { problem } from '../src/findings.ts'
import { MANIFEST_PATH } from '../src/site.ts'
import * as words from '../src/words.ts'
import { memorySite } from './support.ts'

const read = (content?: string | Buffer): ReturnType<typeof readManifest> => readManifest(memorySite(content === undefined ? {} : { [MANIFEST_PATH]: content }), 'site')

describe('readManifest', () => {
  it('returns the parsed manifest and no problem', () => {
    expect(read('{ "id": "a.b" }')).toEqual({ manifest: { id: 'a.b' }, problems: [] })
  })

  it('reads a file that starts with a byte order mark', () => {
    expect(read(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{}')])).problems).toEqual([])
  })

  it('says the manifest is missing, naming where it is read from', () => {
    expect(read()).toEqual({ manifest: undefined, problems: [problem(MANIFEST_PATH, words.manifestMissing('site', MANIFEST_PATH))] })
  })

  it('gives the line and column of a syntax error, and the reason', () => {
    const result = read('{\n  "id": "a.b",\n  "name": }\n')
    expect(result.manifest).toBeUndefined()
    expect(result.problems).toHaveLength(1)
    expect(result.problems[0]).toMatchObject({ level: 'problem', file: MANIFEST_PATH, what: expect.stringMatching(/^is not valid JSON, at line 3 column 11: unexpected "}"/) })
  })

  it('gives the end of the text for a manifest that stops short', () => {
    expect(read('{ "id": ').problems[0]?.what).toMatch(/^is not valid JSON, at line 1 column 9: the text ends before/)
  })

  it('refuses text that is not UTF-8, and a manifest that is not an object', () => {
    expect(read(Buffer.from([0xff, 0xfe, 0x7b])).problems).toEqual([problem(MANIFEST_PATH, words.manifestUnreadable('it is not UTF-8 text'))])
    expect(read('[1]').problems).toEqual([problem(MANIFEST_PATH, words.manifestNotObject([1]))])
  })
})
