import { folderHandle, type WebFolder } from '../../src/page/own-folder.js'
import { taken } from '../../src/page/drop.js'
import { ownPath, type Own } from '../../src/page/own-files.js'

/** A folder of the origin's private files stands in for the person's: it takes writes with no question. */
async function folder (): Promise<ReturnType<typeof folderHandle>> {
  const root = await navigator.storage.getDirectory()
  await root.removeEntry('t', { recursive: true }).catch(() => {})
  const at = await root.getDirectoryHandle('t', { create: true })
  return folderHandle(at as unknown as WebFolder, async (write) => await write(), () => { throw new Error('asked') })
}

let paths: Promise<string[]> | undefined
addEventListener('dragover', (event) => { event.preventDefault() })
addEventListener('drop', (event) => {
  event.preventDefault()
  const drop = taken(event.dataTransfer as DataTransfer)
  paths = Promise.all(drop.handles.map(async (handle) => await ownPath(await handle as Own, () => { throw new Error('asked') })))
})

Object.assign(globalThis, { folder, paths: () => paths })
