// Small files travel in packs: which go together, what app.json says of them, the environment of orivon.json and the
// limits of a site.

import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import plugin, { optionsOf } from '../../site.js'
import { PACK_BYTES, SMALL, packed, pattern } from '../../serve/packs.js'
import { measure } from '../../serve/measure.js'
import { siteSize } from '../../serve/words.js'
import { AHEAD_FILE } from '../../serve/files.js'

const threaded = Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0, 2, 15, 1, 3, 101, 110, 118, 6, 109, 101, 109, 111, 114, 121, 2, 0, 1])
const file = (path: string, size: number, fill = 0) => ({ path, content: new Uint8Array(size).fill(fill || path.length) })
const sizes = (result: any) => result.packs.map((pack: any) => pack.content.length)
const pathsOf = (pack: any) => pack.members.map((member: any) => member.file.path)

describe('which files travel together', () => {
  it('puts small files in one pack, a large one alone, and a lone small one alone', () => {
    const made = packed([file('a/1', 10, 1), file('a/2', 20, 2), file('a/big', SMALL, 3)])
    expect(made.packs).toHaveLength(1)
    expect(pathsOf(made.packs[0]!)).toEqual(['a/1', 'a/2'])
    expect(made.alone.map((each: any) => each.path)).toEqual(['a/big'])
    expect(made.packs[0]!.content.subarray(10)).toEqual(Buffer.alloc(20, 2))
    expect(packed([file('a/1', 10)])).toMatchObject({ packs: [], alone: [{ path: 'a/1' }] })
  })

  it('keeps a folder together and each pack below the size a start would split', () => {
    const many = (folder: string, count: number) => Array.from({ length: count }, (_, at) => file(`${folder}/${at}`, 200 * 1024, at + 1 + folder.charCodeAt(0)))
    const made = packed([...many('a', 25), ...many('b', 30)])
    expect(made.packs.every((pack: any) => pack.content.length <= PACK_BYTES)).toBe(true)
    const folders: Set<string>[] = made.packs.map((pack: any) => new Set<string>(pathsOf(pack).map((path: string) => path[0]!)))
    expect(folders[0]).toEqual(new Set(['a']))
    expect(folders.filter((each: Set<string>) => each.size > 1)).toHaveLength(0)
    expect(sizes(made).length).toBe(2)
  })

  it('puts what a start reads first, in its order, and stores the same bytes once', () => {
    const made = packed([file('z/1', 5, 7), file('a/1', 6, 8), file('a/2', 6, 8)], { ahead: ['z/1'] })
    expect(pathsOf(made.packs[0]!)).toEqual(['z/1', 'a/1', 'a/2'])
    expect(made.packs[0]!.members.map((each: any) => each.offset)).toEqual([0, 5, 5])
    expect(made.packs[0]!.content.length).toBe(11)
  })

  it('leaves alone what a pattern keeps out', () => {
    expect(pattern('music/**').test('music/a/b.ogg')).toBe(true)
    expect(pattern('*.ogg').test('music/b.ogg')).toBe(false)
    expect(pattern('**/*.ogg').test('b.ogg')).toBe(true)
    expect(packed([file('a/x.ogg', 3), file('a/y', 3), file('a/z', 3)], { alone: (path: string) => path.endsWith('.ogg') }).alone.map((each: any) => each.path)).toEqual(['a/x.ogg'])
  })
})

describe('a built site', () => {
  let dir: string
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'packs-'))
    writeFileSync(join(dir, 'app.wasm'), threaded)
    mkdirSync(join(dir, 'built/lib'), { recursive: true })
    for (const name of ['display.js', 'gpu-worker.js', 'sound.js', 'worklet.js']) writeFileSync(join(dir, 'built/lib', name), 'x')
    writeFileSync(join(dir, 'built/lib/runnable.js'), 'export const runnable = (bytes) => bytes\n')
    writeFileSync(join(dir, 'built/package.json'), '{ "type": "module" }')
    mkdirSync(join(dir, 'library'))
    mkdirSync(join(dir, 'share/a'), { recursive: true })
    for (const name of ['one', 'two', 'music.ogg']) writeFileSync(join(dir, 'share/a', name), name)
  })
  afterAll(() => { rmSync(dir, { recursive: true, force: true }) })
  const build = async (options: Record<string, unknown>, limits: Record<string, number> = {}): Promise<any> =>
    await plugin.setup({ dir, options: { program: 'app.wasm', ...options }, address: '/at/', limits, built: join(dir, 'built'), library: join(dir, 'library'), runtime: join(dir, 'runtime') }).build!()

  it('lists the files by their place in a pack, and the pack as one file of the site', async () => {
    writeFileSync(join(dir, AHEAD_FILE), '/orivon/app/share/a/two\n/orivon/app/share/a/one\n')
    const { files: served, findings } = await build({ files: 'share', alone: ['a/*.ogg'] })
    rmSync(join(dir, AHEAD_FILE))
    const app = JSON.parse(served['app.json'].toString())
    expect(app.packs).toHaveLength(1)
    const [pack] = app.packs
    expect(pack).toEqual({ path: '/orivon/app/.packs/0', url: `/at/data/${pack.sha256}`, sha256: pack.sha256, size: 6 })
    expect(Buffer.from(served[`data/${pack.sha256}`]).toString()).toBe('twoone')
    expect(createHash('sha256').update(served[`data/${pack.sha256}`]).digest('hex')).toBe(pack.sha256)
    const byName = Object.fromEntries(app.files.map((each: any) => [each.path.split('/').pop(), each]))
    expect(byName.one).toMatchObject({ size: 3, in: { pack: pack.path, offset: 3 } })
    expect(byName.two.in).toEqual({ pack: pack.path, offset: 0 })
    expect(byName['music.ogg'].in).toBeUndefined()
    expect(byName.one.url).toBeUndefined()
    expect(app.ahead).toEqual([pack.path])
    expect(findings.some((each: any) => each.what.includes('2 small files are in 1 pack') && !each.what.includes('1 packs'))).toBe(true)
  })

  it('gives the program the environment orivon.json names, and says when it takes a name of the page', async () => {
    const { files: served, findings } = await build({ files: 'share', env: { GIMP_THING: '1', HOME: '/tmp/x', GDK_BACKEND: 'x11' } })
    const app = JSON.parse(served['app.json'].toString())
    expect(app.env).toMatchObject({ GIMP_THING: '1', HOME: '/tmp/x', GDK_BACKEND: 'x11' })
    expect(findings.filter((each: any) => each.level === 'warning').map((each: any) => each.what).join()).toContain('HOME, GDK_BACKEND')
    const said = (env: unknown): string => optionsOf({ program: 'a.wasm', env }).findings.map((each: any) => each.what).join()
    expect(said({ '1x': 'a' })).toContain('no name of an environment variable')
    expect(said({ a: 1 })).toContain('an object of names and strings')
    expect(said(['a'])).toContain('an object of names and strings')
    expect(said({ A_1: '' })).toBe('')
  })

  it('fails with a sentence when the site is past what Orivon holds', async () => {
    const { files, findings } = await build({ files: 'share' }, { MAX_ASSETS: 9 })
    expect(files).toBeUndefined()
    expect(findings.map((each: any) => each.what).join()).toContain('past what Orivon holds: ')
    // A site of any size is held: past what every Orivon keeps, the developer is told, and nothing fails.
    const large = measure({ a: { length: 600 * 1024 * 1024 } as Uint8Array }, '/at/')
    expect([large.over, large.large]).toEqual([[], true])
    expect(siteSize(large, 0, 0)).toContain('600.0 MiB in all. An Orivon up to 0.2.0')
    expect(siteSize(measure({ a: new Uint8Array(9) }, '/at/'), 0, 0)).toMatch(/MiB in all$/)
    const many = Object.fromEntries(Array.from({ length: 3000 }, (_, at) => [`data/${'a'.repeat(60)}${at}`, new Uint8Array()]))
    expect(measure(many, '/orivon-linux/').over.join()).toContain('manifest')
  })
})
