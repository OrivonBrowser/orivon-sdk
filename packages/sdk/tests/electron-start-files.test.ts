// `start` for an Electron app whose page has a dev server of its own (`electron.start`) and that lists files (`electron.files`),
// with the real shim: the files are packed as `build` packs them, the boot's config names their index, and the proxy answers the
// index and each part byte for byte from the state folder, a binary file among them. An edit of a listed file packs them again and
// reloads the open pages. A process that holds the SQLite engine finds `sqlite3.wasm` beside its module, as `build` places it.
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { FilesIndex } from '../src/electron/boot-config.ts'
import { autoFiles, composedFor } from '../src/electron/auto-files.ts'
import { packFiles } from '../src/electron/files-pack.ts'
import { loadProject } from '../src/project.ts'
import type { ElectronSettings, Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { ENV, start } from './dev-site-support.ts'
import { ask, page } from './dev-proxy-support.ts'
import { DEV_TOY, bootOf, configOf, reloads, startDevToy } from './electron-dev-support.ts'
import { SHIM_BOOTS, toyProject } from './electron-support.ts'
import { SHIM, folder } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')
const LISTING = { 'orivon.json': JSON.stringify({ name: 'Toy notes', electron: { main: 'main.js', preload: 'preload.js', page: 'index.html', start: 'node dev-server.js', files: ['data'] } }) }
const NOTES = 'first note\n'
/** A binary file of 3 MiB: every byte value, in no order a text would have. */
const BLOB = randomBytes(3 * 1024 * 1024)

/** The files the toy app lists, written in its folder. */
function listed (dir: string): void {
  mkdirSync(join(dir, 'data'), { recursive: true })
  writeFileSync(join(dir, 'data/notes.txt'), NOTES)
  writeFileSync(join(dir, 'data/blob.bin'), BLOB)
}

/** The config of the boot the page at `port` names. */
const configAt = async (port: number): Promise<ReturnType<typeof configOf>> => configOf((await ask(port, `/${bootOf((await page(port, '/')).text())}`)).text())

describe.skipIf(!SHIM_BOOTS)('start for an Electron app with a dev server of its own that lists files', () => {
  it('packs them as build does, names their index in the boot\'s config, and answers the index and each part byte for byte, a binary file of 3 MiB among them', async () => {
    const { run, dir, port } = await startDevToy(LISTING, listed)
    const config = await configAt(port)
    expect(config.files, 'the config names the index of the packed files').not.toBeNull()

    // What `build` packs for the same project, in a folder of its own.
    const out = folder()
    const project = loadProject(dir).project as Project
    const packed = packFiles(project, out, undefined, autoFiles(project, project.settings.electron as ElectronSettings, await composedFor(project)))
    expect(config.files).toEqual(packed.files)
    expect(run.out).toContain(words.findingLine(packed.findings.at(-1) ?? { level: 'hint', file: '', what: '' }))

    const served = await ask(port, `/${config.files?.index ?? ''}`)
    expect([served.status, served.headers['content-type'], served.headers['cache-control']]).toEqual([200, 'application/json; charset=utf-8', 'no-store'])
    expect(served.body.equals(readFileSync(join(out, packed.files?.index ?? ''))), 'the index, byte for byte').toBe(true)
    const index = JSON.parse(served.text()) as FilesIndex
    expect(index.files.map((file) => file.path)).toEqual(['data/blob.bin', 'data/notes.txt', 'package.json'])
    expect(index.parts).toHaveLength(1)
    for (const part of index.parts) {
      const got = await ask(port, `/${part.url}`)
      expect([part.url, got.status, got.headers['content-type'], got.headers['content-length']]).toEqual([part.url, 200, 'application/octet-stream', String(part.size)])
      expect(got.body.equals(readFileSync(join(out, part.url))), `${part.url}, byte for byte`).toBe(true)
    }
    const part = (await ask(port, `/${index.parts[0]?.url ?? ''}`)).body
    const blob = index.files[0]
    expect(blob?.size).toBe(BLOB.length)
    expect(part.subarray(blob?.offset ?? 0, (blob?.offset ?? 0) + BLOB.length).equals(BLOB), 'the binary file is in the part as it is on disk').toBe(true)
    expect(blob?.hash).toBe(sha256(BLOB))
    expect(part.subarray(BLOB.length, BLOB.length + NOTES.length).toString('utf8')).toBe(NOTES)
  })

  it('packs them again when a listed file is edited, and reloads the open pages; the parts of the packing before are answered no more', async () => {
    const { run, dir, port } = await startDevToy(LISTING, listed)
    const before = await configAt(port)
    const beforeIndex = JSON.parse((await ask(port, `/${before.files?.index ?? ''}`)).text()) as FilesIndex
    const stream = await reloads(port)
    const first = await stream.next()

    writeFileSync(join(dir, 'data/notes.txt'), 'second note\n')
    const second = await stream.next()
    expect(second).toMatch(/^data: \S+$/)
    expect(second).not.toBe(first)
    stream.close()
    expect(run.out).toContain(words.electronStartFilesChanged)
    expect(run.out, 'nothing was bundled again').not.toContain(words.electronStartChanged)
    const after = await configAt(port)
    expect(after.files?.index).not.toBe(before.files?.index)
    expect(after.files?.stamp).not.toBe(before.files?.stamp)
    expect(after.main.url, 'no source of the main process changed: its bundle is the same').toBe(before.main.url)
    const index = JSON.parse((await ask(port, `/${after.files?.index ?? ''}`)).text()) as FilesIndex
    const part = (await ask(port, `/${index.parts[0]?.url ?? ''}`)).body
    expect(part.subarray(BLOB.length, BLOB.length + 'second note\n'.length).toString('utf8')).toBe('second note\n')
    expect(part.subarray(0, BLOB.length).equals(BLOB)).toBe(true)
    expect((await ask(port, `/${beforeIndex.parts[0]?.url ?? ''}`)).status, 'the part of the packing before is gone').toBe(404)
  })

  it('packs what the code reads with no electron.files, and packs it again after an edit of the file', async () => {
    const reading = `${(DEV_TOY as Record<string, string>)['main.js'] ?? ''}\nrequire('node:fs').readFileSync(require('node:path').join(__dirname, 'data/notes.txt'))\n`
    const { dir, port } = await startDevToy({ 'orivon.json': JSON.stringify({ name: 'Toy notes', electron: { main: 'main.js', preload: 'preload.js', page: 'index.html', start: 'node dev-server.js' } }), 'main.js': reading }, listed)
    const indexOf = async (): Promise<FilesIndex> => JSON.parse((await ask(port, `/${(await configAt(port)).files?.index ?? ''}`)).text()) as FilesIndex
    const before = await indexOf()
    expect(before.files.map((file) => file.path)).toEqual(['data/notes.txt', 'package.json'])
    const stream = await reloads(port)
    await stream.next()
    writeFileSync(join(dir, 'data/notes.txt'), 'second note\n')
    await stream.next()
    stream.close()
    expect((await indexOf()).stamp).not.toBe(before.stamp)
  })

  it('stops when a listed path is not there, with the problem build says', async () => {
    const project = toyProject({ ...DEV_TOY, ...LISTING })
    const run = await start(project.dir, [], {}, { env: { ...ENV, ORIVON_SHIM_ROOT: SHIM } })
    expect(await run.done).toBe(1)
    expect(run.out).toContain(words.findingLine({ level: 'problem', file: 'orivon.json', what: words.electronFilesMissing('data') }))
  })

  it('answers sqlite3.wasm beside the module of a process that holds the SQLite engine, as build places it', async (context) => {
    const files = {
      'orivon.json': JSON.stringify({ name: 'Toy notes', crossOriginIsolated: true, electron: { main: 'main.js', preload: 'preload.js', page: 'index.html', start: 'node dev-server.js', processes: ['db.js'] } }),
      'db.js': "import { DatabaseSync } from 'node:sqlite'\nexport const open = (file) => new DatabaseSync(file)\n"
    }
    const { dir, port } = await startDevToy(files)
    const config = await configAt(port)
    const made = config.processes['db.js']
    expect(made?.format, 'a process that holds the engine is an ES module').toBe('esm')
    const beside = `${(made?.url ?? '').slice(0, (made?.url ?? '').lastIndexOf('/'))}/sqlite3.wasm`
    expect(beside).toBe('orivon-electron/sqlite3.wasm')
    const onDisk = join(dir, '.orivon/start', beside)
    if (!existsSync(onDisk)) context.skip('the shim in reach has no sqlite3.wasm to place beside a module')
    const got = await ask(port, `/${beside}`)
    expect([got.status, got.headers['content-type']]).toEqual([200, 'application/wasm'])
    expect(got.body.subarray(0, 4).equals(Buffer.from([0, 0x61, 0x73, 0x6d])), 'a WebAssembly module').toBe(true)
    expect(got.body.equals(readFileSync(onDisk))).toBe(true)
    const module = await ask(port, `/${made?.url ?? ''}`)
    expect([module.status, module.headers['content-type']]).toEqual([200, 'text/javascript; charset=utf-8'])
  })
})
