import { mkdirSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalOf, isBundled, walkSite } from '../src/bundle/walk.ts'
import { MAX_ASSET_BYTES, MAX_BUNDLE_BYTES } from '../src/synced/bundle-hash.ts'
import { MAX_BUNDLE_ENTRIES } from '../src/synced/canonical-path.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'
import { writeFiles } from './bundle-fixtures.ts'

const posix = process.platform !== 'win32'

function walked (files: Record<string, string | Buffer>): ReturnType<typeof walkSite> {
  return walkSite(writeFiles(temporary(), files))
}

describe('walkSite', () => {
  it('lists every regular file by canonical path in byte order, nested folders and .well-known included', () => {
    const { files, problems } = walked({ 'b.js': '1', 'a/z.css': '2', 'a/y/deep.txt': '3', '.well-known/orivon.json': '{}', 'C.js': '4' })
    expect(problems).toEqual([])
    expect(files.map((file) => file.canonical)).toEqual(['/.well-known/orivon.json', '/C.js', '/a/y/deep.txt', '/a/z.css', '/b.js'])
    expect(files.map((file) => [file.relative, file.size])).toContainEqual(['a/y/deep.txt', 1])
  })

  it('leaves out dot-files and dot-folders, except .well-known at the top of the site', () => {
    const { files, problems } = walked({ '.DS_Store': 'x', '.git/config': 'x', 'a/.hidden/x.js': 'x', 'a/.env': 'x', 'a/.well-known/x.json': 'x', '.well-known/.DS_Store': 'x', '.well-known/orivon.json': '{}', 'ok.js': 'x' })
    expect(problems).toEqual([])
    expect(files.map((file) => file.relative)).toEqual(['.well-known/orivon.json', 'ok.js'])
  })

  it('says which paths are bundled by the same rule, for the check that warns about unlisted files', () => {
    expect(['ok.js', 'a/b.js', '.well-known/orivon.json'].map(isBundled)).toEqual([true, true, true])
    expect(['.DS_Store', 'a/.env', '.git/config', '.well-known', 'a/.well-known/x'].map(isBundled)).toEqual([false, false, false, false, false])
  })

  it.skipIf(!posix)('refuses a symbolic link, to a file or to a folder, and does not follow it', () => {
    const root = writeFiles(temporary(), { 'real.js': 'x', 'folder/inner.js': 'x' })
    symlinkSync(join(root, 'real.js'), join(root, 'link.js'))
    symlinkSync(join(root, 'folder'), join(root, 'folderlink'))
    const { files, problems } = walkSite(root)
    expect(problems.map((found) => `${found.level} ${found.file}: ${found.what}`)).toEqual([
      `problem folderlink: ${words.walkSymlink}`,
      `problem link.js: ${words.walkSymlink}`
    ])
    expect(files.map((file) => file.relative)).toEqual(['folder/inner.js', 'real.js'])
  })

  it('refuses a node_modules folder at any depth and an out folder at the top, without reading inside them', () => {
    const { files, problems } = walked({ 'node_modules/x/index.js': 'x', 'a/node_modules/y.js': 'x', 'out/pack.json': 'x', 'a/out/ok.js': 'x', 'ok.js': 'x' })
    expect(problems).toEqual([
      { level: 'problem', file: 'a/node_modules', what: words.walkFolder('node_modules') },
      { level: 'problem', file: 'node_modules', what: words.walkFolder('node_modules') },
      { level: 'problem', file: 'out', what: words.walkFolder('out') }
    ])
    expect(files.map((file) => file.relative)).toEqual(['a/out/ok.js', 'ok.js'])
  })

  it('reports a folder that does not exist as one problem', () => {
    const { files, problems } = walkSite(join(temporary(), 'nope'))
    expect(files).toEqual([])
    expect(problems).toHaveLength(1)
    expect(problems[0]?.what).toContain('cannot be read')
  })

  it.skipIf(!posix)('refuses a file name the browser refuses on every platform, with the reason', () => {
    const { problems } = walked({ 'a:b.js': 'x', 'CON.txt': 'x', 'dot.': 'x', 'pipe|.js': 'x', 'good.js': 'x' })
    expect(problems.map((found) => [found.file, found.what])).toEqual(['CON.txt', 'a:b.js', 'dot.', 'pipe|.js'].map((name) => [name, words.walkNoCanonical(words.notCanonicalPath(`/${name}`))]))
  })

  it.skipIf(!posix)('refuses a name a URL parser would rewrite: a backslash, a tab, a trailing space', () => {
    const { problems } = walked({ 'a\\b.js': 'x', 'tab\there.js': 'x', 'space.js ': 'x' })
    expect(problems.map((found) => [found.file, found.what])).toEqual([
      ['a\\b.js', words.walkNoCanonical(words.rewrittenByUrlParser)],
      ['space.js ', words.walkNoCanonical(words.rewrittenByUrlParser)],
      ['tab\there.js', words.walkNoCanonical(words.rewrittenByUrlParser)]
    ])
  })

  it('refuses two names that are one file once case and Unicode are folded', () => {
    const root = writeFiles(temporary(), { 'Readme.md': 'x' })
    writeFileSync(join(root, 'README.md'), 'y')
    const names = walkSite(root)
    if (names.files.length === 2) {
      expect(names.problems).toEqual([{ level: 'problem', file: 'Readme.md', what: words.walkCollision('README.md', 'Readme.md') }])
    } else {
      expect(names.problems).toEqual([])
    }
    const nfc = writeFiles(temporary(), { 'caf\u00e9.js': 'x', 'cafe\u0301.js': 'y' })
    const both = walkSite(nfc)
    if (both.files.length === 2) expect(both.problems).toEqual([{ level: 'problem', file: 'caf\u00e9.js', what: words.walkCollision('cafe\u0301.js', 'caf\u00e9.js') }])
  })

  it('tells the two spellings of a name apart when they differ only in how an accent is written', () => {
    const what = words.walkCollision('cafe\u0301.js', 'caf\u00e9.js')
    expect(what).toContain('"cafe<U+0301>.js"')
    expect(what).toContain('"caf<U+00E9>.js"')
    expect(what).not.toMatch(/[\u00e9\u0301]/)
  })
})

describe('canonicalOf', () => {
  it('escapes the three characters a URL parser reads as syntax and lets the parser do the rest', () => {
    expect(canonicalOf('plain/name-1.js')).toEqual({ path: '/plain/name-1.js' })
    expect(canonicalOf('100%.js')).toEqual({ path: '/100%25.js' })
    expect(canonicalOf('what?.js')).toEqual({ path: '/what%3F.js' })
    expect(canonicalOf('#1/x.js')).toEqual({ path: '/%231/x.js' })
    expect(canonicalOf('a b.js')).toEqual({ path: '/a%20b.js' })
    expect(canonicalOf('café.js')).toEqual({ path: '/caf%C3%A9.js' })
    expect(canonicalOf('@scope/pkg~1+2=3,4.js')).toEqual({ path: '/@scope/pkg~1+2=3,4.js' })
  })

  it('gives no path for a name with no canonical form', () => {
    expect(canonicalOf('a/../b.js')).toHaveProperty('why')
    expect(canonicalOf('a//b.js')).toHaveProperty('why')
    expect(canonicalOf('x'.repeat(1100))).toHaveProperty('why')
  })
})

describe('the limits the browser holds a bundle to', () => {
  it('refuses more leaves than MAX_BUNDLE_ENTRIES, and does not count the ddoc', () => {
    const many: Record<string, string> = {}
    for (let at = 0; at < MAX_BUNDLE_ENTRIES; at += 1) many[`f/${String(at)}.txt`] = ''
    many['.well-known/orivon-ddoc.json'] = '{}'
    expect(walked(many).problems).toEqual([])
    many['one-more.txt'] = ''
    expect(walked(many).problems).toEqual([{ level: 'problem', file: '.well-known/orivon.json', what: words.limitEntries(MAX_BUNDLE_ENTRIES + 1, MAX_BUNDLE_ENTRIES) }])
  }, 60_000)

  it('refuses a file over MAX_ASSET_BYTES and a bundle over MAX_BUNDLE_BYTES, by size, without reading a byte', () => {
    const root = temporary()
    mkdirSync(join(root, 'sparse'))
    writeFileSync(join(root, 'big.bin'), '')
    truncateSync(join(root, 'big.bin'), MAX_ASSET_BYTES + 1)
    const refusal = walkSite(root).problems
    expect(refusal).toEqual([{ level: 'problem', file: 'big.bin', what: words.limitAsset('/big.bin', MAX_ASSET_BYTES + 1, MAX_ASSET_BYTES) }])
    expect(refusal[0]?.what).toBe('asset exceeds MAX_ASSET_BYTES (67108865 > 67108864 bytes, 64 MiB): "/big.bin"')
    const parts = Math.ceil(MAX_BUNDLE_BYTES / MAX_ASSET_BYTES) + 1
    const total = temporary()
    for (let at = 0; at < parts; at += 1) {
      writeFileSync(join(total, `part-${String(at)}.bin`), '')
      truncateSync(join(total, `part-${String(at)}.bin`), MAX_ASSET_BYTES)
    }
    expect(walkSite(total).problems).toEqual([{ level: 'problem', file: '.well-known/orivon.json', what: words.limitBundle(parts * MAX_ASSET_BYTES, MAX_BUNDLE_BYTES) }])
  })
})
