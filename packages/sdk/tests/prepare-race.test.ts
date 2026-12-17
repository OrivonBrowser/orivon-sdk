// An edit of the manifest that lands between reading the site folder and writing the declared files is the developer's: it is never overwritten.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseArgs } from '../src/args.ts'
import { ATTEMPTS, prepare, prepareAndWrite, writeStale } from '../src/bundle/prepare.ts'
import { run as hash, spec } from '../src/commands/hash.ts'
import type { WriteSeams } from '../src/bundle/prepare.ts'
import * as words from '../src/words.ts'
import { MANIFEST } from './bundle-fixtures.ts'
import { project, run } from './bundle-support.ts'

const DDOC = '.well-known/orivon-ddoc.json'
/** `written` names each path from the project's root. */
const FROM_ROOT = [`site/${MANIFEST}`, `site/${DDOC}`]
const NO_ENV = {}

const read = (root: string, path: string): string => readFileSync(join(root, 'site', path), 'utf8')

/** The manifest on disk with one more key, as a developer's editor writes it. */
function editManifest (root: string, key: string, value: string): void {
  const manifest = JSON.parse(read(root, MANIFEST)) as Record<string, unknown>
  manifest[key] = value
  writeFileSync(join(root, 'site', MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`)
}

describe('writeStale', () => {
  it('writes the manifest and the ddoc when disk still holds the manifest the declaration was made from', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' })
    const { prepared } = await prepare(root)
    expect(writeStale(prepared!)).toEqual({ files: FROM_ROOT, raced: false })
    expect(JSON.parse(read(root, MANIFEST)).assets).toEqual(['a.js'])
  })

  it('writes nothing, and says so, when the manifest was edited after the folder was read', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' })
    const { prepared } = await prepare(root)
    let landed = 0
    const done = writeStale(prepared!, { beforeCheck: () => { landed += 1; editManifest(root, 'description', 'typed while hashing') } })
    expect(done).toEqual({ files: [], raced: true })
    expect(landed).toBe(1)
    expect(JSON.parse(read(root, MANIFEST))).toMatchObject({ description: 'typed while hashing' })
    expect(JSON.parse(read(root, MANIFEST)).assets).toBeUndefined()
    expect(() => read(root, DDOC)).toThrow()
  })

  it('writes nothing, and says so, when the manifest was deleted after the folder was read', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' })
    const { prepared } = await prepare(root)
    expect(writeStale(prepared!, { beforeCheck: () => { writeFileSync(join(root, 'site', MANIFEST), '{}') } }).raced).toBe(true)
  })

  it('does not look at disk, or call the hook, when there is nothing to write', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' })
    await run(root, NO_ENV, 'hash')
    const { prepared } = await prepare(root)
    expect(prepared?.stale).toEqual([])
    expect(writeStale(prepared!, { beforeCheck: () => { throw new Error('looked') } })).toEqual({ files: [], raced: false })
  })
})

describe('prepareAndWrite', () => {
  it('reads the folder again after a raced write, and declares the edit with the files', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' })
    let landed = 0
    const done = await prepareAndWrite(root, undefined, { beforeCheck: () => { if (landed++ === 0) editManifest(root, 'description', 'typed while hashing') } })
    expect(done.findings).toEqual([])
    expect(done.written).toEqual(FROM_ROOT)
    expect(landed).toBe(2)
    const manifest = JSON.parse(read(root, MANIFEST))
    expect(manifest.description).toBe('typed while hashing')
    expect(manifest.assets).toEqual(['a.js'])
    expect((await run(root, NO_ENV, 'hash', '--check')).code).toBe(0)
    expect(JSON.parse(read(root, DDOC)).bundleHash).toBe((await prepare(root)).prepared?.declaration.bundleHash)
  })

  it('gives up with one problem, after the attempts it allows, when every write races an edit', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' })
    let landed = 0
    const done = await prepareAndWrite(root, undefined, { beforeCheck: () => { landed += 1; editManifest(root, 'description', `edit ${String(landed)}`) } })
    expect(landed).toBe(ATTEMPTS)
    expect(done.written).toEqual([])
    expect(done.findings).toEqual([{ level: 'problem', file: MANIFEST, what: words.manifestKeepsChanging(ATTEMPTS) }])
    expect(JSON.parse(read(root, MANIFEST)).description).toBe(`edit ${String(ATTEMPTS)}`)
  })

  // Windows writes no file by such a name, so no folder there holds one to refuse.
  it.skipIf(process.platform === 'win32')('answers the problems of a folder that cannot be hashed as prepare does, and writes nothing', async () => {
    const root = project({ 'index.html': 'x', 'bad:name.js': 'x' })
    const done = await prepareAndWrite(root)
    expect(done.written).toEqual([])
    expect(done.findings[0]?.file).toBe('bad:name.js')
  })
})

/** `hash` run in `root` with `seams`: its exit code and what it printed. */
async function hashWith (root: string, seams: WriteSeams): Promise<{ code: number, out: string[] }> {
  const parsed = parseArgs('hash', [], spec)
  if (!parsed.ok) throw new Error(parsed.message)
  const out: string[] = []
  const code = await hash(parsed.parsed, { cwd: root, env: NO_ENV, out: (line) => out.push(line), err: () => undefined }, seams)
  return { code, out }
}

describe('hash', () => {
  it('keeps an edit of the manifest that lands before it writes, and prints the hash of the files it left on disk', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' })
    let landed = 0
    const ran = await hashWith(root, { beforeCheck: () => { if (landed++ === 0) editManifest(root, 'description', 'typed while hashing') } })
    expect(ran.code).toBe(0)
    expect(ran.out).toEqual([...FROM_ROOT.map(words.hashWrote), expect.stringMatching(/^Bundle sha256:[0-9a-f]{64} /)])
    expect(JSON.parse(read(root, MANIFEST)).description).toBe('typed while hashing')
    expect((await run(root, NO_ENV, 'hash', '--check')).out).toEqual([ran.out[2]])
  })

  it('ends with the problem, exit 1 and nothing written, when every write races an edit', async () => {
    const root = project({ 'index.html': 'x', 'a.js': 'y' })
    let landed = 0
    const ran = await hashWith(root, { beforeCheck: () => { landed += 1; editManifest(root, 'description', `edit ${String(landed)}`) } })
    expect(ran).toEqual({ code: 1, out: [`problem ${MANIFEST}: ${words.manifestKeepsChanging(ATTEMPTS)}`] })
  })
})
