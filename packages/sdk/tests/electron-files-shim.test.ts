// A pack of `electron.files` as the SDK writes it, read by the shim's own parser and written by the shim's own files step into a
// file system in memory. Both are the shim's source, with the site and the file system its own tests use
// (`src/shim-electron/tests/support/packed-files.ts`), imported by path from the shim the specs build with, as
// `electron-runs.test.ts` imports the shim's held page. A shim without them skips each spec by name.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TestContext } from 'vitest'
import { APP_PATH } from '../src/electron/app.ts'
import type { BootConfig, FilesIndex } from '../src/electron/boot-config.ts'
import { FILES_PART_BYTES, packFiles } from '../src/electron/files-pack.ts'
import type { Project } from '../src/project.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { filesIn, toyProject } from './electron-support.ts'
import { SHIM, folder } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 120_000 })

const CONTRACT = join(SHIM, 'src/shim-electron/boot-contract.ts')
const INSTALL = join(SHIM, 'src/shim-electron/install-files.ts')
const SUPPORT = join(SHIM, 'src/shim-electron/tests/support/packed-files.ts')

interface Contract { FILES_PART_BYTES: number, parseFilesIndex: (text: string) => FilesIndex }
interface MemoryFs { promises: unknown, files: Map<string, Uint8Array>, calls: string[] }
interface Installed { written: readonly string[], removed: readonly string[] }
interface Shim {
  contract: Contract
  installPackedFiles: (config: Pick<BootConfig, 'files' | 'appPath'>, deps: { fs: unknown, fetch: unknown }) => Promise<Installed>
  memoryFs: () => MemoryFs
  fakeSite: (chunk?: number) => { fetch: unknown, files: Map<string, Uint8Array>, requested: string[] }
}

/** The shim's parser, files step and test support, or the spec skipped by the name of what the shim lacks. */
async function shimOf (context: TestContext): Promise<Shim> {
  const absent = [CONTRACT, INSTALL, SUPPORT].find((file) => !existsSync(file))
  if (absent !== undefined) context.skip(`the shim at ${SHIM} has no ${absent.slice(SHIM.length + 1)}: set ORIVON_SHIM_ROOT to a checkout of the shim that has it`)
  const [contract, install, support] = await Promise.all([CONTRACT, INSTALL, SUPPORT].map(async (file) => await import(pathToFileURL(file).href) as Record<string, unknown>))
  return { contract: contract as unknown as Contract, installPackedFiles: install?.['installPackedFiles'] as Shim['installPackedFiles'], memoryFs: support?.['memoryFs'] as Shim['memoryFs'], fakeSite: support?.['fakeSite'] as Shim['fakeSite'] }
}

const listing = (files: readonly string[], extra: Readonly<Record<string, string>> = {}): Project =>
  toyProject({ 'orivon.json': JSON.stringify({ electron: { main: 'main.js', page: 'index.html', files } }), ...extra })

/** A site that serves the files below `out`, as the shim's tests serve one: in chunks of `chunk` bytes. */
function siteOf (shim: Shim, out: string, chunk = 7): ReturnType<Shim['fakeSite']> {
  const site = shim.fakeSite(chunk)
  for (const file of filesIn(out)) site.files.set(file, new Uint8Array(readFileSync(join(out, file))))
  return site
}

const FILES = {
  'packages/loot-core/migrations/001.sql': 'create table accounts (id text);\n',
  'packages/loot-core/migrations/002.sql': 'create table payees (id text);\n',
  'packages/loot-core/migrations/README': '',
  'packages/loot-core/default-db.sqlite': 'SQLite format 3\u0000 and pages'
}

describe('a pack of electron.files in the shim', () => {
  const made: string[] = []
  afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }) })

  it('is read by the shim\'s parser, and its files step writes every file with its bytes at its path under the app path', async (context) => {
    const shim = await shimOf(context)
    const project = listing(['packages/loot-core/migrations', 'packages/loot-core/default-db.sqlite'], FILES)
    const out = folder()
    // Parts of 16 bytes, so files begin in one part and end in another.
    const packed = packFiles(project, out, 16)
    const index = shim.contract.parseFilesIndex(readFileSync(join(out, packed.files?.index ?? ''), 'utf8'))
    expect(index.parts.length).toBeGreaterThan(4)
    const memory = shim.memoryFs()
    const site = siteOf(shim, out)
    const installed = await shim.installPackedFiles({ files: packed.files, appPath: APP_PATH }, { fs: memory.promises, fetch: site.fetch })
    expect([...installed.written].sort()).toEqual(Object.keys(FILES).sort())
    for (const [path, text] of Object.entries(FILES)) expect(Buffer.from(memory.files.get(`${APP_PATH}/${path}`) ?? []).toString('utf8'), path).toBe(text)
    expect(site.requested[0]).toBe(packed.files?.index)
  })

  it('built again from the same files has the same stamp, and the step writes nothing; a changed file has a new stamp, and the step writes it alone', async (context) => {
    const shim = await shimOf(context)
    const project = listing(['packages/loot-core/migrations'], FILES)
    const memory = shim.memoryFs()
    const installWith = async (out: string): Promise<Installed> => {
      const packed = packFiles(project, out)
      return await shim.installPackedFiles({ files: packed.files, appPath: APP_PATH }, { fs: memory.promises, fetch: siteOf(shim, out).fetch })
    }
    const first = folder()
    expect((await installWith(first)).written).toHaveLength(3)
    const calls = memory.calls.length
    const stamp = packFiles(project, first).files?.stamp

    const again = folder()
    expect(packFiles(project, again).files?.stamp).toBe(stamp)
    expect(await installWith(again)).toEqual({ written: [], removed: [] })
    expect(memory.calls.length, 'the step asked nothing of the file system').toBe(calls)

    writeFileSync(join(project.dir, 'packages/loot-core/migrations/002.sql'), 'create table payees (id text, name text);\n')
    const changed = folder()
    expect(packFiles(project, changed).files?.stamp).not.toBe(stamp)
    expect(await installWith(changed)).toEqual({ written: ['packages/loot-core/migrations/002.sql'], removed: [] })
    expect(Buffer.from(memory.files.get(`${APP_PATH}/packages/loot-core/migrations/002.sql`) ?? []).toString('utf8')).toBe('create table payees (id text, name text);\n')
  })

  it(`splits a pack over ${String(FILES_PART_BYTES)} bytes into parts the shim reads, and two builds give the same bytes`, async (context) => {
    const shim = await shimOf(context)
    expect(FILES_PART_BYTES).toBe(shim.contract.FILES_PART_BYTES)
    const project = listing(['assets'])
    // 40 MiB made here, of bytes that differ along the file, and a small file on each side of it.
    const big = Buffer.alloc(40 * 1024 * 1024)
    for (let at = 0; at < big.length; at += 4) big.writeUInt32LE(at, at)
    writeFiles(project.dir, { 'assets/a.txt': 'first\n', 'assets/big.bin': big, 'assets/z.txt': 'last\n' })
    const one = folder()
    const two = folder()
    made.push(one, two, project.dir)
    const packed = packFiles(project, one)
    const index = shim.contract.parseFilesIndex(readFileSync(join(one, packed.files?.index ?? ''), 'utf8'))
    const total = 6 + big.length + 5
    expect(index.parts.map((part) => part.size)).toEqual([FILES_PART_BYTES, total - FILES_PART_BYTES])
    expect(index.files.map(({ path, part, offset }) => `${path} ${String(part)} ${String(offset)}`)).toEqual(['assets/a.txt 0 0', 'assets/big.bin 0 6', `assets/z.txt 1 ${String(total - 5 - FILES_PART_BYTES)}`])
    const digest = createHash('sha256')
    for (const part of index.parts) digest.update(readFileSync(join(one, part.url)))
    expect(digest.digest('hex')).toBe(createHash('sha256').update('first\n').update(big).update('last\n').digest('hex'))

    expect(packFiles(project, two)).toEqual(packed)
    for (const file of filesIn(one)) expect(readFileSync(join(two, file)).equals(readFileSync(join(one, file))), file).toBe(true)
    expect(filesIn(two)).toEqual(filesIn(one))
  })
})
