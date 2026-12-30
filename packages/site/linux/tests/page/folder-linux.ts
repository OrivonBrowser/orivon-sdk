// A folder of the origin's private files stands in for a dropped one: folder-linux.test.ts runs each call on it and on
// a real folder of this computer, and they are to answer alike.

import { folderHandle, type WebFolder } from '../../src/page/own-folder.js'
import { allowedBy } from '../../src/page/own-files.js'
import { prompts } from '../../src/session/page/prompt.js'

async function fresh (): Promise<ReturnType<typeof folderHandle>> {
  const root = await navigator.storage.getDirectory()
  await root.removeEntry('l', { recursive: true }).catch(() => {})
  const at = await root.getDirectoryHandle('l', { create: true })
  const handle = folderHandle(at as unknown as WebFolder, async (write) => await write(), () => { throw new Error('asked') })
  await handle.mkdir('d')
  await handle.mkdir('e')
  await handle.mkdir('n/x', { recursive: true })
  for (const name of ['d/f', 'g', 'n/x/y']) await handle.writeFile(name, new TextEncoder().encode(name))
  return handle
}

/** A save the browser refuses until the person allows it: the answer of `requestPermission`, and what the write then does. */
async function save (grant: string | undefined, error = 'NotAllowedError'): Promise<string> {
  let allowed = false
  const handle = grant === undefined ? {} : { requestPermission: async () => { allowed = grant === 'granted'; return grant } }
  const ask = prompts(document)
  const write = async (): Promise<string> => {
    if (!allowed) throw Object.assign(new Error('no'), { name: error })
    return 'saved'
  }
  return await allowedBy(handle, 'note.txt', () => ask)(write).catch((why: Error) => why.name)
}

Object.assign(globalThis, { fresh, save })
