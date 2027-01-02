// The files of `electron.files`, packed beside the bundles in the shim's format: the files in the order of their paths, their bytes
// joined and cut into parts, and an index that says where each lies, each named by the hash of its bytes. What the shim's own
// parser and files step make of a pack is `electron-files-shim.test.ts`.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_PATH } from '../src/electron/app.ts'
import { assemblePort } from '../src/electron/assemble.ts'
import type { FilesIndex } from '../src/electron/boot-config.ts'
import { FIRST_START_WRITES_PER_SECOND, SLOW_FIRST_START_SECONDS, packFiles } from '../src/electron/files-pack.ts'
import { hint, problem, warning } from '../src/findings.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { bootConfig, bootShim, copied, filesIn, projectIn, recordingBundler, bareToy, toyProject } from './electron-support.ts'
import { folder } from './own-bundler-support.ts'

const MIGRATIONS = { 'migrations/001.sql': 'create table a;\n', 'migrations/002.sql': 'create table b;\n', 'migrations/empty.sql': '' }
const BINARY = Buffer.from([0, 1, 2, 254, 255, 0, 10, 13])

/** The toy app with `files` listed under `electron`, and `extra` written in its folder; declared to ask for nothing, so only the listed files are packed (`electron-file-reads.test.ts` holds the others). */
const listing = (files: unknown, extra: Readonly<Record<string, string>> = {}): Project =>
  toyProject({ 'orivon.json': JSON.stringify({ capabilities: {}, detectPermissions: false, electron: { main: 'main.js', preload: 'preload.js', page: 'index.html', files } }), ...extra })

const indexIn = (out: string, url: string): FilesIndex => JSON.parse(readFileSync(join(out, url), 'utf8')) as FilesIndex
const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex')
/** Every file below `dir` with its bytes. */
const bytesIn = (dir: string): Map<string, string> => new Map(filesIn(dir).map((file) => [file, readFileSync(join(dir, file)).toString('hex')]))

describe('the files an Electron app lists', () => {
  it('are packed into one part and an index, the files in the order of their paths, each part and the index named by the hash of its bytes', () => {
    const project = listing(['migrations', 'data/default.db'], MIGRATIONS)
    writeFiles(project.dir, { 'data/default.db': BINARY })
    const out = folder()
    const packed = packFiles(project, out)
    const all = Buffer.concat([BINARY, Buffer.from(MIGRATIONS['migrations/001.sql']), Buffer.from(MIGRATIONS['migrations/002.sql'])])
    expect(packed.findings).toEqual([hint(words.PROJECT_FILE, words.electronFilesPacked(4, all.length, 1))])
    expect(packed.files?.index).toMatch(/^orivon-electron\/files\.[0-9a-f]{8}\.json$/)
    const index = indexIn(out, packed.files?.index ?? '')
    expect(index).toEqual({
      schema: 1,
      stamp: packed.files?.stamp,
      parts: [{ url: expect.stringMatching(/^orivon-electron\/files-0\.[0-9a-f]{8}\.bin$/) as unknown, size: all.length }],
      files: [
        { path: 'data/default.db', size: 8, hash: sha256(BINARY), part: 0, offset: 0 },
        { path: 'migrations/001.sql', size: 16, hash: sha256(MIGRATIONS['migrations/001.sql']), part: 0, offset: 8 },
        { path: 'migrations/002.sql', size: 16, hash: sha256(MIGRATIONS['migrations/002.sql']), part: 0, offset: 24 },
        { path: 'migrations/empty.sql', size: 0, hash: sha256(''), part: 0, offset: 40 }
      ]
    })
    const part = index.parts[0]?.url ?? ''
    expect(readFileSync(join(out, part)).equals(all)).toBe(true)
    expect(part).toBe(`orivon-electron/files-0.${sha256(all).slice(0, 8)}.bin`)
    expect(packed.files?.index).toBe(`orivon-electron/files.${sha256(readFileSync(join(out, packed.files?.index ?? ''))).slice(0, 8)}.json`)
    expect(packed.written.sort()).toEqual([packed.files?.index, part].sort())
    expect(filesIn(out)).toEqual(packed.written.sort())
  })

  it('cuts the bytes every part size, a file running on into the next part, and places an empty file where its first byte would lie', () => {
    // The shim's worked example, with a part of 10 bytes standing in for 32 MiB.
    const project = listing(['package.json', 'static'], { 'package.json': '{ "name": "toy-notes", "version": "1.0.0", "main": "main.js" }\n', 'static/sound/done.wav': 'nine byte', 'static/empty.txt': '', 'static/poster.jpg': 'jpg' })
    writeFileSync(join(project.dir, 'package.json'), 'pkg!')
    const out = folder()
    const packed = packFiles(project, out, 10)
    const index = indexIn(out, packed.files?.index ?? '')
    expect(index.parts.map((part) => part.size)).toEqual([10, 6])
    expect(index.files.map(({ path, size, part, offset }) => ({ path, size, part, offset }))).toEqual([
      { path: 'package.json', size: 4, part: 0, offset: 0 },
      { path: 'static/empty.txt', size: 0, part: 0, offset: 4 },
      { path: 'static/poster.jpg', size: 3, part: 0, offset: 4 },
      { path: 'static/sound/done.wav', size: 9, part: 0, offset: 7 }
    ])
    expect(index.parts.map((part) => readFileSync(join(out, part.url), 'utf8'))).toEqual(['pkg!jpgnin', 'e byte'])
    expect(packed.findings).toEqual([hint(words.PROJECT_FILE, words.electronFilesPacked(4, 16, 2))])

    // Bytes that end on a part's end: no empty part after them, and an empty file last names the end of the last part.
    const even = listing(['a.bin', 'b.bin', 'z.txt'], { 'a.bin': '0123456789', 'b.bin': 'abcdefghij', 'z.txt': '' })
    const evenOut = folder()
    const evenIndex = indexIn(evenOut, packFiles(even, evenOut, 10).files?.index ?? '')
    expect(evenIndex.parts.map((part) => part.size)).toEqual([10, 10])
    expect(evenIndex.files.map(({ path, part, offset }) => `${path} ${String(part)} ${String(offset)}`)).toEqual(['a.bin 0 0', 'b.bin 1 0', 'z.txt 1 10'])
  })

  it('gives the same bytes under the same names for the same files, and a new stamp when a byte, a path or a file changes', () => {
    const project = listing(['migrations'], MIGRATIONS)
    const first = folder()
    const second = folder()
    const one = packFiles(project, first)
    const two = packFiles(project, second)
    expect(two).toEqual(one)
    expect(bytesIn(second)).toEqual(bytesIn(first))

    const stampAfter = (change: (dir: string) => void): string | undefined => {
      const changed = listing(['migrations'], MIGRATIONS)
      change(changed.dir)
      return packFiles(changed, folder()).files?.stamp
    }
    const stamps = [
      one.files?.stamp,
      stampAfter((dir) => { writeFileSync(join(dir, 'migrations/002.sql'), 'create table c;\n') }),
      stampAfter((dir) => { writeFileSync(join(dir, 'migrations/003.sql'), readFileSync(join(dir, 'migrations/002.sql'))); writeFileSync(join(dir, 'migrations/002.sql'), '') }),
      stampAfter((dir) => { writeFileSync(join(dir, 'migrations/004.sql'), '') })
    ]
    expect(new Set(stamps).size).toBe(4)
  })

  it('takes a file listed twice once, and leaves out the folders orivon-sdk writes when a listed folder holds them', () => {
    const project = listing(['.', 'migrations', 'migrations/001.sql'], MIGRATIONS)
    writeFiles(project.dir, { 'dist-orivon/index.html': 'built\n', '.orivon/raw/index.html': 'raw\n' })
    const out = folder()
    const index = indexIn(out, packFiles(project, out).files?.index ?? '')
    const paths = index.files.map((file) => file.path)
    expect(paths).toEqual([...new Set(paths)].sort())
    expect(paths).toEqual(expect.arrayContaining(['main.js', 'migrations/001.sql', 'migrations/empty.sql', 'orivon.json']))
    expect(paths.filter((path) => path.startsWith('dist-orivon/') || path.startsWith('.orivon/'))).toEqual([])
  })

  // Windows makes a link to a file only for an administrator or in Developer Mode, and writes no file whose name holds a backslash.
  it.skipIf(process.platform === 'win32')('refuses an entry that leads outside the project, one that is not there, one in a folder orivon-sdk writes, a link and a name a packed path cannot hold, and writes nothing', () => {
    const outside = folder()
    writeFiles(outside, { 'secret.txt': 'not the app\'s\n' })
    const project = listing(['../elsewhere', 'missing', 'dist-orivon/index.html', 'linked', 'migrations', 'shared'], MIGRATIONS)
    writeFiles(project.dir, { 'dist-orivon/index.html': 'built\n' })
    symlinkSync(outside, join(project.dir, 'shared'))
    symlinkSync(join(project.dir, 'migrations/001.sql'), join(project.dir, 'migrations/link.sql'))
    mkdirSync(join(project.dir, 'linked'))
    writeFileSync(join(project.dir, 'migrations/back\\slash.sql'), 'x\n')
    const out = folder()
    const packed = packFiles(project, out)
    expect(packed.findings).toEqual([
      problem(words.PROJECT_FILE, words.electronFilesOutside('../elsewhere')),
      problem(words.PROJECT_FILE, words.electronFilesMissing('missing')),
      problem(words.PROJECT_FILE, words.electronFilesOwn('dist-orivon/index.html', 'dist-orivon')),
      problem('migrations/back\\slash.sql', words.electronFilesName),
      problem('migrations/link.sql', words.electronFilesLink),
      problem(words.PROJECT_FILE, words.electronFilesOutside('shared'))
    ])
    expect(packed.files).toBeNull()
    expect(packed.written).toEqual([])
    expect(filesIn(out)).toEqual([])
  })

  it(`says as a warning a first start that writes for longer than ${String(SLOW_FIRST_START_SECONDS)} seconds at the shim's pace`, () => {
    const many = FIRST_START_WRITES_PER_SECOND * SLOW_FIRST_START_SECONDS + 1
    const project = listing(['many'], Object.fromEntries(Array.from({ length: many }, (_, at) => [`many/${String(at).padStart(4, '0')}.txt`, 'x'])))
    const packed = packFiles(project, folder())
    expect(packed.findings).toEqual([
      hint(words.PROJECT_FILE, words.electronFilesPacked(many, many, 1)),
      warning(words.PROJECT_FILE, words.electronFilesSlow(many, FIRST_START_WRITES_PER_SECOND))
    ])
    const fewer = listing(['many'], Object.fromEntries(Array.from({ length: many - 1 }, (_, at) => [`many/${String(at)}.txt`, 'x'])))
    expect(packFiles(fewer, folder()).findings.map((finding) => finding.level)).toEqual(['hint'])
  })

  it('packs nothing for an app that lists no files, and an index of no file for a listed folder that is empty', () => {
    const out = folder()
    expect(packFiles(bareToy(), out)).toEqual({ files: null, written: [], findings: [] })
    expect(packFiles(listing([]), out)).toEqual({ files: null, written: [], findings: [] })
    const empty = listing(['migrations'])
    mkdirSync(join(empty.dir, 'migrations'))
    const packed = packFiles(empty, out)
    expect(indexIn(out, packed.files?.index ?? '')).toEqual({ schema: 1, stamp: packed.files?.stamp, parts: [], files: [] })
    expect(packed.findings).toEqual([hint(words.PROJECT_FILE, words.electronFilesPacked(0, 0, 0))])
  })
})

describe('the files in the Electron stage of a build', () => {
  const PAGE_FILES = ['index.html', 'classic.js', 'module.js']

  it('names the index and its stamp in the boot config, and a later build leaves no part or index of the files it no longer packs', async () => {
    const project = listing(['migrations'], MIGRATIONS)
    const rawDir = copied(project.dir, folder(), PAGE_FILES)
    const shim = bootShim()
    const made = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim })
    expect(made.problems).toEqual([hint(words.PROJECT_FILE, words.electronFilesPacked(3, 32, 1))])
    const files = bootConfig(rawDir).files
    expect(files?.index).toMatch(/^orivon-electron\/files\.[0-9a-f]{8}\.json$/)
    const index = indexIn(rawDir, files?.index ?? '')
    expect(index.stamp).toBe(files?.stamp)
    // The app reads `path.join(__dirname, 'migrations')`, and its main is at the folder of orivon.json.
    expect(bootConfig(rawDir).mainDirname).toBe(APP_PATH)
    expect(index.files.map((file) => `${APP_PATH}/${file.path}`)).toEqual([`${APP_PATH}/migrations/001.sql`, `${APP_PATH}/migrations/002.sql`, `${APP_PATH}/migrations/empty.sql`])

    writeFileSync(join(project.dir, 'migrations/002.sql'), 'create table c;\n')
    await assemblePort({ project, rawDir, bundle: recordingBundler(), shim })
    const changed = bootConfig(rawDir).files
    expect(changed?.stamp).not.toBe(files?.stamp)
    const packedNames = (): string[] => filesIn(rawDir).filter((file) => file.startsWith('orivon-electron/files'))
    expect(packedNames()).toEqual([changed?.index, ...indexIn(rawDir, changed?.index ?? '').parts.map((part) => part.url)].sort())

    writeFileSync(join(project.dir, 'orivon.json'), JSON.stringify({ capabilities: {}, detectPermissions: false, electron: { main: 'main.js', preload: 'preload.js', page: 'index.html' } }))
    const after = await assemblePort({ project: projectIn(project.dir), rawDir, bundle: recordingBundler(), shim })
    expect(after.problems).toEqual([])
    expect(bootConfig(rawDir).files).toBeNull()
    expect(packedNames()).toEqual([])
  })

  it('writes nothing into the pages when an entry cannot be packed, and says why', async () => {
    const project = listing(['migrations', 'seeds'], MIGRATIONS)
    const rawDir = copied(project.dir, folder(), PAGE_FILES)
    const made = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim: bootShim() })
    expect(made.problems).toEqual([problem(words.PROJECT_FILE, words.electronFilesMissing('seeds'))])
    expect(made.boot).toBeUndefined()
    expect(readFileSync(join(rawDir, 'index.html'), 'utf8')).toBe(readFileSync(join(project.dir, 'index.html'), 'utf8'))
    expect(filesIn(rawDir).filter((file) => file.startsWith('orivon-electron/files'))).toEqual([])
  })
})
