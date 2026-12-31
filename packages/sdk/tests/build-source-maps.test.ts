// `build` ships no source map unless orivon.json sets `keepSourceMaps`: a `.map` file that holds a source map is left out, with one
// hint that counts them and names the key, and the script that names a map keeps its last line as it was written.
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { withoutSourceMaps } from '../src/bundle/source-maps.ts'
import type { BundleFile } from '../src/bundle/walk.ts'
import * as words from '../src/words.ts'
import { run, temporary } from './bundle-support.ts'
import { ENV, builtCopy, projectFile, treeOf } from './build-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const MAP = JSON.stringify({ version: 3, file: 'app.js', sources: ['../src/app.ts'], sourcesContent: ['export {}\n'], names: [], mappings: 'AAAA' })
const INDEX_MAP = JSON.stringify({ version: 3, sections: [{ offset: { line: 0, column: 0 }, map: JSON.parse(MAP) as unknown }] })
const SCRIPT = 'document.title = "built"\n//# sourceMappingURL=app.js.map\n'
const SITE: Record<string, string> = {
  'index.html': '<!doctype html>\n<html><head><title>Built</title><script src="./assets/app.js"></script></head><body></body></html>\n',
  'assets/app.js': SCRIPT,
  'assets/app.js.map': MAP,
  'assets/app.css': 'body { margin: 0 }\n/*# sourceMappingURL=app.css.map */\n',
  'assets/app.css.map': MAP,
  'deep/a/chunk.js.MAP': INDEX_MAP
}

/** The files of `text` written into a new folder, as the walk of a site lists them. */
function filesOf(texts: Readonly<Record<string, string>>): BundleFile[] {
  const dir = temporary()
  return Object.entries(texts).map(([relative, text]) => {
    mkdirSync(dirname(join(dir, relative)), { recursive: true })
    writeFileSync(join(dir, relative), text)
    return { relative, canonical: `/${relative}`, absolute: join(dir, relative), size: Buffer.byteLength(text) }
  })
}

describe('the source maps of a site', () => {
  it('are the .map files, in any folder and in any case, that hold a source map or an index of them, with the bytes they take', () => {
    const found = withoutSourceMaps(filesOf(SITE))
    expect(found.files.map((file) => file.relative)).toEqual(['index.html', 'assets/app.js', 'assets/app.css'])
    expect(found.left.map((file) => file.relative)).toEqual(['assets/app.js.map', 'assets/app.css.map', 'deep/a/chunk.js.MAP'])
    expect(found.bytes).toBe(Buffer.byteLength(MAP) * 2 + Buffer.byteLength(INDEX_MAP))
  })

  it('are not a .map file that holds anything else, nor a file called anything else that holds a map', () => {
    const found = withoutSourceMaps(filesOf({
      'world/level.map': '#####\n#..@#\n#####\n',
      'world/tiles.map': JSON.stringify({ width: 4, height: 4, layers: [] }),
      'broken.js.map': '{ "version": 3, "mappings"',
      'data.json': MAP,
      'app.js': SCRIPT
    }))
    expect(found.files.map((file) => file.relative)).toEqual(['world/level.map', 'world/tiles.map', 'broken.js.map', 'data.json', 'app.js'])
    expect(found.left).toEqual([])
    expect(found.bytes).toBe(0)
  })
})

describe('build, with source maps in the output', () => {
  const output = (): Record<string, string> => Object.fromEntries(Object.entries(SITE).map(([path, text]) => [path, text]))

  /** A project whose `build/` holds `SITE`, written by hand, built with `--no-run`. */
  async function built(more?: Record<string, unknown>): Promise<{ root: string, out: string[], code: number }> {
    const root = builtCopy()
    for (const [path, text] of Object.entries(output())) {
      mkdirSync(dirname(join(root, 'build', path)), { recursive: true })
      writeFileSync(join(root, 'build', path), text)
    }
    if (more !== undefined) projectFile(root, more)
    const ran = await run(root, ENV, 'build', '--no-run')
    return { root, out: ran.out, code: ran.code }
  }

  it('ships none of them, says how many and how large, and leaves the script\'s last line as it was written', async () => {
    const { root, out, code } = await built()
    expect(code, out.join('\n')).toBe(0)
    const bytes = Buffer.byteLength(MAP) * 2 + Buffer.byteLength(INDEX_MAP)
    expect(out).toContain(`hint build: ${words.buildSourceMapsLeftOut(3, bytes)}`)
    expect(out).toContain(words.buildCopied('build', 'dist', 3))
    expect(treeOf(join(root, 'dist')).filter((path) => !path.startsWith('.well-known/'))).toEqual(['assets/app.css', 'assets/app.js', 'index.html'])
    expect(readFileSync(join(root, 'dist/assets/app.js'), 'utf8')).toBe(SCRIPT)
    expect(statSync(join(root, 'dist/.well-known/orivon.json')).size).toBeGreaterThan(0)
    expect(readFileSync(join(root, 'dist/.well-known/orivon.json'), 'utf8')).not.toContain('.map')
  })

  it('ships them when orivon.json sets keepSourceMaps to true, and says nothing of them', async () => {
    const { root, out, code } = await built({ keepSourceMaps: true })
    expect(code, out.join('\n')).toBe(0)
    expect(out.filter((line) => line.includes('source map'))).toEqual([])
    expect(out).toContain(words.buildCopied('build', 'dist', 6))
    expect(treeOf(join(root, 'dist')).filter((path) => !path.startsWith('.well-known/'))).toEqual(['assets/app.css', 'assets/app.css.map', 'assets/app.js', 'assets/app.js.map', 'deep/a/chunk.js.MAP', 'index.html'])
    expect(readFileSync(join(root, 'dist/assets/app.js.map'), 'utf8')).toBe(MAP)
  })

  it('says nothing of source maps when the output holds none', async () => {
    const root = builtCopy()
    const ran = await run(root, ENV, 'build')
    expect(ran.code).toBe(0)
    expect(ran.out.filter((line) => line.includes('source map'))).toEqual([])
  })
})
