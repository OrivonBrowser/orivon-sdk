// The session as a service of the page: give it to `openDisplay` in `services`, and every program spawned on that
// display reaches it at the bus's socket.

import { registerPickedDirectory, registerPickedFile } from '../../host/picked-paths.js'
import { downloadedFileHandle, fileHandleFromWeb } from '../../host/web-file-handle.js'
import type { Bus } from '../bus/bus.js'
import { BUS_SOCKET, createSession, type SessionOptions } from '../session.js'
import { pageHost } from './host.js'

interface Named { name?: string }

interface Fs {
  userSelected: {
    (options: { directory: true }): Promise<object | null>
    (options: { multiple: boolean }): Promise<readonly Named[]>
  }
}

export interface SessionService {
  path: string
  connect: (port: MessagePort, program: number, page: { holds: (program: number) => boolean }) => void
  ended: (program: number) => void
}

export function sessionService (options: SessionOptions = {}): SessionService {
  const orivon = (globalThis as unknown as { orivon?: { fs?: Fs } }).orivon
  const download = (name: string, bytes: Uint8Array): void => {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart]))
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => { URL.revokeObjectURL(url) }, 60_000)
  }
  let page: { holds: (program: number) => boolean } | undefined
  const host = pageHost(window, {
    userSelected: (async (request: { directory?: true, multiple?: boolean }) => {
      const fs = orivon?.fs
      if (fs === undefined) throw new Error('this page has no orivon.fs: the site declares "fs" for the pickers')
      return await (fs.userSelected as (o: typeof request) => Promise<unknown>)(request)
    }) as Fs['userSelected'],
    nameOf: (handle: Named) => handle.name,
    registerFile: (handle: Named, name) => registerPickedFile(handle, name),
    registerFolder: (handle: object) => registerPickedDirectory(handle),
    fromWeb: (file: Named) => fileHandleFromWeb(file),
    downloaded: (name) => downloadedFileHandle(name, download)
  }, (program) => page?.holds(program) ?? false)
  const bus: Bus = createSession(host, options)
  const served = new Map<number, () => void>()
  return {
    path: BUS_SOCKET,
    connect: (port, program, from) => {
      page = from
      served.set(program, bus.serve(port as Parameters<Bus['serve']>[0], true, program))
    },
    ended: (program) => { served.get(program)?.(); served.delete(program) }
  }
}
