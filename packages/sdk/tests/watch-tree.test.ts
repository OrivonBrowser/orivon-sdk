// The one watch of a folder and everything below it that `start`, `dev` and the adapters keep. A file saved by rename (a new file
// moved over it, as `sed -i` and editors that save safely do) is named, and so is every write after it and every later save, once
// each, on whatever Node runs the tests: on Linux the watch is one watch of each folder, which names the entries of the folder
// itself, so Node's own recursive watch, which loses such a file on some versions, is not in the way. Folders made, moved, replaced
// or removed are watched or let go, and nothing is named once the watch is closed.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { watchTree } from '../src/watch-tree.ts'
import type { TreeWatch } from '../src/watch-tree.ts'
import { saveByRename } from './save-by-rename.ts'

vi.setConfig({ testTimeout: 300_000 })

/** How long a watch is given to name an edit, in milliseconds. */
const WAIT_MS = 3000
/** How long the spec listens on after an edit was named, for a second report of it, in milliseconds. */
const SETTLE_MS = 300
const SRC = fileURLToPath(new URL('../src/', import.meta.url))

const watches: TreeWatch[] = []
const folders: string[] = []
afterEach(() => {
  for (const watch of watches.splice(0)) watch.close()
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

/** A new folder that holds `files`, by path. */
function folderOf (files: Readonly<Record<string, string>>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'orivon-sdk-watch-')))
  folders.push(root)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

/** The names the watch of `dir` gives, as they come, and what it says it could not watch. */
function watching (dir: string, platform?: NodeJS.Platform): { names: string[], failures: Error[] } {
  const names: string[] = []
  const failures: Error[] = []
  watches.push(watchTree(dir, (name) => { names.push(name ?? '(none)') }, (error) => { failures.push(error) }, platform))
  return { names, failures }
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

/** Resolves once `names` holds each of `wanted`, or after WAIT_MS; then waits SETTLE_MS for a late second report. */
async function until (names: readonly string[], ...wanted: string[]): Promise<void> {
  for (let waited = 0; waited < WAIT_MS && !wanted.every((name) => names.includes(name)); waited += 10) await pause(10)
  await pause(SETTLE_MS)
}

/**
 * How many times `name` is named after `edit`, which clears `names` first. Windows reports one write as more than one change (the
 * size, then the time) and macOS tells a save by rename twice, and every reader of the watch waits for a quiet moment: off Linux,
 * whose watch is the SDK's own, the count is 1 once the file is named at all.
 */
async function timesNamed (names: string[], name: string, edit: () => void): Promise<number> {
  names.length = 0
  edit()
  await until(names, name)
  const count = names.filter((one) => one === name).length
  return process.platform === 'linux' ? count : Math.min(count, 1)
}

describe('watchTree', () => {
  it('names a file saved by rename, each write in place after it, and the next save by rename, once each', async () => {
    const dir = folderOf({ 'src/App.tsx': 'one\n' })
    const file = join(dir, 'src/App.tsx')
    const { names } = watching(dir)
    const counts = []
    counts.push(await timesNamed(names, 'src/App.tsx', () => { saveByRename(file, 'two\n') }))
    counts.push(await timesNamed(names, 'src/App.tsx', () => { writeFileSync(file, 'three\n') }))
    counts.push(await timesNamed(names, 'src/App.tsx', () => { writeFileSync(file, 'four\n') }))
    counts.push(await timesNamed(names, 'src/App.tsx', () => { saveByRename(file, 'five\n') }))
    counts.push(await timesNamed(names, 'src/App.tsx', () => { writeFileSync(file, 'six\n') }))
    expect(counts, 'saved by rename, written in place twice, saved by rename, written in place').toEqual([1, 1, 1, 1, 1])
  })

  it('names a file at the top of the folder saved by rename and written in place after it', async () => {
    const dir = folderOf({ 'orivon.json': '{}\n' })
    const { names } = watching(dir)
    const counts = [
      await timesNamed(names, 'orivon.json', () => { saveByRename(join(dir, 'orivon.json'), '{ "name": "a" }\n') }),
      await timesNamed(names, 'orivon.json', () => { writeFileSync(join(dir, 'orivon.json'), '{ "name": "b" }\n') })
    ]
    expect(counts).toEqual([1, 1])
  })

  it('names a folder made after it started, what was put in it before it was watched, and every edit there after', async () => {
    const dir = folderOf({ 'index.html': '' })
    const { names, failures } = watching(dir)
    mkdirSync(join(dir, 'pages/deep'), { recursive: true })
    writeFileSync(join(dir, 'pages/deep/note.md'), 'one\n')
    await until(names, 'pages', 'pages/deep', 'pages/deep/note.md')
    expect(names).toEqual(expect.arrayContaining(['pages', 'pages/deep', 'pages/deep/note.md']))
    const file = join(dir, 'pages/deep/note.md')
    expect([
      await timesNamed(names, 'pages/deep/note.md', () => { writeFileSync(file, 'two\n') }),
      await timesNamed(names, 'pages/deep/note.md', () => { saveByRename(file, 'three\n') }),
      await timesNamed(names, 'pages/deep/note.md', () => { writeFileSync(file, 'four\n') })
    ]).toEqual([1, 1, 1])
    expect(failures).toEqual([])
  })

  it('names a folder removed, and watches the one made in its place', async () => {
    const dir = folderOf({ 'src/App.tsx': 'one\n' })
    const { names } = watching(dir)
    expect(await timesNamed(names, 'src', () => { rmSync(join(dir, 'src'), { recursive: true }) })).toBeGreaterThan(0)
    expect(names).toContain('src/App.tsx')
    mkdirSync(join(dir, 'src'))
    writeFileSync(join(dir, 'src/App.tsx'), 'two\n')
    await until(names, 'src/App.tsx')
    expect(await timesNamed(names, 'src/App.tsx', () => { writeFileSync(join(dir, 'src/App.tsx'), 'three\n') })).toBe(1)
  })

  it('follows a folder moved within it, and watches the folder moved over it by rename in its place', async () => {
    const dir = folderOf({ 'src/App.tsx': 'one\n', 'next/App.tsx': 'next\n' })
    const { names } = watching(dir)
    renameSync(join(dir, 'src'), join(dir, 'old'))
    renameSync(join(dir, 'next'), join(dir, 'src'))
    await until(names, 'src', 'old', 'next')
    expect(await timesNamed(names, 'src/App.tsx', () => { writeFileSync(join(dir, 'src/App.tsx'), 'two\n') }), 'the folder now at src').toBe(1)
    expect(names, 'nothing is named by the path the folder had before it moved').not.toContain('next/App.tsx')
    expect(await timesNamed(names, 'old/App.tsx', () => { writeFileSync(join(dir, 'old/App.tsx'), 'three\n') }), 'the folder that was at src, by its new path').toBe(1)
    expect(names).not.toContain('src/App.tsx')
  })

  // A link to a file takes an administrator or Developer Mode on Windows.
  it.skipIf(process.platform === 'win32')('names a symbolic link when what it points to changes, also after that was saved by rename', async () => {
    const outside = folderOf({ 'note.md': 'one\n' })
    const dir = folderOf({ 'index.html': '' })
    symlinkSync(join(outside, 'note.md'), join(dir, 'note.md'))
    const { names } = watching(dir)
    const told = [
      await timesNamed(names, 'note.md', () => { writeFileSync(join(outside, 'note.md'), 'two\n') }),
      await timesNamed(names, 'note.md', () => { saveByRename(join(outside, 'note.md'), 'three\n') }),
      await timesNamed(names, 'note.md', () => { writeFileSync(join(outside, 'note.md'), 'four\n') })
    ].map((count) => count > 0)
    // macOS's recursive watch names what a link points to at its first change alone: the later ones are not told there.
    if (process.platform === 'darwin') expect(told[0]).toBe(true)
    else expect(told).toEqual([true, true, true])
  })

  it('names nothing once it is closed', async () => {
    const dir = folderOf({ 'src/App.tsx': 'one\n' })
    const { names } = watching(dir)
    for (const watch of watches.splice(0)) watch.close()
    writeFileSync(join(dir, 'src/App.tsx'), 'two\n')
    mkdirSync(join(dir, 'more'))
    await pause(SETTLE_MS)
    expect(names).toEqual([])
  })

  it('throws as a watch of the system does when the folder is not there', () => {
    expect(() => watchTree(join(folderOf({}), 'missing'), () => undefined)).toThrow(expect.objectContaining({ code: 'ENOENT' }))
  })

  it('is the recursive watch of the system elsewhere, with each name joined by /', async () => {
    const dir = folderOf({ 'src/App.tsx': 'one\n' })
    const { names } = watching(dir, 'darwin')
    await pause(SETTLE_MS)
    expect(await timesNamed(names, 'src/App.tsx', () => { writeFileSync(join(dir, 'src/App.tsx'), 'two\n') })).toBeGreaterThan(0)
  })

  it('is the one watch of a folder in the command line\'s source: no other file starts a watch of its own', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : [])
    const watching = files(SRC).filter((file) => relative(SRC, file) !== 'watch-tree.ts' && /\bwatch\b[^\n]*from 'node:fs'|\bfs\.watch\(|\bwatch\(/.test(readFileSync(file, 'utf8').replace(/watchTree\(/g, '')))
    expect(watching.map((file) => relative(SRC, file))).toEqual([])
  })
})
