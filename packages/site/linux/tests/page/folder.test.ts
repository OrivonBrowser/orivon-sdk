import { describe, expect, it } from 'vitest'
import { folderHandle, type WebFolder } from '../../src/page/own-folder.js'

const named = (name: string): Error => Object.assign(new Error(name), { name })

/** A folder of the person's, in memory, with the few calls a browser's handle has. */
function fake (files: Map<string, Uint8Array>, { foldsCase = false, full = () => false }: { foldsCase?: boolean, full?: (name: string) => boolean } = {}): WebFolder {
  // As Windows and macOS do: the name asked for finds the entry that differs by letter case only, which keeps its spelling.
  const at = (name: string): string => foldsCase ? [...files.keys()].find((held) => held.toLowerCase() === name.toLowerCase()) ?? name : name
  const file = (name: string) => ({
    kind: 'file' as const,
    name,
    getFile: async () => new File([(files.get(name) ?? new Uint8Array()) as Uint8Array<ArrayBuffer>], name),
    createWritable: async (options?: { keepExistingData?: boolean }) => {
      let held = options?.keepExistingData === true ? files.get(name) ?? new Uint8Array() : new Uint8Array()
      return {
        write: async ({ position, data }: { position: number, data: Uint8Array }) => {
          if (full(name)) throw named('QuotaExceededError')
          const next = new Uint8Array(Math.max(held.length, position + data.length))
          next.set(held); next.set(data, position); held = next
        },
        truncate: async (size: number) => { const next = new Uint8Array(size); next.set(held.subarray(0, size)); held = next },
        close: async () => { files.set(name, held) }
      }
    }
  })
  return {
    kind: 'directory',
    name: 'd',
    getFileHandle: async (asked: string, options?: { create?: boolean }) => {
      const name = at(asked)
      if (!files.has(name)) {
        if (options?.create !== true) throw named('NotFoundError')
        files.set(name, new Uint8Array())
      }
      return file(name) as never
    },
    getDirectoryHandle: async () => { throw named('NotFoundError') },
    removeEntry: async (name: string) => { if (!files.delete(at(name))) throw named('NotFoundError') },
    entries: async function * () { for (const name of files.keys()) yield [name, file(name)] as never }
  }
}

const open = (files: Map<string, Uint8Array>, system?: Parameters<typeof fake>[1]): ReturnType<typeof folderHandle> =>
  folderHandle(fake(files, system), async (write) => await write(), () => { throw new Error('asked') })

const mine = (name = 'Notes.txt'): Map<string, Uint8Array> => new Map([[name, new TextEncoder().encode('mine')]])
const held = (files: Map<string, Uint8Array>): [string, string][] => [...files].map(([name, bytes]) => [name, text(bytes)])

const text = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes)

describe('a rename in a dropped folder', () => {
  it('keeps the file when both names are the same one, as rename(2) does', async () => {
    const files = new Map([['a', new TextEncoder().encode('mine')]])
    await open(files).rename('a', './a')
    expect(text(files.get('a'))).toBe('mine')
  })
  it('moves a file over another', async () => {
    const files = new Map([['a', new TextEncoder().encode('new')], ['b', new TextEncoder().encode('older')]])
    await open(files).rename('a', 'b')
    expect([...files.keys()]).toEqual(['b'])
    expect(text(files.get('b'))).toBe('new')
  })
  it('refuses a name that is not there', async () => {
    await expect(open(new Map()).rename('gone', 'gone')).rejects.toMatchObject({ platformCode: 'ENOENT' })
  })
})

describe('a rename by letter case only', () => {
  it('keeps the file where the system ignores case, under the new spelling', async () => {
    const files = mine()
    await open(files, { foldsCase: true }).rename('Notes.txt', 'notes.txt')
    expect(held(files)).toEqual([['notes.txt', 'mine']])
  })
  it('keeps it where the program spells neither name as the folder does', async () => {
    const files = mine()
    await open(files, { foldsCase: true }).rename('NOTES.TXT', 'notes.txt')
    expect(held(files)).toEqual([['notes.txt', 'mine']])
  })
  it('keeps the old file when the disk has no room for the spare copy', async () => {
    const files = mine()
    await expect(open(files, { foldsCase: true, full: (name) => name.endsWith('.renaming') }).rename('Notes.txt', 'notes.txt')).rejects.toThrow()
    expect(held(files)).toEqual([['Notes.txt', 'mine']])
  })
  it('leaves the spare copy, and names it, when the new one cannot be written', async () => {
    const files = mine()
    await expect(open(files, { foldsCase: true, full: (name) => name === 'notes.txt' }).rename('Notes.txt', 'notes.txt')).rejects.toThrow('notes.txt.renaming')
    expect(text(files.get('notes.txt.renaming'))).toBe('mine')
  })
  it('does not take a file that has the spare name', async () => {
    const files = mine()
    files.set('notes.txt.renaming', new TextEncoder().encode('other'))
    await open(files, { foldsCase: true }).rename('Notes.txt', 'notes.txt')
    expect(Object.fromEntries(held(files))).toEqual({ 'notes.txt': 'mine', 'notes.txt.renaming': 'other' })
  })
  it('moves one of two files over the other where case counts', async () => {
    const files = new Map([['a', new TextEncoder().encode('new')], ['A', new TextEncoder().encode('older')]])
    await open(files).rename('a', 'A')
    expect(held(files)).toEqual([['A', 'new']])
  })
  it('renames where case counts and the new spelling is free', async () => {
    const files = mine()
    await open(files).rename('Notes.txt', 'notes.txt')
    expect(held(files)).toEqual([['notes.txt', 'mine']])
  })
})

describe('a rename whose write is cut off', () => {
  it('keeps both files as they were', async () => {
    const files = new Map([['a', new TextEncoder().encode('new')], ['b', new TextEncoder().encode('older')]])
    await expect(open(files, { full: (name) => name === 'b' }).rename('a', 'b')).rejects.toMatchObject({ code: 'limit' })
    expect(held(files)).toEqual([['a', 'new'], ['b', 'older']])
  })
  it('leaves no empty file of the new name', async () => {
    const files = mine('a')
    await expect(open(files, { full: (name) => name === 'b' }).rename('a', 'b')).rejects.toThrow()
    expect(held(files)).toEqual([['a', 'mine']])
  })
  it('carries what the program wrote and has not closed yet', async () => {
    const files = new Map([['b', new TextEncoder().encode('older')]])
    const folder = open(files)
    const handle = await folder.open('a', 'w')
    await handle.write({ position: 0, data: new TextEncoder().encode('new') })
    await folder.rename('a', 'b')
    expect(held(files)).toEqual([['b', 'new']])
  })
})
