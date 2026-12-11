// `build` ships no pre-compressed file: a `.gz` or `.br` beside its plain file is left out with one warning that counts
// them, and one with no plain file beside it is left out and named, since a gateway would hand it back still compressed.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { withoutPrecompressed } from '../src/bundle/precompressed.ts'
import type { BundleFile } from '../src/bundle/walk.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { ENV, builtCopy, treeOf } from './build-support.ts'

vi.setConfig({ testTimeout: 60_000 })

const fileOf = (relative: string): BundleFile => ({ relative, canonical: `/${relative}`, absolute: `/site/${relative}`, size: 1 })

describe('the pre-compressed files of a site', () => {
  it('leaves out each .gz and .br beside its plain file, in any folder, and counts them', () => {
    const found = withoutPrecompressed(['index.html', 'assets/app.js', 'assets/app.js.gz', 'assets/app.js.br', 'deep/a/b.css', 'deep/a/b.css.BR'].map(fileOf))
    expect(found.files.map((file) => file.relative)).toEqual(['index.html', 'assets/app.js', 'deep/a/b.css'])
    expect(found.twins).toBe(3)
    expect(found.alone).toEqual([])
  })

  it('leaves out one with no plain file beside it and names it, and keeps a .tar.gz, which is meant to arrive as it is', () => {
    const found = withoutPrecompressed(['index.html', 'data/notes.json.br', 'data/other.json', 'logs.gz', 'release.tar.gz', 'gz', 'not.gzip'].map(fileOf))
    expect(found.files.map((file) => file.relative)).toEqual(['index.html', 'data/other.json', 'release.tar.gz', 'gz', 'not.gzip'])
    expect(found.twins).toBe(0)
    expect(found.alone).toEqual(['data/notes.json.br', 'logs.gz'])
  })
})

describe('build, with pre-compressed files in the output', () => {
  it('ships none of them: one warning counts those beside their plain file, and each one alone is named', async () => {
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
    expect(ran.out).toContain(words.buildCopied('build', 'dist', 3))
    expect(treeOf(join(root, 'dist')).filter((path) => !path.startsWith('.well-known/'))).toEqual(['assets/app.js', 'index.html', 'release.tar.gz'])
  })
})
