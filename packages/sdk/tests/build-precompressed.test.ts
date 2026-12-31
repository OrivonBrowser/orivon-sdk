// `build` ships no pre-compressed copy of a file it ships: a `.gz` or `.br` beside its plain file is left out with one warning that
// counts them. One with no plain file beside it is a file of the site and stays, with a warning that names it, as an archive stays:
// a gateway hands it back as it is, still compressed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { withoutPrecompressed } from '../src/bundle/precompressed.ts'
import type { BundleFile } from '../src/bundle/walk.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { ENV, builtCopy, treeOf } from './build-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const fileOf = (relative: string): BundleFile => ({ relative, canonical: `/${relative}`, absolute: `/site/${relative}`, size: 1 })

describe('the pre-compressed files of a site', () => {
  it('leaves out each .gz and .br beside its plain file, in any folder, and counts them', () => {
    const found = withoutPrecompressed(['index.html', 'assets/app.js', 'assets/app.js.gz', 'assets/app.js.br', 'deep/a/b.css', 'deep/a/b.css.BR'].map(fileOf))
    expect(found.files.map((file) => file.relative)).toEqual(['index.html', 'assets/app.js', 'deep/a/b.css'])
    expect(found.twins).toBe(3)
    expect(found.alone).toEqual([])
  })

  it('keeps one with no plain file beside it and names it, and keeps a .tar.gz, which is meant to arrive as it is', () => {
    const found = withoutPrecompressed(['index.html', 'data/notes.json.br', 'data/other.json', 'logs.gz', 'release.tar.gz', 'gz', 'not.gzip'].map(fileOf))
    expect(found.files.map((file) => file.relative)).toEqual(['index.html', 'data/notes.json.br', 'data/other.json', 'logs.gz', 'release.tar.gz', 'gz', 'not.gzip'])
    expect(found.twins).toBe(0)
    expect(found.alone).toEqual(['data/notes.json.br', 'logs.gz'])
  })

  it('leaves out the copies of a file and keeps a lone one in the same folder, each by its own plain file', () => {
    const found = withoutPrecompressed(['a.js', 'a.js.gz', 'b.js.gz', 'b.js.br'].map(fileOf))
    expect(found.files.map((file) => file.relative)).toEqual(['a.js', 'b.js.gz', 'b.js.br'])
    expect(found.twins).toBe(1)
    expect(found.alone).toEqual(['b.js.gz', 'b.js.br'])
  })
})

describe('build, with pre-compressed files in the output', () => {
  it('ships none beside its plain file and one warning counts them; each one alone is shipped and named in a warning', async () => {
    const root = builtCopy()
    const files: Record<string, string> = {
      'build/index.html': '<!doctype html>\n<html><head><title>Built</title><script src="./assets/app.js"></script></head><body></body></html>\n',
      'build/assets/app.js': 'document.title = "built"\n',
      'build/assets/app.js.gz': 'compressed',
      'build/assets/app.js.br': 'compressed',
      'build/data/notes.json.br': 'compressed',
      'build/release.tar.gz': 'an archive'
    }
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true })
      writeFileSync(join(root, path), text)
    }
    const ran = await run(root, ENV, 'build', '--no-run')
    expect(ran.code).toBe(0)
    expect(ran.out).toContain(`warning build: ${words.buildPrecompressedTwins(2)}`)
    expect(ran.out).toContain(`warning build/data/notes.json.br: ${words.buildPrecompressedAlone('notes.json')}`)
    expect(ran.out).toContain(words.buildCopied('build', 'dist', 4))
    expect(treeOf(join(root, 'dist')).filter((path) => !path.startsWith('.well-known/'))).toEqual(['assets/app.js', 'data/notes.json.br', 'index.html', 'release.tar.gz'])
    expect(readFileSync(join(root, 'dist/data/notes.json.br'), 'utf8')).toBe('compressed')
  })
})
