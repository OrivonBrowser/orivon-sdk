// The person's own files and folders as a drop brings them (File System Access handles). A program reads them when it
// opens them and saves over them; the browser's own question stands between a program and the first write.

import { registerPickedDirectory, registerPickedFile } from '../host/picked-paths.js'
import { fileHandleFromWeb } from '../host/web-file-handle.js'
import { type Ask, prompts } from '../session/page/prompt.js'
import { folderHandle, type WebFolder } from './own-folder.js'

/** The slice of `FileSystemFileHandle` and `FileSystemDirectoryHandle` a save asks permission through. */
export interface Permissible { requestPermission?: (options: { mode: 'readwrite' }) => Promise<string> }

export interface WebFile extends Permissible {
  readonly kind: 'file'
  readonly name: string
  getFile: () => Promise<File>
  createWritable: (options?: { keepExistingData?: boolean }) => Promise<never>
}

export type Own = WebFile | WebFolder

/** Runs a write; where the browser wants a click first, asks for one and for the person's leave. */
export type Allowed = <T>(write: () => Promise<T>) => Promise<T>

export function allowedBy (handle: Permissible, name: string, ask: () => Ask): Allowed {
  return async <T>(write: () => Promise<T>): Promise<T> => {
    try {
      return await write()
    } catch (error) {
      const why = (error as { name?: string }).name
      if ((why !== 'NotAllowedError' && why !== 'SecurityError') || handle.requestPermission === undefined) throw error
      const done = await ask()(`A program saves ${name}`, 'Allow', async () => {
        if (await handle.requestPermission?.({ mode: 'readwrite' }) !== 'granted') return undefined
        return { value: await write() }
      }, new AbortController().signal)
      if (done === undefined) throw Object.assign(new Error('the person did not allow the save'), { name: 'NotAllowedError' })
      return done.value
    }
  }
}

export const savable = (file: WebFile, allowed: Allowed): Parameters<typeof fileHandleFromWeb>[0] => ({
  name: file.name,
  getFile: async () => await file.getFile(),
  createWritable: async (options: { keepExistingData?: boolean }) => await allowed(async () => await file.createWritable(options))
}) as Parameters<typeof fileHandleFromWeb>[0]

/** The program's path of a file or folder of the person's. */
export async function ownPath (handle: Own, ask: () => Ask): Promise<string> {
  if (handle.kind === 'file') return registerPickedFile(fileHandleFromWeb(savable(handle, allowedBy(handle, handle.name, ask))), handle.name)
  // A browser may hand a site single files only (Orivon does): the program's own dialog is then the way to a folder.
  const may = (handle as { queryPermission?: (options: { mode: 'read' }) => Promise<string> }).queryPermission
  if (may !== undefined && await may.call(handle, { mode: 'read' }) === 'denied') {
    throw new Error(`this browser gives a site no dropped folder (${handle.name}): open it from the program's own file dialog`)
  }
  return registerPickedDirectory(folderHandle(handle, allowedBy(handle, handle.name, ask), ask))
}

/** `openDisplay`'s `own`: one question bar for every save the browser wants a click for. */
export function ownFiles (): (handle: object) => Promise<string> {
  let ask: Ask | undefined
  const asking = (): Ask => (ask ??= prompts(document))
  return async (handle) => await ownPath(handle as Own, asking)
}
