// A dropped folder as the runtime's `DirectoryHandle`: every path is walked from the folder itself, name by name, and
// the browser refuses `.` and `..`, so nothing above it is reached.

import { fileHandleFromWeb } from '../host/web-file-handle.js'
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
  const open = async (path: string, flags: string) => {
    const [folder, name] = await place(path)
    const there = await folder.getFileHandle(name).then(() => true, (error: Error) => { if (error.name !== 'NotFoundError') throw error; return false })
    if (there && flags.includes('x')) throw failed('internal', 'EEXIST', 'the file is there already')
    const create = /[wa]/.test(flags)
    const web = there ? await folder.getFileHandle(name) : await allowed(async () => await folder.getFileHandle(name, create ? { create } : undefined))
    const handle = fileHandleFromWeb(savable(web, allowedBy(web, name, ask)))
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
    return new Uint8Array(await (await (await folder.getFileHandle(name)).getFile()).arrayBuffer())
  }
  const rm = async (path: string, recursive: boolean): Promise<void> => {
    const [folder, name] = await place(path)
    await allowed(async () => { await folder.removeEntry(name, { recursive }) })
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
    rm: async (path: string, options?: { recursive?: boolean }) => { await told(async () => { await rm(path, options?.recursive === true) }) },
    rmdir: async (path: string) => { await told(async () => { await rm(path, false) }) },
    // The web moves no folder; a file is copied to its new name and the old one removed.
    async rename (from: string, to: string) {
      await told(async () => {
        const [folder, name] = await place(from)
        if ((await found(folder, name)).kind === 'directory') throw failed('internal', 'EXDEV', 'a folder is not moved')
        await writeFile(to, await readFile(from))
        await rm(from, false)
      })
    },
    readFile: async (path: string) => await told(async () => await readFile(path)),
    writeFile: async (path: string, data: Uint8Array) => { await told(async () => { await writeFile(path, data) }) },
    open: async (path: string, flags: string) => await told(async () => await open(path, flags))
  }
}
