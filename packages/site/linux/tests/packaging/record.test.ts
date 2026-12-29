// What `record` stands in for `window.orivon` with: the program host tells a missing file by its code, and the site's own files show through it.

import { afterEach, expect, it } from 'vitest'
import { ownFiles } from '../../tool/record-page.js'

interface Handle { read: (o: { position: number, length: number }) => Promise<Uint8Array>, write: (o: { position: number, data: Uint8Array }) => Promise<number>, stat: () => Promise<{ size: number }>, truncate: (length: number) => Promise<void> }
interface Files {
  open: (path: string, flags: string) => Promise<Handle>
  readFile: (path: string) => Promise<Uint8Array>
  writeFile: (path: string, data: Uint8Array) => Promise<void>
  mkdir: (path: string, options?: { recursive: boolean }) => Promise<void>
  readdir: (path: string, options?: { kinds: true }) => Promise<unknown[]>
  stat: (path: string) => Promise<{ size: number, isFile: boolean, isDirectory: boolean }>
  rename: (from: string, to: string) => Promise<void>
  rm: (path: string) => Promise<void>
  rmdir: (path: string) => Promise<void>
}
const scope = globalThis as { orivon?: { version: number, fs: Files } }
afterEach(() => { delete scope.orivon })
const start = (): Files => { ownFiles(); return (scope.orivon as { fs: Files }).fs }
const code = async (work: Promise<unknown>): Promise<unknown> => await work.then(() => 'fine', (error: { code: string, platformCode: string }) => `${error.code} ${error.platformCode}`)

it('is empty at the start, and says of a missing file what the browser says', async () => {
  const fs = start()
  expect(scope.orivon?.version).toBe(0)
  expect(await fs.readdir('.')).toEqual([])
  expect(await fs.stat('.')).toMatchObject({ isDirectory: true })
  for (const work of [fs.stat('files/share'), fs.open('files/a', 'r'), fs.readFile('a'), fs.writeFile('no/folder', new Uint8Array(1)), fs.readdir('gone')]) expect(await code(work)).toBe('notFound ENOENT')
})

it('keeps what the program writes, moves and removes', async () => {
  const fs = start()
  await fs.mkdir('home/.config', { recursive: true })
  expect(await code(fs.mkdir('home'))).toBe('exists EEXIST')
  const file = await fs.open('home/.config/rc', 'w+')
  await file.write({ position: 0, data: new TextEncoder().encode('one') })
  await file.write({ position: 3, data: new TextEncoder().encode(' two') })
  await file.truncate(5)
  expect(new TextDecoder().decode(await fs.readFile('./home/.config/rc'))).toBe('one t')
  expect(await code(fs.open('home/.config/rc', 'wx'))).toBe('exists EEXIST')
  expect(await code(fs.rmdir('home'))).toBe('internal ENOTEMPTY')
  await fs.rename('home/.config', 'home/kept')
  expect(await fs.readdir('home', { kinds: true })).toEqual([{ name: 'kept', isFile: false, isDirectory: true }])
  expect(await fs.stat('home/kept/rc')).toMatchObject({ size: 5, isFile: true })
  await fs.rm('home')
  expect(await fs.readdir('.')).toEqual([])
})
