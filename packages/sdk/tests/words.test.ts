import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'
import { orList, shown } from '../src/words.ts'

const SRC = fileURLToPath(new URL('../src/', import.meta.url))

/** Every source this package writes: `src/synced/` holds the browser's files, whose own messages are the browser's words. */
function sources (folder = SRC): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return folder === SRC && entry.name === 'synced' ? [] : sources(join(folder, entry.name))
    return entry.name.endsWith('.ts') ? [join(folder, entry.name)] : []
  })
}

describe('words.ts', () => {
  it('shows a value the way the browser does: a string quoted and cut, anything else by its kind', () => {
    expect(shown('a')).toBe('"a"')
    expect(shown('x'.repeat(101))).toBe(`"${'x'.repeat(100)}...(101 chars)"`)
    expect(shown(undefined)).toBe('undefined')
    expect(shown(NaN)).toBe('NaN')
    expect(shown(null)).toBe('null')
    expect(shown(5)).toBe('5')
    expect(shown(false)).toBe('false')
    expect(shown([1, 2])).toBe('an array of length 2')
    expect(shown({})).toBe('an object')
    expect(shown(() => 1)).toBe('a function')
  })

  it('joins words with a comma and "or"', () => {
    expect(orList([])).toBe('')
    expect(orList(['a'])).toBe('"a"')
    expect(orList(['a', 'b'])).toBe('"a" or "b"')
    expect(orList(['a', 'b', 'c'])).toBe('"a", "b" or "c"')
  })
})

describe('what the command line calls loading a folder', () => {
  it('never says "Developer mode": Settings > Developer has a row of that name that is set from outside the browser and loads nothing', () => {
    const said = [
      ...Object.values(words).filter((value): value is string => typeof value === 'string'),
      ...words.HELP_ROWS.flat(),
      words.closing(true), words.closing(false), words.testComponent('x', true), words.testComponent('x', false),
      words.devNoUnpacked('t', true), words.devNoUnpacked('t', false), ...words.devSteps('site')
    ]
    expect(said.length).toBeGreaterThan(40)
    expect(said.filter((text) => text.includes('Developer mode'))).toEqual([])
  })

  it('names the screens of the browser as they read: the setting, then the view and its button', () => {
    expect(words.LOAD_FOLDER).toBe('turn on "Unpacked integrations" (Settings > Developer), then Integrations > Unpacked > Add folder...')
    expect(words.closing(true)).toContain(words.LOAD_FOLDER)
    expect(words.devSteps('site').join('\n')).toContain('turn on "Unpacked integrations"')
  })
})

describe('the words of a size refusal and of a name clash', () => {
  it('names the size and the limit of an asset and of a bundle, in bytes and in MiB', () => {
    expect(words.limitAsset('/big.bin', 68157440, 67108864)).toBe('asset exceeds MAX_ASSET_BYTES (68157440 > 67108864 bytes, 64 MiB): "/big.bin"')
    expect(words.limitBundle(600 * 1024 * 1024, 512 * 1024 * 1024)).toBe('bundle exceeds MAX_BUNDLE_BYTES (629145600 > 536870912 bytes, 512 MiB)')
  })

  it('writes each character that is not plain ASCII as its code point, and leaves the plain text as it is', () => {
    expect(words.withCodePoints('plain-1.js')).toBe('plain-1.js')
    expect(words.withCodePoints('caf\u00e9.js')).toBe('caf<U+00E9>.js')
    expect(words.withCodePoints('cafe\u0301.js')).toBe('cafe<U+0301>.js')
    expect(words.withCodePoints('\u{1F600}.js')).toBe('<U+1F600>.js')
  })

  it('shows a clash of plain names as before, and of names with other characters by their code points', () => {
    expect(words.walkCollision('README.md', 'Readme.md')).toBe('paths collide under percent-decoding/case/Unicode folding with "README.md" -- this bundle cannot have one identity across platforms')
    expect(words.walkCollision('caf\u00e9.js', 'cafe\u0301.js')).toBe('paths collide under percent-decoding/case/Unicode folding with "caf<U+00E9>.js", while this name is "cafe<U+0301>.js" -- this bundle cannot have one identity across platforms')
  })

  it('puts the version of the SDK first and the Orivon it is synced to after', () => {
    expect(words.versionLine('1.2.3', 'Orivon 0.1.0 (53b541ee7)')).toBe('orivon-sdk 1.2.3 · Orivon 0.1.0 (53b541ee7)')
  })
})

describe('a count and its noun', () => {
  it('takes an s for any count but one', () => {
    expect([0, 1, 2].map((count) => words.counted(count, 'file'))).toEqual(['0 files', '1 file', '2 files'])
  })

  it('reads one problem, one integration, one vector, one file as the singular in every line that counts them', () => {
    expect(words.summary(1, ['name-resolution'], ['NAMES_0_3'], 1, 1)).toBe('1 integration · name-resolution · NAMES_0_3 · 1 problem, 1 warning')
    expect(words.summary(2, [], [], 2, 0)).toBe('2 integrations · no types · no codes · 2 problems, 0 warnings')
    expect(words.testCodeLine('a', 'X_0_1', 1, 3)).toBe('a · X_0_1: 1 vector passed, 3 skipped')
    expect(words.testCodeLine('a', 'X_0_1', 2, 0)).toBe('a · X_0_1: 2 vectors passed, 0 skipped')
    expect(words.testSummary(1, 1, 1, 0, 1)).toBe('1 integration · 1 code tested · 1 vector passed, 0 skipped · 1 failure')
    expect(words.testSummary(2, 2, 2, 0, 2)).toBe('2 integrations · 2 codes tested · 2 vectors passed, 0 skipped · 2 failures')
    expect(words.hashLine('sha256:ab', 1, 1)).toBe('Bundle sha256:ab · 1 file · 1 byte')
    expect(words.hashLine('sha256:ab', 3, 186)).toBe('Bundle sha256:ab · 3 files · 186 bytes')
    expect(words.doctorSummary(1, 1, 1)).toBe('1 check, 1 warning, 1 failure')
    expect(words.initWrote('d', 't', 1)).toBe('wrote d from the t template · 1 file')
    expect(words.assetUnlistedMore(1)).toBe('1 more file is in the site folder but not in assets: run orivon-sdk hash')
    expect(words.assetUnlistedMore(2)).toBe('2 more files are in the site folder but not in assets: run orivon-sdk hash')
    expect(words.listingFileNameMore(1)).toBe('1 more file name is refused the same way')
    expect(words.listingFileNameMore(2)).toBe('2 more file names are refused the same way')
  })
})

const CALL = /\b(?:out|err|write|problem|warning|hint|fail|ok|warn)\(\s*(?:[A-Za-z_.]+,\s*)?(['"`])((?:\\.|(?!\1).)*)\1/g

/** Whether the line passes a string with words in it to something that prints or reports. */
function printsWords (text: string): boolean {
  return [...text.matchAll(CALL)].some((found) => /[A-Za-z]/.test((found[2] ?? '').replace(/\$\{[^}]*\}/g, '').replace(/\\./g, '')))
}

/** `src/words.ts` and every file of `src/words/`: the one home of the sentences. */
const inWords = (file: string): boolean => /(?:^|[\\/])words(?:\.ts|[\\/])/.test(file)

describe('where the sentences are', () => {
  it('has no file but words.ts and the files of words/ print a sentence, build a finding from one or write to a stream with one', () => {
    const offenders = sources().filter((file) => !inWords(file)).flatMap((file) => readFileSync(file, 'utf8').split('\n')
      .map((text, index) => ({ file, line: index + 1, text }))
      .filter(({ text }) => printsWords(text)))
    expect(offenders).toEqual([])
  })

  it('sees a sentence in a call, and not a line that only passes a value on', () => {
    expect(printsWords('out("hello")')).toBe(true)
    expect(printsWords('findings.push(problem(file, `is missing ${x}`))')).toBe(true)
    expect(printsWords('err(`hello ${x}`)')).toBe(true)
    expect(printsWords('process.stdout.write(`${line}\\n`)')).toBe(false)
    expect(printsWords('problem(MANIFEST_PATH, words.manifestMissing(a, b))')).toBe(false)
  })
})
