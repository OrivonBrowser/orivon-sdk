// The browser's pickers. What the person chose becomes a file of the program, under a path the site's runtime
// serves: reads and writes go to the person's own file, so a save writes back.

import type { FileFilter, SessionHost } from '../host.js'
import type { Ask } from './prompt.js'

/** What the pickers give and the runtime makes paths of; `H` is its file handle, `D` its folder handle. */
export interface Runtime<H, D, W> {
  /** `orivon.fs.userSelected`: the site declares `fs` for it. */
  userSelected: {
    (options: { directory: true }): Promise<D | null>
    (options: { multiple: boolean }): Promise<readonly H[]>
  }
  nameOf: (handle: H) => string | undefined
  registerFile: (handle: H, name: string) => string
  registerFolder: (handle: D) => string
  /** A handle over what `showSaveFilePicker` answers. */
  fromWeb: (file: W) => H
  /** A file kept in memory and downloaded when written, where the page has no save picker. */
  downloaded: (name: string) => H
}

export interface SavePicker<W> { (options: { suggestedName?: string, types?: { description: string, accept: Record<string, string[]> }[] }): Promise<W> }

export type Pickers = Pick<SessionHost, 'openFiles' | 'saveFile' | 'saveFiles'>

const types = (filters: readonly FileFilter[]): { description: string, accept: Record<string, string[]> }[] => filters
  .filter((f) => f.extensions.length > 0)
  .map((f) => ({ description: f.name, accept: { 'application/octet-stream': f.extensions.map((e) => `.${e}`) } }))

const needsClick = (error: unknown): boolean => {
  const { code, name } = error as { code?: unknown, name?: unknown }
  return code === 'denied' || name === 'SecurityError' || name === 'NotAllowedError'
}

export function pickers<H, D, W> (runtime: Runtime<H, D, W>, ask: Ask, active: (program: number) => boolean, savePicker: () => SavePicker<W> | undefined): Pickers {
  // Runs `run` now if the person just pressed something in this program, else after their click on the question.
  const picked = async <T>(question: string, run: () => Promise<T>, signal: AbortSignal, program: number): Promise<T | undefined> => {
    if (active(program)) {
      try {
        return await run()
      } catch (error) {
        if (!needsClick(error)) throw error
      }
    }
    return await ask(question, 'Choose', run, signal)
  }
  const folder = async (title: string, signal: AbortSignal, program: number): Promise<string | undefined> => {
    const handle = await picked(title, async () => await runtime.userSelected({ directory: true }), signal, program)
    return handle === null || handle === undefined ? undefined : runtime.registerFolder(handle)
  }
  return {
    async openFiles ({ title, multiple, directory }, signal, program) {
      if (directory) {
        const path = await folder(title || 'A program asks for a folder', signal, program)
        return path === undefined ? undefined : [path]
      }
      const handles = await picked(title || 'A program asks to open a file', async () => await runtime.userSelected({ multiple }), signal, program)
      if (handles === undefined || handles.length === 0) return undefined
      return handles.map((handle) => runtime.registerFile(handle, runtime.nameOf(handle) ?? 'file'))
    },
    async saveFile ({ title, name, filters }, signal, program) {
      const picker = savePicker()
      const suggested = name.split('/').pop() ?? ''
      if (picker === undefined) {
        const file = suggested || 'file'
        return await ask(title || `A program saves ${file}`, 'Download', async () => runtime.registerFile(runtime.downloaded(file), file), signal)
      }
      const accept = types(filters)
      try {
        const web = await picked(title || 'A program asks where to save', async () => await picker({
          ...(suggested === '' ? {} : { suggestedName: suggested }), ...(accept.length === 0 ? {} : { types: accept })
        }), signal, program)
        if (web === undefined) return undefined
        const handle = runtime.fromWeb(web)
        return runtime.registerFile(handle, runtime.nameOf(handle) ?? (suggested || 'file'))
      } catch (error) {
        if ((error as { name?: unknown }).name === 'AbortError') return undefined
        throw error
      }
    },
    async saveFiles ({ title, names }, signal, program) {
      const path = await folder(title || 'A program asks for a folder to save in', signal, program)
      return path === undefined ? undefined : names.map((name) => `${path}/${name}`)
    }
  }
}
