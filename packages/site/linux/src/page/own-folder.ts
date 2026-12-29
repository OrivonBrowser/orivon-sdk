// A dropped folder as the runtime's `DirectoryHandle`: every path is walked from the folder itself, name by name, and
// the browser refuses `.` and `..`, so nothing above it is reached.

import { fileHandleFromWeb, type FileHandle } from '../host/web-file-handle.js'
import type { Ask } from '../session/page/prompt.js'
import { allowedBy, savable, type Allowed, type Permissible, type WebFile } from './own-files.js'

export interface WebFolder extends Permissible {
  readonly kind: 'directory'
  readonly name: string
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<WebFile>
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<WebFolder>
  removeEntry: (name: string, options?: { recursive?: boolean }) => Promise<void>
  entries: () => AsyncIterable<[string, WebFile | WebFolder]>
}

const CODES: Record<string, [code: string, platformCode: string]> = {
  NotFoundError: ['notFound', 'ENOENT'],
  TypeMismatchError: ['internal', 'ENOTDIR'],
  InvalidModificationError: ['internal', 'ENOTEMPTY'],
  NotAllowedError: ['denied', 'EACCES'],
  SecurityError: ['denied', 'EACCES'],
  QuotaExceededError: ['limit', 'ENOSPC'],
  TypeError: ['denied', 'EINVAL']
}

const failed = (code: string, platformCode: string, message: string): Error => Object.assign(new Error(message), { code, platformCode })

const told = async <T>(run: () => Promise<T>): Promise<T> => {
  try {
    return await run()
  } catch (error) {
    const known = CODES[(error as Error).name]
    throw known === undefined ? error : failed(...known, (error as Error).message)
  }
}

const parts = (path: string | undefined): string[] => (path ?? '').split('/').filter((p) => p !== '' && p !== '.')

/** A name as a system that ignores letter case and how an accent is written sees it (Windows, macOS). */
const fold = (name: string): string => name.normalize('NFC').toUpperCase().toLowerCase()

export function folderHandle (root: WebFolder, allowed: Allowed, ask: () => Ask) {
  const walk = async (names: readonly string[], create = false): Promise<WebFolder> => {
    let at = root
    for (const name of names) at = await at.getDirectoryHandle(name, create ? { create } : undefined)
    return at
  }
  const place = async (path: string): Promise<[WebFolder, string]> => {
    const names = parts(path)
    const name = names.pop()
    if (name === undefined) throw failed('denied', 'EISDIR', 'the folder itself')
    return [await walk(names), name]
  }
  const found = async (folder: WebFolder, name: string): Promise<WebFile | WebFolder> => {
    try {
      return await folder.getFileHandle(name)
    } catch (error) {
      if ((error as Error).name !== 'TypeMismatchError') throw error
      return await folder.getDirectoryHandle(name)
    }
  }
  /** The file of this name: where a folder has the name, the call that wanted a file says so as Linux does. */
  const file = async (folder: WebFolder, name: string, options?: { create: boolean }): Promise<WebFile> => await folder.getFileHandle(name, options)
    .catch((error: Error) => { if (error.name !== 'TypeMismatchError') throw error; throw failed('internal', 'EISDIR', `${name} is a folder`) })
  // A writer shows nothing on disk until it closes: a rename commits what the program's open handles of the file hold.
  const opened = new Map<FileHandle, string>()
  const kept = (path: string, handle: FileHandle): FileHandle => {
    const known = { ...handle, close: async () => { await handle.close(); opened.delete(known) } }
    opened.set(known, path)
    return known
  }
  const commit = async (path: string): Promise<void> => {
    for (const [handle, at] of opened) if (fold(at) === fold(path)) await handle.sync()
  }
  const open = async (path: string, flags: string) => {
    const [folder, name] = await place(path)
    const there = await file(folder, name).then(() => true, (error: Error) => { if (error.name !== 'NotFoundError') throw error; return false })
    if (there && flags.includes('x')) throw failed('internal', 'EEXIST', 'the file is there already')
    const create = /[wa]/.test(flags)
    const web = there ? await file(folder, name) : await allowed(async () => await file(folder, name, create ? { create } : undefined))
    const handle = kept(parts(path).join('/'), fileHandleFromWeb(savable(web, allowedBy(web, name, ask))))
    if (there && flags.startsWith('w')) await handle.truncate(0)
    if (!flags.startsWith('a')) return handle
    return { ...handle, write: async ({ data }: { position: number, data: Uint8Array }) => await handle.write({ position: (await handle.stat()).size, data }) }
  }
  const writeFile = async (path: string, data: Uint8Array): Promise<void> => {
    const handle = await open(path, 'w')
    for (let at = 0; at < data.length;) at += await handle.write({ position: at, data: data.subarray(at) })
    await handle.close()
  }
  const readFile = async (path: string): Promise<Uint8Array> => {
    const [folder, name] = await place(path)
    return new Uint8Array(await (await (await file(folder, name)).getFile()).arrayBuffer())
  }
  const rm = async (path: string, recursive: boolean): Promise<void> => {
    const [folder, name] = await place(path)
    await allowed(async () => { await folder.removeEntry(name, { recursive }) })
  }
  // The web's one removal takes a file or an empty folder alike; unlink and rmdir each take one of the two.
  const remove = async (path: string, wants: 'file' | 'directory'): Promise<void> => {
    const [folder, name] = await place(path)
    const { kind } = await found(folder, name)
    if (kind !== wants) throw wants === 'file' ? failed('internal', 'EISDIR', `${name} is a folder`) : failed('internal', 'ENOTDIR', `${name} is not a folder`)
    await rm(path, false)
  }
  const there = async (path: string): Promise<boolean> => await place(path).then(async ([folder, name]) => { await found(folder, name); return true })
    .catch((error: Error) => { if (error.name !== 'NotFoundError') throw error; return false })
  /** Whether two different paths are one entry the system knows by either: equal once folded, and no folder lists both. */
  const oneEntry = async (from: readonly string[], to: readonly string[]): Promise<boolean> => {
    if (from.length !== to.length || from.some((name, i) => fold(name) !== fold(to[i] ?? ''))) return false
    for (const [i, name] of from.entries()) {
      if (name === to[i]) continue
      const listed = new Set<string>()
      for await (const [entry] of (await walk(from.slice(0, i))).entries()) listed.add(entry)
      if (listed.has(name) && listed.has(to[i] ?? '')) return false
    }
    return await there(to.join('/'))
  }
  /** A rename by letter case only: the old name has to go before the new one can be written, so a second copy is whole first. */
  const respell = async (from: string, to: string, data: Uint8Array): Promise<void> => {
    let spare = `${to}.renaming`
    for (let n = 2; await there(spare); n++) spare = `${to}.renaming${String(n)}`
    try {
      await writeFile(spare, data)
      const copy = await readFile(spare)
      if (copy.length !== data.length || copy.some((byte, i) => byte !== data[i])) throw failed('internal', 'EIO', 'the spare copy differs')
    } catch (error) {
      await rm(spare, false).catch(() => {})
      throw error
    }
    await rm(from, false)
    try {
      await writeFile(to, data)
    } catch (error) {
      throw failed('internal', 'EIO', `the rename stopped, the file is kept as ${spare}: ${(error as Error).message}`)
    }
    await rm(spare, false).catch(() => {})
  }
  return {
    id: `dropped-${root.name}`,
    name: root.name,
    closed: new Promise<void>(() => {}),
    close: async () => {},
    async readdir (path?: string, options?: { kinds: true }) {
      return await told(async () => {
        const list: { name: string, isFile: boolean, isDirectory: boolean }[] = []
        for await (const [name, entry] of (await walk(parts(path))).entries()) list.push({ name, isFile: entry.kind === 'file', isDirectory: entry.kind === 'directory' })
        return options?.kinds === true ? list : list.map((entry) => entry.name)
      })
    },
    async stat (path?: string) {
      return await told(async () => {
        const names = parts(path)
        const name = names.pop()
        const entry = name === undefined ? root : await found(await walk(names), name)
        if (entry.kind === 'directory') return { size: 0, mtimeMs: 0, isFile: false, isDirectory: true }
        const file = await entry.getFile()
        return { size: file.size, mtimeMs: file.lastModified, isFile: true, isDirectory: false }
      })
    },
    async mkdir (path: string, options?: { recursive?: boolean }) {
      await told(async () => {
        const [names, deep] = [parts(path), options?.recursive === true]
        if (!deep) {
          const [folder, name] = await place(path)
          if (await found(folder, name).then(() => true, () => false)) throw failed('internal', 'EEXIST', 'it is there already')
          await allowed(async () => await folder.getDirectoryHandle(name, { create: true }))
        } else await allowed(async () => await walk(names, true))
      })
    },
    rm: async (path: string, options?: { recursive?: boolean }) => { await told(async () => { await (options?.recursive === true ? rm(path, true) : remove(path, 'file')) }) },
    rmdir: async (path: string) => { await told(async () => { await remove(path, 'directory') }) },
    // The web moves no folder; a file is copied to its new name and the old one removed, never the other way around.
    async rename (from: string, to: string) {
      await told(async () => {
        const [folder, name] = await place(from)
        const entry = await found(folder, name)
        const [source, target] = [parts(from), parts(to)]
        // The same name twice: copying it onto itself and removing the old one would remove the only file.
        if (source.join('/') === target.join('/')) return
        const same = await oneEntry(source, target)
        // Not EXDEV for one entry: a program that copies and removes then would remove what it copied onto.
        if (entry.kind === 'directory') throw same ? failed('denied', 'EPERM', 'a folder is not renamed by letter case alone') : failed('internal', 'EXDEV', 'a folder is not moved')
        await commit(from)
        const data = await readFile(from)
        if (same) { await respell(from, to, data); return }
        const [into, last] = await place(to)
        const existed = await there(to)
        if (existed && (await found(into, last)).kind === 'directory') throw failed('internal', 'EISDIR', 'a folder is there')
        try {
          await writeFile(to, data)
        } catch (error) {
          if (!existed) await rm(to, false).catch(() => {})
          throw error
        }
        await rm(from, false)
      })
    },
    readFile: async (path: string) => await told(async () => await readFile(path)),
    writeFile: async (path: string, data: Uint8Array) => { await told(async () => { await writeFile(path, data) }) },
    open: async (path: string, flags: string) => await told(async () => await open(path, flags))
  }
}
