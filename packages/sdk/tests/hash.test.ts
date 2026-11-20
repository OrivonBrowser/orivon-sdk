import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadCompat, manifestBytesLimit } from '../src/compat.ts'
import * as words from '../src/words.ts'
import { BASE_MANIFEST, MANIFEST } from './bundle-fixtures.ts'
import { frozenCopy, project, run, temporary } from './bundle-support.ts'
import { FIXTURES } from './support.ts'

const DDOC = '.well-known/orivon-ddoc.json'
const NO_ENV = {}

// THE FROZEN VECTOR. `fixtures/frozen/site` is a three-file bundle (the manifest, index.html, app.js) as it stands after
// `hash`: its `assets[]` and its ddoc are committed. Its hash was computed once with the synced browser code and checked
// against a second, independent implementation (the ports tool's `hash`, which wrote byte-identical manifest and ddoc
// files). The numbers below never change with this package: a change to either means the bundle hash moved, which
// invalidates every pin the browser holds and every Store listing. The 328 bytes of the line are the three files' own: 186 of the
// manifest, 113 of index.html and 29 of app.js.
const FROZEN = {
  hash: 'sha256:cf6626b64968a6318587fa8e1cb48b70c26dacf1a17ed14e7a7d36082773e501',
  leaves: {
    '/.well-known/orivon.json': 'sha256:b209a8a649cc627768dc7c536a5a4fd7891fe1b4063c73e583e8b4c162ba51a9',
    '/app.js': 'sha256:4c47a226204088f7de1f60ba64008a25da09b423d4cc6568c245ab2b2bb7c000',
    '/index.html': 'sha256:d636a06b4f26fda8ac46061f34d918aaf23536839116f7a32dc48f1e6689c041'
  },
  line: `Bundle sha256:cf6626b64968a6318587fa8e1cb48b70c26dacf1a17ed14e7a7d36082773e501 · 3 files · 328 bytes`
}
const FROZEN_PROJECT = `${FIXTURES}frozen`

const read = (root: string, path: string): string => readFileSync(join(root, 'site', path), 'utf8')

describe('hash on the frozen vector', () => {
  it('finds the committed folder declared, and prints the committed hash', async () => {
    const ran = await run(FROZEN_PROJECT, NO_ENV, 'hash', '--check')
    expect(ran).toEqual({ code: 0, out: [FROZEN.line], err: [] })
    expect(JSON.parse(readFileSync(join(FROZEN_PROJECT, 'site', DDOC), 'utf8'))).toEqual({ bundleHash: FROZEN.hash, leaves: FROZEN.leaves })
  })

  it('writes the same manifest and ddoc, byte for byte, from the folder as a developer writes it', async () => {
    const root = frozenCopy()
    writeFileSync(join(root, 'site', MANIFEST), read(root, MANIFEST).replace('  "assets": [\n    "app.js"\n  ],\n', ''))
    rmSync(join(root, 'site', DDOC))
    const ran = await run(root, NO_ENV, 'hash')
    expect(ran).toEqual({ code: 0, out: [words.hashWrote(`site/${MANIFEST}`), words.hashWrote(`site/${DDOC}`), FROZEN.line], err: [] })
    expect(read(root, MANIFEST)).toBe(readFileSync(join(FROZEN_PROJECT, 'site', MANIFEST), 'utf8'))
    expect(read(root, DDOC)).toBe(readFileSync(join(FROZEN_PROJECT, 'site', DDOC), 'utf8'))
  })

  it('writes nothing on a second run and prints the same line', async () => {
    const root = frozenCopy()
    const before = [read(root, MANIFEST), read(root, DDOC)]
    expect(await run(root, NO_ENV, 'hash')).toEqual({ code: 0, out: [FROZEN.line], err: [] })
    expect([read(root, MANIFEST), read(root, DDOC)]).toEqual(before)
  })
})

describe('hash --check', () => {
  it('fails on a stale assets[] and a stale ddoc, writes nothing and exits 1', async () => {
    const root = frozenCopy()
    writeFileSync(join(root, 'site', 'extra.js'), 'export {}\n')
    const before = [read(root, MANIFEST), read(root, DDOC)]
    const ran = await run(root, NO_ENV, 'hash', '--check')
    expect(ran).toEqual({ code: 1, out: [`problem ${MANIFEST}: ${words.assetsStale}`, `problem ${DDOC}: ${words.ddocStale}`], err: [] })
    expect([read(root, MANIFEST), read(root, DDOC)]).toEqual(before)
    expect(existsSync(join(root, 'site', 'extra.js'))).toBe(true)
  })

  it('fails on a ddoc that is missing, naming it, and on a file whose bytes changed under an unchanged list', async () => {
    const root = frozenCopy()
    rmSync(join(root, 'site', DDOC))
    expect(await run(root, NO_ENV, 'hash', '--check')).toEqual({ code: 1, out: [`problem ${DDOC}: ${words.ddocMissing}`], err: [] })
    const changed = frozenCopy()
    writeFileSync(join(changed, 'site', 'app.js'), 'console.log("changed")\n')
    expect(await run(changed, NO_ENV, 'hash', '--check')).toEqual({ code: 1, out: [`problem ${DDOC}: ${words.ddocStale}`], err: [] })
  })

  it('passes once hash has run, and hash puts a stale folder right', async () => {
    const root = frozenCopy()
    writeFileSync(join(root, 'site', 'extra.js'), 'export {}\n')
    expect((await run(root, NO_ENV, 'hash')).code).toBe(0)
    expect(JSON.parse(read(root, MANIFEST)).assets).toEqual(['app.js', 'extra.js'])
    const ran = await run(root, NO_ENV, 'hash', '--check')
    expect(ran.code).toBe(0)
    expect(ran.out[0]).toMatch(/^Bundle sha256:[0-9a-f]{64} · 4 files · \d+ bytes$/)
  })

  it('finds the good fixture of the other commands declared', async () => {
    expect((await run(`${FIXTURES}good`, NO_ENV, 'hash', '--check')).code).toBe(0)
  })
})

describe('hash writes assets[] and nothing else of the manifest', () => {
  it('keeps the key order, the indentation and the other arrays as written, and lists every file but the manifest, the entry and the ddoc', async () => {
    const written = '{\n    "orivonApiVersion": 0,\n    "capabilities": {},\n    "assets": ["old.js"],\n    "entry": "index.html",\n    "icons": [ "a",  "b" ],\n    "id": "com.example.keep",\n    "name": "Keep",\n    "version": "1.0.0"\n}\n'
    const root = project({ 'index.html': '<title>x</title>', 'z/b.js': '1', 'a.js': '2', '.DS_Store': 'x', 'a b.css': '3', '.well-known/other.json': '{}' })
    writeFileSync(join(root, 'site', MANIFEST), written)
    expect((await run(root, NO_ENV, 'hash')).code).toBe(0)
    expect(read(root, MANIFEST)).toBe(written.replace('["old.js"]', '[".well-known/other.json", "a%20b.css", "a.js", "z/b.js"]'))
    const ddoc = JSON.parse(read(root, DDOC)) as { leaves: Record<string, string> }
    expect(Object.keys(ddoc.leaves)).toEqual(['/.well-known/orivon.json', '/.well-known/other.json', '/a%20b.css', '/a.js', '/index.html', '/z/b.js'])
  })

  it('preserves a byte-order mark and a manifest on one line', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' })
    writeFileSync(join(root, 'site', MANIFEST), `﻿${JSON.stringify({ id: 'com.example.one', entry: 'index.html' })}`)
    expect((await run(root, NO_ENV, 'hash')).code).toBe(0)
    expect(readFileSync(join(root, 'site', MANIFEST), 'utf8')).toBe('﻿{"id":"com.example.one","entry":"index.html","assets":["a.js"]}')
  })

  it('removes assets when only the entry and the manifest remain, because the browser refuses an empty array', async () => {
    const root = project({ 'index.html': 'x' })
    writeFileSync(join(root, 'site', MANIFEST), '{\n  "id": "com.example.one",\n  "entry": "index.html",\n  "assets": ["gone.js"]\n}\n')
    const ran = await run(root, NO_ENV, 'hash')
    expect(ran.code).toBe(0)
    expect(read(root, MANIFEST)).toBe('{\n  "id": "com.example.one",\n  "entry": "index.html"\n}\n')
    expect(ran.out.at(-1)).toMatch(/ · 2 files · /)
  })
})

describe('hash refuses what it cannot declare', () => {
  const problems = async (root: string, ...args: string[]): Promise<string[]> => {
    const ran = await run(root, NO_ENV, 'hash', ...args)
    expect(ran.code).toBe(1)
    expect(ran.err).toEqual([])
    return ran.out
  }

  it('says there is no project file, and no manifest', async () => {
    expect(await problems(temporary())).toEqual([`problem orivon-sdk.json: ${words.configMissing()}`])
    const root = project({ 'index.html': 'x' })
    rmSync(join(root, 'site', MANIFEST))
    expect(await problems(root)).toEqual([`problem ${MANIFEST}: ${words.manifestMissing('site', MANIFEST)}`])
  })

  it('says what is wrong with the entry', async () => {
    const withManifest = (manifest: object, files: Record<string, string> = { 'index.html': 'x' }): string => project(files, manifest)
    expect(await problems(withManifest({ id: 'x' }))).toEqual([`problem ${MANIFEST}: ${words.required('entry')}`])
    expect(await problems(withManifest({ entry: 5 }))).toEqual([`problem ${MANIFEST}: ${words.mustBeString('entry', 5)}`])
    expect(await problems(withManifest({ entry: 'missing.html' }))).toEqual([`problem ${MANIFEST}: ${words.notAFile('entry', 'missing.html')}`])
    expect(await problems(withManifest({ entry: '.hidden.html' }, { '.hidden.html': 'x' }))).toEqual([`problem ${MANIFEST}: ${words.entryNotBundled('.hidden.html')}`])
  })

  it('names a file the browser refuses and a folder that does not belong, before anything is written', async () => {
    const root = project({ 'index.html': 'x', 'bad:name.js': 'x', 'node_modules/a.js': 'x' })
    const before = read(root, MANIFEST)
    const out = await problems(root)
    expect(out).toContain(`problem bad:name.js: ${words.walkNoCanonical(words.notCanonicalPath('/bad:name.js'))}`)
    expect(out).toContain(`problem node_modules: ${words.walkFolder('node_modules')}`)
    expect(read(root, MANIFEST)).toBe(before)
    expect(existsSync(join(root, 'site', DDOC))).toBe(false)
  })

  it('refuses an out folder inside the site folder', async () => {
    const root = temporary()
    writeFileSync(join(root, 'orivon-sdk.json'), '{"sdk": 1, "site": "site", "out": "site/dist"}\n')
    expect(await problems(root)).toEqual([`problem orivon-sdk.json: ${words.outInsideSite('site/dist', 'site')}`])
  })

  it('refuses an option it does not take, and --check on nothing else', async () => {
    expect(await run(FROZEN_PROJECT, NO_ENV, 'hash', '--kubo')).toEqual({ code: 2, out: [], err: [words.usageError(words.unknownOption('hash', '--kubo'))] })
  })
})

describe('hash holds the manifest to the size the browser reads', () => {
  const limit = manifestBytesLimit(loadCompat().at(-1) as ReturnType<typeof loadCompat>[number]) as number

  it('records the limit in the compatibility table, as the browser works it out', () => {
    expect(limit).toBe((4096 - 2) * 64 + 16 * 1024)
  })

  it('refuses a manifest past it, in the browser\'s words, and writes nothing', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' }, { ...BASE_MANIFEST, filler: 'x'.repeat(limit) })
    const before = read(root, MANIFEST)
    const ran = await run(root, NO_ENV, 'hash')
    expect(ran.code).toBe(1)
    const bytes = Number(/it is (\d+) with/.exec(ran.out[0] ?? '')?.[1])
    expect(bytes).toBeGreaterThan(limit)
    expect(ran.out).toEqual([`problem ${MANIFEST}: ${words.manifestTooBig(bytes, limit)}`])
    expect(read(root, MANIFEST)).toBe(before)
    expect(existsSync(join(root, 'site', DDOC))).toBe(false)
  })

  it('takes a manifest that fits, and pack refuses the one that does not', async () => {
    const fits = project({ 'index.html': 'x' }, { ...BASE_MANIFEST, filler: 'x'.repeat(limit - 2000) })
    expect((await run(fits, NO_ENV, 'hash')).code).toBe(0)
    const over = project({ 'index.html': 'x' }, { ...BASE_MANIFEST, filler: 'x'.repeat(limit) })
    expect((await run(over, NO_ENV, 'pack')).code).toBe(1)
  })
})
